// Porte de Jarvis : l'assistant personnel de l'agence lit l'état de Studio Site (dossiers clients,
// onglet Contrôle, finances du mois) pour prévenir l'agence sur son téléphone et répondre à la voix.
// 1.0 : lecture seule (GET /api/jarvis). 1.1 : une seule action, les relances aux clients
// (POST /api/jarvis/relance) — Jarvis en montre d'abord l'aperçu et n'envoie qu'après le oui de l'agence.
// Les dossiers sont désignés par une référence tirée de la clé (« ref »), jamais par leur identifiant :
// l'identifiant sert aussi de lien privé (questionnaire, propositions) et ne sort pas.
//
// Accès : en-tête « Authorization: Bearer <JARVIS_CLE> ». Sans JARVIS_CLE (32 caractères au moins)
// dans les variables d'environnement de Vercel, la porte reste fermée. Les essais ratés sont
// limités par adresse, et la clé ne donne accès qu'à cette route (jamais à l'espace agence).
//
// Ne sortent jamais par cette porte : coordonnées des clients, liens privés (questionnaire,
// propositions, espace client), réponses détaillées du questionnaire, photos, clés.
import crypto from 'node:crypto';
import { listClients, getSettings, storageMode, updateClient } from './store.js';
import { etatClient, aujourdhuiParis, euros } from '../engine/finances.js';
import { envoyerMail, mailPret, emailValide } from './mail.js';
import { etatPilotage } from './pilotage.js';
import { stageOf, nextAction } from '../engine/records.js';
import { safeEqual } from './http.js';
import { rateLimited, clientIp } from './config.js';

export const VERSION_PORTE = '1.1';
const LONGUEUR_MIN = 32;

export function cleJarvis() {
  const cle = String(process.env.JARVIS_CLE || '').trim();
  return cle.length >= LONGUEUR_MIN ? cle : '';
}

// 'ok' | 'fermee' (pas de clé réglée) | 'refusee' | 'trop' (trop d'essais ratés)
export function accesJarvis(req) {
  const cle = cleJarvis();
  if (!cle) return 'fermee';
  const ip = clientIp(req);
  // Au-delà de 10 essais ratés en une heure, l'adresse n'est plus écoutée (même avec la bonne clé)
  if (ratesRecents(ip) >= ESSAIS_RATES_MAX) return 'trop';
  const entete = req.headers.get('authorization') || '';
  const fourni = entete.toLowerCase().startsWith('bearer ') ? entete.slice(7).trim() : '';
  if (fourni && safeEqual(fourni, cle)) return rateLimited('jarvis-ok:' + ip, 600) ? 'trop' : 'ok';
  noterRate(ip);
  return 'refusee';
}

const ESSAIS_RATES_MAX = 10;
const rates = new Map();
function ratesRecents(ip) {
  const liste = (rates.get(ip) || []).filter((t) => Date.now() - t < 3600_000);
  rates.set(ip, liste);
  return liste.length;
}
function noterRate(ip) {
  ratesRecents(ip);
  rates.get(ip).push(Date.now());
  if (rates.size > 5000) rates.clear();
}

const texte = (s, n = 200) => String(s || '').replace(/\s+/g, ' ').trim().slice(0, n);

function derniere(demandes) {
  const d = [...demandes].sort((a, b) => String(b.envoyee || '').localeCompare(String(a.envoyee || '')))[0];
  return d ? texte(d.titre || d.texte, 140) || null : null;
}

// Référence d'un dossier pour Jarvis : stable, impossible à retourner en identifiant sans la clé
export function refDe(id) {
  return crypto.createHmac('sha256', cleJarvis() || 'sans-cle').update('dossier:' + String(id)).digest('base64url').slice(0, 16);
}

const EMAIL_DANS = /[^\s@,;<>()]+@[^\s@,;<>()]+\.[^\s@,;<>()]{2,}/;
export function emailDuClient(r) {
  if (emailValide(r.espace?.email)) return String(r.espace.email).trim();
  const m = String(r.contact || '').match(EMAIL_DANS);
  if (m && emailValide(m[0])) return m[0];
  if (emailValide(r.brief?.email)) return String(r.brief.email).trim();
  return '';
}

function retardDe(r, jour) {
  try {
    return etatClient(r.facturation, jour).retard;
  } catch {
    return { total: 0, lignes: [] };
  }
}

// Relances possibles pour un dossier, selon son étape
function relancesPossibles(r, retard) {
  const types = [];
  if (r.status === 'sent') types.push('questionnaire');
  if (r.status === 'proposed') types.push('choix');
  if (retard.total > 0) types.push('facture');
  return types;
}

