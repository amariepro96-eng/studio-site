// Agent d'inspiration : quand un questionnaire arrive, il cherche des sites remarquables du même
// métier (et ceux que le client aime), les visite avec un navigateur sans écran, fait des captures,
// relève leurs fonctionnalités, les fait analyser par Claude (vision), puis rédige des pistes pour
// ce client. Les pistes nourrissent la génération des 10 modèles ; les fiches forment une
// bibliothèque commune (page Inspiration), réutilisée d'un client à l'autre du même métier.
//
// Le travail se fait par étapes de moins de 5 minutes (limite d'une fonction Vercel) : l'agent se
// relance lui-même tant qu'il reste des sites à voir, et la surveillance (toutes les 5 minutes)
// reprend un dossier resté en plan. Rien n'est jamais copié : les sites servent d'idées.
import crypto from 'node:crypto';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import {
  getClient, updateClient, getSettings, getInspirationIndex, updateInspirationIndex, getInspirationAttente, updateInspirationAttente,
  getFicheSite, saveFicheSite, saveCapture, storageMode,
} from './store.js';
import { signer } from './securite.js';
import { ouvrirNavigateur, visiterSite, VisiteError } from './navigateur.js';
import {
  FONCTIONNALITES, IDS_FONCTIONNALITES, ARCHETYPE_IDS, normaliserUrl, domaineDe, adressesDansTexte, estUnSiteEntreprise, enCoursInspiration,
  ANGLES_COLLECTE, angleCollecte,
} from '../engine/inspiration.js';
import { SECTORS, sectorLabel } from '../engine/questions.js';
import { ARCHETYPES, MOODS } from '../engine/archetypes.js';
import { TRAMES_INSPIRATION, DESCRIPTIONS_TRAMES } from '../engine/trames.js';
import { parseJsonLoose } from '../engine/util.js';
import { resumeDesign, reperesDe, lignesReperes, niveauFrequentation } from '../engine/mesures.js';
import { lignesEffets, resumeEffets } from '../engine/effets.js';
import { rangTranco } from './frequentation.js';

export const MAX_SITES_CLIENT = 4; // sites cités par le client
export const MAX_SITES_RECHERCHE = 5; // nouveaux sites du métier trouvés à chaque dossier
export const MAX_SITES_REUTILISES = 4; // fiches déjà dans la bibliothèque, pour le même métier
export const MAX_SITES_LEADERS = 2; // sites parmi les plus visités du métier (mesures de mise en forme)
// Bibliothèque bien fournie pour le métier (collecte en amont) : on y pioche davantage, on cherche moins
export const SEUIL_BIBLIOTHEQUE_RICHE = 10;
export const MAX_SITES_BIBLIOTHEQUE = 6;
export const MAX_SITES_RECHERCHE_RICHE = 2;
const FRAICHEUR_JOURS = 365; // au-delà, un site est revisité
const BAIL_MS = 6 * 60_000; // un passage de l'agent bloque les autres pendant 6 minutes au plus
// Un passage tient dans les 5 minutes d'une fonction Vercel : visite ≤ 75 s, analyse ≤ 75 s
const DEBUT_SITE_MAX_MS = 120_000; // après 2 minutes de travail, plus de nouveau site dans ce passage
const SYNTHESE_MAX_MS = 200_000; // la synthèse ne commence pas après 3 min 20
const SITE_MAX_MS = 75_000;
const IA_MAX_MS = 75_000;
const MAX_PASSAGES = 14;

export class InspirationError extends Error {
  constructor(message, code = 'failed') {
    super(message);
    this.code = code;
  }
}

const S = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const liste = (v, n, max) => (Array.isArray(v) ? v.map((x) => S(x, max)).filter(Boolean).slice(0, n) : []);
const maintenant = () => new Date().toISOString();

// Identifiant stable d'un site : domaine (sans www) + chemin
export function siteIdDe(url) {
  let chemin = '/';
  try {
    chemin = new URL(url).pathname.replace(/\/+$/, '') || '/';
  } catch {}
  return crypto.createHash('sha256').update('inspiration:' + domaineDe(url) + chemin).digest('hex').slice(0, 16);
}

export function inspirationDisponible() {
  const cfg = config();
  const missing = [];
  if (!cfg.apiKey) missing.push('ANTHROPIC_API_KEY');
  if (storageMode() === 'none') missing.push('stockage Blob');
  return { configured: missing.length === 0, missing };
}

