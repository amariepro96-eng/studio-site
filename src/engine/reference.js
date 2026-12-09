// Un site de la bibliothèque d'inspiration par modèle.
// Chaque modèle d'une génération part d'un vrai site collecté par l'agent Inspiration, différent
// d'un modèle à l'autre : il en reprend les polices (ou la plus proche de notre catalogue), la
// taille et l'allure des titres, la taille du texte et l'interligne, l'espace entre les sections,
// la forme des boutons et des coins, les couleurs de fond et de texte, et l'agencement de l'accueil.
// La couleur principale du client reste sur les boutons et les liens (render.js computeTheme).
// Le nom du site de référence n'apparaît que dans l'espace agence, jamais sur le site.
// Code partagé navigateur / serveur.
import { ARCHETYPES, ARCHETYPE_MAP } from './archetypes.js';
import { FLAVORS } from './flavors.js';
import { isHex, luminance, contrast, mix } from './color.js';
import { aLecran } from './reglages.js';
import { hashString } from './util.js';

export const BORNES_REFERENCE = {
  titre: { min: 0.7, max: 1.35 },
  texte: { min: 16, max: 20 },
  interligne: { min: 1.4, max: 1.85 },
  espace: { min: 0.7, max: 1.4 },
};

const S = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : null);
const entre = (x, a, b) => Math.max(a, Math.min(b, x));
const hex = (h) => {
  const s = String(h || '').trim().toLowerCase();
  return isHex(s) ? (s.startsWith('#') ? s : '#' + s) : '';
};

// ---------- Polices : celles de nos styles (adresses Google Fonts déjà vérifiées) ----------
// Famille → graisses disponibles (réunion des graisses de toutes nos déclinaisons)
let catalogue = null;
function polices() {
  if (catalogue) return catalogue;
  const m = new Map();
  const ajouter = (f) => {
    if (!f?.name || !f.spec) return;
    const g = (String(f.spec).split(':wght@')[1] || '400').split(';').map(Number).filter(Boolean);
    const e = m.get(f.name) || new Set();
    g.forEach((x) => e.add(x));
    m.set(f.name, e);
  };
  for (const a of ARCHETYPES) {
    ajouter(a.fonts.display);
    ajouter(a.fonts.body);
    for (const fl of FLAVORS[a.id] || []) {
      ajouter(fl.fonts?.display);
      ajouter(fl.fonts?.body);
    }
  }
  catalogue = m;
  return m;
}
export const policeDisponible = (nom) => polices().has(nom);
export function specPolice(nom) {
  const g = [...(polices().get(nom) || [])].sort((a, b) => a - b);
  return g.length ? { name: nom, spec: `${nom.replace(/ /g, '+')}:wght@${g.join(';')}` } : null;
}
const grassesDe = (nom) => [...(polices().get(nom) || [])].sort((a, b) => a - b);

