// Orchestration de la génération, en 3 étapes successives :
//   1. choix des 10 directions artistiques
//   2. rédaction des textes principaux
//   3. préparation des pages secondaires
// Chaque réponse est contrôlée ; une réponse incomplète ou en échec est redemandée.
// Avec l'IA branchée, aucun texte générique ne remplace jamais une réponse manquante.
import { PARTS, briefText } from '../engine/prompts.js';
import { validatePart } from '../engine/validate.js';
import { formulesTypeIA } from '../engine/lookia.js';
import { demoContent, demoConcepts, normalizeConcepts, normalizeContent, conceptsToModels } from '../engine/content.js';
import { nettoyerSurMesure } from '../engine/surmesure.js';

export class GenerationError extends Error {
  constructor(message, code, part) {
    super(message);
    this.code = code;
    this.part = part;
  }
}

export const PART_LABELS = {
  concepts: 'Choix des 10 directions artistiques',
  core: 'Rédaction des textes principaux',
  pages: 'Préparation des pages secondaires',
  surMesure: 'Création des modèles sur mesure (effets, couleurs)',
};

// Erreurs qu'une nouvelle tentative ne corrigera pas
const NO_RETRY = new Set(['auth', 'credit', 'workspace', 'model', 'no_key', 'bad_request', 'cancelled', 'not_granted', 'sampling_disabled', 'refused', 'prompt_too_large', 'capability_disabled', 'capability_removed', 'session_expired', 'not_declared', 'too_many', 'api_400']);
const RETRY_DELAYS = [4000, 12000, 30000];

function wait(ms, signal) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal?.addEventListener?.('abort', () => {
      clearTimeout(t);
      reject(new GenerationError('Génération annulée.', 'cancelled'));
    });
  });
}

// Formules toutes faites ajoutées par l'IA (celles déjà écrites par le client dans son brief ne comptent pas)
export function formulesEnTrop(out, brief, seuil = 3) {
  const dejaLa = new Set(formulesTypeIA(briefText(brief || {})));
  return formulesTypeIA(JSON.stringify(out || {})).filter((f) => !dejaLa.has(f)).length >= seuil;
}

// Relance automatique : limite de débit, surcharge, délai dépassé, réponse incomplète
async function withRetry(fn, { signal, onRetry } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn(attempt);
    } catch (e) {
      if (signal?.aborted || NO_RETRY.has(e?.code) || attempt >= RETRY_DELAYS.length) throw e;
      onRetry?.(attempt + 1, e);
      await wait(RETRY_DELAYS[attempt], signal);
    }
  }
}

async function runStep(part, brief, runner, { signal, onPart, precedents = [] }) {
  onPart?.(part, 'running');
  try {
    const data = await withRetry(
      async (attempt) => {
        const out = await runner(part, brief, signal, { retry: attempt > 0, ...(part === 'concepts' && precedents.length ? { precedents } : {}) });
        const problems = validatePart(part, out, brief);
        if (problems.length) throw new GenerationError(`La réponse de l’IA était incomplète (${problems.join(' ; ')}).`, 'incomplete', part);
        // Textes « plaquette » (formules toutes faites) : une seule nouvelle demande, jamais un blocage
        if (attempt === 0 && formulesEnTrop(out, brief)) throw new GenerationError('Les textes de l’IA contenaient trop de formules toutes faites : nouvelle rédaction.', 'cliches', part);
        return out;
      },
      { signal, onRetry: () => onPart?.(part, 'retrying') }
    );
    onPart?.(part, 'done');
    return data;
  } catch (e) {
    onPart?.(part, signal?.aborted ? 'pending' : 'failed');
    if (e instanceof GenerationError) {
      e.part = part;
      throw e;
    }
    throw new GenerationError(e?.message || 'L’IA n’a pas répondu.', e?.code || 'failed', part);
  }
}

