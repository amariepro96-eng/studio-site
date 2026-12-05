// Porte de Jarvis, en lecture seule (src/server/jarvis.js) : GET avec « Authorization: Bearer <JARVIS_CLE> ».
import { accesJarvis, etatPourJarvis } from '../../../src/server/jarvis.js';
import { route, fail, ok } from '../../../src/server/http.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MESSAGES = {
  fermee: [503, 'Porte de Jarvis fermée : réglez JARVIS_CLE (32 caractères au moins) dans Vercel, puis redéployez.'],
  refusee: [401, 'Clé de Jarvis refusée.'],
  trop: [429, 'Trop d’essais : réessayez dans une heure.'],
};

export const GET = route(async (req) => {
  const acces = accesJarvis(req);
  if (acces !== 'ok') return fail(MESSAGES[acces][0], MESSAGES[acces][1], acces);
  return ok(await etatPourJarvis());
});

// Lecture seule : aucune autre méthode
const refus = () => fail(405, 'Porte de Jarvis en lecture seule.', 'read_only');
export const POST = refus;
export const PUT = refus;
export const PATCH = refus;
export const DELETE = refus;