// Familles de notre catalogue, rangées par genre
const GENRES = {
  didone: ['Bodoni Moda', 'Playfair Display', 'Prata', 'Gilda Display', 'DM Serif Display', 'Abril Fatface', 'Italiana'],
  classique: ['EB Garamond', 'Cormorant Garamond', 'Libre Caslon Display', 'Libre Baskerville', 'Source Serif 4', 'Lora', 'Alegreya', 'Instrument Serif', 'Libre Caslon Text'],
  doux: ['Fraunces', 'Young Serif'],
  lapidaire: ['Cinzel', 'Marcellus'],
  slab: ['Zilla Slab', 'Alfa Slab One'],
  geometrique: ['Jost', 'Outfit', 'Sora', 'Montserrat', 'Poppins', 'Lexend', 'Red Hat Display', 'Albert Sans', 'Kanit'],
  grotesque: ['Inter', 'Inter Tight', 'Hanken Grotesk', 'Geist', 'Work Sans', 'Archivo', 'Space Grotesk', 'Libre Franklin', 'Bricolage Grotesque', 'DM Sans', 'Plus Jakarta Sans', 'Manrope', 'IBM Plex Sans', 'Figtree', 'Instrument Sans'],
  humaniste: ['Source Sans 3', 'Lato', 'Nunito Sans', 'Karla', 'Mulish', 'Alegreya Sans', 'Commissioner', 'Raleway', 'Red Hat Text'],
  arrondie: ['Nunito', 'Quicksand', 'Fredoka', 'Baloo 2', 'Comfortaa'],
  etroite: ['Anton', 'Barlow Condensed', 'Big Shoulders Display'],
  affiche: ['Archivo Black', 'Unbounded', 'Syne'],
  mono: ['Courier Prime', 'Rubik Mono One'],
};
const GENRE_DE = new Map(Object.entries(GENRES).flatMap(([g, l]) => l.map((n) => [n, g])));
// Pour le texte courant : seulement des polices faites pour être lues longtemps
const POUR_TEXTE = new Set([
  ...GENRES.grotesque.filter((n) => !['Space Grotesk', 'Bricolage Grotesque', 'Inter Tight'].includes(n)),
  ...GENRES.humaniste,
  'Jost', 'Outfit', 'Sora', 'Montserrat', 'Poppins', 'Lexend', 'Nunito', 'Quicksand', 'Barlow',
  'Source Serif 4', 'Libre Caslon Text', 'Lora', 'EB Garamond', 'Libre Baskerville', 'Alegreya', 'Zilla Slab',
]);
// Machine à écrire (chasse fixe) : gardée pour les titres, jamais pour les paragraphes, trop pénibles à lire
const MONO = /mono|courier|consolas|menlo|typewriter|machine à écrire|chasse fixe/;
const SERIFS = new Set([...GENRES.didone, ...GENRES.classique, ...GENRES.doux, ...GENRES.lapidaire, ...GENRES.slab]);
export const estSerif = (nom) => SERIFS.has(nom);

// Polices courantes du web (souvent payantes ou propres aux outils de création) → la plus proche chez nous
const PROCHES = [
  [/neue ?haas|haas ?grot|suisse|founders|neue ?montreal|pp ?neue|aeonik|helvetica ?now/, 'Inter Tight'],
  [/helvetica|arial|roboto(?! ?slab)|graphik|aktiv|gt ?america|sf ?pro|system|apple|segoe|san ?francisco|inter\b|^inter/, 'Inter'],
  [/open ?sans|noto ?sans|pt ?sans|source ?sans|assistant|harmonia|droid|fira ?sans|ibm ?plex|hind/, 'Source Sans 3'],
  [/futura|century ?gothic|josefin|brandon|avant ?garde|tw ?cen|jost/, 'Jost'],
  [/gotham|montserrat|metropolis/, 'Montserrat'],
  [/proxima|avenir|circular|madefor|wix|figtree|gilroy|cerebri/, 'Figtree'],
  [/walsheim|sofia ?pro|outfit|tt ?commons|eina|euclid/, 'Outfit'],
  [/poppins|product ?sans|google ?sans/, 'Poppins'],
  [/museo ?sans|nunito ?sans|myriad|frutiger|segoe/, 'Nunito Sans'],
  [/apercu|dm ?sans|basis/, 'DM Sans'],
  [/brown|albert/, 'Albert Sans'],
  [/gill ?sans|lato|calibri|whitney/, 'Lato'],
  [/raleway/, 'Raleway'],
  [/mulish|muli/, 'Mulish'],
  [/karla/, 'Karla'],
  [/work ?sans/, 'Work Sans'],
  [/manrope/, 'Manrope'],
  [/ubuntu|red ?hat/, 'Red Hat Text'],
  [/oswald|fjalla|barlow ?cond|din ?cond|league ?gothic/, 'Barlow Condensed'],
  [/bebas|anton|impact/, 'Anton'],
  [/space ?grotesk|space ?mono/, 'Space Grotesk'],
  [/nunito|varela|quicksand|comfortaa|fredoka|baloo|rounded/, 'Nunito'],
  [/archivo ?black|druk|unbounded|syne/, 'Archivo Black'],
  [/roboto ?slab|rockwell|arvo|zilla|museo ?slab|clarendon|slab/, 'Zilla Slab'],
  [/playfair|domaine|ivy ?(presto|mode)|ogg|editorial ?new/, 'Playfair Display'],
  [/didot|bodoni|gt ?super|portrait/, 'Bodoni Moda'],
  [/cormorant|canela|orpheus|ivar|cardo/, 'Cormorant Garamond'],
  [/garamond|crimson|sabon|minion|bembo/, 'EB Garamond'],
  [/baskerville|mrs ?eaves/, 'Libre Baskerville'],
  [/caslon|freight/, 'Libre Caslon Text'],
  [/times|georgia|merriweather|spectral|tiempos|chronicle|pt ?serif|noto ?serif|source ?serif|charter/, 'Source Serif 4'],
  [/lora|crete|vollkorn/, 'Lora'],
  [/recoleta|cooper|fraunces|gt ?alpina|young ?serif/, 'Fraunces'],
  [/dm ?serif/, 'DM Serif Display'],
  [/prata|gilda|italiana|abril/, 'Prata'],
  [/cinzel|trajan|optima|marcellus/, 'Cinzel'],
  [/courier|mono|consolas|menlo/, 'Courier Prime'],
];
const SCRIPT = /script|vibes|parisienne|sacramento|allura|dancing|pacifico|satisfy|lobster|kaushan|amatic|caveat|handwrit|manuscri|brush/;

