// Apparence du site (onglet « Apparence » de l'espace du site), comme les réglages de thème d'une
// boutique en ligne : couleurs, polices, boutons, coins, tailles et espaces.
// Rangée dans content.edition.apparence : un site sans apparence s'affiche exactement comme avant.
//
// Deux niveaux :
//   - le client choisit parmi les couleurs et polices de son style, et règle les tailles dans les
//     bornes sûres (reglages.js) : son site reste lisible et garde son caractère ;
//   - l'agence a les mains libres : polices et couleurs de tous les styles, couleurs sur mesure,
//     tailles dans des bornes larges.
// Code partagé navigateur / serveur.
import { ARCHETYPES, ARCHETYPE_MAP } from './archetypes.js';
import { FLAVORS } from './flavors.js';
import { BORNES } from './reglages.js';
import { isHex, contrast } from './color.js';

export const BORNES_AGENCE = {
  titre: { min: 0.6, max: 1.5 },
  texte: { min: 14, max: 22 },
  interligne: { min: 1.3, max: 2 },
  espace: { min: 0.5, max: 1.8 },
};
const PAS = { titre: 0.01, texte: 0.5, interligne: 0.01, espace: 0.01 };
export const TAILLES = {
  titre: { label: 'Taille des grands titres', unite: '%', defaut: 1 },
  texte: { label: 'Taille du texte', unite: 'px', defaut: null },
  interligne: { label: 'Espace entre les lignes', unite: '', defaut: null },
  espace: { label: 'Espace entre les sections', unite: '%', defaut: 1 },
};
export const BOUTONS = [
  { v: '', label: 'Comme le modèle' },
  { v: 'pilule', label: 'Pilule' },
  { v: 'arrondi', label: 'Arrondis' },
  { v: 'carre', label: 'Carrés' },
];
export const COINS = [
  { v: '', label: 'Comme le modèle' },
  { v: 'carre', label: 'Carrés' },
  { v: 'doux', label: 'Légèrement arrondis' },
  { v: 'rond', label: 'Très arrondis' },
];
const RAYONS_COINS = { carre: ['0px', '0px', '0px'], doux: ['8px', '14px', '10px'], rond: ['18px', '28px', '50%'] };
// Couleurs sur mesure, réservées à l'agence (la couleur principale est ouverte à tous)
export const COULEURS_LIBRES = [
  { k: 'fond', label: 'Fond', p: 'bg' },
  { k: 'surface', label: 'Fond des blocs', p: 'surface' },
  { k: 'encre', label: 'Texte', p: 'text' },
  { k: 'accent', label: 'Couleur d’accent', p: 'accent' },
];

// ---------- Catalogues : palettes et polices de chaque style et de ses versions ----------
const sources = () =>
  ARCHETYPES.flatMap((a) => [
    { id: a.id, style: a.id, nom: a.name, fonts: a.fonts, tokens: a.tokens, palettes: a.palettes },
    ...(FLAVORS[a.id] || []).map((f) => ({ id: `${a.id}~${f.id}`, style: a.id, nom: `${a.name}, ${f.label || f.name}`, fonts: f.fonts || a.fonts, tokens: { ...a.tokens, ...(f.tokens || {}) }, palettes: f.palettes || a.palettes })),
  ]);
