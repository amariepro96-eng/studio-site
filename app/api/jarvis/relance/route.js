// Relances aux clients, demandées par Jarvis (src/server/jarvis.js, porte 1.1).
// POST { ref, type: 'questionnaire' | 'choix' | 'facture', envoyer: false|true } avec « Authorization: Bearer <JARVIS_CLE> ».
// envoyer = false : aperçu seulement (rien ne part). Jarvis ne demande l'envoi qu'après le oui de l'agence.
import { accesJarvis, relancePourJarvis, RelanceError } from '../../../../src/server/jarvis.js';
import { route, fail, ok, readBody, origine } from '../../../../src/server/http.js';
import { rateLimited } from '../../../../src/server/config.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MESSAGES = {
  fermee: [503, 'Porte de Jarvis fermée : réglez JARVIS_CLE (32 caractères au moins) dans Vercel, puis redéployez.'],
  refusee: [401, 'Clé de Jarvis refusée.'],
  trop: [429, 'Trop d’essais : réessayez dans une heure.'],
};

export const POST = route(async (req) => {
  const acces = accesJarvis(req);
  if (acces !== 'ok') return fail(MESSAGES[acces][0], MESSAGES[acces][1], acces);
  const body = await readBody(req);
  const envoyer = body?.envoyer === true;
  // Au plus 20 relances envoyées par heure, quoi qu'il arrive
  if (envoyer && rateLimited('jarvis-relances', 20)) return fail(429, 'Plus de 20 relances dans l’heure : sécurité, réessayez plus tard.', 'too_many');
  try {
    return ok(await relancePourJarvis({ ref: body?.ref, type: body?.type, envoyer, origin: origine(req) }));
  } catch (e) {
    if (e instanceof RelanceError) return fail(e.status, e.message, e.code);
    throw e;
  }
});

const refus = () => fail(405, 'Relances : POST seulement.', 'method');
export const GET = refus;
export const PUT = refus;
export const PATCH = refus;
export const DELETE = refus;
