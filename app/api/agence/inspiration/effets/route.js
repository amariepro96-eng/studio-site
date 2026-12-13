// Relevé des effets (animations, défilement, survols…) des sites déjà dans la bibliothèque.
// Sans IA, aucun frais : une visite de l'accueil par site. Chaque appel travaille au plus
// ~3 minutes 30 ; l'écran Inspiration rappelle tant qu'il reste des sites.
import { route, ok, fail, memeOrigine } from '../../../../../src/server/http.js';
import { getInspirationIndex } from '../../../../../src/server/store.js';
import { releverEffetsBibliotheque, sitesSansEffets } from '../../../../../src/server/inspiration.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 300;

export const GET = route(async () => ok({ restants: sitesSansEffets(await getInspirationIndex()).length }), { agency: true });

export const POST = route(
  async (req) => {
    if (!memeOrigine(req)) return fail(403, 'Requête refusée.', 'origin');
    return ok(await releverEffetsBibliotheque({ budgetMs: 200_000 }));
  },
  { agency: true }
);
