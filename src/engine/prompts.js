// Consignes envoyées à l'IA. Utilisées par le serveur (API Claude) et par la démo.
import { ARCHETYPES, MOODS } from './archetypes.js';
import { ICON_NAMES } from './icons.js';
import { sectorLabel, GOALS, FEATURES, PAGES } from './questions.js';
import { CONSIGNE_ANTI_IA } from './lookia.js';
import { consigneReglages } from './reglages.js';
import { marqueDe } from './color.js';
import { sitesTexte } from './reference.js';

export const SYSTEM = `Tu es directeur artistique et rédacteur web senior dans une agence française qui crée des sites pour des TPE et des indépendants.
Tu écris en français, en vouvoyant le visiteur, avec des phrases courtes, concrètes et naturelles. Pas de jargon marketing creux (« leader », « excellence », « incontournable », « n°1 »), pas d'emojis.
Règle absolue : n'invente aucun fait vérifiable sur l'entreprise. Pas d'années d'expérience, de chiffres, de récompenses, de labels, de certifications, de noms de personnes, d'avis clients, d'adresses, de numéros, de délais ou de prix qui ne figurent pas dans le brief. Les informations présentes dans le brief (prix, délais, zone, horaires, engagements) peuvent être reprises telles quelles. Quand une information manque, reste général plutôt que d'inventer.
Écris au nom de l'entreprise avec « nous », sauf si la description est rédigée à la première personne du singulier (« je », « mon atelier ») : écris alors avec « je ».
${CONSIGNE_ANTI_IA}
Tu réponds toujours avec un seul objet JSON valide, sans texte autour.`;

const label = (list, id) => list.find((x) => x.id === id)?.label || id;

export function briefText(brief) {
  const L = [];
  const add = (k, v) => {
    if (v && String(v).trim()) L.push(`${k} : ${String(v).trim()}`);
  };
  add('Nom', brief.businessName);
  add('Secteur', sectorLabel(brief));
  add('Ville / zone', brief.city);
  add('Description', brief.description);
  add('Type de site', brief.siteType === 'boutique' ? 'Boutique en ligne' : 'Site vitrine');
  add('Objectif principal', label(GOALS, brief.goal));
  add('Pages', ['Accueil', ...(brief.pages || []).map((p) => label(PAGES, p)), 'Contact'].join(', '));
  add('Fonctionnalités', (brief.features || []).map((f) => label(FEATURES, f)).join(', '));
  add('Services listés par le client', brief.services ? '\n' + brief.services : '');
  if (brief.siteType === 'boutique') add('Produits listés par le client', brief.products ? '\n' + brief.products : '(aucun)');
  add('Points forts', brief.strengths);
  add('Ambiance souhaitée', (brief.moods || []).map((m) => label(MOODS, m)).join(', '));
  const { principale, secondaires } = marqueDe(brief);
  add('Couleur principale de la marque', principale);
  add('Couleurs secondaires de la marque', secondaires.join(', '));
  add('Public visé', brief.audience);
  add('Inspirations', brief.inspirations);
  add('Téléphone', brief.phone);
  add('E-mail', brief.email);
  add('Adresse', brief.address);
  add('Horaires', brief.hours ? '\n' + brief.hours : '');
  return L.join('\n');
}

// Couleurs de marque : le site les reprend telles quelles (principale = boutons et liens,
// secondaires = accents et fonds de blocs) ; l'IA en tient compte pour le choix des directions et du fond
function consigneCouleurs(brief) {
  const { principale, secondaires } = marqueDe(brief);
  if (!principale) return '';
  return `
Couleurs : le site reprendra les couleurs de marque du client (${[principale, ...secondaires].join(', ')}). La 1re sert aux boutons et aux liens${secondaires.length ? ', les suivantes aux touches de couleur et aux fonds de certains blocs' : ''}. Privilégie les directions et le fond ("clair" ou "sombre") qui mettent ces couleurs en valeur.`;
}

// Nouvelle génération : la série précédente (directions dans l'ordre, accroches) pour en proposer une autre
export function consignePrecedents(precedents) {
  const ids = new Set(ARCHETYPES.map((a) => a.id));
  const liste = (Array.isArray(precedents) ? precedents : [])
    .filter((m) => m && ids.has(m.archetype))
    .slice(0, 12)
    .map((m) => ({ archetype: m.archetype, headline: String(m.headline || '').replace(/\s+/g, ' ').replace(/[<>]/g, '').trim().slice(0, 120) }));
  if (!liste.length) return '';
  const absents = ARCHETYPES.map((a) => a.id).filter((id) => !liste.some((m) => m.archetype === id));
  return `
Nouvelle proposition : le client a déjà vu une première série. Elle contenait, dans cet ordre :
${liste.map((m) => `- ${m.archetype}${m.headline ? ` : « ${m.headline} »` : ''}`).join('\n')}
Propose une série renouvelée :
- un autre classement : la première direction de la série précédente n'est plus en tête ;
${absents.length ? `- reprends ${absents.length > 1 ? 'les directions' : 'la direction'} écartée${absents.length > 1 ? 's' : ''} la fois d'avant (${absents.join(', ')}) si ${absents.length > 1 ? 'elles conviennent' : 'elle convient'} au brief ;
` : ''}- des accroches entièrement nouvelles : autres angles, autres mots, aucune reprise des accroches ci-dessus ;
- d'autres réglages de mise en forme (titre, interligne, espace, boutons) quand plusieurs choix conviennent.`;
}

