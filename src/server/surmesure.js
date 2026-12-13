// Génération d'une page d'accueil sur mesure (engine/surmesure.js) : l'IA la dessine d'après un site
// très animé de la bibliothèque d'inspiration (captures + analyse + effets relevés).
// Fichier serveur léger : pas de navigateur, seulement l'index, une fiche et ses captures.
import { getInspirationIndex, getFicheSite, readCapture } from './store.js';
import { briefText } from '../engine/prompts.js';
import { lignesEffets, EFFETS } from '../engine/effets.js';
import { aideReperes, nomsPolices, nettoyerSurMesure, NB_SUR_MESURE, LIMITES } from '../engine/surmesure.js';
import { marqueDe } from '../engine/color.js';
import { hashString } from '../engine/util.js';

const FRAICHEUR_JOURS = 365;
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

// Les 3 modèles d'une génération partent chacun dans une direction différente
export const DIRECTIONS = [
  'Immersive : grandes photos, haut de page plein écran, défilement mis en scène (parallaxe, apparitions, fond qui change de couleur), sensation de luxe accessible.',
  'Audacieuse : la typographie est le décor (titres immenses, texte qui glisse ou se dévoile), couleurs franches en aplats, bandeau défilant, rythme énergique.',
  'Raffinée : contrastes forts (fond sombre ou très clair), détails animés délicats (survols, soulignés, reflets, calques de couleur qui se mélangent), beaucoup d’air.',
];

/**
 * Sites de la bibliothèque pour les modèles sur mesure, du plus utile au moins utile :
 * les plus animés d'abord, du même métier de préférence. tirage change l'ordre d'une génération
 * à l'autre parmi les meilleurs ; eviter : sites de la génération d'avant (en dernier).
 */
export function classerSitesAnimes(sites, { metier = '', eviter = [], tirage = 0, actuels = new Set() } = {}) {
  const avant = new Set(eviter || []);
  const out = [];
  for (const e of Object.values(sites || {})) {
    if (!e?.id || e.source === 'actuel' || actuels.has(e.id)) continue;
    if (e.visiteLe && Date.now() - Date.parse(e.visiteLe) > FRAICHEUR_JOURS * 86400_000) continue;
    const niv = e.effets?.niveau;
    const ms = e.metiers || [];
    const proche = metier && ms.includes(metier) ? 2 : ms.some((m) => (VOISINS[metier] || []).includes(m)) ? 1 : 0;
    let s = (niv === 'spectaculaire' ? 6 : niv === 'anime' ? 3 : 0) + Math.min(4, (e.effets?.score || 0) / 4) + proche * 1.5 + ((e.note || 3) + (e.originalite || 3)) / 2;
    if (avant.has(e.id)) s -= 12;
    // Un peu de hasard d'une génération à l'autre
    s += ((hashString(`${tirage}|${e.id}`) >>> 0) % 100) / 60;
    out.push({ e, s });
  }
  return out.sort((a, b) => b.s - a.s).map((x) => x.e);
}

export async function siteDuModele(brief, { rang = 0, dossier = null, eviter = [], tirage = 0 } = {}) {
  const idx = await getInspirationIndex().catch(() => null);
  const actuels = new Set((dossier?.inspiration?.candidats || []).filter((c) => c?.source === 'actuel').map((c) => c.siteId));
  const metier = brief.sector && brief.sector !== 'autre' ? brief.sector : '';
  const l = classerSitesAnimes(idx?.sites || {}, { metier, eviter, tirage, actuels });
  if (!l.length) return null;
  const e = l[rang % Math.min(l.length, Math.max(NB_SUR_MESURE, rang + 1))];
  const fiche = await getFicheSite(e.id).catch(() => null);
  return fiche ? { e, fiche } : { e, fiche: null };
}

