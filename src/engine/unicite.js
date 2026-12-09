// Règles « anti-répétition » de la page d'accueil : chaque information une seule fois, jamais deux
// blocs du même genre à la suite, une fin de page qui change d'un modèle à l'autre.
// Elles ne valent que pour les modèles générés depuis cette mise à jour (model.regles >= 2) :
// les sites déjà choisis par un client gardent exactement leur page.
import { hashString } from './util.js';

export const REGLES_UNICITE = 2;
export const avecUnicite = (model) => (Number(model?.regles) || 0) >= REGLES_UNICITE;

// Hauts de page qui écrivent déjà le nom en très grand
export const HEROS_NOM_GEANT = new Set(['masthead', 'scinde', 'pied']);

// Familles de blocs : deux blocs de la même famille ne se suivent pas
const GRAND_TEXTE = new Set(['statement', 'manifeste', 'grandmot', 'motsimages']);
const IMAGES_SEULES = new Set(['gallery', 'portes']);
export function familleDe({ name, v }) {
  if (GRAND_TEXTE.has(name)) return 'texte';
  if (name === 'band') return v === 'quote' ? 'texte' : 'image';
  if (name === 'about' && v === 'quote') return 'texte';
  if (IMAGES_SEULES.has(name)) return 'image';
  if (name === 'cta' && v === 'image') return 'image';
  if (name === 'duo' && /(^|\+)visual$/.test(v || '')) return 'image-texte';
  if (name === 'chapitres') return 'image-texte';
  if (name === 'vedette') return 'offer';
  return name;
}
const aInfos = (x) => x.name === 'info' || (x.name === 'duo' && String(x.v || '').split('+').includes('info'));

// Fins de page possibles (avant le bas de page) :
//   appel   : l'invitation seule, les coordonnées restent dans le bas de page
//   visite  : un seul bloc qui réunit l'invitation, l'adresse, les horaires et le téléphone
//   infos   : les infos pratiques puis l'invitation
//   classique : l'invitation puis les infos pratiques
export const FINS = ['visite', 'appel', 'infos', 'classique'];

/**
 * Nettoie l'enchaînement des modules d'un modèle (jetons { name, v }).
 * heroV : le haut de page retenu ; fin : la fin de page (FINS) ; aDesInfos : coordonnées connues.
 * Renvoie les jetons, et si le grand nom du bas de page doit être évité.
 */
