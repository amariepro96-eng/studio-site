// Fabrique src/engine/geants.js : la mise en forme de sites très connus (Notion, Linear, Vercel,
// Airbnb, Apple…), lue dans les fiches DESIGN.md du dépôt public VoltAgent/awesome-design-md
// (licence MIT). On n'en garde que des mesures : polices, tailles, interlignes, espaces, forme
// des boutons, coins, couleurs de fond et de texte. Aucun texte, logo ni image.
//
//   node scripts/geants.mjs dossier/des/fiches     (un fichier <site>.md par site, plus le
//                                                   README.md du dépôt pour les noms)
//
// À relancer seulement pour rafraîchir la liste : le site n'a pas besoin d'Internet pour s'en servir.
import fs from 'node:fs/promises';
import path from 'node:path';

const dossier = process.argv[2];
if (!dossier) {
  console.error('Usage : node scripts/geants.mjs dossier/des/fiches');
  process.exit(1);
}

// Sites laissés de côté : pastiches du vieux web et pages presque sans mise en forme
const ECARTES = /^(planetscale|ollama|jenkins)$/;
// Noms des sites et rubrique « Retro Web » : lus dans le README du dépôt
const readme = await fs.readFile(path.join(dossier, 'README.md'), 'utf8').catch(() => '');
const NOMS = new Map([...readme.matchAll(/\[\*\*([^*]+)\*\*\]\(https:\/\/getdesign\.md\/([^/]+)\/design-md\)/g)].map((m) => [m[2], m[1]]));
const RETRO = new Set([...(readme.split(/^### Retro Web/m)[1] || '').split(/^### /m)[0].matchAll(/getdesign\.md\/([^/]+)\/design-md/g)].map((m) => m[1]));

// En-tête YAML des fiches : trois niveaux au plus (rubrique, élément, propriété)
function entete(md) {
  const m = md.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return null;
  const out = {};
  let rub = null;
  let el = null;
  const val = (v) => v.trim().replace(/^["']|["']$/g, '');
  for (const l of m[1].split(/\r?\n/)) {
    const k = l.match(/^( *)([\w.-]+):(.*)$/);
    if (!k) continue;
    const [, esp, cle, reste] = k;
    if (esp.length === 0) {
      rub = cle;
      out[rub] = reste.trim() ? val(reste) : {};
      el = null;
    } else if (esp.length === 2 && rub && typeof out[rub] === 'object') {
      if (reste.trim()) out[rub][cle] = val(reste);
      else out[rub][(el = cle)] = {};
    } else if (esp.length === 4 && rub && el && typeof out[rub][el] === 'object') {
      out[rub][el][cle] = val(reste);
    }
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
const px = (v) => {
  const m = String(v ?? '').match(/^(-?[\d.]+)(px|rem|em)?$/);
  return m ? parseFloat(m[1]) * (m[2] === 'rem' ? 16 : 1) : null;
};
const premier = (obj, cles) => {
  for (const c of cles) {
    const k = Object.keys(obj).find((x) => (c instanceof RegExp ? c.test(x) : x === c));
    if (k && HEX.test(obj[k])) return obj[k].toLowerCase();
  }
  return '';
};
// « {rounded.md} » → la valeur de la rubrique
const suivre = (y, v) => {
  const m = String(v ?? '').match(/^\{(\w+)\.([\w-]+)\}$/);
  return m ? y[m[1]]?.[m[2]] : v;
};

function fiche(slug, md) {
  const y = entete(md);
  if (!y || typeof y.colors !== 'object' || typeof y.typography !== 'object') return null;
  const c = y.colors;
  const fond = premier(c, ['canvas', 'background', 'bg', 'surface-canvas', 'page', /^canvas/, /^background/]);
  const texte = premier(c, ['ink', 'text', 'foreground', 'on-canvas', 'body', 'text-primary', /^ink/, /^text/]);
  if (!fond || !texte) return null;
  const types = Object.entries(y.typography)
    .map(([nom, t]) => ({ nom, police: String(t.fontFamily || '').split(',')[0].replace(/["']/g, '').trim(), taille: px(t.fontSize), graisse: Number(t.fontWeight) || null, interligne: px(t.lineHeight), approche: t.letterSpacing }))
    .filter((t) => t.taille && t.police);
  if (!types.length) return null;
  const titre = types.filter((t) => t.taille <= 128).sort((a, b) => b.taille - a.taille)[0];
  const courant = types.find((t) => /^(body-md|body|body-base|body-default|body-regular)$/.test(t.nom)) || types.filter((t) => t.taille >= 14 && t.taille <= 20 && (t.graisse || 400) <= 450).sort((a, b) => Math.abs(a.taille - 16) - Math.abs(b.taille - 16))[0];
  if (!titre || !courant || titre.taille < 32) return null;
  const rel = (t) => (t.interligne === null ? null : t.interligne > 4 ? Math.round((t.interligne / t.taille) * 100) / 100 : t.interligne);
  const ap = String(titre.approche ?? '').match(/^(-?[\d.]+)(px|em)?$/);
  const approche = ap ? Math.round((ap[2] === 'em' ? parseFloat(ap[1]) : parseFloat(ap[1]) / titre.taille) * 1000) / 1000 : null;
  const comp = y.components && typeof y.components === 'object' ? y.components : {};
  const rayon = (re) => {
    const k = Object.keys(comp).find((x) => re.test(x) && comp[x]?.rounded);
    return k ? px(String(suivre(y, comp[k].rounded)).split(' ')[0]) : null;
  };
  const rb = rayon(/^button-primary$/) ?? rayon(/^button/);
  const section = px(y.spacing?.section) ?? px(y.spacing?.['section-md']) ?? px(y.spacing?.['section-lg']);
  return {
    id: 'geant:' + slug,
    nom: NOMS.get(slug) || slug,
    polices: [titre.police, courant.police],
    capitales: /uppercase/i.test(String(y.typography[titre.nom]?.textTransform || '')),
    titre: [titre.taille, titre.graisse, rel(titre), approche],
    texte: [courant.taille, rel(courant)],
    ecart: section ? Math.min(300, section * 2) : null,
    bouton: rb === null ? '' : rb >= 100 ? 'pilule' : rb <= 2 ? 'carre' : 'arrondi',
    coins: rayon(/^card/),
    couleurs: [fond, texte, premier(c, ['primary', 'accent', 'brand', /^primary/]), premier(c, ['surface', 'surface-1', 'surface-soft', /^surface/])],
  };
}

const fichiers = (await fs.readdir(dossier)).filter((f) => f.endsWith('.md') && f !== 'README.md').sort();
const sites = [];
const ecartes = [];
for (const f of fichiers) {
  const slug = f.replace(/\.md$/, '');
  const s = ECARTES.test(slug) || RETRO.has(slug) ? null : fiche(slug, await fs.readFile(path.join(dossier, f), 'utf8'));
  if (s) sites.push(s);
  else ecartes.push(slug);
}
const js = `// Fichier fabriqué par scripts/geants.mjs : ne pas le modifier à la main.
// Mise en forme de ${sites.length} sites très connus, d'après les fiches DESIGN.md du dépôt public
// VoltAgent/awesome-design-md (licence MIT, © 2026 VoltAgent). Seulement des mesures.
// polices [titre, texte] · titre [taille px, graisse, interligne, approche em] · texte [taille px, interligne]
// couleurs [fond, texte, action, blocs]
export const GEANTS = [
${sites.map((s) => '  ' + JSON.stringify(s)).join(',\n')},
];
`;
await fs.writeFile(new URL('../src/engine/geants.js', import.meta.url), js);
console.log(`${sites.length} sites gardés, ${ecartes.length} laissés de côté : ${ecartes.join(', ')}`);