// ---------- Claude ----------
function claude() {
  const cfg = config();
  if (!cfg.apiKey) throw new InspirationError('La clé Claude n’est pas configurée (ANTHROPIC_API_KEY).', 'no_key');
  return new Anthropic({
    apiKey: cfg.apiKey,
    maxRetries: 2,
    timeout: 150_000,
    ...(cfg.workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': cfg.workspaceId } } : {}),
  });
}

function erreurClaude(e, quoi) {
  if (e instanceof InspirationError) return e;
  const status = e?.status;
  const message = String(e?.message || '');
  console.error('[inspiration]', quoi, status || '-', message.slice(0, 300));
  if (status === 401 || status === 403) return new InspirationError('La clé Claude a été refusée par Anthropic (ANTHROPIC_API_KEY).', 'auth');
  if (status === 400 && /credit|balance|billing/i.test(message)) return new InspirationError('Le crédit API Claude est épuisé : l’agent reprendra au prochain essai.', 'credit');
  if (status === 404) return new InspirationError('Le modèle Claude configuré est introuvable (CLAUDE_MODEL).', 'model');
  if (status === 429 || status === 529 || status === 503 || status === 500) return new InspirationError('Claude est momentanément surchargé.', 'overloaded');
  return new InspirationError(`L’IA n’a pas pu ${quoi}.`, 'failed');
}

const texteDe = (msg) =>
  (msg?.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');

// Réponse JSON imposée par un schéma quand le modèle le permet, sinon demandée dans la consigne
async function demanderJson(client, params, schema, quoi) {
  const cfg = config();
  const base = { model: cfg.model, ...params };
  const options = { timeout: IA_MAX_MS, maxRetries: 1 };
  let msg;
  try {
    try {
      msg = await client.messages.create(schema ? { ...base, output_config: { format: { type: 'json_schema', schema } } } : base, options);
    } catch (e) {
      if (schema && e?.status === 400 && /output_config|json_schema|schema|format/i.test(String(e?.message))) msg = await client.messages.create(base, options);
      else throw e;
    }
  } catch (e) {
    throw erreurClaude(e, quoi);
  }
  if (msg.stop_reason === 'refusal') throw new InspirationError(`L’IA a refusé de ${quoi}.`, 'refused');
  try {
    return parseJsonLoose(texteDe(msg));
  } catch {
    throw new InspirationError(`La réponse de l’IA était illisible (${quoi}).`, 'invalid_json');
  }
}

function resumeBrief(b) {
  const moods = (b.moods || []).map((m) => MOODS.find((x) => x.id === m)?.label || m).join(', ');
  return [
    `Entreprise : ${S(b.businessName, 120)}`,
    `Métier : ${sectorLabel(b) || 'non précisé'}`,
    b.city ? `Ville / zone : ${S(b.city, 120)}` : '',
    b.description ? `Activité : ${S(b.description, 700)}` : '',
    b.siteType === 'boutique' ? 'Type de site : boutique en ligne' : 'Type de site : site vitrine',
    moods ? `Ambiance souhaitée : ${moods}` : '',
    b.audience ? `Public : ${S(b.audience, 200)}` : '',
    b.strengths ? `Ce qui le différencie : ${S(b.strengths, 400)}` : '',
  ]
    .filter(Boolean)
    .join('\n');
}

// ---------- 1. Trouver les sites ----------
function consigneRecherche(b, { combien, leaders = 0, connus, webOk }) {
  const cites = S(b.inspirations, 600);
  return `Tu aides une agence web française à trouver de l'inspiration avant de créer le site d'un client.

<client>
${resumeBrief(b)}
</client>
${cites ? `\nSites ou marques que le client aime : « ${cites} »\n` : ''}
Tâches :
${cites ? `1. Pour chaque site ou marque cité par le client, donne l'adresse de son site officiel (source "client"). Jamais une page Facebook, Instagram ou d'annuaire : si la marque n'a pas de site à elle, laisse-la de côté.\n2.` : '1.'} Trouve ${combien} sites internet remarquables d'entreprises indépendantes du même métier (source "metier") : beaux, actuels, faciles à utiliser sur téléphone, avec de bonnes idées (présentation des produits ou des prestations, réservation, mise en valeur du savoir-faire, de l'équipe, du lieu…). Varie les styles. Au moins 3 en France, 1 ou 2 à l'étranger.
- Évite les concurrents directs ${b.city ? `de ${S(b.city, 60)} et de ses environs` : 'de la même ville'}, les chaînes et franchises, les annuaires, places de marché, réseaux sociaux et pages de plateformes (Planity, TheFork, Doctolib, Uber Eats…).${
    leaders
      ? `\n${cites ? '3.' : '2.'} Trouve aussi ${leaders} site${leaders > 1 ? 's' : ''} parmi les plus visités de ce métier en France (source "leader") : enseignes nationales, réseaux ou grosses entreprises du secteur, dont le site attire beaucoup de visiteurs chaque mois. Ici les chaînes et franchises sont acceptées : ces sites servent à mesurer la mise en forme qui marche auprès du grand public (tailles de texte, espacements, couleurs, boutons). Toujours pas d'annuaire, de place de marché ni de plateforme.`
      : ''
  }
- Donne l'adresse de la page d'accueil du site, telle qu'elle existe aujourd'hui.${connus.length ? `\n- Ces sites sont déjà connus, ne les redonne pas : ${connus.slice(0, 40).join(', ')}.` : ''}${
    webOk ? '\n- Vérifie avec la recherche web que chaque site existe et est en ligne.' : '\n- Tu n’as pas accès à internet : ne propose que des sites dont tu es sûr de l’adresse.'
  }

Réponds uniquement avec ce JSON :
{"sites":[{"url":"https://…","nom":"…","source":"${[cites ? 'client' : '', 'metier', leaders ? 'leader' : ''].filter(Boolean).join('|')}","pourquoi":"une phrase : ce qu'il a d'inspirant"}]}`;
}

async function appelRecherche(client, b, opts) {
  const cfg = config();
  const lieu = opts.france === false ? {} : { user_location: { type: 'approximate', country: 'FR', timezone: 'Europe/Paris' } };
  // Outil de recherche récent (il trie lui-même les pages avant de les lire : plus rapide et plus juste) ;
  // l'ancien reste en relais si le modèle configuré ne le connaît pas
  const outil = (type) => (opts.webOk ? [{ type, name: 'web_search', max_uses: opts.maxRecherches || 8, ...lieu }] : undefined);
  const contenu = opts.consigne ? opts.consigne(opts) : consigneRecherche(b, opts);
  const essayer = async (tools) => {
    const messages = [{ role: 'user', content: contenu }];
    let msg;
    for (let tour = 0; tour < 4; tour++) {
      msg = await client.messages.create({ model: cfg.model, max_tokens: 4000, messages, ...(tools ? { tools } : {}) }, { timeout: 120_000, maxRetries: 1 });
      if (msg.stop_reason !== 'pause_turn') break;
      // Recherche longue mise en pause par l'API : on renvoie la réponse telle quelle pour qu'elle continue
      messages.push({ role: 'assistant', content: msg.content });
    }
    return parseJsonLoose(texteDe(msg));
  };
  if (!opts.webOk) return essayer(undefined);
  try {
    return await essayer(outil(OUTIL_RECHERCHE));
  } catch (e) {
    if (!(e?.status === 400 && /web_search_2026|tool|not supported|unsupported|unknown/i.test(String(e?.message || '')))) throw e;
    console.warn('[inspiration] outil de recherche récent refusé, ancien outil :', String(e?.message || '').slice(0, 160));
    return essayer(outil(OUTIL_RECHERCHE_RELAIS));
  }
}
const OUTIL_RECHERCHE = 'web_search_20260318';
const OUTIL_RECHERCHE_RELAIS = 'web_search_20250305';

// Erreur de lecture du JSON (pas d'erreur de l'API) : message clair
const illisible = (e) => !e?.status && /JSON|illisible/i.test(String(e?.message || ''));

export async function rechercherSites(b, { combien = MAX_SITES_RECHERCHE, leaders = 0, connus = [] } = {}) {
  const client = claude();
  let data;
  let recherche = 'web';
  let note = '';
  try {
    data = await appelRecherche(client, b, { combien, leaders, connus, webOk: true });
  } catch (e) {
    if (illisible(e)) throw new InspirationError('La réponse de l’IA était illisible (recherche).', 'invalid_json');
    if (!(e?.status === 400 && /web.?search/i.test(String(e?.message || '')))) throw erreurClaude(e, 'chercher les sites');
    // Recherche web coupée dans la console Claude : propositions de mémoire, vérifiées à la visite
    recherche = 'memoire';
    note = 'Recherche web désactivée dans la console Claude (platform.claude.com › Settings › Capabilities) : sites proposés de mémoire par l’IA, sans vérification.';
    try {
      data = await appelRecherche(client, b, { combien, leaders, connus, webOk: false });
    } catch (e2) {
      if (illisible(e2)) throw new InspirationError('La réponse de l’IA était illisible (recherche).', 'invalid_json');
      throw erreurClaude(e2, 'chercher les sites');
    }
  }
  const vus = new Set(connus.map(domaineDe));
  const sites = [];
  for (const x of Array.isArray(data?.sites) ? data.sites : []) {
    const url = normaliserUrl(x?.url);
    if (!url || !estUnSiteEntreprise(url)) continue;
    const d = domaineDe(url);
    if (vus.has(d)) continue;
    vus.add(d);
    const source = x.source === 'client' ? 'client' : x.source === 'leader' && leaders ? 'leader' : 'metier';
    sites.push({ url, nom: S(x.nom, 80) || d, source, pourquoi: S(x.pourquoi, 200) });
  }
  return { sites, recherche, note };
}

// ---------- 1 bis. Collecte en amont : sites remarquables d'un métier, sans client ----------
// Consigne libre de l'agence (métier précis, style, ville, sites à visiter…) : elle passe avant le reste
function blocConsigne(consigne) {
  if (!consigne) return '';
  return `\nCe que l'agence cherche (à respecter en priorité ; si elle cite une ville, une région ou un pays, cherche là plutôt qu'à l'endroit ci-dessus ; si elle cite un style, choisis des sites de ce style ; si elle cite des sites, trouve des sites qui leur ressemblent, sans redonner ces adresses) : « ${consigne} »`;
}
// Deux recherches partent en même temps pour un métier : la seconde passe par d'autres chemins,
// pour que les deux ne trouvent pas les mêmes sites
const PISTE_AUTRES_CHEMINS = `\nCette recherche tourne en même temps qu'une autre plus directe : passe par d'autres chemins (articles « les plus beaux sites de… », galeries, presse, annuaires de créateurs, villes moins évidentes) pour trouver des sites différents.`;
function consigneCollecte({ metier, specialite, consigneAgence: consigne, angle, combien, connus, webOk, piste }) {
  const a = angleCollecte(angle) || ANGLES_COLLECTE[0];
  const label = SECTORS.find((s) => s.id === metier)?.label || metier;
  if (a.leaders) return consigneLeaders({ label, specialite, consigne, a, combien, connus, webOk, piste });
  return `Tu aides une agence web française à constituer une bibliothèque d'inspiration : des sites internet remarquables, authentiques et uniques, classés par métier. Elle s'en sert pour créer des sites originaux à ses clients (jamais pour copier).

Métier : ${label}${specialite ? `\nSpécialité visée cette fois : ${specialite}` : ''}
Où chercher cette fois : ${a.consigne}${blocConsigne(consigne)}${piste === 'autres-chemins' ? PISTE_AUTRES_CHEMINS : ''}

Trouve ${combien} sites internet d'entreprises indépendantes de ce métier${specialite ? ' (de préférence de cette spécialité)' : ''} :
- authentiques : une vraie identité (vraies photos, ton personnel, mise en page pensée pour l'entreprise), pas un thème générique ;
- beaux, actuels, agréables sur téléphone ;
- avec des fonctionnalités ou des idées de présentation intéressantes (réservation, configurateur, carte interactive, avant/après, horaires en direct, etc.) ;
- variés entre eux : styles, ambiances, tailles d'entreprise.
- Évite les chaînes et franchises, les annuaires, places de marché, réseaux sociaux, pages de plateformes (Planity, TheFork, Doctolib…), les sites de démonstration de thèmes${metier === 'tech' || metier === 'photo' || metier === 'conseil' ? '' : ' et les sites d’agences web'}.
- Donne l'adresse de la page d'accueil du site de l'entreprise elle-même, telle qu'elle existe aujourd'hui.${connus.length ? `\n- Ces sites sont déjà dans la bibliothèque, ne les redonne pas : ${connus.slice(0, 120).join(', ')}.` : ''}${
    webOk ? '\n- Vérifie avec la recherche web que chaque site existe et est en ligne.' : '\n- Tu n’as pas accès à internet : ne propose que des sites dont tu es sûr de l’adresse.'
  }

Réponds uniquement avec ce JSON :
{"sites":[{"url":"https://…","nom":"…","pays":"…","pourquoi":"une phrase : ce qu'il a d'inspirant"}]}`;
}

// Les sites les plus visités d'un métier : ils servent surtout à mesurer la mise en forme qui marche
function consigneLeaders({ label, specialite, consigne, a, combien, connus, webOk, piste }) {
  return `Tu aides une agence web française à mesurer ce qui marche dans un métier : tailles de texte, espacements, couleurs, boutons. Pour cela, elle étudie les sites qui attirent le plus de visiteurs.

Métier : ${label}${specialite ? `\nSpécialité visée cette fois : ${specialite}` : ''}
Où chercher cette fois : ${a.consigne}${blocConsigne(consigne)}${piste === 'autres-chemins' ? '\nCette recherche tourne en même temps qu’une autre : cherche plutôt des réseaux et enseignes moins évidents que les tout premiers du classement.' : ''}

Trouve ${combien} sites internet d'entreprises de ce métier parmi les plus visités en France${specialite ? ' (de préférence de cette spécialité)' : ''} :
- des enseignes nationales, des réseaux, des franchises ou de grosses entreprises du secteur : ici c'est accepté, c'est même le but ;
- leur propre site (pas une page sur une plateforme) ;
- variés entre eux si possible : styles et tailles d'entreprise.
- Évite les annuaires, comparateurs, places de marché, réseaux sociaux et pages de plateformes (Planity, TheFork, Doctolib…).
- Donne l'adresse de la page d'accueil du site de l'entreprise elle-même, telle qu'elle existe aujourd'hui.${connus.length ? `\n- Ces sites sont déjà dans la bibliothèque, ne les redonne pas : ${connus.slice(0, 120).join(', ')}.` : ''}${
    webOk ? '\n- Vérifie avec la recherche web que chaque site existe et est en ligne.' : '\n- Tu n’as pas accès à internet : ne propose que des sites dont tu es sûr de l’adresse.'
  }

Réponds uniquement avec ce JSON :
{"sites":[{"url":"https://…","nom":"…","pays":"…","pourquoi":"une phrase : pourquoi il est très visité"}]}`;
}

export async function rechercherPourCollecte({ metier, specialite = '', consigne = '', angle = 'france', combien = 5, connus = [], piste = '' }) {
  const client = claude();
  const france = Boolean(angleCollecte(angle)?.france);
  const opts = { metier, specialite, consigne: consigneCollecte, angle, combien, connus, france, maxRecherches: 4, consigneAgence: consigne, piste };
  let data;
  let recherche = 'web';
  try {
    data = await appelRecherche(client, {}, { ...opts, webOk: true });
  } catch (e) {
    if (illisible(e)) throw new InspirationError('La réponse de l’IA était illisible (recherche).', 'invalid_json');
    if (!(e?.status === 400 && /web.?search/i.test(String(e?.message || '')))) throw erreurClaude(e, 'chercher les sites');
    recherche = 'memoire';
    try {
      data = await appelRecherche(client, {}, { ...opts, webOk: false });
    } catch (e2) {
      if (illisible(e2)) throw new InspirationError('La réponse de l’IA était illisible (recherche).', 'invalid_json');
      throw erreurClaude(e2, 'chercher les sites');
    }
  }
  const vus = new Set(connus.map((c) => c.replace(/^www\./, '')));
  const sites = [];
  for (const x of Array.isArray(data?.sites) ? data.sites : []) {
    const url = normaliserUrl(x?.url);
    if (!url || !estUnSiteEntreprise(url)) continue;
    const d = domaineDe(url);
    if (vus.has(d)) continue;
    vus.add(d);
    sites.push({ url, nom: S(x.nom, 80) || d, pays: S(x.pays, 40), pourquoi: S(x.pourquoi, 200) });
  }
  return { sites, recherche };
}

// ---------- 2. Analyser un site visité ----------
const SCHEMA_ANALYSE = {
  type: 'object',
  additionalProperties: false,
  required: ['nom', 'metier', 'specialite', 'resume', 'ambiance', 'palette', 'typographies', 'miseEnPage', 'trameProche', 'fonctionnalites', 'trouvailles', 'idees', 'atouts', 'styleProche', 'note', 'originalite', 'identite'],
  properties: {
    nom: { type: 'string' },
    metier: { type: 'string', enum: SECTORS.map((s) => s.id) },
    specialite: { type: 'string' },
    resume: { type: 'string' },
    ambiance: { type: 'array', items: { type: 'string' } },
    palette: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['hex', 'usage'], properties: { hex: { type: 'string' }, usage: { type: 'string' } } } },
    typographies: { type: 'object', additionalProperties: false, required: ['titres', 'texte'], properties: { titres: { type: 'string' }, texte: { type: 'string' } } },
    miseEnPage: { type: 'array', items: { type: 'string' } },
    fonctionnalites: { type: 'array', items: { type: 'string', enum: IDS_FONCTIONNALITES } },
    trouvailles: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['titre', 'description'], properties: { titre: { type: 'string' }, description: { type: 'string' } } } },
    idees: { type: 'array', items: { type: 'string' } },
    atouts: { type: 'array', items: { type: 'string' } },
    trameProche: { type: 'string', enum: TRAMES_INSPIRATION },
    styleProche: { type: 'string', enum: ARCHETYPE_IDS },
    note: { type: 'integer' },
    originalite: { type: 'integer' },
    identite: { type: 'string' },
  },
};

