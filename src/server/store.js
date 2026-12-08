// Stockage des dossiers clients.
// En ligne : Vercel Blob en mode privé (à créer une fois dans Vercel › Storage).
// En local (npm run dev) sans Vercel Blob : dossier .data/ à la racine du projet.
//
// Organisation :
//   settings.json                 réglages de l'agence
//   clients/<id>.json             un dossier client
//   clients/<id>/img/<imgId>      photos, logo et images IA du client
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { nettoyerCharges, totalCharges, majHistoFraisFixes, moisDe, aujourdhuiParis } from '../engine/finances.js';

export class StoreError extends Error {
  constructor(message, code, status = 500) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

const ID_RE = /^[A-Za-z0-9_-]{8,40}$/;
export const validId = (id) => typeof id === 'string' && ID_RE.test(id);
export const newId = (bytes = 12) => crypto.randomBytes(bytes).toString('base64url');

function blobConfigured() {
  return Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
}

// Le repli sur disque ne sert qu'en local : sur Vercel le disque est effacé à chaque appel
export function storageMode() {
  if (blobConfigured()) return 'blob';
  if (!process.env.VERCEL) return 'local';
  return 'none';
}

function assertReady() {
  if (storageMode() === 'none') {
    throw new StoreError('Le stockage n’est pas encore branché. Dans Vercel : Storage › Create › Blob (accès Private), reliez-le au projet puis redéployez.', 'no_storage', 503);
  }
}

// ---------- Accès bas niveau ----------
let blobLib = null;
async function blob() {
  if (!blobLib) blobLib = await import('@vercel/blob');
  return blobLib;
}

const LOCAL_ROOT = path.join(process.cwd(), '.data');
const localPath = (p) => {
  const full = path.join(LOCAL_ROOT, p);
  if (!full.startsWith(LOCAL_ROOT + path.sep)) throw new StoreError('Chemin invalide.', 'bad_path', 400);
  return full;
};

async function readRaw(pathname) {
  assertReady();
  if (storageMode() === 'local') {
    try {
      const buf = await fs.readFile(localPath(pathname));
      let meta = {};
      try {
        meta = JSON.parse(await fs.readFile(localPath(pathname) + '.meta', 'utf8'));
      } catch {}
      return { buffer: buf, contentType: meta.contentType || 'application/octet-stream', etag: String(buf.length) + ':' + crypto.createHash('md5').update(buf).digest('hex') };
    } catch (e) {
      if (e.code === 'ENOENT') return null;
      throw e;
    }
  }
  const { get } = await blob();
  let res;
  try {
    res = await get(pathname, { access: 'private', useCache: false });
  } catch (e) {
    if (e instanceof blobLib.BlobNotFoundError) return null;
    throw e;
  }
  if (!res || res.statusCode !== 200) return null;
  const buffer = Buffer.from(await new Response(res.stream).arrayBuffer());
  return { buffer, contentType: res.blob.contentType, etag: res.blob.etag };
}

async function writeRaw(pathname, body, { contentType, ifMatch, overwrite = true, cacheSeconds } = {}) {
  assertReady();
  if (storageMode() === 'local') {
    const file = localPath(pathname);
    await fs.mkdir(path.dirname(file), { recursive: true });
    if (!overwrite) {
      // Création seulement si absent, de façon atomique (comme allowOverwrite: false de Vercel Blob)
      const tmpNew = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.new`;
      await fs.writeFile(tmpNew, body);
      try {
        await fs.link(tmpNew, file);
      } catch (e) {
        if (e.code === 'EEXIST') throw new Error('Ce fichier existe déjà.');
        throw e;
      } finally {
        await fs.rm(tmpNew, { force: true });
      }
      await fs.writeFile(file + '.meta', JSON.stringify({ contentType }));
      return;
    }
    if (ifMatch) {
      const cur = await readRaw(pathname);
      if (cur && cur.etag !== ifMatch) {
        const e = new Error('precondition failed');
        e.name = 'BlobPreconditionFailedError';
        throw e;
      }
    }
    // Écriture atomique : fichier temporaire puis renommage
    const tmp = `${file}.${process.pid}.${Date.now()}.${Math.random().toString(36).slice(2)}.tmp`;
    await fs.writeFile(tmp, body);
    await fs.rename(tmp, file);
    await fs.writeFile(file + '.meta', JSON.stringify({ contentType }));
    return;
  }
  const { put } = await blob();
  await put(pathname, body, {
    access: 'private',
    contentType,
    addRandomSuffix: false,
    allowOverwrite: overwrite,
    ...(ifMatch ? { ifMatch } : {}),
    ...(cacheSeconds ? { cacheControlMaxAge: cacheSeconds } : {}),
  });
}

async function listJson(prefix) {
  assertReady();
  if (storageMode() === 'local') {
    try {
      const names = await fs.readdir(localPath(prefix.replace(/\/$/, '')));
      return names.filter((n) => n.endsWith('.json')).map((n) => prefix + n);
    } catch (e) {
      if (e.code === 'ENOENT') return [];
      throw e;
    }
  }
  const { list } = await blob();
  const out = [];
  let cursor;
  do {
    const res = await list({ prefix, mode: 'folded', cursor, limit: 1000 });
    for (const b of res.blobs) if (b.pathname.endsWith('.json')) out.push(b.pathname);
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
  return out;
}

async function removePrefix(prefix, extra = []) {
  assertReady();
  if (storageMode() === 'local') {
    for (const p of extra) {
      await fs.rm(localPath(p), { force: true });
      await fs.rm(localPath(p) + '.meta', { force: true });
    }
    await fs.rm(localPath(prefix.replace(/\/$/, '')), { recursive: true, force: true });
    return;
  }
  const { list, del } = await blob();
  // Le dossier d'abord : s'il ne reste que des images orphelines, plus rien ne les affiche
  if (extra.length) await del(extra);
  let cursor;
  do {
    const res = await list({ prefix, cursor, limit: 1000 });
    if (res.blobs.length) await del(res.blobs.map((b) => b.url));
    cursor = res.hasMore ? res.cursor : undefined;
  } while (cursor);
}

async function readJson(pathname) {
  const raw = await readRaw(pathname);
  if (!raw) return null;
  try {
    return { data: JSON.parse(raw.buffer.toString('utf8')), etag: raw.etag };
  } catch {
    return null;
  }
}

function isConflict(e) {
  if (blobLib && e instanceof blobLib.BlobPreconditionFailedError) return true;
  return e?.name === 'BlobPreconditionFailedError' || /precondition/i.test(String(e?.message || ''));
}

// En local, les modifications d'un même fichier passent une par une
const locks = new Map();
function withLocalLock(key, fn) {
  if (storageMode() !== 'local') return fn();
  const prev = locks.get(key) || Promise.resolve();
  const run = prev.then(fn, fn);
  locks.set(key, run.catch(() => {}));
  return run;
}

// Lecture, modification, écriture : si quelqu'un a écrit entre-temps, on recommence
function updateJson(pathname, fn) {
  return withLocalLock(pathname, () => updateJsonOnce(pathname, fn));
}

// Lecture avant modification. L'ETag vient des métadonnées de l'API Blob (head), comme le
// prévoit la documentation des écritures conditionnelles : celui renvoyé avec le contenu passe
// par le CDN, qui le transforme (« W/… ») quand il compresse un fichier, et ne serait jamais reconnu.
async function readForUpdate(pathname) {
  if (storageMode() === 'local') return readJson(pathname);
  const { head } = await blob();
  let meta;
  try {
    meta = await head(pathname);
  } catch (e) {
    if (e instanceof blobLib.BlobNotFoundError) return null;
    throw e;
  }
  // Contenu lu après l'ETag : si quelqu'un écrit entre les deux, l'écriture conditionnelle échoue et on recommence
  const cur = await readJson(pathname);
  if (!cur) return null;
  return { data: cur.data, etag: meta?.etag || '' };
}

async function updateJsonOnce(pathname, fn) {
  for (let attempt = 0; attempt < 6; attempt++) {
    const cur = await readForUpdate(pathname);
    if (!cur) return null;
    // Sans ETag, impossible d'écrire sans risquer d'effacer une autre modification
    if (!cur.etag) throw new StoreError('Le dossier n’a pas pu être verrouillé pour l’enregistrement. Réessayez.', 'conflict', 409);
    const next = await fn(structuredClone(cur.data));
    if (!next) return cur.data;
    try {
      await writeRaw(pathname, JSON.stringify(next), { contentType: 'application/json', ifMatch: cur.etag });
      return next;
    } catch (e) {
      if (!isConflict(e)) throw e;
      await new Promise((r) => setTimeout(r, 80 + Math.random() * 220));
    }
  }
  throw new StoreError('Le dossier a été modifié en même temps ailleurs. Réessayez.', 'conflict', 409);
}

// Lecture-modification d'un fichier d'état, créé au premier besoin
async function upsertJson(pathname, initial, fn) {
  const out = await updateJson(pathname, fn);
  if (out !== null) return out;
  const first = (await fn(structuredClone(initial))) || initial;
  try {
    await writeRaw(pathname, JSON.stringify(first), { contentType: 'application/json', overwrite: false });
    return first;
  } catch (e) {
    // Créé entre-temps par un autre appel : on repasse par la modification
    const again = await updateJson(pathname, fn);
    if (again !== null) return again;
    throw e;
  }
}

// ---------- Sécurité de l'espace agence (double authentification) ----------
export const SECURITE_VIDE = { totp: null, secours: [], sv: 1, echecs: [] };

export async function getSecurite() {
  if (storageMode() === 'none') return null;
  const cur = await readJson('securite.json');
  return { ...SECURITE_VIDE, ...(cur?.data || {}) };
}

export function updateSecurite(fn) {
  return upsertJson('securite.json', SECURITE_VIDE, (s) => fn({ ...SECURITE_VIDE, ...s }));
}

// ---------- Pilotage : ce qui a déjà été constaté (problèmes en cours, journal) ----------
export const PILOTAGE_VIDE = { problemes: {}, journal: [], verifieLe: null };

export async function getPilotage() {
  if (storageMode() === 'none') return { ...PILOTAGE_VIDE };
  const cur = await readJson('pilotage.json').catch(() => null);
  return { ...PILOTAGE_VIDE, ...(cur?.data || {}) };
}

export function updatePilotage(fn) {
  return upsertJson('pilotage.json', PILOTAGE_VIDE, (s) => fn({ ...PILOTAGE_VIDE, ...s }));
}

// ---------- Réglages de l'agence ----------
export const DEFAULT_HOSTING = 'Vercel Inc., 340 S Lemon Ave #4133, Walnut, CA 91789, États-Unis — vercel.com';

export const DEFAULT_SETTINGS = {
  studioName: process.env.NEXT_PUBLIC_APP_NAME || 'Studio Site',
  ownerName: 'Alexandre',
  email: '',
  phone: '',
  hosting: DEFAULT_HOSTING,
  // Mise en ligne automatique (GitHub + Vercel) : coupée tant que tu ne l'actives pas
  autoPublish: false,
  // Frais fixes mensuels de l'agence (Accueil, suivi financier) : [{ id, libelle, montant en centimes }]
  charges: [],
  // Total des frais fixes mois par mois (rempli à l'enregistrement, jamais modifiable depuis le navigateur)
  fraisFixesHisto: [],
  // E-mail quand un site tombe en panne (surveillance automatique toutes les 5 minutes)
  alertesEmail: true,
  // Agent d'inspiration : visite et analyse des sites du métier à chaque questionnaire reçu
  inspirationAuto: true,
};

export async function getSettings() {
  if (storageMode() === 'none') return { ...DEFAULT_SETTINGS };
  const cur = await readJson('settings.json').catch(() => null);
  return { ...DEFAULT_SETTINGS, ...(cur?.data || {}) };
}

export async function saveSettings(input) {
  const s = { ...(await getSettings()) };
  for (const k of Object.keys(DEFAULT_SETTINGS)) if (typeof DEFAULT_SETTINGS[k] === 'string' && typeof input?.[k] === 'string') s[k] = input[k].slice(0, 300).trim();
  if (typeof input?.autoPublish === 'boolean') s.autoPublish = input.autoPublish;
  if (typeof input?.alertesEmail === 'boolean') s.alertesEmail = input.alertesEmail;
  if (typeof input?.inspirationAuto === 'boolean') s.inspirationAuto = input.inspirationAuto;
  // Domaines de test de l'Atelier libre (les derniers utilisés, pour les reproposer)
  if (Array.isArray(input?.domainesTest)) s.domainesTest = [...new Set(input.domainesTest.map((d) => String(d || '').trim().toLowerCase()).filter((d) => /^[a-z0-9.-]{4,253}$/.test(d)))].slice(0, 6);
  if (Array.isArray(input?.charges)) {
    const avant = totalCharges(s.charges);
    s.charges = nettoyerCharges(input.charges);
    s.fraisFixesHisto = majHistoFraisFixes(s.fraisFixesHisto, avant, totalCharges(s.charges), moisDe(aujourdhuiParis()));
  }
  if (!s.studioName) s.studioName = DEFAULT_SETTINGS.studioName;
  if (!s.ownerName) s.ownerName = DEFAULT_SETTINGS.ownerName;
  await writeRaw('settings.json', JSON.stringify(s), { contentType: 'application/json' });
  return s;
}

// ---------- Dossiers clients ----------
export const STATUSES = ['sent', 'answered', 'generated', 'proposed', 'chosen', 'live'];

const recordPath = (id) => {
  if (!validId(id)) throw new StoreError('Lien invalide.', 'bad_id', 404);
  return `clients/${id}.json`;
};

export async function createClient({ name = '', contact = '', formula = '', mode = 'send', essai = false } = {}) {
  const now = new Date().toISOString();
  const rec = {
    id: newId(),
    createdAt: now,
    updatedAt: now,
    name: String(name).slice(0, 120).trim(),
    contact: String(contact).slice(0, 200).trim(),
    formula: String(formula).slice(0, 60),
    status: mode === 'self' ? 'answered' : 'sent',
    filledBy: mode === 'self' ? 'agence' : 'client',
    qStep: 0,
    brief: null,
    submittedAt: null,
    result: null,
    aiImages: [],
    stockImages: [],
    picked: [],
    message: '',
    proposedAt: null,
    choice: null,
    checks: {},
    liveUrl: '',
    liveAt: null,
    log: [{ at: now, what: (essai ? 'Dossier d’essai créé (Atelier libre). ' : '') + (mode === 'self' ? 'Dossier créé (brief rempli par l’agence)' : 'Dossier créé, questionnaire prêt à envoyer') }],
    // Dossier d'essai (Atelier libre) : même parcours qu'un vrai client, sans Drive ni Suivi clients
    ...(essai ? { essai: true } : {}),
  };
  await writeRaw(recordPath(rec.id), JSON.stringify(rec), { contentType: 'application/json', overwrite: false });
  return rec;
}

export async function getClient(id) {
  const cur = await readJson(recordPath(id));
  return cur?.data || null;
}

export async function updateClient(id, fn) {
  return updateJson(recordPath(id), async (rec) => {
    const next = await fn(rec);
    if (!next) return null;
    next.updatedAt = new Date().toISOString();
    if (Array.isArray(next.log) && next.log.length > 60) next.log = next.log.slice(-60);
    return next;
  });
}

export async function listClients() {
  const paths = await listJson('clients/');
  const recs = await Promise.all(paths.map((p) => readJson(p).then((r) => r?.data).catch(() => null)));
  return recs.filter(Boolean).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export async function deleteClient(id) {
  const json = recordPath(id);
  await removePrefix(`clients/${id}/`, [json]);
}

// ---------- Images ----------
const IMG_TYPES = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
export const MAX_IMAGE_BYTES = 4 * 1024 * 1024;

export async function saveImage(clientId, buffer, contentType) {
  if (!validId(clientId)) throw new StoreError('Lien invalide.', 'bad_id', 404);
  if (!IMG_TYPES[contentType]) throw new StoreError('Format d’image non accepté (JPEG, PNG ou WebP).', 'bad_type', 415);
  if (!buffer?.length || buffer.length > MAX_IMAGE_BYTES) throw new StoreError('Image trop lourde (4 Mo au maximum).', 'too_big', 413);
  const id = newId(9);
  // Image jamais réécrite : elle peut rester en cache longtemps
  await writeRaw(`clients/${clientId}/img/${id}`, buffer, { contentType, overwrite: false, cacheSeconds: 60 * 60 * 24 * 30 });
  return { id, ext: IMG_TYPES[contentType] };
}

export async function readImage(clientId, imgId) {
  if (!validId(clientId) || !validId(imgId)) return null;
  assertReady();
  if (storageMode() === 'local') return readRaw(`clients/${clientId}/img/${imgId}`);
  // Les images ne changent jamais : la lecture via le cache est sûre et plus rapide
  const { get } = await blob();
  const res = await get(`clients/${clientId}/img/${imgId}`, { access: 'private' }).catch((e) => {
    if (e instanceof blobLib.BlobNotFoundError) return null;
    throw e;
  });
  if (!res || res.statusCode !== 200) return null;
  return { stream: res.stream, contentType: res.blob.contentType, etag: res.blob.etag };
}

// ---------- Identité de marque : fichiers fabriqués par l'agent (archive, charte, aperçus) ----------
//   clients/<id>/identite/<nom>   réécrits à chaque fabrication
const IDENTITE_RE = /^[a-z0-9-]{2,40}\.(zip|pdf|png|jpg)$/;
export const fichierIdentiteValide = (nom) => typeof nom === 'string' && IDENTITE_RE.test(nom);
export async function saveFichierIdentite(clientId, nom, buffer, contentType) {
  if (!validId(clientId) || !fichierIdentiteValide(nom)) throw new StoreError('Fichier invalide.', 'bad_id', 404);
  await writeRaw(`clients/${clientId}/identite/${nom}`, buffer, { contentType });
}
export async function readFichierIdentite(clientId, nom) {
  if (!validId(clientId) || !fichierIdentiteValide(nom)) return null;
  return readRaw(`clients/${clientId}/identite/${nom}`);
}

// ---------- Inspiration : sites visités par l'agent (bibliothèque commune à tous les dossiers) ----------
//   inspiration/index.json          résumé de chaque site (page Inspiration, réutilisation par métier)
//   inspiration/attente.json        dossiers dont l'agent n'a pas fini (repris par la surveillance)
//   inspiration/sites/<site>.json   fiche complète d'un site : relevé, analyse, captures
//   inspiration/captures/<capture>  captures d'écran (JPEG), jamais réécrites
const SITE_RE = /^[a-f0-9]{16}$/;
const CAPTURE_RE = /^[a-f0-9]{16}-[a-z0-9-]{2,24}$/;
export const siteIdValide = (id) => typeof id === 'string' && SITE_RE.test(id);
export const captureIdValide = (id) => typeof id === 'string' && CAPTURE_RE.test(id);
export const INSPIRATION_INDEX_VIDE = { sites: {} };
export const INSPIRATION_ATTENTE_VIDE = { dossiers: {} };

export async function getInspirationIndex() {
  if (storageMode() === 'none') return { ...INSPIRATION_INDEX_VIDE };
  const cur = await readJson('inspiration/index.json');
  return { ...INSPIRATION_INDEX_VIDE, ...(cur?.data || {}) };
}
export function updateInspirationIndex(fn) {
  return upsertJson('inspiration/index.json', INSPIRATION_INDEX_VIDE, (s) => fn({ ...INSPIRATION_INDEX_VIDE, ...s }));
}
export async function getInspirationAttente() {
  if (storageMode() === 'none') return { ...INSPIRATION_ATTENTE_VIDE };
  const cur = await readJson('inspiration/attente.json').catch(() => null);
  return { ...INSPIRATION_ATTENTE_VIDE, ...(cur?.data || {}) };
}
export function updateInspirationAttente(fn) {
  return upsertJson('inspiration/attente.json', INSPIRATION_ATTENTE_VIDE, (s) => fn({ ...INSPIRATION_ATTENTE_VIDE, ...s }));
}
// Collecte en amont (inspiration/collecte.json) : la collecte en cours, l'historique, et pour chaque
// métier le nombre de collectes déjà faites (chaque nouvelle cherche sous un autre angle)
export const COLLECTE_VIDE = { run: null, historique: [], rangs: {} };
export async function getCollecte() {
  if (storageMode() === 'none') return { ...COLLECTE_VIDE };
  const cur = await readJson('inspiration/collecte.json').catch(() => null);
  return { ...COLLECTE_VIDE, ...(cur?.data || {}) };
}
export function updateCollecte(fn) {
  return upsertJson('inspiration/collecte.json', COLLECTE_VIDE, (s) => fn({ ...COLLECTE_VIDE, ...s }));
}
export async function getFicheSite(siteId) {
  if (!siteIdValide(siteId)) return null;
  const cur = await readJson(`inspiration/sites/${siteId}.json`);
  return cur?.data || null;
}
export async function saveFicheSite(siteId, fiche) {
  if (!siteIdValide(siteId)) throw new StoreError('Site invalide.', 'bad_id', 400);
  await writeRaw(`inspiration/sites/${siteId}.json`, JSON.stringify(fiche), { contentType: 'application/json' });
}
export async function saveCapture(captureId, buffer) {
  if (!captureIdValide(captureId)) throw new StoreError('Capture invalide.', 'bad_id', 400);
  if (!buffer?.length || buffer.length > 8 * 1024 * 1024) throw new StoreError('Capture trop lourde.', 'too_big', 413);
  await writeRaw(`inspiration/captures/${captureId}`, buffer, { contentType: 'image/jpeg', cacheSeconds: 60 * 60 * 24 * 30 });
}
export async function readCapture(captureId) {
  if (!captureIdValide(captureId)) return null;
  const raw = await readRaw(`inspiration/captures/${captureId}`);
  return raw ? { buffer: raw.buffer, contentType: 'image/jpeg' } : null;
}
// Un site retiré de la bibliothèque : sa fiche, puis ses captures
export async function supprimerFicheSite(siteId, captures = []) {
  if (!siteIdValide(siteId)) return;
  const ids = captures.map((c) => (typeof c === 'string' ? c : c?.id)).filter(captureIdValide);
  await removePrefix(`inspiration/captures/${siteId}-`, [`inspiration/sites/${siteId}.json`, ...ids.map((c) => `inspiration/captures/${c}`)]);
}

// ---------- Appli Devis & Factures (option vendue aux clients) ----------
//   devis/<espace>.json   un espace par client : compte, entreprise, produits, devis, factures
//   devis/comptes.json    empreinte de l'e-mail de connexion → espace
//   devis/cle.json        clé qui signe les sessions de l'appli (créée au premier besoin)
const WID_RE = /^[A-Za-z0-9_-]{16,40}$/;
export const widValide = (w) => typeof w === 'string' && WID_RE.test(w);
function cheminDevis(w) {
  if (!widValide(w)) throw new StoreError('Lien invalide.', 'bad_id', 404);
  return `devis/${w}.json`;
}
export async function getDevisEspace(w) {
  const cur = await readJson(cheminDevis(w));
  return cur?.data || null;
}
export function updateDevisEspace(w, fn) {
  return updateJson(cheminDevis(w), fn);
}
// Tous les espaces (pour la page « Comptes Devis & Factures » de l'agence)
export async function listerDevisEspaces() {
  const paths = await listJson('devis/');
  return paths.map((p) => p.slice('devis/'.length, -'.json'.length)).filter(widValide);
}
export async function supprimerDevisEspace(w) {
  const p = cheminDevis(w);
  assertReady();
  if (storageMode() === 'local') {
    await fs.rm(localPath(p), { force: true });
    await fs.rm(localPath(p) + '.meta', { force: true });
    return;
  }
  const { del } = await blob();
  await del([p]);
}
export async function creerDevisEspace(w, data) {
  await writeRaw(cheminDevis(w), JSON.stringify(data), { contentType: 'application/json', overwrite: false });
  return data;
}
export const COMPTES_DEVIS_VIDE = { emails: {} };
export async function getComptesDevis() {
  const cur = await readJson('devis/comptes.json');
  return { ...COMPTES_DEVIS_VIDE, ...(cur?.data || {}) };
}
export function updateComptesDevis(fn) {
  return upsertJson('devis/comptes.json', COMPTES_DEVIS_VIDE, (s) => fn({ ...COMPTES_DEVIS_VIDE, ...s }));
}
let cleDevisMemo = null;
export async function cleDevis() {
  if (cleDevisMemo) return cleDevisMemo;
  let k = (await readJson('devis/cle.json'))?.data?.k;
  if (!k) {
    const nouvelle = crypto.randomBytes(32).toString('base64url');
    try {
      await writeRaw('devis/cle.json', JSON.stringify({ k: nouvelle, creeLe: new Date().toISOString() }), { contentType: 'application/json', overwrite: false });
      k = nouvelle;
    } catch {
      // Créée au même instant par un autre appel : on prend la sienne
      k = (await readJson('devis/cle.json'))?.data?.k;
    }
  }
  if (!k) throw new StoreError('L’appli Devis n’a pas pu préparer sa clé de connexion. Réessayez.', 'no_key', 503);
  cleDevisMemo = Buffer.from(k, 'base64url');
  return cleDevisMemo;
}
