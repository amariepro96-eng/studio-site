// Page du client pour son logo : il voit la sélection du graphiste, demande une correction
// avec ses mots (le graphiste corrige aussitôt), puis valide. La validation lance la fabrication
// du dossier de marque. L'adresse contient l'identifiant secret du dossier.
import { route, ok, fail, readBody, memeOrigine } from '../../../../src/server/http.js';
import { getClient, updateClient } from '../../../../src/server/store.js';
import { studioInfo } from '../../../../src/server/public.js';
import { rateLimited, clientIp } from '../../../../src/server/config.js';
import { corrigerDirection, IdentiteError } from '../../../../src/server/identiteIa.js';
import { identiteView, fabriquerEtRanger, MAX_CORRECTIONS } from '../../../../src/server/identiteDossier.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Le graphiste corrige un logo (jusqu'à 3 minutes), ou le dossier se fabrique après validation
export const maxDuration = 300;

const INCONNU = 'Ce lien n’est plus valable. Demandez un nouveau lien à votre interlocuteur.';
const journal = (r, what) => (r.log = [...(r.log || []), { at: new Date().toISOString(), what: what.slice(0, 200) }]);

export const GET = route(async (req, { id }) => {
  const rec = await getClient(id);
  if (!rec) return fail(404, INCONNU, 'not_found');
  return ok({ client: identiteView(rec), studio: await studioInfo() });
});

export const POST = route(async (req, { id }) => {
  if (!memeOrigine(req)) return fail(403, 'Requête refusée.', 'origin');
  const body = await readBody(req);
  const action = String(body?.action || '');
  const rec = await getClient(id);
  if (!rec) return fail(404, INCONNU, 'not_found');
  const idt = rec.identite || {};
  const suivi = idt.client;
  if (!suivi?.envoyeLe) return fail(409, 'Vos logos ne sont pas encore prêts.', 'locked');
  if (suivi.etat === 'valide') return fail(409, 'Vous avez déjà validé votre logo. Pour le changer, contactez votre interlocuteur.', 'locked');
  const index = Number(body?.index);
  const dir = Number.isInteger(index) ? idt.propositions?.[index] : null;
  if (!dir) return fail(404, 'Ce logo ne fait pas partie de la sélection.', 'not_found');

  // Le client demande une correction : le graphiste la fait tout de suite
  if (action === 'corriger') {
    const demande = String(body?.demande || '').replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (demande.length < 3) return fail(400, 'Écrivez ce que vous aimeriez changer.', 'bad_request');
    if ((suivi.corrections || 0) >= MAX_CORRECTIONS) return fail(429, 'Vous avez atteint le nombre de corrections prévu. Votre interlocuteur prend le relais.', 'limit');
    if (rateLimited('identite-client:' + clientIp(req), 12)) return fail(429, 'Trop de demandes : réessayez dans une heure.', 'rate');
    const le = new Date().toISOString();
    let corrige = null;
    try {
      corrige = await corrigerDirection(rec, dir, demande);
    } catch (e) {
      if (!(e instanceof IdentiteError)) throw e;
    }
    const client = await updateClient(id, (r) => {
      const s = r.identite?.client;
      if (!s || s.etat === 'valide' || !r.identite.propositions?.[index]) return null;
      const echanges = [...(s.echanges || []), { le, qui: 'client', logo: dir.nom, texte: demande }];
      if (corrige) {
        const liste = [...r.identite.propositions];
        liste[index] = { ...corrige.direction, nom: dir.nom };
        echanges.push({ le: new Date().toISOString(), qui: 'graphiste', logo: dir.nom, texte: corrige.reponse || 'Voici la version corrigée.' });
        r.identite = { ...r.identite, propositions: liste, choix: index, client: { ...s, etat: 'envoye', corrections: (s.corrections || 0) + 1, echanges: echanges.slice(-40) } };
        journal(r, `Identité : logo « ${dir.nom} » corrigé à la demande du client`);
      } else {
        // Pas de correction automatique possible : la demande attend l'agence
        r.identite = { ...r.identite, choix: index, client: { ...s, etat: 'attente', echanges: echanges.slice(-40) } };
        journal(r, `Identité : le client demande une correction sur « ${dir.nom} » (à traiter à la main)`);
      }
      return r;
    });
    if (!client) return fail(409, 'Cette demande n’a pas pu être enregistrée. Rechargez la page.', 'locked');
    return ok({ client: identiteView(client), corrige: Boolean(corrige) });
  }

  // Le client valide son logo : le dossier de marque se fabrique à la suite
  if (action === 'valider') {
    const le = new Date().toISOString();
    let client = await updateClient(id, (r) => {
      const s = r.identite?.client;
      if (!s || s.etat === 'valide' || !r.identite.propositions?.[index]) return null;
      r.identite = { ...r.identite, choix: index, client: { ...s, etat: 'valide', valideLe: le, echanges: [...(s.echanges || []), { le, qui: 'client', logo: dir.nom, texte: 'Logo validé.' }].slice(-40) } };
      journal(r, `Identité : logo « ${dir.nom} » validé par le client`);
      return r;
    });
    if (!client) return fail(409, 'Cette validation n’a pas pu être enregistrée. Rechargez la page.', 'locked');
    try {
      client = (await fabriquerEtRanger(id, client, client.identite.propositions[index], { par: 'client' })) || client;
    } catch (e) {
      // La validation est acquise : l'agence relancera la fabrication depuis le dossier
      console.error('[identite] fabrication après validation', e?.name, String(e?.message || '').slice(0, 300));
      await updateClient(id, (r) => {
        journal(r, 'Identité : la fabrication automatique a échoué, à relancer depuis l’onglet Identité');
        return r;
      });
    }
    return ok({ client: identiteView(client) });
  }

  return fail(400, 'Action inconnue.', 'bad_request');
});