const SYSTEM_ANALYSE = `Tu es directeur artistique dans une agence web française. Tu analyses le site d'une entreprise à partir de captures d'écran et d'un relevé technique, pour en tirer de l'inspiration : ce qui le rend réussi (ou non), son style, ses fonctionnalités. Tu décris des idées réutilisables, jamais des éléments à copier (pas de slogan, de texte, de nom ni de logo à reprendre). Tu ne relèves que ce que le site fait bien : ses avantages, pas ses défauts.

Réponds uniquement en JSON :
- nom : le nom de l'entreprise tel qu'il apparaît.
- metier : l'identifiant du métier de l'entreprise, parmi : ${SECTORS.map((s) => `${s.id} (${s.label})`).join(', ')}.
- specialite : sa spécialité précise en 2 à 5 mots (ex. « pizzeria napolitaine », « plombier chauffagiste », « photographe de mariage »).
- resume : 2 phrases : ce que ce site fait de bien, concrètement.
- ambiance : 3 à 5 mots ou courtes expressions (ex. « minimaliste », « chaleureux », « photo plein écran »).
- palette : 3 à 6 couleurs dominantes en hexadécimal, chacune avec son usage (fond, texte, accent, boutons…).
- typographies : style des titres et du texte, en mots simples (ex. « serif fine et élégante », « sans-serif géométrique grasse »), sans deviner de nom de police.
- miseEnPage : 3 à 6 observations sur la mise en page (haut de page, enchaînement des sections, menu, mobile).
- trameProche : l'agencement de sa page d'accueil le plus proche, parmi : ${TRAMES_INSPIRATION.map((t) => `${t} (${DESCRIPTIONS_TRAMES[t]})`).join(', ')}.
- fonctionnalites : celles réellement présentes, parmi : ${FONCTIONNALITES.map((f) => `${f.id} (${f.label})`).join(', ')}.
- trouvailles : 0 à 4 fonctionnalités ou façons de présenter qui sortent de l'ordinaire et pourraient servir à d'autres entreprises (ex. « Configurateur de bouquet en 3 étapes », « Carte des chantiers réalisés », « Horaires qui indiquent "ouvert maintenant" »). Pour chacune : un titre court et une phrase qui décrit comment c'est fait. Rien de banal (pas « formulaire de contact », pas « galerie photo » sans originalité).
- idees : 3 à 6 idées concrètes qu'une agence pourrait réutiliser pour un autre client de ce métier, formulées comme des idées (ex. « Afficher les horaires du jour dès le haut de page »).
- atouts : 2 à 5 avantages de ce site, formulés comme des qualités à reprendre (ex. « La carte se lit d'un coup d'œil sur téléphone », « Les photos montrent le vrai lieu et l'équipe »).
- styleProche : la direction artistique de Clic & Crayon la plus proche, parmi : ${ARCHETYPES.map((a) => `${a.id} (${a.name})`).join(', ')}.
- note : de 1 à 5, l'intérêt de ce site comme source d'inspiration (5 = remarquable).
- originalite : de 1 à 5, à quel point le site est authentique et unique : 5 = identité visuelle propre, mise en page pensée pour cette entreprise, vraies photos, ton personnel ; 1 = thème générique, photos de banque d'images, texte passe-partout.
- identite : pour le site actuel du client seulement, ce qu'il faut garder de son identité (couleurs, logo, ton) en une ou deux phrases ; sinon chaîne vide.`;

const NOMS_CAPTURES = { ecran: 'Haut de la page d’accueil sur ordinateur', accueil: 'Page d’accueil entière sur ordinateur', mobile: 'Page d’accueil sur téléphone', 'page-1': 'Une page intérieure', 'page-2': 'Une autre page intérieure' };

// Avec une consigne de l'agence (collecte orientée) : l'IA dit aussi si le site y correspond
const SCHEMA_CONSIGNE = {
  type: 'object',
  additionalProperties: false,
  required: ['conforme', 'pourquoi'],
  properties: { conforme: { type: 'string', enum: ['oui', 'en_partie', 'non'] }, pourquoi: { type: 'string' } },
};