// Genre d'une police d'après la description de l'analyse (« serif fine et élégante »…)
function genreDecrit(texte, { capitales = false, graisse = 400 } = {}) {
  const t = String(texte || '').toLowerCase();
  if (!t) return '';
  if (/manuscri|script|calligraph|cursive|écrite à la main/.test(t)) return 'script';
  if (/mono|machine à écrire|chasse fixe/.test(t)) return 'mono';
  if (/condens|étroit|etroit|compress/.test(t)) return 'etroite';
  if (/slab|égyptienne|egyptienne|mécane|empattements? (carr|épais)/.test(t)) return 'slab';
  const sans = /sans[ -]?(serif|empattement)|bâton|baton|linéale|grotesque|géométrique|geometrique/.test(t);
  if (!sans && /serif|empattement|garamond|didone|classique|livre|romain/.test(t)) {
    if (capitales && /classique|antique|grav/.test(t)) return 'lapidaire';
    if (/contrast|fine|élégant|elegant|luxe|didone|mode|raffin/.test(t)) return 'didone';
    if (/ronde|douce|chaleureu|rétro|retro|généreu/.test(t)) return 'doux';
    return 'classique';
  }
  if (/arrondi|ronde|rond|douce|enfantin|ludique/.test(t)) return 'arrondie';
  if (/géométrique|geometrique/.test(t)) return 'geometrique';
  if (/humanist|chaleureu|lisible|douce/.test(t)) return 'humaniste';
  if (graisse >= 800 && capitales) return 'affiche';
  return sans || /sans/.test(t) ? 'grotesque' : '';
}

/**
 * La police de notre catalogue la plus proche de celle d'un site.
 * role 'titre' : toutes nos familles ; role 'texte' : seulement celles faites pour être lues.
 * Retourne '' quand rien ne convient (écriture manuscrite) : le style garde alors la sienne.
 */
export function policeProche(nom, { description = '', role = 'titre', capitales = false, graisse = 400, graine = 0 } = {}) {
  const ok = (n) => n && policeDisponible(n) && (role === 'titre' || POUR_TEXTE.has(n));
  const brut = S(nom, 60).replace(/^__|_[0-9a-f]{4,}$/gi, '').replace(/[_-]+/g, ' ').trim();
  const bas = brut.toLowerCase();
  if (bas && SCRIPT.test(bas)) return '';
  // 1. La même police chez nous
  const meme = [...polices().keys()].find((n) => n.toLowerCase() === bas);
  if (ok(meme)) return meme;
  // 2. Son équivalent connu
  for (const [re, n] of PROCHES) if (re.test(bas) && ok(n)) return n;
  // 3. Le genre décrit par l'analyse, puis une famille de ce genre (qui change d'un site à l'autre)
  let genre = genreDecrit(description, { capitales, graisse });
  if (genre === 'script') return '';
  if (role === 'texte' && (genre === 'mono' || MONO.test(bas))) genre = 'grotesque';
  if (role === 'texte' && ['didone', 'doux', 'lapidaire', 'affiche', 'etroite'].includes(genre)) genre = genre === 'etroite' || genre === 'affiche' ? 'grotesque' : 'classique';
  const liste = (GENRES[genre] || (role === 'texte' ? GENRES.humaniste : GENRES.grotesque)).filter(ok);
  return liste.length ? liste[graine % liste.length] : '';
}

