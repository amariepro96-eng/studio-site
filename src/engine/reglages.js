// Réglages fins d'un modèle, choisis par l'IA pour chaque direction artistique : taille du grand
// titre, taille et interligne du texte, espace entre les sections, forme des boutons, fond clair
// ou sombre. Toujours dans des bornes sûres : le style garde son caractère, le contrôle « look IA »
// (scripts/audit-look-ia.mjs) reste au vert aux deux extrêmes.
import { ARCHETYPES } from './archetypes.js';
import { luminance } from './color.js';
import { lignesReperes } from './mesures.js';

export const BORNES = {
  titre: { min: 0.85, max: 1.15 }, // facteur sur la taille du grand titre de la direction
  texte: { min: 16, max: 19 }, // px
  interligne: { min: 1.45, max: 1.8 },
  espace: { min: 0.8, max: 1.25 }, // facteur sur l'espace entre les sections
};
export const FORMES_BOUTONS = ['style', 'pilule', 'arrondi', 'carre'];
export const FONDS = ['style', 'clair', 'sombre'];
const RAYONS = { pilule: '999px', arrondi: '10px', carre: '0px' };

const borne = (v, { min, max }, pas) => {
  const x = Number(v);
  if (!Number.isFinite(x) || x <= 0) return null;
  const k = 1 / pas;
  return Math.round(Math.max(min, Math.min(max, x)) * k) / k;
};

// Réglages propres (ou null si rien ne change par rapport à la direction)
// bornes : celles de l'IA (par défaut), ou plus larges pour l'apparence réglée par l'agence (apparence.js)
export function nettoyerReglages(r, bornes = BORNES) {
  if (!r || typeof r !== 'object' || Array.isArray(r)) return null;
  const out = {};
  const titre = borne(r.titre, bornes.titre, 0.01);
  if (titre !== null && titre !== 1) out.titre = titre;
  const texte = borne(r.texte, bornes.texte, 0.5);
  if (texte !== null) out.texte = texte;
  const interligne = borne(r.interligne, bornes.interligne, 0.01);
  if (interligne !== null) out.interligne = interligne;
  const espace = borne(r.espace, bornes.espace, 0.01);
  if (espace !== null && espace !== 1) out.espace = espace;
  if (FORMES_BOUTONS.includes(r.boutons) && r.boutons !== 'style') out.boutons = r.boutons;
  if (FONDS.includes(r.fond) && r.fond !== 'style') out.fond = r.fond;
  return Object.keys(out).length ? out : null;
}

// Direction (déjà déclinée) avec les réglages appliqués à ses mesures
export function appliquerReglages(arch, reglages, bornes = BORNES) {
  const r = nettoyerReglages(reglages, bornes);
  if (!r) return arch;
  const k = { ...arch.tokens };
  if (r.titre) {
    // Agrandi seulement quand l'écran a de la hauteur : sur un portable, le haut de page reste entier
    k.h1 = r.titre > 1 ? `min(calc(${k.h1} * ${r.titre}), max(${k.h1}, 8.5svh))` : `calc(${k.h1} * ${r.titre})`;
    k.h1Big = r.titre > 1 ? `min(calc(${k.h1Big} * ${r.titre}), max(${k.h1Big}, 10.5svh))` : `calc(${k.h1Big} * ${r.titre})`;
  }
  if (r.texte) k.bodySize = `${r.texte}px`;
  if (r.interligne) k.bodyLh = r.interligne;
  if (r.espace) k.sectionPad = `calc(${k.sectionPad} * ${r.espace})`;
  if (r.boutons) k.btnRadius = RAYONS[r.boutons];
  return { ...arch, tokens: k };
}

// Palette de la direction qui correspond au fond voulu (null : garder celle du modèle)
export function paletteDuFond(arch, reglages) {
  const r = nettoyerReglages(reglages);
  if (!r?.fond) return null;
  const i = (arch.palettes || []).findIndex((p) => (luminance(p.bg) < 0.2) === (r.fond === 'sombre'));
  return i >= 0 ? i : null;
}