export async function analyserVisite(visite, { brief, source, consigne = '' }) {
  const client = claude();
  const r = visite.releve || {};
  const contexte = [
    source === 'actuel' ? 'Ce site est le SITE ACTUEL du client que nous allons refaire : relève son identité à garder (couleurs, logo, ton) dans « identite ».' : '',
    source === 'client' ? 'Ce site a été cité par le client comme un site qu’il aime.' : '',
    source === 'metier' ? `Ce site a été trouvé comme source d'inspiration pour un client du métier : ${sectorLabel(brief) || 'non précisé'}.` : '',
    source === 'collecte' ? `Ce site a été trouvé pour la bibliothèque d'inspiration de l'agence, métier : ${sectorLabel(brief) || 'non précisé'}${brief?.specialite ? ` (spécialité cherchée : ${S(brief.specialite, 60)})` : ''}.` : '',
    `Adresse : ${visite.url}`,
    r.titre ? `Titre : ${S(r.titre, 160)}` : '',
    r.description ? `Description : ${S(r.description, 300)}` : '',
    r.nav?.length ? `Menu : ${r.nav.slice(0, 20).join(' · ')}` : '',
    r.titres?.length ? `Titres de la page d'accueil : ${r.titres.slice(0, 16).join(' · ')}` : '',
    r.boutons?.length ? `Boutons : ${r.boutons.slice(0, 12).join(' · ')}` : '',
    r.indices?.length ? `Indices techniques de fonctionnalités (à confirmer sur les captures) : ${r.indices.join(', ')}` : '',
    r.polices?.titres ? `Polices déclarées : titres ${S(r.polices.titres, 80)} ; texte ${S(r.polices.texte, 80)}` : '',
    r.couleurs?.length ? `Couleurs relevées : ${r.couleurs.slice(0, 8).join(', ')}` : '',
    r.outil ? `Outil de création : ${S(r.outil, 40)}` : '',
    r.design ? `Mesures relevées dans la page (exactes) :\n${lignesReperes(reperesDe([{ design: resumeDesign(r.design) }], { min: 1 }), { seul: true }).map((l) => `- ${l}`).join('\n')}` : '',
    r.effets ? `Effets relevés en faisant défiler la page (exacts, à juger sur les captures pour leur qualité) :\n${lignesEffets(r.effets).map((l) => `- ${l}`).join('\n')}` : '',
    visite.frequentation ? `Fréquentation : ${niveauFrequentation(visite.frequentation.rang).label.toLowerCase()}${visite.frequentation.rang ? ` (rang ${visite.frequentation.rang} du classement mondial Tranco)` : ''}` : '',
    visite.pages?.length > 1 ? `Pages intérieures vues : ${visite.pages.slice(1).map((p) => S(p.titre, 60) || p.url).join(' · ')}` : '',
  ]
    .filter(Boolean)
    .join('\n');
  const content = [{ type: 'text', text: contexte }];
  for (const nom of ['ecran', 'accueil', 'mobile', 'page-1']) {
    const c = visite.captures.find((x) => x.nom === nom);
    if (!c) continue;
    content.push({ type: 'text', text: NOMS_CAPTURES[nom] + ' :' });
    content.push({ type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: c.buffer.toString('base64') } });
  }
  const avecConsigne = Boolean(consigne);
  if (avecConsigne) {
    content.push({
      type: 'text',
      text: `Consigne de l'agence pour cette collecte : « ${S(consigne, 400)} ». Dans « consigne », dis si ce site y correspond : « oui », « en_partie » (proche, utile quand même) ou « non » (hors sujet : autre métier, autre lieu demandé, style opposé, chaîne alors qu'on veut des indépendants…), avec une phrase courte qui explique.`,
    });
  }
  content.push({ type: 'text', text: 'Donne ton analyse en JSON.' });
  const schema = avecConsigne ? { ...SCHEMA_ANALYSE, required: [...SCHEMA_ANALYSE.required, 'consigne'], properties: { ...SCHEMA_ANALYSE.properties, consigne: SCHEMA_CONSIGNE } } : SCHEMA_ANALYSE;
  const data = await demanderJson(client, { max_tokens: 2500, system: SYSTEM_ANALYSE, messages: [{ role: 'user', content }] }, schema, 'analyser le site');
  const hex = (h) => (/^#[0-9a-f]{6}$/i.test(String(h || '').trim()) ? String(h).trim().toLowerCase() : '');
  return {
    nom: S(data?.nom, 80),
    metier: SECTORS.some((s) => s.id === data?.metier) ? data.metier : '',
    specialite: S(data?.specialite, 60),
    resume: S(data?.resume, 400),
    ambiance: liste(data?.ambiance, 5, 40),
    palette: (Array.isArray(data?.palette) ? data.palette : []).map((p) => ({ hex: hex(p?.hex), usage: S(p?.usage, 40) })).filter((p) => p.hex).slice(0, 6),
    typographies: { titres: S(data?.typographies?.titres, 120), texte: S(data?.typographies?.texte, 120) },
    miseEnPage: liste(data?.miseEnPage, 6, 200),
    fonctionnalites: [...new Set((Array.isArray(data?.fonctionnalites) ? data.fonctionnalites : []).filter((f) => IDS_FONCTIONNALITES.includes(f)))],
    trouvailles: (Array.isArray(data?.trouvailles) ? data.trouvailles : []).map((t) => ({ titre: S(t?.titre, 70), description: S(t?.description, 240) })).filter((t) => t.titre).slice(0, 4),
    idees: liste(data?.idees, 6, 220),
    atouts: liste(data?.atouts, 5, 200),
    trameProche: TRAMES_INSPIRATION.includes(data?.trameProche) ? data.trameProche : '',
    styleProche: ARCHETYPE_IDS.includes(data?.styleProche) ? data.styleProche : '',
    note: Math.max(1, Math.min(5, Math.round(Number(data?.note) || 3))),
    originalite: Math.max(1, Math.min(5, Math.round(Number(data?.originalite) || 3))),
    identite: source === 'actuel' ? S(data?.identite, 300) : '',
    ...(avecConsigne ? { consigne: { conforme: ['oui', 'en_partie', 'non'].includes(data?.consigne?.conforme) ? data.consigne.conforme : 'oui', pourquoi: S(data?.consigne?.pourquoi, 200) } } : {}),
  };
}

// ---------- 3. Pistes pour ce client ----------
const SCHEMA_PISTES = {
  type: 'object',
  additionalProperties: false,
  required: ['resume', 'stylesConseilles', 'trames', 'fonctionnalites', 'trouvailles', 'atouts', 'idees', 'ton', 'siteActuel'],
  properties: {
    resume: { type: 'string' },
    stylesConseilles: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['archetype', 'pourquoi'], properties: { archetype: { type: 'string', enum: ARCHETYPE_IDS }, pourquoi: { type: 'string' } } } },
    fonctionnalites: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'pourquoi'], properties: { id: { type: 'string', enum: IDS_FONCTIONNALITES }, pourquoi: { type: 'string' } } } },
    trouvailles: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['titre', 'idee'], properties: { titre: { type: 'string' }, idee: { type: 'string' } } } },
    idees: { type: 'array', items: { type: 'string' } },
    ton: { type: 'string' },
    atouts: { type: 'array', items: { type: 'string' } },
    trames: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['trame', 'pourquoi'], properties: { trame: { type: 'string', enum: TRAMES_INSPIRATION }, pourquoi: { type: 'string' } } } },
    siteActuel: { type: 'string' },
    miseEnForme: { type: 'array', items: { type: 'string' } },
  },
};

// Repères de mise en forme pour un client : les sites de son dossier, complétés par ceux du même
// métier dans la bibliothèque (son site actuel n'en fait pas partie : on le refait)
export function reperesPourClient(fiches, entreesMetier = []) {
  const vus = new Set();
  const entrees = [];
  for (const f of fiches || []) {
    if (f.source === 'actuel' || !f.releve?.design || vus.has(f.id)) continue;
    vus.add(f.id);
    entrees.push({ design: resumeDesign(f.releve.design), rang: f.frequentation?.rang || 0, note: f.analyse?.note || 0 });
  }
  for (const e of entreesMetier || []) {
    if (e.source === 'actuel' || !e.design || vus.has(e.id)) continue;
    vus.add(e.id);
    entrees.push({ design: e.design, rang: e.rang || 0, note: e.note || 0 });
  }
  return reperesDe(entrees);
}