let cache = null;
function catalogues() {
  if (cache) return cache;
  const palettes = [];
  const polices = [];
  const vues = new Set();
  for (const s of sources()) {
    s.palettes.forEach((p, i) => palettes.push({ id: `${s.id}:${i}`, style: s.style, nom: s.nom, p }));
    const d = s.fonts.display?.name || '';
    const b = s.fonts.body?.name || d;
    const cle = `${d}|${b}|${s.tokens.case}`;
    if (vues.has(cle)) continue;
    vues.add(cle);
    polices.push({
      id: s.id,
      style: s.style,
      nom: d === b ? d : `${d} et ${b}`,
      titre: d,
      corps: b,
      fonts: s.fonts,
      typo: { displayWeight: s.tokens.displayWeight, tracking: s.tokens.tracking, case: s.tokens.case, lh: s.tokens.lh },
    });
  }
  cache = { palettes, polices, palettesParId: new Map(palettes.map((x) => [x.id, x])), policesParId: new Map(polices.map((x) => [x.id, x])) };
  return cache;
}
export const palette = (id) => catalogues().palettesParId.get(id) || null;
export const police = (id) => catalogues().policesParId.get(id) || null;
// Ce que l'écran montre : le client voit celles de son style, l'agence toutes
export const palettesPour = (style, agence = false) => catalogues().palettes.filter((x) => agence || x.style === style);
export const policesPour = (style, agence = false) => catalogues().polices.filter((x) => agence || x.style === style);
export const nomStyle = (style) => ARCHETYPE_MAP[style]?.name || style;
// Style d'un modèle, comme le rendu le comprend (un modèle sans style prend le premier)
export const styleDuModele = (model) => (ARCHETYPE_MAP[model?.archetype] || ARCHETYPES[0]).id;

// ---------- Contrôle ----------
const ID_CAT = /^[a-z]{2,16}(~[a-z0-9-]{2,24})?(:\d{1,2})?$/;
const hex = (v) => {
  const s = String(v || '').trim();
  if (!isHex(s)) return '';
  const h = s.replace('#', '');
  return '#' + (h.length === 3 ? h.split('').map((c) => c + c).join('') : h).toUpperCase();
};
const borne = (v, { min, max }, pas) => {
  const x = Number(v);
  if (v === '' || v === null || v === undefined || !Number.isFinite(x) || x <= 0) return null;
  const k = 1 / pas;
  return Math.round(Math.max(min, Math.min(max, x)) * k) / k;
};