// Ce que l'IA sait du site d'inspiration (sans son nom : elle ne doit pas le citer au client)
export function texteSite(fiche, e = {}) {
  const a = fiche?.analyse || {};
  const L = [];
  if (a.resume) L.push(`Ce qu'il fait bien : ${a.resume}`);
  if (a.ambiance?.length) L.push(`Ambiance : ${a.ambiance.join(', ')}.`);
  if (a.palette?.length) L.push(`Couleurs : ${a.palette.map((p) => `${p.hex} (${p.usage})`).join(', ')}.`);
  if (a.typographies) L.push(`Typographies : titres ${a.typographies.titres}, texte ${a.typographies.texte}.`);
  if (a.miseEnPage?.length) L.push(`Mise en page :\n${a.miseEnPage.map((x) => `- ${x}`).join('\n')}`);
  if (a.trouvailles?.length) L.push(`Trouvailles :\n${a.trouvailles.map((t) => `- ${t.titre} : ${t.description}`).join('\n')}`);
  if (a.atouts?.length) L.push(`Atouts : ${a.atouts.join(' ; ')}.`);
  const eff = fiche?.releve?.effets || null;
  if (eff) L.push(`Effets relevés en faisant défiler la page :\n${lignesEffets(eff).map((x) => `- ${x}`).join('\n')}`);
  else if (e.effets?.liste?.length) L.push(`Effets relevés : ${e.effets.liste.join(', ')}.`);
  return L.join('\n');
}

// Ce que le client a déjà comme textes (pour doser la mise en page), sans tout recopier
export function texteContenu(content = {}, brief = {}) {
  const c = content || {};
  const L = [];
  if (c.hero?.headline || c.brand?.tagline) L.push(`Accroche prévue : « ${c.hero?.headline || c.brand?.tagline} »`);
  L.push(`Offres : ${(c.services || []).length} (${(c.services || []).slice(0, 8).map((s) => s.name).join(', ')})${(c.services || []).some((s) => s.price !== null && s.price !== undefined && s.price !== '') ? ', avec prix' : ', sans prix'}.`);
  L.push(`Points forts : ${(c.highlights || []).length}. Étapes : ${(c.process?.steps || []).length}. Valeurs : ${(c.about?.values || []).length}. Questions fréquentes : ${(c.faq || []).length}.`);
  const avis = String(brief.reviews || '').split(/\n/).filter((x) => x.trim()).length;
  L.push(`Avis clients : ${avis}${avis ? '' : ' (n’affiche pas de bloc d’avis, ou entoure-le de {{#avis}}…{{/avis}})'}.`);
  if (brief.siteType === 'boutique') L.push(`Boutique en ligne : ${(c.products || []).length} produits.`);
  L.push(`Téléphone : ${brief.phone ? 'oui' : 'non'}. Adresse : ${brief.address ? 'oui' : 'non'}. Horaires : ${brief.hours ? 'oui' : 'non'}.`);
  return L.join('\n');
}