export async function synthetiser(brief, fiches, { reperes = null } = {}) {
  const client = claude();
  const sites = fiches
    .map((f, i) => {
      const a = f.analyse || {};
      return [
        `Site ${i + 1} — ${a.nom || f.domaine}${a.specialite ? `, ${a.specialite}` : ''} (${f.source === 'actuel' ? 'SITE ACTUEL DU CLIENT' : f.source === 'client' ? 'cité par le client' : 'même métier'}, note ${a.note || '?'}/5${a.originalite ? `, originalité ${a.originalite}/5` : ''})`,
        a.resume ? `Résumé : ${a.resume}` : '',
        a.ambiance?.length ? `Ambiance : ${a.ambiance.join(', ')}` : '',
        f.frequentation ? `Fréquentation : ${niveauFrequentation(f.frequentation.rang).label.toLowerCase()}` : '',
        a.styleProche ? `Style proche : ${a.styleProche}` : '',
        a.fonctionnalites?.length ? `Fonctionnalités : ${a.fonctionnalites.join(', ')}` : '',
        a.trouvailles?.length ? `Trouvailles : ${a.trouvailles.map((t) => `${t.titre} (${t.description})`).join(' ; ')}` : '',
        a.miseEnPage?.length ? `Mise en page : ${a.miseEnPage.join(' ; ')}` : '',
        a.trameProche ? `Agencement de la page d'accueil : ${a.trameProche}` : '',
        a.atouts?.length ? `Atouts : ${a.atouts.join(' ; ')}` : '',
        a.idees?.length ? `Idées : ${a.idees.join(' ; ')}` : '',
        a.identite ? `Identité à garder : ${a.identite}` : '',
      ]
        .filter(Boolean)
        .join('\n');
    })
    .join('\n\n');
  const deja = [...new Set([...(brief.features || []), ...(brief.pages || [])])].join(', ') || 'aucune';
  const prompt = `Voici le brief d'un client et l'analyse de sites qui peuvent l'inspirer. Rédige des pistes concrètes pour créer SON site : personnel, authentique, adapté à son métier et à ce qu'il a écrit. Réunis les avantages de ces sites (uniquement leurs points forts, jamais leurs défauts) : ce sont des sources d'idées, jamais des modèles à copier.

<client>
${resumeBrief(brief)}
Pages et fonctionnalités déjà demandées : ${deja}
</client>

<sites>
${sites}
</sites>
${
    reperes
      ? `
<mesures>
Mesures de mise en forme relevées sur ${reperes.nb} sites de ce métier (médianes, les sites les plus visités comptent davantage) :
${lignesReperes(reperes).map((l) => `- ${l}`).join('\n')}
</mesures>
`
      : ''
  }
Réponds uniquement en JSON :
- resume : 2 ou 3 phrases pour l'agence : ce qui ressort de ces sites pour ce client.
- stylesConseilles : 3 à 5 directions artistiques de Clic & Crayon, de la plus adaptée à la moins adaptée, chacune avec une raison courte. Directions : ${ARCHETYPES.map((a) => `${a.id} (${a.name})`).join(', ')}.
- fonctionnalites : 3 à 8 fonctionnalités utiles à ce client, chacune avec une raison courte, parmi : ${IDS_FONCTIONNALITES.join(', ')}.
- trouvailles : 0 à 4 fonctionnalités ou façons de présenter originales vues sur ces sites qui serviraient vraiment CE client, chacune avec un titre court et une phrase qui dit comment l'adapter à son site. Uniquement ce qui est compatible avec son brief.
- idees : 6 à 10 idées de sections, de contenus ou d'angles pour SON site, concrètes et adaptées à ce qu'il a écrit (ex. « Une section "La journée au fournil" avec 3 étapes en photos »). Aucune idée ne doit supposer un fait absent du brief (prix, label, année, livraison…).
- ton : le ton et le vocabulaire qui marchent dans ce métier, en une phrase.
- atouts : 4 à 8 avantages des sites analysés, réunis et formulés pour SON site : ce que ses modèles doivent reprendre à leur façon (ex. « Des photos du vrai lieu dès le haut de page », « La carte lisible en un coup d'œil sur téléphone »). Que des points forts, compatibles avec son brief.
- trames : 2 à 4 agencements de page d'accueil, ceux des sites les plus réussis qui conviennent le mieux à son activité, du plus adapté au moins adapté, chacun avec une raison courte. Agencements : ${TRAMES_INSPIRATION.map((t) => `${t} (${DESCRIPTIONS_TRAMES[t]})`).join(', ')}.
- siteActuel : si un SITE ACTUEL DU CLIENT figure dans la liste, ce qu'il faut garder de son identité, en une phrase ; sinon chaîne vide.
- miseEnForme : ${reperes ? '3 à 6 conseils concrets de mise en forme pour SES modèles, tirés des mesures et des sites les plus réussis : taille du grand titre, taille et interligne du texte, espace entre les sections, forme des boutons, fond clair ou sombre, familles de polices (ex. « Texte courant autour de 17 px avec un interligne de 1,6 : c\'est ce que font les sites les plus visités du métier »). Des chiffres quand les mesures en donnent, jamais un site à copier.' : 'liste vide.'}`;
  const data = await demanderJson(client, { max_tokens: 3000, messages: [{ role: 'user', content: prompt }] }, SCHEMA_PISTES, 'rédiger les pistes');
  const styles = [];
  for (const x of Array.isArray(data?.stylesConseilles) ? data.stylesConseilles : []) {
    if (ARCHETYPE_IDS.includes(x?.archetype) && !styles.some((s) => s.archetype === x.archetype)) styles.push({ archetype: x.archetype, pourquoi: S(x.pourquoi, 160) });
  }
  const fonctions = [];
  for (const x of Array.isArray(data?.fonctionnalites) ? data.fonctionnalites : []) {
    if (IDS_FONCTIONNALITES.includes(x?.id) && !fonctions.some((f) => f.id === x.id)) fonctions.push({ id: x.id, pourquoi: S(x.pourquoi, 160) });
  }
  return {
    resume: S(data?.resume, 600),
    stylesConseilles: styles.slice(0, 5),
    fonctionnalites: fonctions.slice(0, 8),
    trouvailles: (Array.isArray(data?.trouvailles) ? data.trouvailles : []).map((t) => ({ titre: S(t?.titre, 70), idee: S(t?.idee, 220) })).filter((t) => t.titre).slice(0, 4),
    idees: liste(data?.idees, 10, 220),
    ton: S(data?.ton, 300),
    atouts: liste(data?.atouts, 8, 200),
    trames: (() => {
      const out = [];
      for (const x of Array.isArray(data?.trames) ? data.trames : []) if (TRAMES_INSPIRATION.includes(x?.trame) && !out.some((t) => t.trame === x.trame)) out.push({ trame: x.trame, pourquoi: S(x.pourquoi, 160) });
      return out.slice(0, 4);
    })(),
    siteActuel: S(data?.siteActuel, 300),
    miseEnForme: reperes ? liste(data?.miseEnForme, 6, 220) : [],
    ...(reperes ? { reperes } : {}),
  };
}

// ---------- Bibliothèque ----------
// Résumé d'une fiche pour l'index (page Inspiration, réutilisation par métier)
export function entreeIndex(fiche, metiers = [], avant = null) {
  const a = fiche.analyse || {};
  return {
    id: fiche.id,
    url: fiche.url,
    domaine: fiche.domaine,
    nom: a.nom || fiche.nom || fiche.domaine,
    metiers: [...new Set([...(metiers || []), a.metier].filter(Boolean))].slice(0, 6),
    specialite: a.specialite || fiche.specialite || '',
    source: fiche.source,
    visiteLe: fiche.visiteLe,
    note: a.note || 0,
    originalite: a.originalite || 0,
    ambiance: (a.ambiance || []).slice(0, 4),
    styleProche: a.styleProche || '',
    trameProche: a.trameProche || '',
    fonctionnalites: a.fonctionnalites || [],
    trouvailles: (a.trouvailles || []).map((t) => t.titre).filter(Boolean).slice(0, 4),
    // Mesures de mise en forme (repères par métier) et rang de fréquentation (0 = hors du million)
    ...(fiche.releve?.design ? { design: resumeDesign(fiche.releve.design) } : {}),
    ...(fiche.frequentation ? { rang: fiche.frequentation.rang || 0 } : {}),
    // Effets du site (niveau sobre / animé / plein la vue) ; essayé sans succès : on ne réessaie pas
    ...(fiche.releve?.effets ? { effets: resumeEffets(fiche.releve.effets) } : fiche.effetsEssayes ? { effetsEssayes: true } : {}),
    vignette: (fiche.captures || []).find((c) => c.nom === 'ecran')?.id || fiche.captures?.[0]?.id || '',
    // Dossiers clients pour lesquels ce site a servi : on évite de donner les mêmes à tout le monde
    utilisePar: (avant?.utilisePar || []).slice(-20),
    ...(fiche.collecte ? { collecte: fiche.collecte } : avant?.collecte ? { collecte: avant.collecte } : {}),
  };
}

const frais = (iso) => iso && Date.now() - Date.parse(iso) < FRAICHEUR_JOURS * 86400_000;

async function noterDansIndex(fiche, metier) {
  await updateInspirationIndex((idx) => {
    const avant = idx.sites[fiche.id];
    idx.sites[fiche.id] = entreeIndex(fiche, [...(avant?.metiers || []), metier], avant);
    return idx;
  });
}

// Les sites qui ont servi aux pistes d'un dossier (une seule fois par dossier, même s'il est relancé)
async function noterUsage(siteIds, dossierId) {
  if (!siteIds.length || !dossierId) return;
  await updateInspirationIndex((idx) => {
    let change = false;
    for (const s of siteIds) {
      const e = idx.sites[s];
      if (!e || e.source === 'actuel' || (e.utilisePar || []).includes(dossierId)) continue;
      e.utilisePar = [...(e.utilisePar || []), dossierId].slice(-20);
      change = true;
    }
    return change ? idx : null;
  }).catch((e) => console.warn('[inspiration] usage', e?.message));
}

export async function ajouterMetier(siteId, metier) {
  if (!metier || metier === 'autre') return;
  await updateInspirationIndex((idx) => {
    const e = idx.sites[siteId];
    if (!e || e.metiers?.includes(metier)) return null;
    e.metiers = [...(e.metiers || []), metier].slice(0, 6);
    return idx;
  });
}