export function nettoyerTrame(tokens, { heroV = '', fin = 'classique', aDesInfos = true } = {}) {
  let out = tokens.map((x) => ({ ...x }));
  const nomGeant = HEROS_NOM_GEANT.has(heroV);
  // 1. Le nom en très grand une seule fois : pas de « grand mot » sous un haut de page qui l'écrit déjà
  if (nomGeant) out = out.filter((x) => x.name !== 'grandmot');
  // 2. Les coordonnées une seule fois dans la page : un seul bloc d'infos pratiques. Un duo qui
  //    les répète garde son autre moitié, en bloc complet (une photo seule ne fait pas un bloc)
  let vu = false;
  out = out.flatMap((x) => {
    if (!aInfos(x)) return [x];
    if (!vu) {
      vu = true;
      return [x];
    }
    const autre = x.name === 'duo' ? String(x.v).split('+').find((k) => k !== 'info' && k !== 'visual') : '';
    return autre ? [{ name: autre, v: '' }] : [];
  });
  // 3. Fin de page : l'invitation (et les infos qui la touchent) sont retirées, puis la fin choisie
  //    est posée. Des infos placées plus haut exprès (trame « Pratique ») restent où elles sont.
  const iCta = out.findIndex((x) => x.name === 'cta');
  const iInfo = out.findIndex((x) => x.name === 'info');
  const infoDeFin = iInfo >= 0 && (iCta < 0 || Math.abs(iInfo - iCta) === 1 || iInfo === out.length - 1);
  const cta0 = iCta >= 0 ? out[iCta] : null;
  const infoFin = infoDeFin ? out[iInfo] : null;
  const corps = out.filter((x) => x !== cta0 && x !== infoFin && x.name !== 'cta');
  let cta = cta0;
  // Fin « visite » juste après un duo qui contient les infos : le duo garde son autre moitié et les
  // infos rejoignent l'invitation
  const dernier = corps[corps.length - 1];
  if (fin === 'visite' && dernier?.name === 'duo' && aInfos(dernier)) {
    const autre = String(dernier.v).split('+').find((k) => k !== 'info' && k !== 'visual');
    corps.splice(corps.length - 1, 1, ...(autre ? [{ name: autre, v: '' }] : []));
  }
  const infoAilleurs = corps.some(aInfos);
  cta = cta || { name: 'cta', v: '' };
  const finale = [];
  if (!aDesInfos || infoAilleurs) finale.push(cta);
  else if (fin === 'visite') finale.push({ name: 'cta', v: 'visite' });
  else if (fin === 'appel') finale.push(cta);
  else if (fin === 'infos') finale.push(infoFin || { name: 'info', v: '' }, cta);
  else finale.push(cta, infoFin || { name: 'info', v: '' });
  // L'invitation « coupée en deux » montre aussi les coordonnées : pas à côté d'un bloc d'infos
  if (finale.some(aInfos) || infoAilleurs) finale.forEach((x) => x.name === 'cta' && x.v === 'split' && (x.v = 'boxed'));
  out = [...corps, ...finale];
  // 4. Jamais deux blocs du même genre à la suite (deux grands textes, deux blocs d'images…) :
  //    le second descend après le bloc suivant d'un autre genre ; s'il n'y en a pas, il part
  const fixe = (x) => x.name === 'hero' || x.name === 'marquee' || x.name === 'stripes';
  let garde = 0;
  for (let i = 1; i < out.length && garde < 60; i++) {
    const fb = familleDe(out[i]);
    if (fixe(out[i - 1]) || fixe(out[i]) || familleDe(out[i - 1]) !== fb) continue;
    garde++;
    const [x] = out.splice(i, 1);
    const limite = out.length - finale.length;
    let p = -1;
    for (let k = i + 1; k <= limite; k++) {
      if (familleDe(out[k - 1]) !== fb && (k >= out.length || familleDe(out[k]) !== fb)) {
        p = k;
        break;
      }
    }
    if (p >= 0) out.splice(p, 0, x);
    i--;
  }
  // Deux blocs « grand texte » au plus sur la page
  let textes = 0;
  out = out.filter((x) => familleDe(x) !== 'texte' || ++textes <= 2);
  return { tokens: out, sansGrandNomEnBas: nomGeant || out.some((x) => x.name === 'grandmot') };
}

// Fin de page d'un modèle : donnée à la génération (model.fin, une différente d'un modèle à l'autre),
// puis décalée pour chaque version du style
export function finDuModele(model) {
  const i0 = FINS.indexOf(model?.fin);
  const base = i0 >= 0 ? i0 : hashString(String(model?.variantOf || model?.id || '')) % FINS.length;
  return FINS[(base + (Number(model?.version) || 1) - 1) % FINS.length];
}

// ---------- Textes : une même phrase n'apparaît qu'une fois sur la page ----------

const norm = (s) =>
  String(s || '')
    .toLocaleLowerCase('fr')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

export function suiviTextes() {
  const vus = [];
  const dejaVu = (t) => {
    const n = norm(t);
    if (!n) return true;
    // Même texte, ou l'un repris dans l'autre (une longue phrase coupée ou complétée)
    return vus.some((v) => v === n || (n.length > 40 && v.includes(n)) || (v.length > 40 && n.includes(v)));
  };
  return {
    dejaVu,
    noter(...ts) {
      for (const t of ts) if (norm(t)) vus.push(norm(t));
    },
    // Le premier texte pas encore montré (et le note) ; '' s'ils ont tous déjà servi
    neuf(...cands) {
      const t = cands.find((c) => String(c || '').trim() && !dejaVu(c));
      if (t) vus.push(norm(t));
      return t || '';
    },
  };
}