export const SYSTEM_SUR_MESURE = `Tu es directeur artistique et intégrateur web dans une agence française qui crée des sites pour des petits commerces et indépendants. Tu dessines une page d'accueil « plein la vue » : effets, animations, jeux de couleurs, une vraie identité, mais toujours lisible, rapide et belle sur téléphone. Rien de « lambda », rien qui ressemble à un thème générique.

Tu écris trois choses : le HTML du contenu de la page d'accueil, son CSS, et si besoin un petit script d'effets. Le menu (logo, liens, bouton) et le pied de page existent déjà autour de ta page : ne les écris pas.

LES TEXTES
- Tu n'écris AUCUN texte du client : tu poses des repères que le site remplit avec ses vrais textes (le client peut les modifier ensuite). N'invente ni chiffre, ni date, ni prix, ni nom, ni avis.
- Tu peux écrire en dur seulement de petits mots de décor de 1 à 3 mots (« Découvrir », « Voir la carte », « 01 »…).
- Pas de petites étiquettes en capitales espacées au-dessus de chaque titre (cela fait « site fait par une IA »).
- Les repères disponibles :
${aideReperes()}

LE HTML
- Tout ton HTML est placé dans <div class="sm">…</div> ; commence directement par tes sections (4 à 7), avec <section>, <h1> (un seul, pour {{accroche}}), <h2>, <p>, <ul>, <figure>, <img>, <a>, <svg> décoratifs…
- Pas de <script>, <style>, <form>, <button>, <iframe>, ni d'attribut on… ; liens et images uniquement par les repères.
- Chaque <img> : src="{{photo:N}}" alt="{{photo_alt:N}}" (ou {{photo}} / {{photo_alt}} dans une boucle d'offres ou de produits).

LE CSS
- Chaque règle commence par .sm (ex. .sm .heros h1 {…}). Tu peux aussi habiller .site-header et .site-footer pour qu'ils s'accordent à ta page.
- Les polices choisies sont déjà chargées : utilise var(--font-display) pour les titres et var(--font-body) pour le texte. Couleurs : utilise tes propres valeurs ou var(--bg), var(--surface), var(--text), var(--primary), var(--accent).
- Téléphone d'abord : tout doit rester beau et lisible à 375 px de large (clamp(), grilles qui passent sur une colonne, @media (max-width: 760px)). Jamais de hauteur fixe qui coupe un texte ; les textes peuvent être plus longs que prévu.
- Texte toujours lisible : contraste d'au moins 4,5 contre 1 avec son fond (voile sombre sur les photos si du texte est posé dessus).
- Pas de @import ni de @font-face, pas d'url() sauf url({{photo:N}}).

LES EFFETS
- Effets intégrés, toujours fiables (à préférer) :
  - data-apparait sur un élément : il reçoit la classe est-visible quand il entre à l'écran. Écris l'état caché ainsi : .sm-js .sm [data-apparait]:not(.est-visible) {opacity:0; transform:…} et la transition sur .sm [data-apparait]. data-delai="150" décale son apparition (en millisecondes).
  - data-parallaxe="0.15" (de -0.5 à 0.5) : l'élément glisse plus lentement ou plus vite que la page (à mettre sur une image dans un cadre overflow:hidden).
  - data-progression : l'élément reçoit la variable --p, de 0 (il entre par le bas) à 1 (il sort par le haut), pour des effets liés au défilement en CSS (calc(var(--p) * …)). La page entière a --defil (0 à 1) sur html.
- Animations CSS (@keyframes) bienvenues : bandeau défilant, dégradé qui bouge, texte qui se dévoile, survols soignés, mix-blend-mode, backdrop-filter, sticky…
- Script facultatif (au plus ${LIMITES.js} caractères, sans commentaire) pour les effets que le CSS ne sait pas faire (curseur, aimant sur les boutons, lettres qui apparaissent une à une…). Il tourne une fois la page chargée et ne touche qu'aux éléments de .sm : querySelector, classList, style, dataset, textContent, createElement('span' ou 'div'), getBoundingClientRect, requestAnimationFrame, IntersectionObserver, matchMedia, addEventListener. Interdit (le script serait retiré) : réseau, stockage, cookies, navigation, innerHTML, eval, setTimeout avec du texte, les mots window[, document[, self, parent, top., location, navigator, import, constructor. Respecte prefers-reduced-motion.

LES POLICES : titres et texte, parmi exactement : ${nomsPolices().join(', ')}.

LA RÉPONSE (JSON) :
- nom : nom évocateur de ta création, 1 à 3 mots (ex. « Four à bois », « Nuit dorée »).
- pourquoi : 1 à 2 phrases adressées au client : pourquoi cette page lui va. Ne cite jamais un autre site ni une autre entreprise.
- polices : { titres, texte }.
- couleurs : { fond, surface, texte, principale, accent } en hexadécimal, accordées aux couleurs du client quand il en a donné.
- effets : les identifiants des effets utilisés, parmi : ${EFFETS.map((e) => e.id).join(', ')}.
- css, html, js (js peut être une chaîne vide).
Sois concis : HTML et CSS de ${Math.round(LIMITES.html / 1000) - 4} 000 caractères au plus chacun.`;

