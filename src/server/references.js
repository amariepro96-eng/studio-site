// Sites de référence d'une génération (un par modèle) : pris dans la bibliothèque d'inspiration.
// D'abord les sites analysés pour ce dossier, puis ceux du même métier, puis les plus remarquables
// des autres métiers. Fichier léger : la route de génération ne charge pas le navigateur de l'agent.
import { getInspirationIndex, getFicheSite } from './store.js';
import { adnDeFiche, choisirReferences } from '../engine/reference.js';

const FRAICHEUR_JOURS = 365;
const MAX_FICHES_LUES = 24;
const frais = (iso) => !iso || Date.now() - Date.parse(iso) < FRAICHEUR_JOURS * 86400_000;

/**
 * brief : le questionnaire ; dossier : le dossier client (ou null) ; eviter : identifiants des
 * sites de la génération d'avant (ils passent en dernier).
 * Retourne au plus `combien` ADN (reference.js), ou [] si la bibliothèque est vide.
 */
export async function referencesPourGeneration(brief = {}, { dossier = null, eviter = [], combien = 10 } = {}) {
  const idx = await getInspirationIndex().catch(() => null);
  const sites = idx?.sites || {};
  const metier = brief.sector && brief.sector !== 'autre' ? brief.sector : '';
  const insp = dossier?.inspiration || {};
  // Le site actuel du client ne sert pas de modèle : on le refait
  const actuels = new Set((insp.candidats || []).filter((c) => c?.source === 'actuel').map((c) => c.siteId));
  const duDossier = new Set((insp.sites || []).filter((id) => !actuels.has(id)));
  const dossierId = dossier?.id || '';
  const candidats = [];
  for (const e of Object.values(sites)) {
    if (!e?.id || e.source === 'actuel' || actuels.has(e.id) || !frais(e.visiteLe)) continue;
    const priorite = duDossier.has(e.id) ? 0 : metier && (e.metiers || []).includes(metier) ? 1 : 2;
    // Autres métiers : seulement les sites remarquables
    if (priorite === 2 && Math.max(e.note || 0, e.originalite || 0) < 4) continue;
    candidats.push({ e, priorite, usage: (e.utilisePar || []).filter((x) => x !== dossierId).length });
  }
  // Sites du dossier absents de l'index (rare) : lus quand même
  for (const id of duDossier) if (!sites[id]) candidats.push({ e: { id }, priorite: 0, usage: 0 });
  if (!candidats.length) return [];
  const avant = new Set(eviter || []);
  const pre = (c) => (c.e.note || 3) + (c.e.originalite || 3) - c.priorite * 1.2 - 0.3 * Math.min(5, c.usage) - (avant.has(c.e.id) ? 8 : 0);
  const lus = candidats.sort((a, b) => pre(b) - pre(a)).slice(0, MAX_FICHES_LUES);
  const fiches = await Promise.all(lus.map((c) => getFicheSite(c.e.id).catch(() => null)));
  const prets = [];
  fiches.forEach((f, i) => {
    const adn = f ? adnDeFiche(f) : null;
    if (!adn) return;
    const c = lus[i];
    prets.push({ adn, note: f.analyse?.note || c.e.note, originalite: f.analyse?.originalite || c.e.originalite, priorite: c.priorite, usage: c.usage });
  });
  return choisirReferences(prets, combien, { eviter });
}
