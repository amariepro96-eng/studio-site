// Porte de Jarvis (lecture seule) : l'assistant personnel de l'agence lit l'état de Studio Site
// (dossiers clients, onglet Contrôle, finances du mois) pour prévenir l'agence sur son téléphone
// et répondre à la voix. Rien ne s'écrit par cette porte.
//
// Accès : en-tête « Authorization: Bearer <JARVIS_CLE> ». Sans JARVIS_CLE (32 caractères au moins)
// dans les variables d'environnement de Vercel, la porte reste fermée. Les essais ratés sont
// limités par adresse, et la clé ne donne accès qu'à cette route (jamais à l'espace agence).
//
// Ne sortent jamais par cette porte : coordonnées des clients, liens privés (questionnaire,
// propositions, espace client), réponses détaillées du questionnaire, photos, clés.
import { listClients, getSettings, storageMode } from './store.js';
import { etatPilotage } from './pilotage.js';
import { stageOf, nextAction } from '../engine/records.js';
import { safeEqual } from './http.js';
import { rateLimited, clientIp } from './config.js';

export const VERSION_PORTE = '1.0';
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

function dossier(r) {
  const etape = stageOf(r.status);
  const demandes = r.espace?.creeLe ? (r.espace.demandes || []).filter((d) => ['envoyee', 'acceptee'].includes(d.statut)) : [];
  return {
    id: r.id,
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
        id: s.id,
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
    dossiers: vrais.map(dossier).sort((a, b) => String(b.majLe || '').localeCompare(String(a.majLe || ''))),
    essais: tous.length - vrais.length,
    controle: pil ? controle(pil) : null,
    finances: pil?.finances || null,
  };
}