// ---------- Couleurs du site de référence ----------
const USAGE = {
  fond: /fond|background|arrière|arriere|bandeau|section|bloc|carte/,
  texte: /texte|text|titre|écriture|ecriture/,
  accent: /accent|bouton|lien|action|cta|détail|detail|surlign|touche/,
};
function couleursDe(design = {}, palette = []) {
  const pal = (Array.isArray(palette) ? palette : []).map((p) => ({ hex: hex(p?.hex), usage: String(p?.usage || '').toLowerCase() })).filter((p) => p.hex);
  const c = design.couleurs || {};
  let bg = hex(c.fond) || pal.find((p) => USAGE.fond.test(p.usage))?.hex || '';
  if (!bg) return null;
  const sombre = luminance(bg) < 0.2;
  let text = hex(c.texte) || pal.find((p) => USAGE.texte.test(p.usage) && contrast(p.hex, bg) >= 4.5)?.hex || '';
  if (!text || contrast(text, bg) < 4.5) text = sombre ? '#f3f1ec' : '#171717';
  // Fond des blocs : une autre couleur de fond du site, sinon une nuance du fond
  const autreFond = pal.find((p) => p.hex !== bg && USAGE.fond.test(p.usage) && contrast(text, p.hex) >= 4.5 && Math.abs(luminance(p.hex) - luminance(bg)) < 0.45);
  const surface = autreFond?.hex || mix(bg, text, sombre ? 0.07 : 0.045);
  const action = hex(c.action);
  const accentPal = pal.find((p) => USAGE.accent.test(p.usage) && p.hex !== bg && p.hex !== text && contrast(p.hex, bg) >= 1.6)?.hex;
  const primary = action && contrast(action, bg) >= 1.6 ? action : accentPal || text;
  const accent = accentPal && accentPal !== primary ? accentPal : pal.find((p) => ![bg, text, primary, surface].includes(p.hex) && contrast(p.hex, bg) >= 1.6)?.hex || primary;
  return { bg, surface, text, muted: mix(text, bg, 0.36), primary, accent };
}