// `done` : résultats déjà obtenus (pour reprendre à l'étape qui a échoué)
// `precedents` : les modèles de la génération d'avant (une nouvelle génération ne les redonne pas)
// `surMesure` : combien de modèles l'IA dessine entièrement (surmesure.js), en parallèle des pages
// secondaires ; un échec ne bloque jamais la génération (le modèle garde sa page habituelle)
export async function generateSite(brief, runner, { onPart, signal, done = {}, precedents = [], surMesure = 0 } = {}) {
  // Chaque génération tire sa propre répartition des mises en page, hauts de page, titres et fins de page
  const tirage = 1 + Math.floor(Math.random() * 1e6);
  if (!runner) {
    for (const p of PARTS) onPart?.(p, 'done');
    return { content: demoContent(brief), models: conceptsToModels(demoConcepts(brief), brief, { tirage, precedents }), source: 'demo', warnings: [] };
  }
  // Nouvelle génération : l'IA voit les directions et accroches de la fois d'avant pour en proposer d'autres
  const dejaVus = (Array.isArray(precedents) ? precedents : [])
    .filter((m) => m && !m.variantOf && m.archetype)
    .map((m) => ({ archetype: m.archetype, headline: m.headline || '', ...(m.reference?.id ? { reference: m.reference.id } : {}) }));
  const results = { ...done };
  for (const p of PARTS) if (results[p]) onPart?.(p, 'done');
  // Pages sur mesure : lancées dès que les textes principaux sont prêts
  let enCours = null;
  const lancerSurMesure = () => {
    if (enCours || !(surMesure > 0) || typeof runner.surMesure !== 'function' || !results.core || signal?.aborted) return;
    onPart?.('surMesure', 'running');
    const content = normalizeContent(results.core, results.pages || {}, brief);
    const eviter = (Array.isArray(precedents) ? precedents : []).map((m) => m?.surMesure?.site?.id).filter(Boolean);
    enCours = Promise.all(
      Array.from({ length: surMesure }, (_, rang) =>
        runner.surMesure({ brief, content, rang, tirage, eviter }, signal).then(
          (d) => nettoyerSurMesure(d),
          (e) => {
            console.warn('[sur-mesure]', rang, e?.message);
            return null;
          }
        )
      )
    );
  };
  for (const part of PARTS) {
    lancerSurMesure();
    if (results[part]) continue;
    if (signal?.aborted) throw new GenerationError('Génération annulée.', 'cancelled', part);
    try {
      results[part] = await runStep(part, brief, runner, { signal, onPart, precedents: dejaVus });
    } catch (e) {
      e.partial = results;
      throw e;
    }
  }
  lancerSurMesure();
  const faits = enCours ? await enCours : [];
  if (signal?.aborted) throw new GenerationError('Génération annulée.', 'cancelled', 'surMesure');
  const reussis = faits.filter(Boolean).length;
  if (enCours) onPart?.('surMesure', reussis ? 'done' : 'failed');
  const warnings = [];
  if (enCours && reussis < surMesure) warnings.push(`${surMesure - reussis} modèle${surMesure - reussis > 1 ? 's' : ''} sur mesure n’${surMesure - reussis > 1 ? 'ont' : 'a'} pas abouti : ${surMesure - reussis > 1 ? 'ils gardent' : 'il garde'} la page habituelle.`);
  let models = conceptsToModels(normalizeConcepts(results.concepts, brief), brief, { trames: results.concepts?.tramesConseillees, tirage, precedents, references: results.concepts?.references });
  // Les premiers modèles reçoivent leur page sur mesure (polices et couleurs de l'IA sur tout le site)
  models = models.map((m, i) => (faits[i] ? { ...m, surMesure: faits[i], why: faits[i].pourquoi || m.why } : m));
  return {
    content: normalizeContent(results.core, results.pages, brief),
    models,
    source: 'ai',
    warnings,
  };
}

// Appel au serveur Next.js (clé API gardée côté serveur). `dossier` : les pistes de l'agent
// d'inspiration de ce dossier sont ajoutées aux consignes par le serveur.
export function apiRunner(base = '', { dossier = '' } = {}) {
  const run = async (part, brief, signal, { retry = false, precedents = [] } = {}) => {
    let res;
    try {
      res = await fetch(`${base}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ part, brief, retry, ...(dossier ? { dossier } : {}), ...(precedents.length ? { precedents } : {}) }),
        signal,
      });
    } catch (e) {
      if (signal?.aborted) throw new GenerationError('Génération annulée.', 'cancelled', part);
      throw new GenerationError('Connexion au serveur impossible. Vérifiez votre réseau.', 'network', part);
    }
    let json = null;
    try {
      json = await res.json();
    } catch {}
    if (!res.ok || !json || json.error) {
      const timeout = res.status === 504 || res.status === 408;
      throw new GenerationError(
        json?.error || (timeout ? 'Le serveur a mis trop de temps à répondre.' : `Le serveur a répondu ${res.status}.`),
        json?.code || (timeout ? 'timeout' : 'server'),
        part
      );
    }
    return json.data;
  };
  // Une page d'accueil sur mesure (route /api/generate/sur-mesure)
  run.surMesure = async (payload, signal) => {
    const res = await fetch(`${base}/api/generate/sur-mesure`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...payload, ...(dossier ? { dossier } : {}) }),
      signal,
    });
    const json = await res.json().catch(() => null);
    if (!res.ok || !json?.data) throw new GenerationError(json?.error || `Le serveur a répondu ${res.status}.`, json?.code || 'server', 'surMesure');
    return json.data;
  };
  return run;
}

export function apiImages(base = '') {
  return async (keywords) => {
    const res = await fetch(`${base}/api/images?q=${encodeURIComponent(keywords.slice(0, 3).join(' '))}`);
    if (!res.ok) return [];
    const json = await res.json().catch(() => null);
    return Array.isArray(json?.images) ? json.images : [];
  };
}
