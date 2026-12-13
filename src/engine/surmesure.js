// Modèles « sur mesure » : l'IA dessine elle-même la page d'accueil (mise en page, couleurs, polices,
// effets et animations), d'après un site très animé de la bibliothèque d'inspiration.
// L'IA n'écrit jamais les textes du client dans la page : elle pose des repères ({{accroche}},
// {{#offre}}…{{/offre}}, {{photo:1}}…) que le moteur remplit au moment de l'affichage avec les textes,
// photos et horaires du dossier. Le client garde donc la main dessus dans son espace.
// Tout ce que l'IA écrit passe par nettoyerSurMesure : pas de script extérieur, pas d'appel réseau,
// pas de cadre, pas d'attribut « on… », liens et images seulement par les repères.
import { esc, lines, formatPrice, hashString } from './util.js';
import { isHex, contrast, ensureContrast, mix } from './color.js';
import { policesPour } from './apparence.js';
import { EFFET_MAP } from './effets.js';

export const VERSION_SUR_MESURE = 1;
// Combien de modèles sur mesure par génération (choix d'Alexandre : 3 sur mesure + 7 actuels)
export const NB_SUR_MESURE = 3;
export const LIMITES = { css: 16000, html: 16000, js: 5000 };
export const NB_PHOTOS = 8;

// ---------- Polices : seulement celles du catalogue (adresses Google Fonts sûres) ----------
let polices = null;
export function catalogPolices() {
  if (polices) return polices;
  polices = new Map();
  for (const p of policesPour('', true)) for (const f of [p.fonts.display, p.fonts.body]) if (f?.name && f.spec) polices.set(f.name.toLowerCase(), f);
  return polices;
}
export const nomsPolices = () => [...catalogPolices().values()].map((f) => f.name);
const policeConnue = (nom) => catalogPolices().get(String(nom || '').trim().toLowerCase()) || null;

// ---------- Les repères que l'IA peut poser ----------
export const REPERES = {
  nom: 'nom de l’entreprise',
  accroche: 'grande accroche du haut de page (5 à 12 mots)',
  sous_titre: 'phrase sous l’accroche (1 à 2 phrases)',
  slogan: 'slogan court de la marque',
  presentation: 'présentation courte (1 à 2 phrases)',
  phrase: 'phrase forte (2 à 3 phrases)',
  bouton: 'texte du bouton principal',
  bouton2: 'texte du bouton secondaire (peut être vide)',
  telephone: 'numéro de téléphone (peut être vide)',
  email: 'adresse e-mail (peut être vide)',
  adresse: 'adresse postale (peut être vide)',
  ville: 'ville',
  horaires: 'horaires sur plusieurs lignes (peut être vide)',
  titre_points: 'titre des points forts',
  intro_points: 'introduction des points forts (peut être vide)',
  titre_offre: 'titre de l’offre (la carte, les prestations…)',
  intro_offre: 'introduction de l’offre (peut être vide)',
  titre_apropos: 'titre de la présentation',
  intro_apropos: 'texte de présentation (2 à 4 phrases)',
  citation: 'courte citation du patron ou de l’équipe',
  histoire: 'premier paragraphe de l’histoire',
  titre_etapes: 'titre des étapes',
  intro_etapes: 'introduction des étapes (peut être vide)',
  titre_galerie: 'titre de la galerie',
  titre_avis: 'titre des avis clients',
  cta_titre: 'titre de l’appel final',
  cta_texte: 'texte de l’appel final',
  titre_produits: 'titre de la boutique (boutique seulement)',
  intro_produits: 'introduction de la boutique (peut être vide)',
};
// Repères qui s'écrivent DANS une balise, à la place d'un attribut href (ex. <a class="btn" {{lien_bouton}}>)
export const REPERES_LIENS = {
  lien_bouton: 'lien du bouton principal',
  lien_bouton2: 'lien du bouton secondaire',
  lien_telephone: 'lien pour appeler',
  lien_email: 'lien pour écrire un e-mail',
  lien_carte: 'lien vers la carte (s’ouvre dans un nouvel onglet)',
};
export const PAGES_LIENS = ['index', 'services', 'a-propos', 'boutique', 'faq', 'contact'];
export const LISTES_SM = {
  offre: { champs: ['nom', 'texte', 'prix', 'numero', 'photo', 'photo_alt'], label: 'les offres (3 à 8)' },
  points: { champs: ['titre', 'texte', 'numero'], label: 'les points forts (2 à 4)' },
  etapes: { champs: ['titre', 'texte', 'numero'], label: 'les étapes (2 à 4)' },
  valeurs: { champs: ['titre', 'texte'], label: 'les valeurs (2 à 4)' },
  avis: { champs: ['texte', 'auteur'], label: 'les avis clients (0 à 6)' },
  produits: { champs: ['nom', 'texte', 'prix', 'badge', 'numero', 'photo', 'photo_alt'], label: 'les produits (boutique seulement)' },
  jours: { champs: ['ligne'], label: 'les lignes des horaires' },
  questions: { champs: ['question', 'reponse'], label: '3 ou 4 questions fréquentes' },
};
const CLES_SIMPLES = new Set([...Object.keys(REPERES), ...Object.keys(REPERES_LIENS), ...Object.keys(LISTES_SM), ...new Set(Object.values(LISTES_SM).flatMap((l) => l.champs))]);
const repereValide = (cle) => CLES_SIMPLES.has(cle) || /^photo(_alt)?:[1-8]$/.test(cle) || (/^lien:[a-z-]+$/.test(cle) && PAGES_LIENS.includes(cle.slice(5)));