// ---------- Fiche d'un site → « ADN » gardé dans le modèle ----------
// fiche : la fiche complète de la bibliothèque (analyse de l'IA + relevé de la page)
// Allure du haut de page du site, lue dans la description de sa mise en page (analyse de l'agent
// Inspiration) : sans photo, avec une carte d'exemple, photo ou vidéo plein écran, deux colonnes,
// illustration encadrée, centré, plusieurs photos. '' si rien de net.
export const HAUTS_DE_PAGE = ['texte', 'carte', 'plein', 'deux', 'cadre', 'centre', 'mosaique'];
export function hautDePage(analyse = {}) {
  const lignes = (Array.isArray(analyse.miseEnPage) ? analyse.miseEnPage : [analyse.miseEnPage]).map((l) => String(l || '').toLowerCase());
  const l = lignes.find((x) => /haut de (la )?page|premier écran|en-tête|accueil s'ouvre|ouvre sur/.test(x)) || lignes[0] || '';
  if (!l) return '';
  if (/sans (bandeau ni )?(photo|image)|aucune (photo|image)|animation|uniquement (du |de )?texte|que du texte|texte seul|titre seul|typographi/.test(l)) return 'texte';
  if (/carte|maquette|capture|aperçu|exemple|interface|tableau de bord|écran d['’]appli/.test(l) && !/photo plein|vidéo plein/.test(l)) return 'carte';
  if (/(plein écran|pleine largeur|pleine page|toute la largeur|en fond|sur (une |la )?(grande )?(photo|vidéo|image))/.test(l)) return 'plein';
  if (/mosaïque|collage|plusieurs photos|grille de photos|trois photos|deux photos/.test(l)) return 'mosaique';
  if (/illustration|encadr|cadre/.test(l)) return 'cadre';
  if (/deux colonnes|à gauche.*à droite|à droite.*à gauche|côte à côte|moitié/.test(l)) return 'deux';
  if (/centr/.test(l)) return 'centre';
  return '';
}

export function adnDeFiche(fiche) {
  if (!fiche?.id) return null;
  const a = fiche.analyse || {};
  const d = fiche.releve?.design || {};
  const graine = hashString(String(fiche.id)) >>> 0;
  const titreD = d.titre || {};
  const texteD = d.texte || {};
  const capitales = Boolean(titreD.capitales);
  const titre = policeProche(titreD.police || d.polices?.[0], { description: a.typographies?.titres, role: 'titre', capitales, graisse: titreD.graisse || 400, graine });
  let texte = policeProche(texteD.police || d.polices?.[1] || d.polices?.[0], { description: a.typographies?.texte, role: 'texte', graisse: texteD.graisse || 400, graine: graine >> 3 });
  if (texte === titre) texte = '';
  const couleurs = couleursDe(d, a.palette);
  const r = {
    id: S(fiche.id, 80),
    nom: S(a.nom || fiche.nom || fiche.domaine, 60),
    domaine: S(fiche.domaine, 80),
    url: /^https?:\/\//.test(String(fiche.url || '')) ? S(fiche.url, 200) : '',
    style: ARCHETYPE_MAP[a.styleProche] ? a.styleProche : '',
    trame: S(a.trameProche, 24),
    ambiance: (Array.isArray(a.ambiance) ? a.ambiance : []).map((x) => S(x, 40)).filter(Boolean).slice(0, 4),
    haut: hautDePage(a),
    polices: { titre, texte },
    titre: {
      graisse: num(titreD.graisse),
      capitales,
      approche: num(titreD.approche),
      interligne: num(titreD.interligne),
      taille: num(titreD.taille),
    },
    texte: { taille: num(texteD.taille), interligne: num(texteD.interligne) },
    vue: num(d.vue) || 1366,
    ecart: num(d.ecartSections),
    boutons: ['pilule', 'arrondi', 'carre'].includes(d.bouton?.forme) ? d.bouton.forme : '',
    boutonsCapitales: Boolean(d.bouton?.capitales),
    coins: num(d.cartes?.rayon),
    ...(couleurs ? { couleurs } : {}),
  };
  // Un site sans police ni couleur ni mesure n'apporte rien
  return r.polices.titre || r.couleurs || r.titre.taille ? r : null;
}

// Ce que l'IA lit d'un site avant d'écrire le modèle qui s'en inspire (jamais gardé dans le modèle :
// nettoyerReference ne le garde pas). Que des idées et des qualités, aucun texte du site.
export function notesDeFiche(fiche) {
  const a = fiche?.analyse || {};
  const L = (x, n, m) => (Array.isArray(x) ? x : []).map((y) => S(y, m)).filter(Boolean).slice(0, n);
  return {
    resume: S(a.resume, 300),
    ambiance: L(a.ambiance, 4, 40),
    miseEnPage: L(a.miseEnPage, 4, 160),
    atouts: L(a.atouts, 3, 160),
    trouvailles: (Array.isArray(a.trouvailles) ? a.trouvailles : []).filter((t) => t?.titre).slice(0, 2).map((t) => ({ titre: S(t.titre, 70), description: S(t.description || t.idee, 180) })),
  };
}

// Texte donné à l'IA qui écrit les 10 propositions : un site par proposition, dans l'ordre
export function sitesTexte(refs) {
  const liste = (Array.isArray(refs) ? refs : []).filter((r) => r?.id);
  if (!liste.length) return '';
  const blocs = liste.map((r, i) => {
    const n = r.notes || {};
    const fond = r.couleurs ? (luminance(r.couleurs.bg) < 0.2 ? 'fond sombre' : 'fond clair') : '';
    const allure = [fond, r.polices?.titre ? `titres en ${estSerif(r.polices.titre) ? 'police à empattements' : 'police sans empattements'}${r.titre?.capitales ? ' en capitales' : ''}` : '', r.boutons ? `boutons ${r.boutons === 'pilule' ? 'en pilule' : r.boutons === 'carre' ? 'carrés' : 'arrondis'}` : '']
      .filter(Boolean)
      .join(', ');
    const L = [`Site n°${i + 1} : ${r.nom || r.domaine}${r.domaine && r.nom !== r.domaine ? ` (${r.domaine})` : ''}`];
    if (String(r.id).startsWith('geant:')) L.push("- Site très connu : inspire-toi de l'esprit et du ton que tu lui connais.");
    if (r.style) L.push(`- Direction la plus proche : ${r.style}`);
    if (n.ambiance?.length) L.push(`- Ambiance : ${n.ambiance.join(', ')}`);
    if (allure) L.push(`- Allure : ${allure}`);
    if (n.resume) L.push(`- Ce qu'il fait bien : ${n.resume}`);
    if (n.miseEnPage?.length) L.push(`- Mise en page : ${n.miseEnPage.join(' ; ')}`);
    if (n.atouts?.length) L.push(`- Atouts à reprendre : ${n.atouts.join(' ; ')}`);
    if (n.trouvailles?.length) L.push(`- Idées originales : ${n.trouvailles.map((t) => t.titre + (t.description ? ` (${t.description})` : '')).join(' ; ')}`);
    return L.join('\n');
  });
  return `<sites>
Chaque proposition s'inspire d'un site différent de la bibliothèque de l'agence. La proposition n°1 suit le site n°1, la n°2 le site n°2, et ainsi de suite.
${blocs.join('\n\n')}
</sites>`;
}

// Contrôle d'un ADN venu du navigateur (modèle enregistré) : rien d'autre que des valeurs simples
export function nettoyerReference(x) {
  if (!x || typeof x !== 'object' || !x.id) return null;
  const c = x.couleurs && typeof x.couleurs === 'object' ? x.couleurs : null;
  const pal = c ? Object.fromEntries(['bg', 'surface', 'text', 'muted', 'primary', 'accent'].map((k) => [k, hex(c[k])])) : null;
  const pol = (n, role) => (n && policeDisponible(n) && (role === 'titre' || POUR_TEXTE.has(n)) ? n : '');
  return {
    id: S(x.id, 80),
    nom: S(x.nom, 60),
    domaine: S(x.domaine, 80),
    url: /^https?:\/\//.test(String(x.url || '')) ? S(x.url, 200) : '',
    style: ARCHETYPE_MAP[x.style] ? x.style : '',
    trame: S(x.trame, 24),
    ambiance: (Array.isArray(x.ambiance) ? x.ambiance : []).map((y) => S(y, 40)).filter(Boolean).slice(0, 4),
    haut: HAUTS_DE_PAGE.includes(x.haut) ? x.haut : '',
    polices: { titre: pol(x.polices?.titre, 'titre'), texte: pol(x.polices?.texte, 'texte') },
    titre: {
      graisse: num(x.titre?.graisse),
      capitales: Boolean(x.titre?.capitales),
      approche: num(x.titre?.approche),
      interligne: num(x.titre?.interligne),
      taille: num(x.titre?.taille),
    },
    texte: { taille: num(x.texte?.taille), interligne: num(x.texte?.interligne) },
    vue: num(x.vue) || 1366,
    ecart: num(x.ecart),
    boutons: ['pilule', 'arrondi', 'carre'].includes(x.boutons) ? x.boutons : '',
    boutonsCapitales: Boolean(x.boutonsCapitales),
    coins: num(x.coins),
    ...(pal && pal.bg && pal.text ? { couleurs: pal } : {}),
  };
}

// ---------- Rendu ----------
const graisseProche = (nom, voulue) => {
  const g = grassesDe(nom);
  if (!g.length) return voulue;
  return g.reduce((m, x) => (Math.abs(x - voulue) < Math.abs(m - voulue) ? x : m), g[0]);
};

/**
 * Direction habillée à la manière du site de référence : polices, allure des titres, coins,
 * et (pour la version 1 du modèle) ses couleurs, placées en tête des palettes.
 */
export function appliquerReference(arch, ref, { couleurs = true } = {}) {
  const r = nettoyerReference(ref);
  if (!r) return arch;
  let out = { ...arch, tokens: { ...arch.tokens } };
  const k = out.tokens;
  const titre = r.polices.titre ? specPolice(r.polices.titre) : null;
  const texte = r.polices.texte ? specPolice(r.polices.texte) : null;
  if (titre) {
    // Texte : la police du site, sinon celle du titre (une seule famille, comme beaucoup de sites)
    const corps = texte || (POUR_TEXTE.has(titre.name) ? null : arch.fonts.body || (POUR_TEXTE.has(arch.fonts.display?.name) ? arch.fonts.display : specPolice('Inter')));
    out.fonts = { display: titre, body: corps };
    k.displayWeight = graisseProche(titre.name, r.titre.graisse || 600);
    k.case = r.titre.capitales ? 'uppercase' : 'none';
    const ap = r.titre.approche;
    k.tracking = `${(ap === null ? (r.titre.capitales ? 0.02 : -0.015) : entre(ap, -0.045, 0.14)).toFixed(3)}em`;
    if (r.titre.interligne) k.lh = Math.round(entre(r.titre.interligne, r.titre.capitales ? 0.9 : 0.95, 1.25) * 100) / 100;
  } else if (texte) {
    out.fonts = { ...arch.fonts, body: texte };
  }
  if (r.coins !== null) {
    const [radius, radiusLg] = r.coins <= 2 ? ['0px', '0px'] : r.coins <= 10 ? ['8px', '12px'] : r.coins <= 20 ? ['14px', '22px'] : ['22px', '32px'];
    k.radius = radius;
    k.radiusLg = radiusLg;
  }
  if (couleurs && r.couleurs) out.palettes = [r.couleurs, ...arch.palettes];
  return out;
}

// Réglages du modèle (reglages.js) tirés des mesures du site, par rapport à la direction choisie
export function reglagesDeReference(ref, archetype) {
  const r = nettoyerReference(ref);
  const a = ARCHETYPE_MAP[archetype];
  if (!r || !a) return null;
  const k = a.tokens;
  const out = {};
  const pas = (x, p) => Math.round(Math.round(x / p) * p * 100) / 100;
  const h1 = aLecran(k.h1, r.vue);
  if (r.titre.taille && h1) out.titre = pas(entre(r.titre.taille / h1, BORNES_REFERENCE.titre.min, BORNES_REFERENCE.titre.max), 0.01);
  if (r.texte.taille) out.texte = pas(entre(r.texte.taille, BORNES_REFERENCE.texte.min, BORNES_REFERENCE.texte.max), 0.5);
  if (r.texte.interligne) out.interligne = pas(entre(r.texte.interligne, BORNES_REFERENCE.interligne.min, BORNES_REFERENCE.interligne.max), 0.01);
  const pad = aLecran(k.sectionPad, r.vue);
  if (r.ecart && pad) out.espace = pas(entre(r.ecart / (2 * pad), BORNES_REFERENCE.espace.min, BORNES_REFERENCE.espace.max), 0.01);
  if (r.boutons) out.boutons = r.boutons;
  return Object.keys(out).length ? out : null;
}

// ---------- Choix et attribution des sites ----------
/**
 * Les sites de référence d'une génération : les mieux notés et les plus originaux d'abord, variés
 * entre eux (fond clair ou sombre, police à empattements ou non, titres en capitales ou non, style
 * proche). Ceux de la génération d'avant passent après les autres sites de leur groupe (dossier,
 * métier, autres), jamais derrière un site d'un autre groupe.
 * candidats : [{ adn, note, originalite, priorite (0 = dossier du client, 1 = métier, 1.5 = métier proche, 2 = autres), usage }]
 */
export function choisirReferences(candidats, n = 10, { eviter = [] } = {}) {
  const avant = new Set(eviter || []);
  // Les sites choisis pour ce client passent toujours en premier, puis ceux de son métier, puis les
  // autres. Une nouvelle génération fait tourner les sites à l'intérieur de chaque groupe, sans
  // jamais remplacer un site du métier par un site d'un autre métier (pâtisserie pour une agence…).
  // Les sites du dossier du client ne sont jamais écartés : c'est lui qui les a choisis.
  const score = (c) =>
    (c.note || 3) + (c.originalite || 3) + (c.priorite === 0 ? 10 : c.priorite === 1 ? 5 : c.priorite === 1.5 ? 2.5 : 0) - 0.3 * Math.min(5, c.usage || 0) - (avant.has(c.adn.id) && c.priorite !== 0 ? 3 : 0);
  const restants = (candidats || []).filter((c) => c?.adn?.id).map((c) => ({ ...c, s: score(c) }));
  const out = [];
  const signature = (adn) => [adn.couleurs ? (luminance(adn.couleurs.bg) < 0.2 ? 'sombre' : 'clair') : '?', estSerif(adn.polices.titre) ? 'serif' : 'sans', adn.titre.capitales ? 'cap' : 'min'].join('|');
  const vus = { sig: {}, style: {}, police: {}, domaine: new Set() };
  while (out.length < n && restants.length) {
    // Pénalité de ressemblance avec les sites déjà pris : on cherche 10 allures différentes
    let best = -1;
    let bestS = -Infinity;
    restants.forEach((c, i) => {
      if (vus.domaine.has(c.adn.domaine)) return;
      const s = c.s - 1.2 * (vus.sig[signature(c.adn)] || 0) - 0.8 * (vus.style[c.adn.style] || 0) - 1 * (vus.police[c.adn.polices.titre] || 0);
      if (s > bestS) {
        bestS = s;
        best = i;
      }
    });
    if (best < 0) break;
    const [c] = restants.splice(best, 1);
    out.push(c.adn);
    vus.domaine.add(c.adn.domaine);
    const sg = signature(c.adn);
    vus.sig[sg] = (vus.sig[sg] || 0) + 1;
    vus.style[c.adn.style] = (vus.style[c.adn.style] || 0) + 1;
    vus.police[c.adn.polices.titre] = (vus.police[c.adn.polices.titre] || 0) + 1;
  }
  return out;
}

// Accord entre un site et une direction : style proche, fond, empattements, capitales
function accord(adn, archetype) {
  const a = ARCHETYPE_MAP[archetype];
  if (!a) return 0;
  let s = adn.style === archetype ? 4 : 0;
  const sombreRef = adn.couleurs ? luminance(adn.couleurs.bg) < 0.2 : null;
  const sombreStyle = a.palettes.some((p) => luminance(p.bg) < 0.2);
  const clairStyle = a.palettes.some((p) => luminance(p.bg) >= 0.2);
  if (sombreRef === true) s += sombreStyle ? 1 : -1;
  if (sombreRef === false) s += clairStyle ? 0.5 : -1;
  if (adn.polices.titre) s += estSerif(adn.polices.titre) === estSerif(a.fonts.display?.name) ? 1 : 0;
  s += (a.tokens.case === 'uppercase') === Boolean(adn.titre.capitales) ? 0.5 : 0;
  return s;
}

// Un site différent pour chaque direction : les meilleurs accords d'abord
export function attribuerReferences(archetypes, refs) {
  const paires = [];
  archetypes.forEach((arc, i) => (refs || []).forEach((r, j) => paires.push({ i, j, s: accord(r, arc) - j * 0.05 - i * 0.01 })));
  paires.sort((x, y) => y.s - x.s);
  const out = new Array(archetypes.length).fill(null);
  const pris = new Set();
  for (const p of paires) {
    if (out[p.i] || pris.has(p.j)) continue;
    out[p.i] = refs[p.j];
    pris.add(p.j);
  }
  return out;
}

// Ligne de la fiche du modèle (espace agence)
export const nomReference = (ref) => {
  const r = nettoyerReference(ref);
  return r ? `${r.nom || r.domaine}${r.domaine && r.nom && r.nom !== r.domaine ? ` (${r.domaine})` : ''}` : '';
};