// ---------- Pour l'IA : valeurs de départ de chaque direction ----------
const remPx = (v) => {
  const m = String(v).match(/(-?[\d.]+)(rem|px)/);
  return m ? Math.round(parseFloat(m[1]) * (m[2] === 'rem' ? 16 : 1)) : null;
};
// Taille réelle d'une valeur CSS (clamp, rem, px, vw) sur un écran de 1 366 px, comme les mesures des sites
const unite = (t, largeur) => {
  const m = String(t).trim().match(/^(-?[\d.]+)(rem|px|vw)$/);
  if (!m) return null;
  const x = parseFloat(m[1]);
  return m[2] === 'rem' ? x * 16 : m[2] === 'vw' ? (x * largeur) / 100 : x;
};
export function aLecran(v, largeur = 1366) {
  const s = String(v || '');
  const c = s.match(/clamp\(([^,]+),([^,]+),([^)]+)\)/);
  if (c) {
    const [a, b, d] = [unite(c[1], largeur), unite(c[2], largeur), unite(c[3], largeur)];
    if (a !== null && b !== null && d !== null) return Math.round(Math.max(a, Math.min(b, d)));
  }
  const u = unite(s, largeur);
  return u === null ? remPx(s) : Math.round(u);
};
const forme = (r) => (parseInt(r, 10) >= 100 ? 'en pilule' : parseInt(r, 10) <= 2 ? 'carrés' : 'arrondis');

export function departsDirections() {
  return ARCHETYPES.map((a) => {
    const k = a.tokens;
    const fonds = [...new Set(a.palettes.map((p) => (luminance(p.bg) < 0.2 ? 'sombre' : 'clair')))].join(' ou ');
    return `- ${a.id} : grand titre ${aLecran(k.h1)} px, texte ${remPx(k.bodySize)} px, espace avant chaque section environ ${2 * aLecran(k.sectionPad)} px, boutons ${forme(k.btnRadius)}, fond ${fonds}`;
  }).join('\n');
}

// Repères de mise en forme d'un client (pistes de l'agent d'inspiration), en texte pour l'IA
export function reperesTexte(pistes) {
  const lignes = lignesReperes(pistes?.reperes);
  const conseils = (pistes?.miseEnForme || []).map((x) => String(x || '').trim()).filter(Boolean).slice(0, 6);
  if (!lignes.length && !conseils.length) return '';
  return `<mesures>
${lignes.length ? `Mise en forme mesurée sur ${pistes.reperes.nb} sites de son métier (médianes, les sites les plus visités comptent davantage) :\n${lignes.map((l) => '- ' + l).join('\n')}` : ''}${conseils.length ? `\nConseils tirés de ces mesures :\n${conseils.map((l) => '- ' + l.slice(0, 220)).join('\n')}` : ''}
</mesures>`;
}

export function consigneReglages(reperes) {
  return `
Réglages : pour chaque direction, règle sa mise en forme pour CE client (champ "reglages") :
- titre : facteur sur la taille du grand titre, de ${BORNES.titre.min} à ${BORNES.titre.max} (1 = celle de la direction) ;
- texte : taille du texte courant en px, de ${BORNES.texte.min} à ${BORNES.texte.max} ;
- interligne : interligne du texte courant, de ${BORNES.interligne.min} à ${BORNES.interligne.max} ;
- espace : facteur sur l'espace avant chaque section, de ${BORNES.espace.min} à ${BORNES.espace.max} ;
- boutons : "style" (forme de la direction), "pilule", "arrondi" ou "carre" ;
- fond : "style", "clair" ou "sombre" (seulement si la direction propose ce fond).
Valeurs de départ des directions (sur un écran d'ordinateur de 1 366 px, comme les mesures) :
${departsDirections()}
${
  reperes
    ? 'Rapproche chaque direction des mesures des sites de son métier, sans lui faire perdre son caractère : une direction élégante garde ses boutons fins, une direction ludique ses boutons ronds. Les directions doivent rester différentes entre elles.'
    : "Sans mesures du métier, garde les valeurs de la direction (titre 1, espace 1, boutons et fond \"style\") et n'adapte que le texte au public (par exemple 18 ou 19 px et un interligne plus large pour un public âgé)."
} Le texte courant ne descend jamais sous 16 px.`;
}

// En mots simples, pour la fiche du modèle dans l'espace agence
// bornes : celles du modèle (plus larges quand il part d'un site de la bibliothèque, reference.js)
export function resumeReglages(reglages, bornes = BORNES) {
  const r = nettoyerReglages(reglages, bornes);
  if (!r) return '';
  const pct = (f) => `${f > 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)} %`;
  const L = [];
  if (r.titre) L.push(`grand titre ${pct(r.titre)}`);
  if (r.texte) L.push(`texte ${String(r.texte).replace('.', ',')} px`);
  if (r.interligne) L.push(`interligne ${String(r.interligne).replace('.', ',')}`);
  if (r.espace) L.push(`espaces ${pct(r.espace)}`);
  if (r.boutons) L.push(`boutons ${{ pilule: 'en pilule', arrondi: 'arrondis', carre: 'carrés' }[r.boutons]}`);
  if (r.fond) L.push(`fond ${r.fond}`);
  return L.join(', ');
}