// Texte pour la consigne de l'IA
export function aideReperes() {
  const l = [];
  l.push('Textes (remplacés par les vrais textes du client, déjà échappés) :');
  for (const [k, v] of Object.entries(REPERES)) l.push(`  {{${k}}} : ${v}`);
  l.push('Liens, à écrire DANS la balise <a> à la place de href (ex. <a class="bouton" {{lien_bouton}}>{{bouton}}</a>) :');
  for (const [k, v] of Object.entries(REPERES_LIENS)) l.push(`  {{${k}}} : ${v}`);
  l.push(`  {{lien:page}} : lien vers une page du site, page parmi ${PAGES_LIENS.join(', ')} (une page absente mène au contact)`);
  l.push(`Photos : {{photo:1}} à {{photo:${NB_PHOTOS}}} donnent l’adresse d’une photo (1 = la plus belle, pour le haut de page), à mettre dans src="…" ou dans url(…) en CSS ; {{photo_alt:1}} sa description pour alt="…".`);
  l.push('Listes, répétées autant de fois qu’il y a d’éléments : {{#liste}}…{{/liste}}. Dans la boucle, les champs de l’élément :');
  for (const [k, v] of Object.entries(LISTES_SM)) l.push(`  {{#${k}}} : ${v.label} ; champs ${v.champs.map((c) => `{{${c}}}`).join(', ')}`);
  l.push('Afficher un bloc seulement si un texte ou une liste existe : {{#cle}}…{{/cle}} ; seulement s’il manque : {{^cle}}…{{/cle}}.');
  return l.join('\n');
}

// ---------- Nettoyage de ce que l'IA écrit ----------
const BALISES_INTERDITES = ['script', 'style', 'iframe', 'frame', 'frameset', 'object', 'embed', 'applet', 'noscript', 'template', 'foreignobject', 'form', 'textarea', 'select', 'button', 'input', 'title'];
const BALISES_VIDES_INTERDITES = ['base', 'link', 'meta', 'input', 'param', 'source', 'track', 'portal'];

function propreHex(v, defaut) {
  const s = String(v || '').trim();
  if (!isHex(s)) return defaut;
  return (s.startsWith('#') ? s : '#' + s).slice(0, 7).toUpperCase();
}
const texteCourt = (v, max) =>
  String(v ?? '')
    .replace(/[<>{}]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);