function conceptsPrompt(brief, reperes = '', precedents = [], sites = []) {
  const blocSites = sitesTexte(sites);
  const nSites = Math.min(10, (Array.isArray(sites) ? sites : []).filter((r) => r?.id).length);
  const catalog = ARCHETYPES.map((a) => `- ${a.id} : ${a.name} — ${a.pitch}`).join('\n');
  return `Voici le brief d'un client qui veut un site internet :
<brief>
${briefText(brief)}
</brief>

Voici les 12 directions artistiques disponibles (identifiant : description) :
${catalog}

Tâche : choisis les 10 directions les plus adaptées à ce client, classées de la plus pertinente à la moins pertinente, en tenant compte de son secteur, de son public et de l'ambiance demandée. Pour chacune, écris l'accroche de la page d'accueil, pensée pour cette direction.

Contraintes :
- 10 identifiants différents, pris uniquement dans la liste.
- headline : 3 à 9 mots. Chaque accroche prend un angle différent (bénéfice client, savoir-faire, émotion, proximité, rapidité, qualité, plaisir…). Aucune répétition d'une accroche à l'autre. Point d'exclamation seulement pour « ludique ».
- subheadline : une phrase de 12 à 25 mots, concrète, qui précise l'offre.
- cta : 1 à 4 mots, un verbe d'action cohérent avec l'objectif principal (ex. « Réserver une table », « Demander un devis », « Voir la boutique », « Nous appeler »).
- why : une phrase de 20 mots maximum qui explique au client pourquoi cette direction lui correspond.
${blocSites ? `
${blocSites}

Pour les ${nSites} premières propositions, chacune d'après son site :
- site : le numéro du site dont elle s'inspire (1 pour la première, 2 pour la deuxième…), chaque numéro une seule fois.
- archetype : la direction la plus proche de ce site (son ambiance, son allure, sa mise en page) ; si elle est déjà prise par une proposition précédente, la suivante la plus proche.
- headline, subheadline et cta prennent le ton et l'esprit de ce site, appliqués aux faits du brief : un site sobre et chic donne une accroche courte et posée, un site joyeux une accroche vive, un site technique une accroche précise.
- why : reste écrit pour le client, qui le lira : ne nomme jamais le site ; dis ce que la proposition lui apporte.
- reglages : proches de l'allure de ce site (titres grands ou discrets, espace, boutons, fond clair ou sombre).
Ne reprends aucun texte, slogan, nom ni prix de ces sites : seulement leur esprit.${nSites < 10 ? `
Les propositions suivantes n'ont pas de site : "site": 0.` : ''}
` : ''}${reperes ? `\n${reperes}\n` : ''}${consigneReglages(Boolean(reperes))}${consigneCouleurs(brief)}${consignePrecedents(precedents)}

Réponds uniquement avec ce JSON :
{"models":[{${blocSites ? '"site":1,' : ''}"archetype":"epure","headline":"…","subheadline":"…","cta":"…","why":"…","reglages":{"titre":1,"texte":17,"interligne":1.62,"espace":1,"boutons":"style","fond":"style"}}]}`;
}