// Apparence propre (ou null si rien n'est réglé). Contrôle large (celui de l'agence) :
// ce que le client peut changer est restreint en plus par restreindreClient.
export function nettoyerApparence(brut) {
  if (!brut || typeof brut !== 'object' || Array.isArray(brut)) return null;
  const out = {};
  if (typeof brut.palette === 'string' && ID_CAT.test(brut.palette) && palette(brut.palette)) out.palette = brut.palette;
  if (typeof brut.polices === 'string' && ID_CAT.test(brut.polices) && police(brut.polices)) out.polices = brut.polices;
  const c = hex(brut.couleur);
  if (c) out.couleur = c;
  for (const { k } of COULEURS_LIBRES) {
    const v = hex(brut[k]);
    if (v) out[k] = v;
  }
  if (BOUTONS.some((b) => b.v && b.v === brut.boutons)) out.boutons = brut.boutons;
  if (COINS.some((b) => b.v && b.v === brut.coins)) out.coins = brut.coins;
  for (const k of Object.keys(TAILLES)) {
    const v = borne(brut[k], BORNES_AGENCE[k], PAS[k]);
    if (v !== null) out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

// Ce que le client a changé, ramené à ce qui lui est permis. Un réglage posé par l'agence
// et que le client n'a pas touché reste tel quel. couleurs : l'agence lui a ouvert les couleurs.
export const CLES_COULEURS = ['palette', 'couleur'];
export function restreindreClient(nouveau, actuel, style, { couleurs = false } = {}) {
  const n = nettoyerApparence(nouveau) || {};
  const a = nettoyerApparence(actuel) || {};
  const out = { ...n };
  const garder = (k) => {
    if (k in a) out[k] = a[k];
    else delete out[k];
  };
  if (!couleurs) for (const k of CLES_COULEURS) if (n[k] !== a[k]) garder(k);
  if (n.palette !== a.palette && n.palette && palette(n.palette)?.style !== style) garder('palette');
  if (n.polices !== a.polices && n.polices && police(n.polices)?.style !== style) garder('polices');
  for (const { k } of COULEURS_LIBRES) if (n[k] !== a[k]) garder(k);
  for (const k of Object.keys(TAILLES)) {
    if (n[k] === a[k] || n[k] === undefined) continue;
    const v = borne(n[k], BORNES[k], PAS[k]);
    if (v === null) garder(k);
    else out[k] = v;
  }
  return Object.keys(out).length ? out : null;
}

export const apparenceDuSite = (content) => nettoyerApparence(content?.edition?.apparence);

// ---------- Rendu ----------
// Réglages de reglages.js venus de l'apparence (ils passent avant ceux choisis par l'IA)
export function reglagesDe(ap) {
  if (!ap) return null;
  const r = {};
  for (const k of Object.keys(TAILLES)) if (ap[k] !== undefined) r[k] = ap[k];
  if (ap.boutons) r.boutons = ap.boutons;
  return Object.keys(r).length ? r : null;
}

// Direction habillée : polices (avec leur graisse et leur casse), palette choisie, couleurs sur mesure, coins
export function habiller(arch, ap) {
  if (!ap) return arch;
  let out = arch;
  const pol = ap.polices ? police(ap.polices) : null;
  if (pol) out = { ...out, fonts: pol.fonts, tokens: { ...out.tokens, ...pol.typo } };
  const pal = ap.palette ? palette(ap.palette) : null;
  let palettes = pal ? [pal.p] : out.palettes;
  const libres = COULEURS_LIBRES.filter((x) => ap[x.k]);
  if (libres.length) palettes = palettes.map((p) => ({ ...p, ...Object.fromEntries(libres.map((x) => [x.p, ap[x.k]])) }));
  if (palettes !== out.palettes) out = { ...out, palettes };
  if (ap.coins && RAYONS_COINS[ap.coins]) {
    const [radius, radiusLg, iconRadius] = RAYONS_COINS[ap.coins];
    out = { ...out, tokens: { ...out.tokens, radius, radiusLg, iconRadius } };
  }
  return out;
}

// Avertissements de lisibilité (affichés à l'agence quand elle pose ses propres couleurs)
export function alertesLisibilite(p) {
  const out = [];
  if (!p) return out;
  if (isHex(p.text) && isHex(p.bg) && contrast(p.text, p.bg) < 4.5) out.push('Le texte est difficile à lire sur le fond.');
  if (isHex(p.text) && isHex(p.surface) && contrast(p.text, p.surface) < 4.5) out.push('Le texte est difficile à lire sur le fond des blocs.');
  return out;
}

// ---------- En clair, pour l'historique ----------
export function resumeApparence(a, b) {
  const A = nettoyerApparence(a) || {};
  const B = nettoyerApparence(b) || {};
  const out = [];
  if (A.palette !== B.palette) out.push(B.palette ? `Apparence : couleurs « ${palette(B.palette)?.nom || 'autres'} »` : 'Apparence : couleurs du modèle');
  if (A.couleur !== B.couleur) out.push(B.couleur ? `Apparence : couleur principale ${B.couleur}` : 'Apparence : couleur principale d’origine');
  const libres = COULEURS_LIBRES.filter((x) => A[x.k] !== B[x.k]).map((x) => x.label.toLowerCase());
  if (libres.length) out.push(`Apparence : couleurs sur mesure (${libres.join(', ')})`);
  if (A.polices !== B.polices) out.push(B.polices ? `Apparence : polices ${police(B.polices)?.nom || ''}` : 'Apparence : polices du modèle');
  if (A.boutons !== B.boutons) out.push(`Apparence : boutons ${(BOUTONS.find((x) => x.v === (B.boutons || '')) || BOUTONS[0]).label.toLowerCase()}`);
  if (A.coins !== B.coins) out.push(`Apparence : coins ${(COINS.find((x) => x.v === (B.coins || '')) || COINS[0]).label.toLowerCase()}`);
  const tailles = Object.keys(TAILLES).filter((k) => A[k] !== B[k]).map((k) => TAILLES[k].label.toLowerCase());
  if (tailles.length) out.push(`Apparence : ${tailles.join(', ')}`);
  return out;
}