// Attributs d'une balise : rien qui exécute du code ou charge une adresse choisie par l'IA
function nettoyerAttributs(attrs) {
  let out = attrs;
  // Gestionnaires d'événements et attributs dangereux
  out = out.replace(/\s(?:on[a-z]+|formaction|action|srcdoc|srcset|xmlns:xlink|ping|background|poster|data|codebase|manifest)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
  // Adresses : seulement les repères, une ancre interne (#…) ou un dégradé SVG (#id)
  out = out.replace(/\s((?:xlink:)?href|src)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, (m0, nom, val) => {
    const v = val.replace(/^["']|["']$/g, '').trim();
    if (/^\{\{\s*photo(?::[1-8])?\s*\}\}$/.test(v) && nom.toLowerCase() === 'src') return ` src="${v.replace(/\s/g, '')}"`;
    if (/^#[\w-]{0,60}$/.test(v)) return ` ${nom}="${v}"`;
    return '';
  });
  // Styles en ligne : pas d'adresse sauf une photo, pas d'expression
  out = out.replace(/\sstyle\s*=\s*("[^"]*"|'[^']*')/gi, (m0, val) => {
    const q = val[0];
    const v = nettoyerDeclarations(val.slice(1, -1));
    return v ? ` style=${q}${v.replace(new RegExp(q, 'g'), '')}${q}` : '';
  });
  return out;
}
function nettoyerDeclarations(s) {
  return String(s)
    .replace(/url\(\s*['"]?\s*(\{\{\s*photo:[1-8]\s*\}\})\s*['"]?\s*\)/gi, (m0, p) => `url(${p.replace(/\s/g, '')})`)
    .replace(/url\((?!\{\{photo:[1-8]\}\}\)|__SMPHOTO[1-8]__\)|#)[^)]*\)/gi, 'none')
    .replace(/expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding|@import/gi, '');
}

export function nettoyerHtml(brut) {
  let h = String(brut || '').slice(0, LIMITES.html * 1.5);
  h = h.replace(/<!--[\s\S]*?-->/g, '').replace(/<!\[CDATA\[[\s\S]*?\]\]>/g, '').replace(/<!doctype[^>]*>/gi, '');
  for (const b of BALISES_INTERDITES) h = h.replace(new RegExp(`<${b}\\b[\\s\\S]*?<\\/${b}\\s*>`, 'gi'), '');
  // Balises interdites restées ouvertes ou orphelines
  h = h.replace(new RegExp(`<\\/?(?:${[...BALISES_INTERDITES, ...BALISES_VIDES_INTERDITES].join('|')})\\b[^>]*>`, 'gi'), '');
  h = h.replace(/<\/?(?:html|head|body|main)\b[^>]*>/gi, '');
  // Attributs de chaque balise restante
  h = h.replace(/<([a-zA-Z][\w:-]*)(\s[^<>]*?)?(\/?)>/g, (m0, tag, attrs = '', fin) => `<${tag}${attrs ? nettoyerAttributs(attrs) : ''}${fin}>`);
  // Repères inconnus : retirés
  h = h.replace(/\{\{\s*([#^/]?)\s*([^{}]*?)\s*\}\}/g, (m0, s, cle) => (repereValide(cle) ? `{{${s}${cle}}}` : ''));
  return h.slice(0, LIMITES.html).trim();
}

// CSS : découpé en règles pour garder toutes les règles de l'IA sous .sm (la page d'accueil), sauf
// :root, html, body, l'en-tête et le pied de page, que l'IA peut habiller. Les états cachés au départ
// (opacité 0…) ne valent que si le script tourne (.sm-js), pour que la page reste lisible sans lui.
const HORS_PORTEE = /^(?::root|html|body|\.site-header|\.site-footer|\.sm-js|\.sm(?![\w-]))/;
function portee(selecteurs, cache) {
  return selecteurs
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map((s) => {
      let x = HORS_PORTEE.test(s) || /\.sm(?![\w-])/.test(s) ? s : `.sm ${s}`;
      // Même poids pour l'état caché et l'état visible (.est-visible) : le visible l'emporte toujours
      if ((cache || /est-visible/.test(x)) && !/\.sm-js\b/.test(x) && !/^(?::root|html|body)\b/.test(x)) x = `.sm-js ${x}`;
      return x;
    })
    .join(',');
}
function regles(css, profondeur = 0) {
  let out = '';
  let i = 0;
  const n = css.length;
  while (i < n) {
    const ouv = css.indexOf('{', i);
    if (ouv < 0) break;
    // Instructions sans bloc (@import …;) avant la règle : jamais gardées
    const tete = css.slice(i, ouv).split(';').pop().trim();
    // Fin du bloc (accolades imbriquées)
    let p = 1;
    let j = ouv + 1;
    while (j < n && p > 0) {
      if (css[j] === '{') p++;
      else if (css[j] === '}') p--;
      j++;
    }
    const corps = css.slice(ouv + 1, j - 1);
    i = j;
    if (!tete) continue;
    if (/^@(?:media|supports|container|layer)\b/i.test(tete)) {
      if (profondeur < 3) out += `${tete}{${regles(corps, profondeur + 1)}}`;
    } else if (/^@(?:-webkit-)?keyframes\b/i.test(tete)) {
      out += `${tete}{${nettoyerDeclarations(corps)}}`;
    } else if (/^@property\b/i.test(tete)) {
      out += `${tete}{${nettoyerDeclarations(corps)}}`;
    } else if (tete.startsWith('@')) {
      continue; // @font-face, @import, @namespace… : jamais
    } else {
      const decl = nettoyerDeclarations(corps);
      const cache = /(?:^|;)\s*(?:opacity\s*:\s*0(?![.\d]*[1-9])|visibility\s*:\s*hidden|clip-path\s*:\s*inset\(\s*(?:100|50)%)/i.test(decl);
      out += `${portee(tete, cache)}{${decl}}`;
    }
  }
  return out;
}
export function nettoyerCss(brut) {
  let c = String(brut || '').slice(0, LIMITES.css * 1.5);
  c = c.replace(/\/\*[\s\S]*?\*\//g, '');
  // Jamais de fin de balise style ni de repère autre qu'une photo
  c = c.replace(/<\/?\s*style/gi, '').replace(/</g, '');
  c = c.replace(/\{\{(?!\s*photo:[1-8]\s*\}\})[^{}]*\}\}/g, '');
  // Les repères de photo contiennent des accolades : mis de côté le temps du découpage
  const photos = [];
  c = c.replace(/\{\{\s*photo:([1-8])\s*\}\}/g, (m0, k) => `__SMPHOTO${k}__`);
  c = c.replace(/url\(\s*['"]?__SMPHOTO([1-8])__['"]?\s*\)/g, (m0, k) => {
    photos.push(k);
    return `url(__SMPHOTO${k}__)`;
  });
  c = c.replace(/__SMPHOTO([1-8])__/g, (m0, k) => `{{photo:${k}}}`);
  const proteger = (s) => s.replace(/\{\{photo:([1-8])\}\}/g, '__SMPHOTO$1__');
  const out = regles(proteger(c)).replace(/url\(__SMPHOTO([1-8])__\)/g, 'url({{photo:$1}})').replace(/__SMPHOTO[1-8]__/g, '');
  return out.slice(0, LIMITES.css);
}

// Script : uniquement des effets sur la page. Le moindre mot qui touche au réseau, aux données du
// visiteur, à la navigation ou à l'écriture de code fait retirer TOUT le script (la page garde ses
// effets en CSS et les effets intégrés).
const JS_INTERDIT = [
  /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|RTCPeerConnection|importScripts|Worker|SharedWorker|serviceWorker|sendBeacon|navigator|eval|Function|import|require|cookie|localStorage|sessionStorage|indexedDB|caches|location|history|opener|postMessage|parent|frames|globalThis|self|constructor|prototype|__proto__|Reflect|Proxy|atob|btoa|fromCharCode|unescape|escape|Blob|createObjectURL|FileReader|crypto|alert|confirm|prompt|print)\b/,
  /\bwindow\s*\.\s*(?:top|open|name)\b/,
  /\btop\s*\./,
  /\b(?:window|document|self|globalThis)\s*\[/,
  /\.\s*(?:innerHTML|outerHTML|insertAdjacentHTML|write|writeln|src|href|action|srcdoc|open)\b/,
  /setAttribute\s*\(\s*['"`]\s*(?:on|src|href|style|action|formaction|xlink)/i,
  /createElement\s*\(\s*['"`]\s*(?:script|iframe|object|embed|link|meta|base|form|a|img|style)\b/i,
  /set(?:Timeout|Interval)\s*\(\s*['"`]/,
  /\bwith\s*\(/,
  /<\/?\s*script/i,
  /\\u|\\x/,
];
export function nettoyerJs(brut) {
  const js = String(brut || '').trim();
  if (!js || js.length > LIMITES.js) return '';
  if (JS_INTERDIT.some((r) => r.test(js))) return '';
  return js;
}

// La fiche sur mesure telle qu'on la garde dans le modèle
export function nettoyerSurMesure(brut) {
  if (!brut || typeof brut !== 'object') return null;
  const html = nettoyerHtml(brut.html);
  // Une page sans le moindre repère n'utiliserait pas les textes du client : refusée
  if (html.length < 400 || !/\{\{(?:accroche|nom|sous_titre)\}\}/.test(html)) return null;
  const c = brut.couleurs || {};
  const fond = propreHex(c.fond, '#FFFFFF');
  let texte = propreHex(c.texte, contrast('#111111', fond) >= 4.5 ? '#111111' : '#F5F5F5');
  texte = ensureContrast(texte, fond, 4.5);
  const surface = propreHex(c.surface, mix(fond, texte, 0.06));
  const principale = propreHex(c.principale, texte);
  const accent = propreHex(c.accent, principale);
  const titres = policeConnue(brut.polices?.titres);
  const corps = policeConnue(brut.polices?.texte) || titres;
  return {
    v: VERSION_SUR_MESURE,
    nom: texteCourt(brut.nom, 40),
    pourquoi: texteCourt(brut.pourquoi, 260),
    polices: { titres: titres?.name || '', texte: corps?.name || '' },
    couleurs: { fond, surface, texte: ensureContrast(texte, surface, 4.5), principale, accent },
    effets: [...new Set((Array.isArray(brut.effets) ? brut.effets : []).filter((id) => EFFET_MAP[id]))].slice(0, 12),
    css: nettoyerCss(brut.css),
    html,
    js: nettoyerJs(brut.js),
    ...(brut.site && typeof brut.site === 'object' ? { site: { id: texteCourt(brut.site.id, 80), nom: texteCourt(brut.site.nom, 80) } } : {}),
  };
}
export const surMesureValide = (sm) => Boolean(sm && sm.v === VERSION_SUR_MESURE && typeof sm.html === 'string' && sm.html.length >= 400);

// Polices et palette du modèle sur mesure, pour toutes les pages du site (render.js resolveModel)
export function habillerSurMesure(arch, sm) {
  if (!surMesureValide(sm)) return arch;
  const d = policeConnue(sm.polices?.titres);
  const b = policeConnue(sm.polices?.texte);
  const k = sm.couleurs;
  const p = { ...(arch.palettes?.[0] || {}), bg: k.fond, surface: k.surface, text: k.texte, primary: k.principale, accent: k.accent, muted: mix(k.texte, k.fond, 0.38), third: mix(k.principale, k.accent, 0.5) };
  return { ...arch, fonts: d ? { display: d, body: b && b.name !== d.name ? b : null } : arch.fonts, palettes: [p] };
}

// ---------- Remplissage des repères ----------
// Petit langage de gabarit : {{cle}}, {{#liste}}…{{/liste}}, {{^cle}}…{{/cle}}
function analyser(tpl) {
  const racine = { enfants: [] };
  const pile = [racine];
  const re = /\{\{([#^/]?)([a-z_0-9:-]+)\}\}/g;
  let i = 0;
  let m;
  while ((m = re.exec(tpl))) {
    const haut = pile[pile.length - 1];
    if (m.index > i) haut.enfants.push(tpl.slice(i, m.index));
    i = re.lastIndex;
    const [, s, cle] = m;
    if (s === '#' || s === '^') {
      const bloc = { cle, inverse: s === '^', enfants: [] };
      haut.enfants.push(bloc);
      if (pile.length < 6) pile.push(bloc);
    } else if (s === '/') {
      if (pile.length > 1 && pile[pile.length - 1].cle === cle) pile.pop();
    } else haut.enfants.push({ cle });
  }
  if (i < tpl.length) pile[pile.length - 1].enfants.push(tpl.slice(i));
  return racine;
}
const brut = (html) => ({ brut: html });
function chercher(cle, portees) {
  for (let k = portees.length - 1; k >= 0; k--) {
    const p = portees[k];
    if (p && typeof p === 'object' && cle in p) {
      const v = p[cle];
      return typeof v === 'function' ? (p[cle] = v()) : v;
    }
  }
  return undefined;
}
const plein = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' && 'brut' in v ? Boolean(v.brut) : Boolean(String(v ?? '').trim()));
function rendre(noeud, portees) {
  let out = '';
  for (const e of noeud.enfants) {
    if (typeof e === 'string') out += e;
    else if (e.enfants) {
      const v = chercher(e.cle, portees);
      if (e.inverse) {
        if (!plein(v)) out += rendre(e, portees);
      } else if (Array.isArray(v)) {
        for (const item of v) out += rendre(e, [...portees, item]);
      } else if (plein(v)) out += rendre(e, portees);
    } else {
      const v = chercher(e.cle, portees);
      out += v && typeof v === 'object' && 'brut' in v ? v.brut : esc(v ?? '');
    }
  }
  return out;
}
export function remplir(tpl, donnees) {
  return rendre(analyser(String(tpl || '')), [donnees]);
}

// Adresse d'image sûre dans src="…" comme dans url(…)
export function adresseSure(u) {
  return String(u || '')
    .replace(/[\s"'()<>\\]/g, (c) => '%' + c.charCodeAt(0).toString(16).toUpperCase().padStart(2, '0'));
}
// Sans photo : un dégradé aux couleurs du modèle (jamais une case vide)
export function degradeSvg(k, graine = 1) {
  const a = (hashString(String(graine)) % 360) | 0;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="g" gradientTransform="rotate(${a % 90} .5 .5)"><stop offset="0" stop-color="${k.principale}"/><stop offset="1" stop-color="${k.accent}"/></linearGradient><radialGradient id="r" cx=".75" cy=".25" r=".6"><stop offset="0" stop-color="${k.fond}" stop-opacity=".55"/><stop offset="1" stop-color="${k.fond}" stop-opacity="0"/></radialGradient></defs><rect width="800" height="600" fill="url(#g)"/><rect width="800" height="600" fill="url(#r)"/></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

// Données de la page : ctx vient de render.js (textes, liens, photos du dossier)
export function donneesAccueil(ctx, { cta, cta2, telHref, mapsHref, servicesLabel, parseReviews, heroEdite }) {
  const { brief, content: c, m, link, has, mode, imageSize } = ctx;
  const ed = heroEdite || {};
  const k = m.surMesure.couleurs;
  const url = (i) => {
    const img = ctx.imgAt(i);
    if (!img) return degradeSvg(k, `${m.id}-${i}`);
    return adresseSure(mode === 'export' ? img.file || img.url : imageSize === 'thumb' ? img.thumb || img.url : img.url);
  };
  const alt = (i) => ctx.imgAt(i)?.alt || '';
  // Photos imposées depuis l'éditeur (bloc « Photos de l'accueil ») d'abord, puis les meilleures
  ctx.imposer(ctx.photosAccueil);
  const fotos = [];
  const photoN = (n) => {
    while (fotos.length < n) fotos.push(ctx.take(1, fotos.length === 0 ? 'hero' : fotos.length < 3 ? 'page' : 'gallery')[0]);
    return fotos[n - 1];
  };
  const d = {
    nom: ctx.name,
    accroche: String(ed.titre || '').trim() || m.headline || c.hero?.headline || c.brand?.tagline || ctx.name,
    sous_titre: String(ed.sous || '').trim() || m.subheadline || c.brand?.short || brief.description || '',
    slogan: c.brand?.tagline || '',
    presentation: c.brand?.short || '',
    phrase: c.statement || '',
    bouton: cta.label,
    lien_bouton: brut(cta.href),
    bouton2: cta2?.label || '',
    lien_bouton2: brut(cta2?.href || cta.href),
    telephone: brief.phone || '',
    lien_telephone: brut(brief.phone ? `href="${telHref(brief.phone)}"` : link('contact')),
    email: brief.email || '',
    lien_email: brut(brief.email ? `href="mailto:${esc(brief.email)}"` : link('contact')),
    adresse: brief.address || '',
    lien_carte: brut(brief.address ? `href="${mapsHref(brief.address)}" target="_blank" rel="noopener"` : link('contact')),
    ville: brief.city || '',
    horaires: brut(lines(brief.hours).map(esc).join('<br>')),
    jours: lines(brief.hours).map((ligne) => ({ ligne })),
    titre_points: c.highlightsTitle || '',
    intro_points: c.highlightsIntro || '',
    titre_offre: c.servicesTitle || servicesLabel(brief),
    intro_offre: c.servicesIntro || '',
    titre_apropos: c.about?.title || '',
    intro_apropos: c.about?.intro || '',
    citation: c.about?.quote || '',
    histoire: c.about?.story?.[0] || '',
    titre_etapes: c.process?.title || '',
    intro_etapes: c.process?.intro || '',
    titre_galerie: c.galleryTitle || '',
    titre_avis: c.reviewsTitle || 'Ils nous font confiance',
    cta_titre: c.ctaBand?.title || '',
    cta_texte: c.ctaBand?.text || '',
    titre_produits: c.productsTitle || '',
    intro_produits: c.productsIntro || '',
    numero: '',
  };
  const num = (i) => String(i + 1).padStart(2, '0');
  const prix = (p) => (p === null || p === undefined || p === '' ? '' : formatPrice(p));
  d.offre = (c.services || []).slice(0, 8).map((s, i) => {
    let slot;
    const photo = () => {
      if (slot === undefined) slot = ctx.take(1, 'service', { service: s.name })[0];
      return url(slot);
    };
    return { nom: s.name, texte: s.description || '', prix: prix(s.price), numero: num(i), photo, photo_alt: () => (photo(), alt(slot)) };
  });
  d.points = (c.highlights || []).slice(0, 4).map((h, i) => ({ titre: h.title, texte: h.text || '', numero: num(i) }));
  d.etapes = (c.process?.steps || []).slice(0, 4).map((h, i) => ({ titre: h.title, texte: h.text || '', numero: num(i) }));
  d.valeurs = (c.about?.values || []).slice(0, 4).map((h) => ({ titre: h.title, texte: h.text || '' }));
  d.avis = parseReviews(brief.reviews || '').map((r) => ({ texte: r.text, auteur: r.author }));
  d.produits =
    brief.siteType === 'boutique'
      ? (c.products || []).slice(0, 8).map((p, i) => {
          let slot;
          const photo = () => {
            if (slot === undefined) slot = ctx.take(1, 'product', { service: p.name })[0];
            return url(slot);
          };
          return { nom: p.name, texte: p.description || '', prix: prix(p.price), badge: p.badge || '', numero: num(i), photo, photo_alt: () => (photo(), alt(slot)) };
        })
      : [];
  d.questions = (c.faq || []).slice(0, 4).map((f) => ({ question: f.q, reponse: f.a }));
  for (let n = 1; n <= NB_PHOTOS; n++) {
    d[`photo:${n}`] = () => brut(url(photoN(n)));
    d[`photo_alt:${n}`] = () => alt(photoN(n));
  }
  for (const slug of PAGES_LIENS) d[`lien:${slug}`] = brut(slug === 'index' || has(slug) ? link(slug) : link('contact'));
  return d;
}

// Effets intégrés, toujours fiables : apparition au défilement ([data-apparait], délai [data-delai]),
// parallaxe ([data-parallaxe="0.2"]) et progression du défilement (--p de 0 à 1 sur [data-progression],
// --defil sur html). Puis le script propre au modèle, dans un bloc protégé.
export function scriptSurMesure(jsModele) {
  const js = nettoyerJs(jsModele);
  return `(function(){var d=document,h=d.documentElement,R=matchMedia('(prefers-reduced-motion: reduce)').matches;
function tout(){d.querySelectorAll('[data-apparait]').forEach(function(e){e.classList.add('est-visible');});}
d.querySelectorAll('[data-delai]').forEach(function(e){var v=parseInt(e.getAttribute('data-delai'),10);if(v>0&&v<3000)e.style.transitionDelay=v+'ms';});
if(R||!('IntersectionObserver' in window)){tout();}else{var io=new IntersectionObserver(function(es){es.forEach(function(x){if(x.isIntersecting){x.target.classList.add('est-visible');io.unobserve(x.target);}});},{rootMargin:'0px 0px -8% 0px',threshold:0.12});d.querySelectorAll('[data-apparait]').forEach(function(e){io.observe(e);});setTimeout(function(){d.querySelectorAll('[data-apparait]').forEach(function(e){var r=e.getBoundingClientRect();if(r.top<innerHeight&&r.bottom>0)e.classList.add('est-visible');});},60);}
var px=[].slice.call(d.querySelectorAll('[data-parallaxe]')),pg=[].slice.call(d.querySelectorAll('[data-progression]')),t=0;
function maj(){t=0;var H=innerHeight,max=Math.max(1,h.scrollHeight-H);h.style.setProperty('--defil',(scrollY/max).toFixed(4));
if(!R)px.forEach(function(e){var f=parseFloat(e.getAttribute('data-parallaxe'))||0;f=Math.max(-0.6,Math.min(0.6,f));var r=e.parentNode.getBoundingClientRect();e.style.transform='translate3d(0,'+((r.top+r.height/2-H/2)*-f).toFixed(1)+'px,0)';});
pg.forEach(function(e){var r=e.getBoundingClientRect();var p=(H-r.top)/(H+r.height);e.style.setProperty('--p',Math.max(0,Math.min(1,p)).toFixed(4));});}
addEventListener('scroll',function(){if(!t)t=requestAnimationFrame(maj);},{passive:true});addEventListener('resize',maj);maj();
${js ? `try{(function(){${js}\n})();}catch(e){tout();}` : ''}})();`;
}

// Seule précaution ajoutée au CSS de l'IA : moins de mouvement pour qui l'a demandé
export const CSS_SUR_MESURE = `.sm{display:block;overflow-x:clip}.sm img{max-width:100%}@media (prefers-reduced-motion: reduce){.sm *,.sm *::before,.sm *::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important;scroll-behavior:auto!important}}`;