// ---------- Choisir dans la bibliothèque les sites qui inspireront le mieux ce client ----------
// Score simple (sert aussi quand l'IA ne répond pas) : intérêt, originalité, ambiance voulue,
// type de site, et une pénalité pour les sites déjà servis à beaucoup de clients (ou à celui-ci).
export function classerBibliotheque(b, entrees, dossierId = '') {
  const moods = b.moods || [];
  const score = (e) => {
    const arch = ARCHETYPES.find((a) => a.id === e.styleProche);
    const accord = moods.reduce((t, m) => t + (arch?.moods?.[m] || 0), 0);
    const usage = (e.utilisePar || []).filter((x) => x !== dossierId).length;
    return (
      (e.note || 3) +
      (e.originalite || 3) +
      Math.min(2, accord / 2) +
      (b.siteType === 'boutique' && (e.fonctionnalites || []).includes('boutique') ? 1 : 0) +
      Math.min(1, (e.trouvailles || []).length / 3) -
      0.4 * Math.min(5, usage) -
      ((e.utilisePar || []).includes(dossierId) ? 4 : 0)
    );
  };
  const tries = entrees.map((e) => ({ e, s: score(e) })).sort((x, y) => y.s - x.s || String(y.e.visiteLe).localeCompare(String(x.e.visiteLe)));
  // Variété : pas plus de 2 sites du même style tant qu'il en reste d'autres
  const out = [];
  const parStyle = {};
  for (const { e } of tries) {
    if ((parStyle[e.styleProche] || 0) >= 2) continue;
    parStyle[e.styleProche] = (parStyle[e.styleProche] || 0) + 1;
    out.push(e);
  }
  for (const { e } of tries) if (!out.includes(e)) out.push(e);
  return out;
}

const SCHEMA_CHOIX = (ids) => ({
  type: 'object',
  additionalProperties: false,
  required: ['choix'],
  properties: { choix: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['id', 'pourquoi'], properties: { id: { type: 'string', enum: ids }, pourquoi: { type: 'string' } } } } },
});

export async function choisirDansBibliotheque(b, entrees, { combien = MAX_SITES_BIBLIOTHEQUE, dossierId = '' } = {}) {
  const pool = classerBibliotheque(b, entrees, dossierId).slice(0, 60);
  if (pool.length <= combien) return pool;
  const lignes = pool
    .map((e) => {
      const usage = (e.utilisePar || []).filter((x) => x !== dossierId).length;
      return [
        `[${e.id}] ${S(e.nom, 60)}${e.specialite ? ` — ${S(e.specialite, 50)}` : ''}`,
        e.ambiance?.length ? `ambiance : ${e.ambiance.join(', ')}` : '',
        e.styleProche ? `style : ${e.styleProche}` : '',
        e.fonctionnalites?.length ? `fonctionnalités : ${e.fonctionnalites.slice(0, 10).join(', ')}` : '',
        e.trouvailles?.length ? `trouvailles : ${e.trouvailles.join(' ; ')}` : '',
        `note ${e.note || '?'}/5, originalité ${e.originalite || '?'}/5`,
        usage ? `déjà servi à ${usage} client${usage > 1 ? 's' : ''}` : 'jamais servi',
        (e.utilisePar || []).includes(dossierId) ? 'DÉJÀ MONTRÉ À CE CLIENT' : '',
      ]
        .filter(Boolean)
        .join(' · ');
    })
    .join('\n');
  const deja = [...new Set([...(b.features || []), ...(b.pages || [])])].join(', ') || 'aucune';
  const prompt = `Tu choisis, dans la bibliothèque d'inspiration d'une agence web, les sites qui inspireront le mieux le site de CE client.

<client>
${resumeBrief(b)}
Pages et fonctionnalités demandées : ${deja}
</client>

<bibliotheque>
${lignes}
</bibliotheque>

Choisis ${combien} sites :
- les plus proches de son activité et de sa spécialité, de l'ambiance qu'il souhaite et de son type de site ;
- authentiques et originaux (originalité élevée), avec des idées qu'il pourrait reprendre à sa façon ;
- variés entre eux : pas plus de 2 avec le même style, des ambiances différentes ;
- à intérêt égal, ceux qui ont servi au moins de clients, pour que chaque client ait des propositions uniques ; évite ceux déjà montrés à ce client.

Réponds uniquement avec ce JSON : {"choix":[{"id":"…","pourquoi":"une phrase : ce qu'il apporte à ce client"}]}`;
  const data = await demanderJson(claude(), { max_tokens: 1500, messages: [{ role: 'user', content: prompt }] }, SCHEMA_CHOIX(pool.map((e) => e.id)), 'choisir dans la bibliothèque');
  const out = [];
  for (const x of Array.isArray(data?.choix) ? data.choix : []) {
    const e = pool.find((p) => p.id === x?.id);
    if (e && !out.some((o) => o.id === e.id)) out.push({ ...e, pourquoi: S(x.pourquoi, 200) });
    if (out.length >= combien) break;
  }
  // Réponse trop courte : on complète avec le classement
  for (const e of pool) {
    if (out.length >= combien) break;
    if (!out.some((o) => o.id === e.id)) out.push(e);
  }
  return out;
}

// ---------- Déroulé d'un dossier ----------
async function majDossier(id, patch) {
  return updateClient(id, (r) => {
    r.inspiration = { ...(r.inspiration || {}), ...(typeof patch === 'function' ? patch(r.inspiration || {}) : patch), majLe: maintenant() };
    return r;
  });
}

async function noterAttente(id, present) {
  await updateInspirationAttente((a) => {
    if (present) a.dossiers[id] = { depuis: a.dossiers[id]?.depuis || maintenant(), majLe: maintenant() };
    else if (a.dossiers[id]) delete a.dossiers[id];
    else return null;
    return a;
  }).catch(() => {});
}

async function reserver(id) {
  let pris = false;
  const rec = await updateClient(id, (r) => {
    pris = false;
    const i = r.inspiration || {};
    if (i.enCours && Date.now() - Date.parse(i.enCours) < BAIL_MS) return null;
    pris = true;
    r.inspiration = { ...i, enCours: maintenant(), passages: (i.passages || 0) + 1 };
    return r;
  });
  return rec && pris ? rec : null;
}

// Les sites à visiter pour ce dossier : ceux du client, son site actuel, la bibliothèque, la recherche
async function preparerCandidats(rec) {
  const b = rec.brief || {};
  const candidats = [];
  const ajoute = (c) => {
    const url = normaliserUrl(c.url);
    if (!url || candidats.some((x) => domaineDe(x.url) === domaineDe(url))) return;
    candidats.push({ ...c, url, siteId: siteIdDe(url) });
  };
  // Son site actuel (domaine qu'il possède déjà)
  if (b.domainOwned === 'oui' && String(b.domain || '').trim()) ajoute({ url: String(b.domain).trim(), nom: 'Site actuel du client', source: 'actuel', pourquoi: 'Son site actuel : identité à garder' });
  // Les adresses qu'il a écrites lui-même
  for (const url of adressesDansTexte(b.inspirations).slice(0, MAX_SITES_CLIENT)) if (estUnSiteEntreprise(url)) ajoute({ url, nom: domaineDe(url), source: 'client', pourquoi: 'Cité par le client' });

  // Fiches récentes de la bibliothèque, pour le même métier (remplie à chaque client et par la collecte)
  const idx = await getInspirationIndex();
  const pris = new Set(candidats.map((c) => domaineDe(c.url)));
  const memeMetier = Object.values(idx.sites).filter(
    (e) => b.sector && b.sector !== 'autre' && e.metiers?.includes(b.sector) && e.source !== 'actuel' && frais(e.visiteLe) && (e.note || 0) >= 3 && !pris.has(e.domaine)
  );
  const riche = memeMetier.length >= SEUIL_BIBLIOTHEQUE_RICHE;
  let choisis;
  if (riche) {
    try {
      choisis = await choisirDansBibliotheque(b, memeMetier, { combien: MAX_SITES_BIBLIOTHEQUE, dossierId: rec.id });
    } catch (e) {
      console.warn('[inspiration] choix dans la bibliothèque', e?.code || '-', String(e?.message || '').slice(0, 160));
      choisis = classerBibliotheque(b, memeMetier, rec.id).slice(0, MAX_SITES_BIBLIOTHEQUE);
    }
  } else choisis = classerBibliotheque(b, memeMetier, rec.id).slice(0, MAX_SITES_REUTILISES);
  for (const e of choisis) ajoute({ url: e.url, nom: e.nom, source: 'metier', pourquoi: e.pourquoi || 'Déjà dans la bibliothèque', reutilise: true });

  // Sites les plus visités du métier (mesures de mise en forme) : ceux de la bibliothèque d'abord
  const prisLeaders = new Set(candidats.map((c) => domaineDe(c.url)));
  const leadersConnus = Object.values(idx.sites)
    .filter((e) => b.sector && b.sector !== 'autre' && e.metiers?.includes(b.sector) && frais(e.visiteLe) && niveauFrequentation(e.rang).poids >= 2 && !prisLeaders.has(e.domaine))
    .sort((x, y) => (x.rang || Infinity) - (y.rang || Infinity))
    .slice(0, MAX_SITES_LEADERS);
  for (const e of leadersConnus) ajoute({ url: e.url, nom: e.nom, source: 'leader', pourquoi: 'Très visité : déjà dans la bibliothèque', reutilise: true });
  const leaders = b.sector && b.sector !== 'autre' ? Math.max(0, MAX_SITES_LEADERS - leadersConnus.length) : 0;

  // Recherche : marques citées sans adresse + nouveaux sites du métier
  // Sites déjà connus (ceux du même métier d'abord : la consigne n'en cite qu'une partie)
  const tous = Object.values(idx.sites);
  const connus = [...new Set([...candidats.map((c) => domaineDe(c.url)), ...tous.filter((e) => e.metiers?.includes(b.sector)).map((e) => e.domaine), ...tous.map((e) => e.domaine)])];
  const combien = riche ? MAX_SITES_RECHERCHE_RICHE : MAX_SITES_RECHERCHE;
  const { sites, recherche, note } = await rechercherSites(b, { combien, leaders, connus });
  let nbClient = candidats.filter((c) => c.source === 'client').length;
  let nbMetier = 0;
  let nbLeaders = 0;
  for (const s of sites) {
    if (s.source === 'client' && nbClient < MAX_SITES_CLIENT) {
      ajoute(s);
      nbClient++;
    } else if (s.source === 'metier' && nbMetier < combien) {
      ajoute(s);
      nbMetier++;
    } else if (s.source === 'leader' && nbLeaders < leaders) {
      ajoute(s);
      nbLeaders++;
    }
  }
  return { candidats, recherche, note, bibliotheque: riche ? 'riche' : '' };
}

