// Agent d'identité, partie « idées » : Claude propose 3 directions de marque pour un client
// (symbole dessiné, cadre, découpe du nom, 5 couleurs expliquées, polices, slogan).
// La méthode suit le dossier de marque Viet Connect : un symbole simple lié au métier ou à
// l'origine, lisible en une seule couleur, et chaque choix expliqué en une ou deux phrases.
import Anthropic from '@anthropic-ai/sdk';
import fontkit from '@pdf-lib/fontkit';
import { config } from './config.js';
import { parseJsonLoose } from '../engine/util.js';
import { POLICES_WOFF } from './fonts/identite.js';
import { POLICES_TITRE, POLICES_TEXTE, CADRES, normaliserDirection } from '../engine/identite.js';

export class IdentiteError extends Error {
  constructor(message, code, status = 502) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

// ---------- Le nom en tracés ----------
const cache = new Map();
function police(famille, graisse) {
  const cle = `${famille} ${graisse}`;
  if (!cache.has(cle)) {
    const b64 = POLICES_WOFF[cle] || POLICES_WOFF['Lato ' + graisse];
    cache.set(cle, fontkit.create(Buffer.from(b64, 'base64')));
  }
  return cache.get(cle);
}

const a2 = (v) => Math.round(v * 10) / 10;

// Dessin d'un texte pour un corps de 1000 : ligne de base en y = 0, y vers le bas
export function tracer(texte, famille, graisse, { espacement = 0 } = {}) {
  const f = police(famille, graisse);
  const k = 1000 / f.unitsPerEm;
  const run = f.layout(String(texte || ''));
  let x = 0;
  let d = '';
  run.glyphs.forEach((g, i) => {
    const pos = run.positions[i];
    const ox = x + (pos.xOffset || 0);
    for (const c of g.path.commands) {
      const a = c.args;
      const P = (j) => `${a2((ox + a[j]) * k)} ${a2(-a[j + 1] * k)}`;
      if (c.command === 'moveTo') d += `M${P(0)}`;
      else if (c.command === 'lineTo') d += `L${P(0)}`;
      else if (c.command === 'quadraticCurveTo') d += `Q${P(0)} ${P(2)}`;
      else if (c.command === 'bezierCurveTo') d += `C${P(0)} ${P(2)} ${P(4)}`;
      else if (c.command === 'closePath') d += 'Z';
    }
    x += pos.xAdvance + (i < run.glyphs.length - 1 ? espacement * f.unitsPerEm : 0);
  });
  return { d, w: a2(x * k), cap: a2((f.capHeight || f.ascent * 0.7) * k) };
}

// Ajoute à une direction les tracés de son nom (dans sa police de titres)
export function avecTraces(c) {
  const maj = c.casse !== 'normal';
  const fort = maj ? c.nomFort.toLocaleUpperCase('fr-FR') : c.nomFort;
  const leger = c.nomLeger ? c.nomLeger.toLocaleUpperCase('fr-FR') : '';
  return {
    ...c,
    traces: {
      fort: tracer(fort, c.polices.titre, 700, { espacement: maj ? 0.03 : 0 }),
      leger: leger ? tracer(leger, c.polices.titre, 400, { espacement: 0.14 }) : null,
    },
  };
}

// ---------- Exemples sans IA (pas de clé Claude) : pour essayer le parcours ----------
const EXEMPLES = [
  {
    nom: 'Feuille',
    idee: 'Exemple sans IA. Une feuille simple, pour une marque proche de la nature et du soin.',
    symbole_svg:
      '<path d="M50 10C80 28 86 62 50 92C14 62 20 28 50 10Z"/><path d="M50 26L50 92"/><path d="M50 46L66 34"/><path d="M50 46L34 34"/><path d="M50 64L68 50"/><path d="M50 64L32 50"/>',
    symbole_explication: 'La feuille évoque le naturel et la croissance.',
    cadre: 'ovale',
    cadre_explication: 'Le cadre arrondi rappelle une étiquette posée sur un produit.',
    casse: 'capitales',
    police_titre: 'Lato',
    police_texte: 'Lato',
    police_explication: 'Lato est nette et chaleureuse : elle reste lisible en très petit.',
    couleurs: [
      { nom: 'Bleu profond', hex: '#002D62', explication: 'Inspire la confiance et la stabilité.' },
      { nom: 'Vert émeraude', hex: '#3CB371', explication: 'Rappelle la fraîcheur et le naturel.' },
      { nom: 'Or champagne', hex: '#D4AF37', explication: 'Apporte une touche haut de gamme.' },
      { nom: 'Rose lotus', hex: '#F3B6CF', explication: 'Adoucit l’ensemble.' },
      { nom: 'Gris perle', hex: '#D3D3D3', explication: 'Sert de base neutre.' },
    ],
    slogan: '',
  },
  {
    nom: 'Soleil levant',
    idee: 'Exemple sans IA. Un soleil qui se lève, pour une marque accueillante et optimiste.',
    symbole_svg:
      '<path d="M22 68A28 28 0 0 1 78 68"/><path d="M10 68L90 68"/><path d="M26 82L74 82"/><path d="M50 14L50 28"/><path d="M20 30L29 40"/><path d="M80 30L71 40"/>',
    symbole_explication: 'Le soleil levant évoque un nouveau départ et la chaleur de l’accueil.',
    cadre: 'cercle',
    cadre_explication: 'Le cercle rassemble et donne un aspect de sceau.',
    casse: 'capitales',
    police_titre: 'Montserrat',
    police_texte: 'Nunito',
    police_explication: 'Montserrat est géométrique et moderne ; Nunito, arrondie, rend les textes amicaux.',
    couleurs: [
      { nom: 'Terre cuite', hex: '#8A3B1E', explication: 'Chaleureuse et artisanale.' },
      { nom: 'Ocre soleil', hex: '#E0A030', explication: 'Lumineuse, elle attire l’œil.' },
      { nom: 'Vert olive', hex: '#6B7A3A', explication: 'Ancre la marque dans le terroir.' },
      { nom: 'Sable', hex: '#F1E3CF', explication: 'Un fond doux pour laisser respirer.' },
      { nom: 'Gris galet', hex: '#D9D6D0', explication: 'Neutre et discret.' },
    ],
    slogan: '',
  },
  {
    nom: 'Lien',
    idee: 'Exemple sans IA. Deux formes qui s’entrelacent, pour une marque de service et de confiance.',
    symbole_svg: '<rect x="14" y="26" width="44" height="44" rx="12"/><rect x="42" y="30" width="44" height="44" rx="22"/><circle cx="50" cy="50" r="4" fill="currentColor" stroke="none"/>',
    symbole_explication: 'Les deux formes liées évoquent la relation entre l’entreprise et ses clients.',
    cadre: 'aucun',
    cadre_explication: 'Sans cadre, le logo reste léger et moderne.',
    casse: 'normal',
    police_titre: 'Poppins',
    police_texte: 'Poppins',
    police_explication: 'Poppins, ronde et franche, donne une image actuelle et accessible.',
    couleurs: [
      { nom: 'Bleu nuit', hex: '#1B2A4A', explication: 'Sérieux et rassurant.' },
      { nom: 'Corail', hex: '#F26B5B', explication: 'Dynamique, pour les boutons et les titres.' },
      { nom: 'Bleu ciel', hex: '#7FB7E6', explication: 'Aère et modernise.' },
      { nom: 'Crème', hex: '#F6EFE6', explication: 'Un fond chaleureux.' },
      { nom: 'Gris brume', hex: '#DDE1E6', explication: 'Pour les traits et les fonds discrets.' },
    ],
    slogan: '',
  },
];

export function directionsExemple(brief) {
  return EXEMPLES.map((e) => normaliserDirection({ ...e, exemple: true }, brief)).filter(Boolean).map(avecTraces);
}

// ---------- Demande à Claude ----------
const SYSTEM = `Tu es directeur artistique dans une petite agence française. Tu crées l'identité de marque de petites entreprises (artisans, commerces, indépendants).

Pour le client décrit, propose exactement 3 directions de marque nettement différentes (par exemple : une sobre et haut de gamme, une chaleureuse, une moderne). Chaque direction comprend :

1. Un SYMBOLE dessiné en SVG. C'est le cœur du logo.
   - Zone de dessin : 100 × 100. Reste entre 8 et 92. Centre le dessin.
   - Balises permises : path, circle, ellipse, rect, line, polyline, polygon, g. Rien d'autre (pas de texte, pas de lettre, pas d'image, pas de style, pas de dégradé).
   - Dessin au trait par défaut : les formes héritent d'un trait de 4, bouts arrondis, sans remplissage. Pour une forme pleine, écris fill="currentColor" stroke="none". Tu peux changer stroke-width (entre 2 et 8).
   - Une seule couleur. Entre 4 et 24 formes. Géométrique, épuré, de préférence symétrique.
   - Il doit rester reconnaissable en tout petit (icône de 32 pixels) et en noir sur blanc.
   - Il doit évoquer le métier, le produit, le lieu ou l'origine du client, par une idée simple (comme une fleur de lotus stylisée pour une entreprise liée au Vietnam). Jamais un cliché générique (ampoule, globe, poignée de main, engrenage), jamais l'imitation d'un logo existant.
   - Soigne le tracé : courbes régulières, points alignés, formes fermées quand il le faut.
2. Un CADRE autour du symbole et du nom : ovale, cercle, carre, ecusson ou aucun.
3. Le NOM du client coupé en deux lignes : nom_fort (la partie mise en avant, en gras) et nom_leger (le reste, en petit ; vide si le nom tient en un mot court). Ensemble, ils reprennent le nom du client mot pour mot, sans rien ajouter ni retirer.
4. Les POLICES, choisies dans les listes données.
5. Exactement 5 COULEURS, dans cet ordre : principale (foncée, elle porte les textes), secondaire, accent (touche de prestige ou d'énergie), douce (claire), neutre (gris ou beige très clair). Donne à chacune un nom évocateur en français (« Bleu profond », « Vert émeraude ») et un code hexadécimal. Si le client a indiqué une couleur, pars d'elle.
6. Un SLOGAN court (facultatif : vide si rien de juste ne vient). N'invente aucun fait sur l'entreprise.

Chaque explication (idée, symbole, cadre, polices, chaque couleur) tient en une ou deux phrases simples, en français, et relie le choix à l'activité du client. Elles seront imprimées telles quelles dans sa charte graphique : pas de jargon, pas de tiret long, vouvoiement implicite (parle de la marque, pas du lecteur).`;

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['directions'],
  properties: {
    directions: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['nom', 'idee', 'symbole_svg', 'symbole_explication', 'cadre', 'cadre_explication', 'nom_fort', 'nom_leger', 'casse', 'police_titre', 'police_texte', 'police_explication', 'couleurs', 'slogan'],
        properties: {
          nom: { type: 'string', description: 'Nom court de la direction, 1 à 3 mots' },
          idee: { type: 'string' },
          symbole_svg: { type: 'string', description: 'Les balises SVG du symbole, sans la balise <svg> autour' },
          symbole_explication: { type: 'string' },
          cadre: { type: 'string', enum: CADRES },
          cadre_explication: { type: 'string' },
          nom_fort: { type: 'string' },
          nom_leger: { type: 'string' },
          casse: { type: 'string', enum: ['capitales', 'normal'] },
          police_titre: { type: 'string', enum: POLICES_TITRE },
          police_texte: { type: 'string', enum: POLICES_TEXTE },
          police_explication: { type: 'string' },
          couleurs: {
            type: 'array',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['nom', 'hex', 'explication'],
              properties: { nom: { type: 'string' }, hex: { type: 'string' }, explication: { type: 'string' } },
            },
          },
          slogan: { type: 'string' },
        },
      },
    },
  },
};

