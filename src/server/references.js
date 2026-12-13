// Sites de référence d'une génération (un par modèle) : pris dans la bibliothèque d'inspiration.
// D'abord les sites analysés pour ce dossier, puis ceux du même métier, puis les plus remarquables
// des autres métiers. Fichier léger : la route de génération ne charge pas le navigateur de l'agent.
import { getInspirationIndex, getFicheSite } from './store.js';
import { adnDeFiche, choisirReferences, notesDeFiche } from '../engine/reference.js';
import { GEANTS } from '../engine/geants.js';
import { hashString } from '../engine/util.js';

const FRAICHEUR_JOURS = 365;
const MAX_FICHES_LUES = 24;
// Métiers proches : leurs sites passent après ceux du métier, mais avant ceux des autres métiers
// (une agence web s'inspire d'abord d'agences de conseil, pas d'une pâtisserie)
const VOISINS = {
  tech: ['conseil', 'photo'],
  conseil: ['tech', 'immobilier'],
  photo: ['tech', 'mode'],
  restaurant: ['boulangerie'],
  boulangerie: ['restaurant', 'commerce'],
  commerce: ['mode', 'boulangerie'],
  mode: ['commerce', 'beaute'],
  beaute: ['sante', 'mode'],
  sante: ['beaute', 'sport'],
  sport: ['sante'],
  artisan: ['immobilier'],
  immobilier: ['artisan', 'conseil'],
};
const frais = (iso) => !iso || Date.now() - Date.parse(iso) < FRAICHEUR_JOURS * 86400_000;

// Sites très connus (geants.js) : ils complètent la bibliothèque quand elle n'a pas dix sites pour
// ce client. Rangés comme des « sites remarquables d'un autre métier » : les sites du dossier et
// les bons sites du métier passent toujours devant. L'ordre change d'un client à l'autre.
const SERIF_MAISON = /serif|copernicus|reckless|tiempos|editorial|domaine|wireddisplay|waldenburg/i;
export function referencesGeants(graine = '') {
  return GEANTS.map((g) => {
    const [fond, texte, action, blocs] = g.couleurs;
    const decrit = (p) => (SERIF_MAISON.test(p) ? 'serif classique' : /mono/i.test(p) ? 'mono' : 'sans serif');
    const adn = adnDeFiche({
      id: g.id,
      nom: g.nom,
      domaine: g.nom,
      analyse: { typographies: { titres: decrit(g.polices[0]), texte: decrit(g.polices[1]) }, palette: blocs ? [{ hex: blocs, usage: 'fond des blocs' }] : [] },
      releve: {
        design: {
          vue: 1440,
          titre: { police: g.polices[0], taille: g.titre[0], graisse: g.titre[1], interligne: g.titre[2], approche: g.titre[3], capitales: g.capitales },
          texte: { police: g.polices[1], taille: g.texte[0], interligne: g.texte[1] },
          ecartSections: g.ecart,
          bouton: { forme: g.bouton },
          cartes: { rayon: g.coins },
          couleurs: { fond, texte, action },
        },
      },
    });
    return adn ? { adn, note: 4, originalite: 4, priorite: 2, usage: 0, ordre: hashString(graine + g.id) >>> 0 } : null;
  })
    .filter(Boolean)
    .sort((a, b) => a.ordre - b.ordre);
}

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
    const ms = e.metiers || [];
    const priorite = duDossier.has(e.id) ? 0 : metier && ms.includes(metier) ? 1 : ms.some((m) => (VOISINS[metier] || []).includes(m)) ? 1.5 : 2;
    // Métiers proches et autres métiers : seulement les sites remarquables
    if (priorite > 1 && Math.max(e.note || 0, e.originalite || 0) < 4) continue;
    candidats.push({ e, priorite, usage: (e.utilisePar || []).filter((x) => x !== dossierId).length });
  }
  // Sites du dossier absents de l'index (rare) : lus quand même
  for (const id of duDossier) if (!sites[id]) candidats.push({ e: { id }, priorite: 0, usage: 0 });
  const geants = referencesGeants(dossierId || String(brief.businessName || ''));
  if (!candidats.length) return choisirReferences(geants, combien, { eviter });
  const avant = new Set(eviter || []);
  // Même ordre que choisirReferences : dossier, puis métier, puis les autres ; ceux de la fois
  // d'avant passent en dernier dans leur groupe seulement
  const pre = (c) => (c.e.note || 3) + (c.e.originalite || 3) - c.priorite * 5 - 0.3 * Math.min(5, c.usage) - (avant.has(c.e.id) && c.priorite !== 0 ? 3 : 0);
  const lus = candidats.sort((a, b) => pre(b) - pre(a)).slice(0, MAX_FICHES_LUES);
  const fiches = await Promise.all(lus.map((c) => getFicheSite(c.e.id).catch(() => null)));
  const prets = [];
  fiches.forEach((f, i) => {
    const adn = f ? adnDeFiche(f) : null;
    if (!adn) return;
    // Pour l'IA qui écrit les propositions (prompts.js) ; jamais gardé dans le modèle
    adn.notes = notesDeFiche(f);
    const c = lus[i];
    prets.push({ adn, note: f.analyse?.note || c.e.note, originalite: f.analyse?.originalite || c.e.originalite, priorite: c.priorite, usage: c.usage });
  });
  return choisirReferences([...prets, ...geants], combien, { eviter });
}