function avecDelai(promesse, ms, message) {
  let t;
  promesse.catch(() => {}); // une visite abandonnée qui échoue plus tard ne doit rien faire tomber
  return Promise.race([promesse, new Promise((_, rej) => (t = setTimeout(() => rej(new VisiteError(message, 'lent')), ms)))]).finally(() => clearTimeout(t));
}

// Visite (un navigateur neuf par site, fermé juste après), analyse et rangement dans la bibliothèque.
// brief : celui du client (ou { sector, specialite } pour la collecte) ; metier : rangé dans l'index.
export async function traiterSite(c, { brief = {}, metier = '', collecte = '', consigne = '' } = {}) {
  let visite;
  let navigateur;
  try {
    navigateur = await ouvrirNavigateur();
  } catch (e) {
    const detail = String(e?.message || e || '').split('\n')[0].replace(/\/[^\s'"]*\//g, '…/').slice(0, 160);
    console.error('[inspiration] navigateur', e?.name, String(e?.message || '').slice(0, 1000));
    throw new InspirationError(`Le navigateur de l’agent n’a pas pu démarrer sur le serveur (document 22, §E). Détail : ${detail}`, 'navigateur');
  }
  // Rang de fréquentation demandé pendant la visite (jamais bloquant)
  const rang = rangTranco(c.url).catch(() => null);
  try {
    // Collecte : une seule page intérieure (environ 30 % plus rapide) ; dossier client : deux
    visite = await avecDelai(visiterSite(navigateur, c.url, { interieures: collecte ? 1 : 2 }), SITE_MAX_MS, 'La visite du site a pris trop de temps.');
  } finally {
    await navigateur.close().catch(() => {});
  }
  const frequentation = await Promise.race([rang, new Promise((r) => setTimeout(() => r(null), 3000))]);
  visite.frequentation = frequentation;
  // Un site cité dans la consigne est gardé ; les autres doivent y correspondre
  const aVerifier = consigne && !c.cite ? consigne : '';
  const analyse = await analyserVisite(visite, { brief, source: c.source, consigne: aVerifier });
  if (aVerifier && analyse.consigne?.conforme === 'non') {
    throw new InspirationError(`Ne correspond pas à ta consigne${analyse.consigne.pourquoi ? ` : ${analyse.consigne.pourquoi}` : '.'}`, 'hors_consigne');
  }
  const siteId = c.siteId;
  const captures = [];
  for (const cap of visite.captures) {
    const id = `${siteId}-${cap.nom}`;
    await saveCapture(id, cap.buffer);
    captures.push({ id, nom: cap.nom, page: cap.page });
  }
  const fiche = {
    id: siteId,
    url: c.url,
    urlFinale: visite.url,
    domaine: domaineDe(c.url),
    nom: analyse.nom || c.nom,
    source: c.source,
    pourquoi: c.pourquoi || '',
    ...(c.specialite ? { specialite: S(c.specialite, 60) } : {}),
    ...(collecte ? { collecte } : {}),
    visiteLe: maintenant(),
    pages: visite.pages,
    releve: { ...visite.releve },
    ...(frequentation ? { frequentation } : {}),
    analyse,
    captures,
  };
  await saveFicheSite(siteId, fiche);
  await noterDansIndex(fiche, metier && metier !== 'autre' ? metier : '');
  return fiche;
}

// Fiche visitée avant les mesures de mise en forme ou avant le relevé des effets : nouvelle visite
// de l'accueil seulement, sans IA (quelques secondes, aucun frais). Une seule tentative par fiche
// et par relevé ; un échec ne bloque rien.
export function manqueReleve(fiche) {
  if (!fiche) return false;
  return (!fiche.releve?.design && !fiche.mesuresEssayees) || (!fiche.releve?.effets && !fiche.effetsEssayes);
}

export async function completerMesures(fiche) {
  if (!manqueReleve(fiche)) return fiche;
  let design = null;
  let effets = null;
  let frequentation = fiche.frequentation || null;
  let navigateur;
  try {
    const rang = frequentation ? Promise.resolve(frequentation) : rangTranco(fiche.url).catch(() => null);
    navigateur = await ouvrirNavigateur();
    const visite = await avecDelai(visiterSite(navigateur, fiche.urlFinale || fiche.url, { interieures: 0 }), 45_000, 'La visite du site a pris trop de temps.');
    design = visite.releve?.design || null;
    effets = visite.releve?.effets || null;
    frequentation = await Promise.race([rang, new Promise((r) => setTimeout(() => r(null), 3000))]);
  } catch {
    // Site devenu injoignable : la fiche reste telle quelle
  } finally {
    await navigateur?.close().catch(() => {});
  }
  const releve = { ...(fiche.releve || {}) };
  if (design && !releve.design) releve.design = design;
  if (effets) releve.effets = effets;
  const maj = { ...fiche, releve, ...(frequentation ? { frequentation } : {}), mesuresEssayees: fiche.mesuresEssayees || maintenant(), effetsEssayes: maintenant() };
  await saveFicheSite(fiche.id, maj);
  await updateInspirationIndex((idx) => {
    const e = idx.sites[fiche.id];
    if (!e) return null;
    idx.sites[fiche.id] = entreeIndex(maj, e.metiers || [], e);
    return idx;
  }).catch((e) => console.warn('[inspiration] mesures', e?.message));
  return maj;
}

// Sites de la bibliothèque dont les effets n'ont pas encore été relevés
export function sitesSansEffets(idx) {
  return Object.values(idx?.sites || {}).filter((e) => !e.effets && !e.effetsEssayes);
}

// Relève les effets des sites déjà dans la bibliothèque, l'un après l'autre, pendant au plus
// `budgetMs` (sans IA, aucun frais). Renvoie { faits, restants }.
export async function releverEffetsBibliotheque({ budgetMs = 200_000 } = {}) {
  const debut = Date.now();
  let faits = 0;
  for (const e of sitesSansEffets(await getInspirationIndex())) {
    if (Date.now() - debut > budgetMs) break;
    const fiche = await getFicheSite(e.id).catch(() => null);
    if (!fiche) {
      await updateInspirationIndex((idx) => {
        if (!idx.sites[e.id]) return null;
        idx.sites[e.id].effetsEssayes = true;
        return idx;
      }).catch(() => {});
      continue;
    }
    await completerMesures(fiche).catch(() => {});
    faits++;
  }
  return { faits, restants: sitesSansEffets(await getInspirationIndex()).length };
}

/**
 * Fait avancer l'agent d'un dossier pendant au plus ~4 minutes.
 * Renvoie { raison } si rien n'a été fait, sinon { continuer, statut }.
 */
export async function avancerInspiration(id, { budgetSiteMs = DEBUT_SITE_MAX_MS, budgetSyntheseMs = SYNTHESE_MAX_MS } = {}) {
  const debut = Date.now();
  const rec = await reserver(id);
  if (!rec) return { raison: (await getClient(id)) ? 'occupe' : 'introuvable' };
  let insp = rec.inspiration || {};
  let continuer = false;
  let progres = false; // au moins une étape utile dans ce passage (recherche ou site) avant de s'arrêter sur le temps
  try {
    if (!enCoursInspiration(insp)) return { raison: 'rien' };
    if ((insp.passages || 0) > MAX_PASSAGES) throw new InspirationError('L’agent a dépassé le nombre d’étapes prévu : relance-le.', 'passages');

    if (insp.statut === 'attente' || insp.statut === 'recherche' || !Array.isArray(insp.candidats)) {
      await majDossier(id, { statut: 'recherche' });
      const { candidats, recherche, note, bibliotheque } = await preparerCandidats(rec);
      const r2 = await majDossier(id, { statut: 'visite', candidats, recherche, bibliotheque, note: note || '', faits: [], sites: [], ecartes: [] });
      insp = r2.inspiration;
      progres = true;
    }

    for (const c of insp.candidats || []) {
      if ((insp.faits || []).includes(c.siteId)) continue;
      if (progres && Date.now() - debut > budgetSiteMs) {
        continuer = true;
        break;
      }
      let ok = false;
      let raison = '';
      try {
        // Déjà visité récemment (pour ce dossier ou un autre) : la fiche est reprise telle quelle
        const fiche = await getFicheSite(c.siteId);
        if (fiche?.analyse && frais(fiche.visiteLe) && c.source !== 'actuel') {
          await completerMesures(fiche).catch(() => {});
          await ajouterMetier(c.siteId, rec.brief?.sector);
          ok = true;
        } else {
          await traiterSite(c, { brief: rec.brief || {}, metier: rec.brief?.sector || '' });
          ok = true;
        }
      } catch (e) {
        // Problème de Claude (clé, crédit, surcharge) : inutile de continuer avec les autres sites
        if (e instanceof InspirationError && ['no_key', 'auth', 'credit', 'model', 'overloaded', 'navigateur'].includes(e.code)) throw e;
        raison = e instanceof VisiteError || e instanceof InspirationError ? e.message : 'Le site n’a pas pu être analysé.';
        if (!(e instanceof VisiteError) && !(e instanceof InspirationError)) console.warn('[inspiration] site', domaineDe(c.url), e?.name, String(e?.message || '').slice(0, 200));
      }
      const r3 = await majDossier(id, (i) => ({
        alerte: '',
        faits: [...new Set([...(i.faits || []), c.siteId])],
        sites: ok ? [...new Set([...(i.sites || []), c.siteId])] : i.sites || [],
        ecartes: ok ? i.ecartes || [] : [...(i.ecartes || []), { url: c.url, nom: c.nom, raison: S(raison, 160) }].slice(-20),
      }));
      insp = r3.inspiration;
      progres = true;
      await noterAttente(id, true);
    }

    // Synthèse dans ce passage s'il reste assez de temps (ou si ce passage n'a encore rien fait)
    if (!continuer && progres && Date.now() - debut > budgetSyntheseMs) continuer = true;
    if (!continuer) {
      const ids = insp.sites || [];
      if (!ids.length) {
        throw new InspirationError(
          (insp.candidats || []).length ? 'Aucun des sites trouvés n’a pu être visité (voir la liste des sites écartés) : relance plus tard.' : 'La recherche n’a trouvé aucun site à visiter : relance plus tard.',
          'aucun'
        );
      }
      await majDossier(id, { statut: 'synthese' });
      const fiches = (await Promise.all(ids.map((s) => getFicheSite(s)))).filter(Boolean);
      const sources = Object.fromEntries((insp.candidats || []).map((c) => [c.siteId, c.source]));
      const avecSource = fiches.map((f) => ({ ...f, source: sources[f.id] || f.source }));
      const idxMetier = rec.brief?.sector && rec.brief.sector !== 'autre' ? Object.values((await getInspirationIndex()).sites).filter((e) => e.metiers?.includes(rec.brief.sector) && frais(e.visiteLe)) : [];
      const pistes = await synthetiser(rec.brief || {}, avecSource, { reperes: reperesPourClient(avecSource, idxMetier) });
      const nb = fiches.length;
      await updateClient(id, (r) => {
        r.inspiration = { ...(r.inspiration || {}), statut: 'pret', pistes, erreur: null, alerte: '', finLe: maintenant(), majLe: maintenant(), enCours: null };
        r.log = [...(r.log || []), { at: maintenant(), what: `Inspiration : ${nb} site${nb > 1 ? 's' : ''} analysé${nb > 1 ? 's' : ''}, pistes prêtes` }];
        return r;
      });
      await noterAttente(id, false);
      await noterUsage(fiches.map((f) => f.id), id);
      return { continuer: false, statut: 'pret' };
    }
    return { continuer: true, statut: insp.statut };
  } catch (e) {
    // Claude surchargé : le dossier reste en cours, la surveillance le reprendra dans quelques minutes
    if (e instanceof InspirationError && e.code === 'overloaded') {
      await majDossier(id, { alerte: 'Claude était surchargé : l’agent reprend tout seul dans quelques minutes.' }).catch(() => {});
      return { continuer: false, statut: insp.statut, attente: true };
    }
    const message = e instanceof InspirationError ? e.message : 'L’agent d’inspiration a rencontré un problème.';
    if (!(e instanceof InspirationError)) console.error('[inspiration]', e?.name, String(e?.message || '').slice(0, 300));
    await updateClient(id, (r) => {
      r.inspiration = { ...(r.inspiration || {}), statut: 'erreur', erreur: S(message, 300), alerte: '', majLe: maintenant(), enCours: null };
      r.log = [...(r.log || []), { at: maintenant(), what: `Inspiration en échec (${S(message, 140)})` }];
      return r;
    }).catch(() => {});
    await noterAttente(id, false);
    return { continuer: false, statut: 'erreur', erreur: message };
  } finally {
    // Libère le dossier pour le passage suivant
    await updateClient(id, (r) => {
      if (!r.inspiration?.enCours) return null;
      r.inspiration = { ...r.inspiration, enCours: null };
      return r;
    }).catch(() => {});
  }
}

// ---------- Démarrage et relances ----------
// Appelle la route de l'agent (fonction séparée, avec son propre temps de travail)
export async function relancerAgent(origine, id) {
  const exp = Math.floor(Date.now() / 1000) + 600;
  try {
    const r = await fetch(`${origine}/api/agence/inspiration/agent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-studio-agent': signer({ t: 'agent', id, exp }) },
      body: JSON.stringify({ id }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!r.ok && r.status !== 202) console.warn('[inspiration] relance refusée', r.status);
    return r.ok;
  } catch (e) {
    console.warn('[inspiration] relance impossible', e?.name, String(e?.message || '').slice(0, 120));
    return false;
  }
}

// Remet un dossier « en attente » (première fois, ou relance demandée par l'agence).
// Renvoie { lance: true, client } ou { raison: 'off' | 'coupe' | 'introuvable' | 'demo' | 'vide' | 'pret' | 'encours' }
export async function preparerInspiration(id, { force = false, auto = false } = {}) {
  if (!inspirationDisponible().configured) return { raison: 'off' };
  if (auto && (await getSettings()).inspirationAuto === false) return { raison: 'coupe' };
  let motif = '';
  const rec = await updateClient(id, (r) => {
    motif = '';
    const i = r.inspiration || {};
    if (r.demo) motif = 'demo';
    else if (!String(r.brief?.businessName || '').trim()) motif = 'vide';
    else if (enCoursInspiration(i) && i.enCours && Date.now() - Date.parse(i.enCours) < BAIL_MS) motif = 'encours';
    else if (!force && (i.statut === 'pret' || enCoursInspiration(i))) motif = i.statut === 'pret' ? 'pret' : 'encours';
    if (motif) return null;
    // Une relance garde les pistes précédentes jusqu'à ce que les nouvelles soient prêtes
    r.inspiration = { statut: 'attente', demandeLe: maintenant(), majLe: maintenant(), passages: 0, candidats: null, faits: [], sites: [], ecartes: [], pistes: i.pistes || null, erreur: null, note: '', alerte: '' };
    return r;
  });
  if (!rec) return { raison: 'introuvable' };
  if (motif) return { raison: motif, client: rec };
  await noterAttente(id, true);
  return { lance: true, client: rec };
}

// Démarrage automatique (questionnaire reçu, brief rempli par l'agence)
export async function demarrerInspiration(id, origine, opts = {}) {
  const res = await preparerInspiration(id, { auto: true, ...opts });
  if (res.lance) await relancerAgent(origine, id);
  return res;
}

// Surveillance : reprend les dossiers restés en plan (passage coupé, serveur redémarré)
export async function reprendreInspirations(origine, { max = 3 } = {}) {
  if (!inspirationDisponible().configured) return 0;
  const attente = await getInspirationAttente();
  let relances = 0;
  for (const [id, x] of Object.entries(attente.dossiers || {})) {
    const age = Date.now() - Date.parse(x.majLe || x.depuis || 0);
    if (Date.now() - Date.parse(x.depuis || 0) > 6 * 3600_000) {
      // Bloqué depuis des heures : on arrête et on le dit dans le dossier
      await updateClient(id, (r) => {
        if (!enCoursInspiration(r.inspiration)) return null;
        r.inspiration = { ...r.inspiration, statut: 'erreur', erreur: 'L’agent s’est arrêté en route : relance-le.', enCours: null, majLe: maintenant() };
        return r;
      }).catch(() => {});
      await noterAttente(id, false);
      continue;
    }
    if (age < 7 * 60_000 || relances >= max) continue;
    const rec = await getClient(id).catch(() => null);
    if (!rec || !enCoursInspiration(rec.inspiration)) {
      await noterAttente(id, false);
      continue;
    }
    if (await relancerAgent(origine, id)) relances++;
  }
  return relances;
}

// Ce que l'écran du dossier affiche
export function vueInspiration(rec, index) {
  const i = rec?.inspiration || null;
  if (!i) return null;
  const sites = (i.sites || []).map((s) => index?.sites?.[s]).filter(Boolean);
  const sources = Object.fromEntries((i.candidats || []).map((c) => [c.siteId, c.source]));
  return {
    statut: i.statut,
    demandeLe: i.demandeLe || null,
    finLe: i.finLe || null,
    majLe: i.majLe || null,
    enCours: enCoursInspiration(i),
    total: (i.candidats || []).length,
    faits: (i.faits || []).length,
    recherche: i.recherche || '',
    bibliotheque: i.bibliotheque || '',
    note: i.alerte || i.note || '',
    erreur: i.erreur || '',
    ecartes: (i.ecartes || []).slice(-10),
    pistes: i.pistes || null,
    sites: sites.map((e) => ({ ...e, source: sources[e.id] || e.source })),
  };
}