const texteDe = (msg) =>
  (msg?.content || [])
    .filter((b) => b.type === 'text')
    .map((b) => b.text)
    .join('');

function contexteClient(rec, remarque) {
  const b = rec.brief || {};
  const L = (label, v, n = 600) => (String(v || '').trim() ? `${label} : ${String(v).trim().slice(0, n)}` : '');
  return [
    L('Nom de l’entreprise (à reprendre mot pour mot)', b.businessName || rec.name),
    L('Métier', b.sector === 'autre' ? b.sectorOther : b.sector),
    L('Ville', b.city),
    L('Activité', b.description, 1500),
    L('Services ou produits', [b.services, b.products].filter(Boolean).join('\n'), 1200),
    L('Points forts', b.strengths),
    L('Clientèle visée', b.audience),
    L('Ambiances souhaitées', (b.moods || []).join(', ')),
    L('Couleur indiquée par le client', b.color),
    L('Demande de l’agence pour cette série', remarque, 500),
  ]
    .filter(Boolean)
    .join('\n');
}

// Renvoie { directions: [...], source: 'ia' | 'exemple' }
export async function proposerDirections(rec, { remarque = '' } = {}) {
  const cfg = config();
  const brief = rec.brief || {};
  if (!String(brief.businessName || rec.name || '').trim()) throw new IdentiteError('Il manque le nom de l’entreprise : remplissez d’abord le brief.', 'no_name', 400);
  const b = { ...brief, businessName: brief.businessName || rec.name };
  if (!cfg.apiKey) return { directions: directionsExemple(b), source: 'exemple' };

  const client = new Anthropic({
    apiKey: cfg.apiKey,
    maxRetries: 1,
    timeout: 240_000,
    ...(cfg.workspaceId ? { defaultHeaders: { 'anthropic-workspace-id': cfg.workspaceId } } : {}),
  });
  const consigne = `${contexteClient(rec, remarque)}\n\nPolices de titres possibles : ${POLICES_TITRE.join(', ')}.\nPolices de texte possibles : ${POLICES_TEXTE.join(', ')}.\n\nPropose les 3 directions. Réponds en JSON : { "directions": [ ... ] }.`;
  const base = { model: cfg.model, max_tokens: 12000, system: SYSTEM, messages: [{ role: 'user', content: consigne }] };
  let msg;
  try {
    try {
      msg = await client.messages.create({ ...base, output_config: { format: { type: 'json_schema', schema: SCHEMA }, ...(cfg.effort ? { effort: cfg.effort } : {}) } });
    } catch (e) {
      if (e?.status === 400 && /output_config|json_schema|schema|effort|format/i.test(String(e?.message))) msg = await client.messages.create(base);
      else throw e;
    }
  } catch (e) {
    const status = e?.status;
    const message = String(e?.message || '');
    console.error('[identite]', status || '-', message.slice(0, 300));
    if (status === 401 || status === 403) throw new IdentiteError('La clé Claude a été refusée par Anthropic.', 'auth');
    if (status === 400 && /credit|balance|billing/i.test(message)) throw new IdentiteError('Le crédit API Claude est épuisé.', 'credit', 402);
    if (status === 429 || status === 529 || status === 503) throw new IdentiteError('Claude est momentanément surchargé : réessayez dans une minute.', 'overloaded', 503);
    throw new IdentiteError('La proposition de logos a échoué. Réessayez.', 'failed');
  }
  if (msg.stop_reason === 'refusal') throw new IdentiteError('L’IA a refusé cette demande.', 'refused');
  if (msg.stop_reason === 'max_tokens') throw new IdentiteError('La réponse de l’IA a été coupée. Réessayez.', 'truncated');
  let data;
  try {
    data = parseJsonLoose(texteDe(msg));
  } catch {
    throw new IdentiteError('La réponse de l’IA était illisible. Réessayez.', 'invalid_json');
  }
  const directions = (Array.isArray(data?.directions) ? data.directions : [])
    .slice(0, 3)
    .map((d) => normaliserDirection(d, b))
    .filter(Boolean)
    .map(avecTraces);
  if (!directions.length) throw new IdentiteError('L’IA n’a rendu aucun dessin utilisable. Réessayez.', 'empty');
  return { directions, source: 'ia' };
}
