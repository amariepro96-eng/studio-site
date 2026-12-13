// Une page d'accueil sur mesure (3 par génération, appelées en parallèle par le dossier client).
// Un échec ici ne bloque jamais la génération : le modèle garde sa page habituelle.
import Anthropic from '@anthropic-ai/sdk';
import { isAgency } from '../../../../src/server/http.js';
import { config, cleanBrief } from '../../../../src/server/config.js';
import { getClient, validId } from '../../../../src/server/store.js';
import { siteDuModele, messageSurMesure, schemaSurMesure, finaliserSurMesure, SYSTEM_SUR_MESURE } from '../../../../src/server/surmesure.js';
import { NB_SUR_MESURE } from '../../../../src/engine/surmesure.js';
import { parseJsonLoose } from '../../../../src/engine/util.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

function fail(status, error, code) {
  return Response.json({ error, code }, { status });
}
const textOf = (msg) =>
  (msg.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');

async function appel(client, model, { system, content, schema, effort }) {
  const params = {
    model,
    max_tokens: 32000,
    system,
    messages: [{ role: 'user', content }],
    output_config: { format: { type: 'json_schema', schema }, ...(effort ? { effort } : {}) },
  };
  const msg = await client.messages.stream(params).finalMessage();
  if (msg.stop_reason === 'refusal') throw Object.assign(new Error('Claude a refusé cette demande.'), { code: 'refused' });
  if (msg.stop_reason === 'max_tokens') throw Object.assign(new Error('La page dessinée par l’IA a été coupée.'), { code: 'truncated' });
  return parseJsonLoose(textOf(msg));
}

export async function POST(req) {
  if (!(await isAgency(req))) return fail(401, 'Session agence expirée : reconnectez-vous.', 'unauthorized');
  const cfg = config();
  if (!cfg.apiKey) return fail(503, 'La clé API n’est pas configurée sur le serveur.', 'no_key');
  let body;
  try {
    body = await req.json();
  } catch {
    return fail(400, 'Requête illisible.', 'bad_request');
  }
  const brief = cleanBrief(body?.brief);
  if (!brief.businessName.trim()) return fail(400, 'Le questionnaire est incomplet.', 'bad_request');
  const rang = Math.max(0, Math.min(NB_SUR_MESURE - 1, parseInt(body?.rang, 10) || 0));
  const tirage = Math.abs(parseInt(body?.tirage, 10) || 0) % 1e7;
  const eviter = (Array.isArray(body?.eviter) ? body.eviter : []).map((x) => String(x || '').slice(0, 80)).filter(Boolean).slice(0, 12);
  const content = body?.content && typeof body.content === 'object' ? body.content : {};
  const rec = validId(body?.dossier) ? await getClient(body.dossier).catch(() => null) : null;

  const site = await siteDuModele(brief, { rang, dossier: rec, eviter, tirage }).catch((e) => {
    console.warn('[sur-mesure] site', String(e?.message || '').slice(0, 200));
    return null;
  });
  const client = new Anthropic({
    apiKey: cfg.apiKey,
    maxRetries: 1,
    timeout: 285_000,
    ...(cfg.workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': cfg.workspaceId } } : {}),
  });
  try {
    const demande = { system: SYSTEM_SUR_MESURE, content: await messageSurMesure(brief, content, { rang, site }), schema: schemaSurMesure(), effort: cfg.effort };
    let out;
    const fable = cfg.generationModel || cfg.model;
    try {
      out = await appel(client, fable, demande);
    } catch (e) {
      // Fable indisponible pour ce compte ou refus : le modèle habituel prend le relais
      const indispo = e?.status === 404 || e?.status === 403 || (e?.status === 400 && /model|retention|not available|not supported/i.test(String(e?.message)));
      if (fable === cfg.model || (!indispo && e?.code !== 'refused')) throw e;
      console.warn('[sur-mesure]', fable, 'indisponible ou refus, relais par', cfg.model);
      out = await appel(client, cfg.model, demande);
    }
    const sm = finaliserSurMesure(out, site);
    if (!sm) return fail(422, 'La page dessinée par l’IA était incomplète.', 'incomplete');
    return Response.json({ data: sm });
  } catch (e) {
    const status = e?.status;
    const message = String(e?.message || '');
    console.error('[sur-mesure]', rang, status || e?.code || '-', message.slice(0, 300));
    if (e?.code === 'refused' || e?.code === 'truncated') return fail(502, message, e.code);
    if (status === 401 || status === 403) return fail(502, 'La clé API a été refusée par Anthropic.', 'auth');
    if (status === 400 && /credit|balance|billing/i.test(message)) return fail(402, 'Le crédit API du mois est épuisé.', 'credit');
    if (status === 429) return fail(429, 'Limite de débit de l’API atteinte.', 'rate_limited');
    if (status === 529 || status === 503 || status === 500) return fail(503, 'Le service IA est momentanément surchargé.', 'overloaded');
    if (/timed? ?out|timeout/i.test(message)) return fail(504, 'L’IA a mis trop de temps à dessiner la page.', 'timeout');
    return fail(500, 'La page sur mesure n’a pas pu être créée.', 'failed');
  }
}