function dossier(r, jour = aujourdhuiParis()) {
  const etape = stageOf(r.status);
  const retard = retardDe(r, jour);
  const demandes = r.espace?.creeLe ? (r.espace.demandes || []).filter((d) => ['envoyee', 'acceptee'].includes(d.statut)) : [];
  return {
    ref: refDe(r.id),
    nom: texte(r.brief?.businessName || r.name || 'Client sans nom', 120),
    formule: texte(r.formula, 60),
    metier: texte(r.brief?.sector === 'autre' ? r.brief?.sectorOther : r.brief?.sector, 60),
    ville: texte(r.brief?.city, 60),
    statut: r.status,
    etape: etape.label,
    attend: r.status === 'live' ? null : etape.waiting, // 'client' ou 'agence'
    prochaine: texte(nextAction(r), 160),
    questionnaireEtape: r.status === 'sent' ? Math.min((r.qStep || 0) + 1, 7) : null,
    modelesRetenus: (r.picked || []).length,
    choixFait: Boolean(r.choice),
    enLigne: r.status === 'live',
    adresseSite: r.liveUrl || (r.publication?.domain ? `https://${r.publication.domain}` : r.publication?.url || ''),
    creeLe: r.createdAt || null,
    majLe: r.updatedAt || null,
    reponsesLe: r.submittedAt || null,
    choisiLe: r.choice?.at || null,
    enLigneLe: r.liveAt || r.publication?.publishedAt || null,
    espace: r.espace?.creeLe
      ? { demandes: demandes.length, aPublier: Boolean(r.espace.aPublier), derniereDemande: derniere(demandes) }
      : null,
    retard: retard.total,
    relances: {
      possibles: relancesPossibles(r, retard),
      email: Boolean(emailDuClient(r)),
      dernieres: { ...(r.relances || {}) },
    },
  };
}

function controle(p) {
  return {
    verifieLe: p.verifieLe,
    alerte: p.alerte ? { niveau: p.alerte.niveau, titre: texte(p.alerte.titre), texte: texte(p.alerte.texte, 400) } : null,
    resume: p.resume,
    sites: (p.sites || [])
      .filter((s) => s.etat !== 'prepa')
      .map((s) => ({
        ref: refDe(s.id),
        nom: s.nom,
        etat: s.etat,
        url: s.url,
        problemes: (s.problemes || []).map((x) => ({ id: x.id, niveau: x.niveau, titre: texte(x.titre), resume: texte(x.resume, 300), depuis: x.depuis || null })),
      })),
    journal: (p.journal || []).map((j) => ({ at: j.at, nom: j.nom, type: j.type, titre: texte(j.titre), niveau: j.niveau })),
  };
}

export async function etatPourJarvis() {
  if (storageMode() === 'none') return { porte: VERSION_PORTE, stockage: 'none', dossiers: [], controle: null, finances: null };
  const [tous, settings, pil] = await Promise.all([listClients(), getSettings(), etatPilotage().catch(() => null)]);
  // Essais et client de démo (Atelier libre) : comptés à part, jamais mélangés aux vrais clients
  const vrais = tous.filter((c) => !c.essai && !c.demo);
  return {
    porte: VERSION_PORTE,
    studio: texte(settings.studioName || 'Studio Site', 80),
    genereLe: new Date().toISOString(),
    dossiers: vrais.map((r) => dossier(r)).sort((a, b) => String(b.majLe || '').localeCompare(String(a.majLe || ''))),
    essais: tous.length - vrais.length,
    controle: pil ? controle(pil) : null,
    finances: pil?.finances || null,
  };
}