export function schemaSurMesure() {
  return {
    type: 'object',
    additionalProperties: false,
    required: ['nom', 'pourquoi', 'polices', 'couleurs', 'effets', 'css', 'html', 'js'],
    properties: {
      nom: { type: 'string' },
      pourquoi: { type: 'string' },
      polices: { type: 'object', additionalProperties: false, required: ['titres', 'texte'], properties: { titres: { type: 'string', enum: nomsPolices() }, texte: { type: 'string', enum: nomsPolices() } } },
      couleurs: {
        type: 'object',
        additionalProperties: false,
        required: ['fond', 'surface', 'texte', 'principale', 'accent'],
        properties: { fond: { type: 'string' }, surface: { type: 'string' }, texte: { type: 'string' }, principale: { type: 'string' }, accent: { type: 'string' } },
      },
      effets: { type: 'array', items: { type: 'string', enum: EFFETS.map((e) => e.id) } },
      css: { type: 'string' },
      html: { type: 'string' },
      js: { type: 'string' },
    },
  };
}

// Le message pour l'IA : le client, ses textes, la direction, le site d'inspiration et ses captures
export async function messageSurMesure(brief, content, { rang = 0, site = null, precedente = '' } = {}) {
  const { principale, secondaires } = marqueDe(brief);
  const couleurs = [principale, ...(secondaires || [])].filter(Boolean);
  const blocs = [];
  const txt = [
    `LE CLIENT\n${briefText(brief)}`,
    couleurs.length ? `Ses couleurs : ${couleurs.join(', ')} (la première est sa couleur principale).` : 'Il n’a pas donné de couleurs : choisis une palette qui lui ressemble.',
    `SES TEXTES (déjà écrits, tu les places avec les repères)\n${texteContenu(content, brief)}`,
    `LA DIRECTION DE CETTE PAGE\n${DIRECTIONS[rang % DIRECTIONS.length]}`,
    site?.fiche || site?.e
      ? `LE SITE QUI T'INSPIRE (captures jointes)\nInspire-toi de son ambiance, de ses effets, de son rythme et de ses couleurs, adaptés à ce client. Ne copie ni ses textes, ni son logo, ni sa page à l'identique : inspirer n'est pas copier.\n${texteSite(site.fiche, site.e)}`
      : 'Pas de site d’inspiration disponible : invente librement une page mémorable dans cette direction.',
    precedente ? `Ne refais pas la même chose que ta page précédente pour ce client : ${precedente}.` : '',
    'Dessine maintenant la page d’accueil.',
  ].filter(Boolean);
  const caps = (site?.fiche?.captures || []).filter((c) => c.nom === 'ecran' || c.nom === 'accueil').slice(0, 2);
  for (const c of caps) {
    const r = await readCapture(c.id).catch(() => null);
    if (r?.buffer?.length && r.buffer.length < 4.5 * 1024 * 1024) blocs.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: r.buffer.toString('base64') } });
  }
  blocs.push({ type: 'text', text: txt.join('\n\n') });
  return blocs;
}

// Nettoie la réponse de l'IA ; le « pourquoi » ne nomme jamais le site d'inspiration
export function finaliserSurMesure(out, site) {
  const nom = String(site?.e?.nom || site?.fiche?.analyse?.nom || '').trim();
  const dom = String(site?.e?.domaine || '').replace(/^www\./, '').split('.')[0];
  const brut = { ...(out || {}) };
  const cite = (s) => [nom, dom].filter((x) => x && x.length > 2).some((x) => String(s || '').toLowerCase().includes(x.toLowerCase()));
  if (cite(brut.pourquoi)) brut.pourquoi = '';
  if (cite(brut.nom)) brut.nom = '';
  if (site?.e?.id) brut.site = { id: site.e.id, nom: nom || site.e.domaine || '' };
  return nettoyerSurMesure(brut);
}