function corePrompt(brief) {
  return `Rédige les contenus principaux du site de ce client :
<brief>
${briefText(brief)}
</brief>

Règles :
- Si le client a listé des services, reprends exactement leurs noms, dans le même ordre, avec leur prix s'il est indiqué (sinon "price": null), et ajoute seulement une description. Sinon, propose 3 à 6 services typiques de son activité avec "price": null.
- L'histoire (about.story) reformule et développe le brief, sans inventer de date, de lieu, de personne ni de chiffre.
- Les atouts (highlights) s'appuient sur les points forts et la description du brief.
- "icon" : choisis parmi ${ICON_NAMES.join(', ')}.
- imageKeywords : 4 courtes expressions de recherche EN ANGLAIS pour trouver des photos d'illustration réalistes (ex. "artisan bakery bread").

Réponds uniquement avec ce JSON :
{
  "brand": {"tagline": "phrase de marque de 4 à 8 mots", "short": "présentation de l'activité en une phrase"},
  "highlightsTitle": "titre de la section des atouts, 3 à 6 mots",
  "highlightsIntro": "une phrase, ou chaîne vide",
  "highlights": [{"title": "2 à 4 mots", "text": "une phrase", "icon": "…"}],
  "servicesTitle": "titre de la section services, 2 à 5 mots",
  "servicesIntro": "une phrase",
  "services": [{"name": "…", "description": "une ou deux phrases", "price": null, "icon": "…"}],
  "about": {"title": "…", "intro": "deux phrases", "quote": "une phrase forte qui résume l'état d'esprit", "story": ["paragraphe", "paragraphe", "paragraphe"], "valuesTitle": "…", "values": [{"title": "…", "text": "…", "icon": "…"}]},
  "statement": "un court manifeste de 20 à 35 mots qui dit ce qui compte pour l'entreprise, sans reprendre la présentation",
  "process": {"title": "3 à 6 mots", "intro": "une phrase ou chaîne vide", "steps": [{"title": "2 à 4 mots", "text": "une phrase"}]},
  "galleryTitle": "titre de la galerie photo, 2 à 5 mots",
  "ctaBand": {"title": "5 à 8 mots", "text": "une phrase"},
  "seo": {"title": "60 caractères maximum", "description": "155 caractères maximum"},
  "imageKeywords": ["…", "…", "…", "…"],
  "imagePrompts": [{"prompt": "…", "alt": "…"}]
}
Mets 3 ou 4 atouts et 3 valeurs.
process : 3 ou 4 étapes qui décrivent comment se passe concrètement une prestation ou une commande avec ce client, dans l'ordre chronologique, sans délai ni prix inventés.
imagePrompts : 8 descriptions EN ANGLAIS de photos réalistes pour illustrer ce site, dans cet ordre précis :
1. vue d'ensemble large et lumineuse du lieu ou de l'univers de l'activité ;
2. gros plan sur les mains et le geste du savoir-faire ;
3. nature morte des produits ou du résultat du travail, vue de dessus ;
4. scène d'ambiance avec des clients vus de dos ou de loin ;
5. détail de matière ou de texture, cadrage vertical ;
6. l'activité en action, plan moyen ;
7. un détail du décor ou de l'environnement, cadrage vertical ;
8. le produit ou le service phare mis en valeur.
40 mots maximum chacune, très concrètes et visuelles, avec une lumière et une palette cohérentes entre elles. Pas de texte, d'enseigne, de logo ni de visage reconnaissable en gros plan. "alt" : une courte description en français de l'image, utilisée aussi comme légende.`;
}

function pagesPrompt(brief) {
  const shop = brief.siteType === 'boutique';
  return `Rédige les pages secondaires du site de ce client :
<brief>
${briefText(brief)}
</brief>

À rédiger :
- faq : 5 questions que ses clients se posent vraiment, avec des réponses de 1 à 3 phrases. Appuie-toi sur le brief (horaires, adresse, contact, fonctionnement). Si une information manque, réponds de façon générale et invite le visiteur à prendre contact : n'invente ni tarif, ni délai, ni condition.
- contact : un titre, une phrase d'introduction et un titre de formulaire (2 à 4 mots).${
    shop
      ? `
- products : si le client a listé des produits, reprends-les tous exactement (nom, et prix en nombre, ou null s'il manque) et ajoute une description de 12 mots maximum, une catégorie (1 ou 2 mots, 2 à 4 catégories au total) et "badge": null. S'il n'en a listé aucun, propose 6 produits d'exemple plausibles avec un prix indicatif (nombre).
- productsTitle et productsIntro pour la page boutique.`
      : ''
  }

Réponds uniquement avec ce JSON :
{
  "faqIntro": "une phrase",
  "faq": [{"q": "…", "a": "…"}],
  "contact": {"title": "…", "intro": "…", "formTitle": "…"}${shop ? ',\n  "productsTitle": "…",\n  "productsIntro": "…",\n  "products": [{"name": "…", "description": "…", "price": 24, "category": "…", "badge": null}]' : ''}
}`;
}

export const PARTS = ['concepts', 'core', 'pages'];

// Pistes de l'agent d'inspiration (texte déjà prêt, voir engine/inspiration.js) : placées juste après le brief
function avecInspiration(user, part, inspiration) {
  if (!inspiration) return user;
  const consigne =
    part === 'concepts'
      ? "\nQuand une direction conseillée par les pistes d'inspiration convient au brief, classe-la parmi les premières. Les accroches restent les tiennes."
      : '';
  return user.replace('</brief>\n', `</brief>\n\n${inspiration}${consigne}\n`);
}

export function buildPrompt(part, brief, { inspiration = '', reperes = '', precedents = [], sites = [] } = {}) {
  switch (part) {
    case 'concepts':
      return { system: SYSTEM, user: avecInspiration(conceptsPrompt(brief, reperes, precedents, sites), part, inspiration), maxTokens: 16000 };
    case 'core':
      return { system: SYSTEM, user: avecInspiration(corePrompt(brief), part, inspiration), maxTokens: 16000 };
    case 'pages':
      return { system: SYSTEM, user: avecInspiration(pagesPrompt(brief), part, inspiration), maxTokens: 16000 };
    default:
      throw new Error('Partie inconnue : ' + part);
  }
}

// Version en un seul texte (pour les environnements sans « system prompt »)
export function buildSinglePrompt(part, brief, options = {}) {
  const p = buildPrompt(part, brief, options);
  return `${p.system}\n\n${p.user}`;
}