// ---------- Relances (1.1) ----------
export class RelanceError extends Error {
  constructor(message, code, status = 400) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export const TYPES_RELANCE = ['questionnaire', 'choix', 'facture'];
const DELAI_ENTRE_RELANCES = 48 * 3600_000; // une relance du même genre tous les deux jours au plus

const masquer = (email) => {
  const [u, d] = String(email).split('@');
  return `${u.slice(0, 1)}${'•'.repeat(Math.max(2, Math.min(6, u.length - 1)))}@${d}`;
};

function composer(type, r, settings, origin, retard) {
  const nom = r.brief?.businessName || r.name || 'votre entreprise';
  const signe = settings.ownerName || settings.studioName || '';
  if (type === 'questionnaire') {
    const lien = `${origin}/questionnaire/${r.id}`;
    const ou = r.qStep ? `Vous en êtes à l’étape ${Math.min((r.qStep || 0) + 1, 7)} sur 7 : vos réponses sont gardées, vous reprenez là où vous vous étiez arrêté.` : 'Comptez une dizaine de minutes ; vos réponses sont enregistrées à chaque étape.';
    return {
      lien,
      sujet: `Votre site internet : le questionnaire vous attend`,
      texte: `Bonjour,\n\nPetit rappel pour le site de ${nom} : le questionnaire n’est pas encore terminé.\n{LIEN}\n\n${ou}\n\nSi vous avez une question, répondez simplement à cet e-mail.\n\nÀ bientôt,\n${signe}`,
    };
  }
  if (type === 'choix') {
    const lien = `${origin}/propositions/${r.id}`;
    return {
      lien,
      sujet: `Votre site internet : vos propositions vous attendent`,
      texte: `Bonjour,\n\nLes propositions de site pour ${nom} sont toujours prêtes :\n{LIEN}\n\nOuvrez chaque modèle en grand, puis choisissez celui que vous préférez : c’est la dernière étape avant la mise en ligne.\n\nSi vous hésitez ou souhaitez un changement, répondez simplement à cet e-mail.\n\nÀ bientôt,\n${signe}`,
    };
  }
  const lignes = retard.lignes.slice(0, 12).map((l) => `- ${l.libelle} : ${euros(l.montant)}${l.echeance ? ` (échéance ${l.echeance.split('-').reverse().join('/')})` : ''}`);
  return {
    lien: '',
    sujet: `Règlement en attente — ${nom}`,
    texte: `Bonjour,\n\nSauf erreur de ma part, ce règlement n’est pas encore arrivé :\n${lignes.join('\n')}\nTotal : ${euros(retard.total)}\n\nSi le paiement est déjà parti, merci de ne pas tenir compte de ce message. Pour toute question, répondez simplement à cet e-mail.\n\nBien à vous,\n${signe}`,
  };
}

// Aperçu (envoyer = false) ou envoi d'une relance. Le lien privé n'apparaît jamais dans l'aperçu.
export async function relancePourJarvis({ ref, type, envoyer = false, origin }) {
  if (!TYPES_RELANCE.includes(type)) throw new RelanceError('Relance inconnue : questionnaire, choix ou facture.', 'bad_type');
  if (typeof ref !== 'string' || !/^[A-Za-z0-9_-]{16}$/.test(ref)) throw new RelanceError('Référence de dossier invalide.', 'bad_ref');
  const [tous, settings] = await Promise.all([listClients(), getSettings()]);
  const r = tous.find((c) => !c.essai && !c.demo && refDe(c.id) === ref);
  if (!r) throw new RelanceError('Dossier introuvable.', 'not_found', 404);
  const nom = texte(r.brief?.businessName || r.name || 'Client sans nom', 120);
  const retard = retardDe(r, aujourdhuiParis());
  if (!relancesPossibles(r, retard).includes(type)) {
    const pourquoi = { questionnaire: 'le questionnaire est déjà terminé', choix: 'le client n’est pas à l’étape du choix du modèle', facture: 'aucun règlement en retard' };
    throw new RelanceError(`Pas de relance « ${type} » pour ${nom} : ${pourquoi[type]}.`, 'not_now', 409);
  }
  const email = emailDuClient(r);
  if (!email) throw new RelanceError(`Pas d’adresse e-mail pour ${nom} (seulement un téléphone, ou rien) : relance à faire à la main.`, 'no_email', 409);
  const m = composer(type, r, settings, origin, retard);
  const derniere = r.relances?.[type] || null;
  const apercu = { type, nom, a: masquer(email), sujet: m.sujet, texte: m.texte.replace('{LIEN}', m.lien ? '[lien privé du client]' : ''), derniere };
  if (!envoyer) return { envoye: false, ...apercu };
  if (derniere && Date.now() - Date.parse(derniere) < DELAI_ENTRE_RELANCES) {
    throw new RelanceError(`${nom} a déjà reçu cette relance le ${derniere.slice(0, 10).split('-').reverse().join('/')} : attendez deux jours entre deux relances.`, 'too_soon', 429);
  }
  if (!mailPret()) throw new RelanceError('Envoi d’e-mails pas branché dans Studio Site (BREVO_API_KEY et EMAIL_FROM dans Vercel).', 'mail_off', 503);
  await envoyerMail({ to: email, toName: nom, subject: m.sujet, text: m.texte.replace('{LIEN}', m.lien), replyTo: settings.email, fromName: settings.studioName });
  const le = new Date().toISOString();
  await updateClient(r.id, (x) => {
    x.relances = { ...(x.relances || {}), [type]: le };
    x.journalRelances = [{ type, le, par: 'jarvis' }, ...(x.journalRelances || [])].slice(0, 30);
    return x;
  });
  return { envoye: true, ...apercu, derniere: le };
}
