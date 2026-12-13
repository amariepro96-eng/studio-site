import Anthropic from '@anthropic-ai/sdk';
import { isAgency } from '../../../src/server/http.js';
import { buildPrompt, PARTS } from '../../../src/engine/prompts.js';
import { schemaFor } from '../../../src/engine/schemas.js';
import { validatePart } from '../../../src/engine/validate.js';
import { parseJsonLoose } from '../../../src/engine/util.js';
import { config, rateLimited, clientIp, cleanBrief } from '../../../src/server/config.js';
import { getClient, getInspirationIndex, validId } from '../../../src/server/store.js';
import { pistesTexte, tramesDesPistes, pistesDuMetier } from '../../../src/engine/inspiration.js';
import { reperesDe } from '../../../src/engine/mesures.js';
import { reperesTexte } from '../../../src/engine/reglages.js';
import { referencesPourGeneration } from '../../../src/server/references.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Laisse à Claude le temps de réfléchir (maximum de l'offre gratuite Vercel : 5 minutes)
export const maxDuration = 300;

function fail(status, error, code) {
  return Response.json({ error, code }, { status });
}

class StepError extends Error {
  constructor(message, code) {
    super(message);
    this.code = code;
  }
}

function textOf(msg) {
  return (msg.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');
}

// Un appel à Claude, avec format JSON imposé. Si le modèle choisi ne prend pas en charge
// le format imposé ou le niveau d'effort, on recommence sans eux (JSON demandé dans la consigne).
async function ask(client, cfg, prompt, schema, extra = '') {
  // Fable d'abord ; s'il est indisponible pour ce compte ou s'il refuse, le modèle habituel prend le relais
  const genModel = cfg.generationModel || cfg.model;
  if (genModel !== cfg.model) {
    try {
      return await askWith(client, { ...cfg, model: genModel }, prompt, schema, extra);
    } catch (e) {
      const indispo = e?.status === 404 || e?.status === 403 || (e?.status === 400 && /model|retention|not available|not supported/i.test(String(e?.message)));
      if (!indispo && e?.code !== 'refused') throw e;
      console.warn('[generate]', genModel, 'indisponible ou refus, relais par', cfg.model, ':', String(e?.message || '').slice(0, 160));
    }
  }
  return askWith(client, cfg, prompt, schema, extra);
}

async function askWith(client, cfg, prompt, schema, extra = '') {
  const messages = [{ role: 'user', content: prompt.user + extra }];
  const base = { model: cfg.model, max_tokens: prompt.maxTokens, system: prompt.system, messages };
  const structured = { ...base, output_config: { format: { type: 'json_schema', schema }, ...(cfg.effort ? { effort: cfg.effort } : {}) } };
  let msg;
  try {
    msg = await client.messages.create(structured);
  } catch (e) {
    if (e?.status === 400 && /output_config|json_schema|schema|effort|format/i.test(String(e?.message))) {
      console.warn('[generate] format imposé refusé, nouvel essai sans :', String(e.message).slice(0, 200));
      msg = await client.messages.create(base);
    } else {
      throw e;
    }
  }
  if (msg.stop_reason === 'refusal') throw new StepError('Claude a refusé cette demande. Reformulez la description de l’activité.', 'refused');
  if (msg.stop_reason === 'max_tokens') throw new StepError('La réponse de l’IA a été coupée.', 'truncated');
  try {
    return parseJsonLoose(textOf(msg));
  } catch {
    throw new StepError('La réponse de l’IA était illisible.', 'invalid_json');
  }
}

export async function POST(req) {
  if (!(await isAgency(req))) return fail(401, 'Session agence expirée : reconnectez-vous.', 'unauthorized');
  const cfg = config();
  if (!cfg.apiKey) return fail(503, 'La clé API n’est pas configurée sur le serveur (variable ANTHROPIC_API_KEY).', 'no_key');

  let body;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Requête illisible.', 'bad_request');
  }
  const part = body?.part;
  if (!PARTS.includes(part)) return fail(400, 'Partie demandée inconnue.', 'bad_request');
  const brief = cleanBrief(body?.brief);
  if (!brief.businessName.trim() || !brief.description.trim()) return fail(400, 'Le questionnaire est incomplet.', 'bad_request');

  // Une génération complète commence toujours par les directions artistiques
  if (part === 'concepts' && !body?.retry && rateLimited(clientIp(req), cfg.generationsPerHour)) {
    return fail(429, 'Trop de générations en peu de temps. Réessayez dans une heure.', 'too_many');
  }

  // Dossier client : les pistes de l'agent d'inspiration (si elles sont prêtes) enrichissent les consignes
  let inspiration = '';
  let reperes = '';
  let tramesConseillees = [];
  const rec = validId(body?.dossier) ? await getClient(body.dossier).catch(() => null) : null;
  // Sans pistes propres à ce client (agent pas encore passé, ou essai sans dossier) : celles de son
  // métier, tirées des sites déjà collectés dans la bibliothèque (sans IA, sans frais)
  let pistes = rec?.inspiration?.pistes || null;
  if (!pistes && brief.sector && brief.sector !== 'autre') {
    const idx = await getInspirationIndex().catch(() => null);
    pistes = pistesDuMetier(Object.values(idx?.sites || {}).filter((e) => (e.metiers || []).includes(brief.sector)), reperesDe);
  }
  if (pistes) {
    inspiration = pistesTexte(pistes);
    tramesConseillees = tramesDesPistes(pistes);
    // Mesures de mise en forme des sites du métier (les plus visités comptent davantage)
    reperes = reperesTexte(pistes);
  }
  // Nouvelle génération pour le même client : les directions et accroches déjà proposées (prompts.js)
  const precedents = part === 'concepts' ? body?.precedents : [];
  // Un site de la bibliothèque d'inspiration par modèle (reference.js) ; ceux de la fois d'avant en dernier
  const references =
    part === 'concepts'
      ? await referencesPourGeneration(brief, {
          dossier: rec,
          eviter: (Array.isArray(precedents) ? precedents : []).map((m) => String(m?.reference || '').slice(0, 80)).filter(Boolean).slice(0, 12),
        }).catch((e) => {
          console.warn('[generate] sites de référence', String(e?.message || '').slice(0, 200));
          return [];
        })
      : [];
  // L'IA lit les sites avant d'écrire : chaque proposition d'après le sien (prompts.js)
  const prompt = buildPrompt(part, brief, { inspiration, reperes, precedents, sites: references });
  const schema = schemaFor(part, brief, { sites: references.length });
  const client = new Anthropic({
    apiKey: cfg.apiKey,
    maxRetries: 3,
    timeout: 280_000,
    ...(cfg.workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': cfg.workspaceId } } : {}),
  });

  try {
    // Jusqu'à 2 essais : le second précise ce qui manquait au premier
    let data = null;
    let problems = [];
    for (let attempt = 0; attempt < 2; attempt++) {
      const extra = problems.length
        ? `\n\nAttention : ta réponse précédente n'était pas complète (${problems.join(' ; ')}). Fournis une réponse complète qui respecte toutes les consignes.`
        : '';
      try {
        data = await ask(client, cfg, prompt, schema, extra);
      } catch (e) {
        if (e instanceof StepError && (e.code === 'truncated' || e.code === 'invalid_json') && attempt === 0) {
          problems = [e.code === 'truncated' ? 'elle était trop longue et a été coupée, sois plus concis' : "elle n'était pas un JSON valide"];
          continue;
        }
        throw e;
      }
      problems = validatePart(part, data, brief);
      // Agencements des meilleurs sites de la bibliothèque : donnés aux premiers modèles (trames.js)
      // Sites de référence : un par modèle (content.js conceptsToModels)
      if (!problems.length) return Response.json({ data: part === 'concepts' ? { ...data, ...(tramesConseillees.length ? { tramesConseillees } : {}), ...(references.length ? { references: references.map(({ notes, ...r }) => r) } : {}) } : data });
      console.warn('[generate]', part, 'réponse incomplète :', problems.join(' ; '));
    }
    return fail(422, `La réponse de l’IA était incomplète (${problems.join(' ; ')}).`, 'incomplete');
  } catch (e) {
    const status = e?.status;
    const message = String(e?.message || '');
    // Trace complète dans les journaux Vercel (onglet Logs)
    console.error('[generate]', part, status || e?.code || '-', message.slice(0, 400));
    if (e instanceof StepError) return fail(502, e.message, e.code);
    if (/workspace/i.test(message)) return fail(502, 'La clé Claude n’est rattachée à aucun workspace. Recréez-la en choisissant un workspace, ou ajoutez ANTHROPIC_WORKSPACE_ID dans Vercel.', 'workspace');
    if (status === 401 || status === 403) return fail(502, 'La clé API a été refusée par Anthropic. Vérifiez ANTHROPIC_API_KEY.', 'auth');
    if (status === 400 && /credit|balance|billing/i.test(message)) return fail(402, 'Le crédit API du mois est épuisé. Il revient au prochain renouvellement, ou rechargez sur platform.claude.com (Billing).', 'credit');
    if (status === 404) return fail(502, `Le modèle « ${cfg.model} » est introuvable. Vérifiez la variable CLAUDE_MODEL.`, 'model');
    if (status === 429) return fail(429, 'Limite de débit de l’API atteinte.', 'rate_limited');
    if (status === 529 || status === 503 || status === 500) return fail(503, 'Le service IA est momentanément surchargé.', 'overloaded');
    if (/timed? ?out|timeout/i.test(message)) return fail(504, 'L’IA a mis trop de temps à répondre.', 'timeout');
    if (status === 400) return fail(502, `Requête refusée par l’API : ${message.slice(0, 160)}`, 'api_400');
    return fail(500, 'La génération a échoué.', 'failed');
  }
}
