// Agent d'identité : 3 directions de marque proposées par l'IA, choix et retouches de l'agence,
// puis fabrication des 12 éléments du dossier de marque (archive .zip à remettre au client).
import { route, ok, fail, readBody, memeOrigine } from '../../../../../../src/server/http.js';
import { getClient, updateClient, getSettings, saveImage, saveFichierIdentite, readFichierIdentite, fichierIdentiteValide } from '../../../../../../src/server/store.js';
import { rateLimited, clientIp } from '../../../../../../src/server/config.js';
import { proposerDirections, avecTraces, IdentiteError } from '../../../../../../src/server/identiteIa.js';
import { fabriquerKit } from '../../../../../../src/server/identiteKit.js';
import { normaliserDirection, ETAPES_IDENTITE } from '../../../../../../src/engine/identite.js';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Claude dessine 3 logos (jusqu'à 4 minutes), ou le navigateur fabrique une centaine de fichiers
export const maxDuration = 300;

const journal = (r, what) => (r.log = [...(r.log || []), { at: new Date().toISOString(), what: what.slice(0, 200) }]);
const briefDe = (rec) => ({ ...(rec.brief || {}), businessName: rec.brief?.businessName || rec.name });

export const POST = route(
  async (req, { id }) => {
    if (!memeOrigine(req)) return fail(403, 'Requête refusée.', 'origin');
    const body = await readBody(req);
    const action = String(body?.action || '');
    const rec = await getClient(id);
    if (!rec) return fail(404, 'Dossier introuvable.', 'not_found');
    const idt = rec.identite || {};

    // 1. L'IA propose 3 directions (les précédentes sont remplacées, le dossier fabriqué reste)
    if (action === 'proposer') {
      if (rateLimited('identite:' + clientIp(req), 20)) return fail(429, 'Trop de propositions : réessaie dans une heure.', 'rate');
      const remarque = String(body?.remarque || '').slice(0, 500).trim();
      try {
        const res = await proposerDirections(rec, { remarque });
        const client = await updateClient(id, (r) => {
          r.identite = { ...(r.identite || {}), propositions: res.directions, source: res.source, proposeLe: new Date().toISOString(), remarque, choix: null };
          journal(r, res.source === 'ia' ? `Identité : ${res.directions.length} logos proposés par l’IA` : 'Identité : 3 exemples de logos (pas de clé Claude)');
          return r;
        });
        return ok({ client });
      } catch (e) {
        if (e instanceof IdentiteError) return fail(e.status, e.message, e.code);
        throw e;
      }
    }

    const index = Number(body?.index);
    const dir = Number.isInteger(index) ? idt.propositions?.[index] : null;

    // 2. L'agence retient une direction
    if (action === 'choisir') {
      if (!dir) return fail(404, 'Proposition introuvable.', 'not_found');
      const client = await updateClient(id, (r) => {
        r.identite = { ...r.identite, choix: index };
        journal(r, `Identité : direction « ${dir.nom} » retenue`);
        return r;
      });
      return ok({ client });
    }

    // 3. Retouches de l'agence : cadre, couleurs, police, slogan, découpe du nom
    if (action === 'modifier') {
      if (!dir) return fail(404, 'Proposition introuvable.', 'not_found');
      const c = body?.champs || {};
      const fusion = {
        ...dir,
        ...(typeof c.cadre === 'string' ? { cadre: c.cadre } : {}),
        ...(typeof c.slogan === 'string' ? { slogan: c.slogan } : {}),
        ...(typeof c.casse === 'string' ? { casse: c.casse } : {}),
        ...(typeof c.nomFort === 'string' ? { nomFort: c.nomFort, nomLeger: String(c.nomLeger || '') } : {}),
        ...(typeof c.policeTitre === 'string' ? { polices: { ...dir.polices, titre: c.policeTitre } } : {}),
        ...(Array.isArray(c.couleurs) ? { couleurs: dir.couleurs.map((k, i) => ({ ...k, ...(typeof c.couleurs[i] === 'string' ? { hex: c.couleurs[i] } : {}) })) } : {}),
      };
      delete fusion.traces;
      const propre = normaliserDirection(fusion, briefDe(rec));
      if (!propre) return fail(400, 'Retouche refusée.', 'bad_request');
      const neuf = avecTraces(propre);
      const client = await updateClient(id, (r) => {
        const liste = [...(r.identite?.propositions || [])];
        if (!liste[index]) return null;
        liste[index] = neuf;
        r.identite = { ...r.identite, propositions: liste };
        return r;
      });
      return ok({ client });
    }

    // 4. Fabrication des 12 éléments
    if (action === 'fabriquer') {
      const choisie = idt.propositions?.[idt.choix];
      if (!choisie) return fail(400, 'Choisis d’abord un logo.', 'no_choice');
      if (rateLimited('identite-kit:' + clientIp(req), 30)) return fail(429, 'Trop de fabrications : réessaie dans une heure.', 'rate');
      const settings = await getSettings();
      let kit;
      try {
        kit = await fabriquerKit(rec, choisie, { studio: settings.studioName, responsable: settings.ownerName });
      } catch (e) {
        console.error('[identite] fabrication', e?.name, String(e?.message || '').slice(0, 300));
        return fail(502, 'La fabrication du dossier a échoué (le navigateur du serveur n’a pas démarré ou a été interrompu). Réessaie.', 'kit_failed');
      }
      await saveFichierIdentite(id, 'kit.zip', kit.zip, 'application/zip');
      const apercus = [];
      for (const [nom, f] of Object.entries(kit.apercus)) {
        if (!fichierIdentiteValide(nom)) continue;
        await saveFichierIdentite(id, nom, f.buffer, f.type);
        apercus.push(nom);
      }
      const client = await updateClient(id, (r) => {
        r.identite = { ...r.identite, kit: { le: new Date().toISOString(), direction: choisie.nom, fichiers: kit.fichiers, taille: kit.zip.length, nomZip: kit.nomZip, pagesCharte: kit.pagesCharte, apercus, exemple: Boolean(choisie.exemple) } };
        journal(r, `Identité : dossier de marque fabriqué (${ETAPES_IDENTITE.length} éléments, ${kit.fichiers} fichiers)`);
        return r;
      });
      return ok({ client });
    }

    // 5. Le logo et la couleur principale deviennent ceux du site du client
    if (action === 'appliquer') {
      const choisie = idt.propositions?.[idt.choix];
      if (!choisie || !idt.kit) return fail(400, 'Fabrique d’abord le dossier.', 'no_kit');
      if (!rec.brief) return fail(400, 'Le brief est vide : remplis-le d’abord.', 'no_brief');
      const logo = await readFichierIdentite(id, 'logo.png');
      if (!logo) return fail(404, 'Logo introuvable : relance la fabrication.', 'not_found');
      const img = await saveImage(id, logo.buffer, 'image/png');
      const client = await updateClient(id, (r) => {
        if (!r.brief) return null;
        r.brief = { ...r.brief, logo: { id: img.id, ext: img.ext, alt: `Logo ${r.brief.businessName || r.name || ''}`.trim() }, color: choisie.couleurs[0].hex };
        r.briefRev = (r.briefRev || 0) + 1;
        r.identite = { ...r.identite, appliqueLe: new Date().toISOString() };
        journal(r, 'Identité : logo et couleur principale repris pour le site');
        return r;
      });
      if (!client) return fail(400, 'Le brief est vide : remplis-le d’abord.', 'no_brief');
      return ok({ client });
    }

    return fail(400, 'Action inconnue.', 'bad_request');
  },
  { agency: true }
);

// Téléchargement de l'archive et des aperçus (agence seulement)
export const GET = route(
  async (req, { id }) => {
    if (!memeOrigine(req)) return fail(403, 'Requête refusée.', 'origin');
    const nom = new URL(req.url).searchParams.get('f') || '';
    const f = await readFichierIdentite(id, nom);
    if (!f) return fail(404, 'Fichier introuvable.', 'not_found');
    const rec = nom === 'kit.zip' ? await getClient(id) : null;
    const telecharge = nom === 'kit.zip' ? `attachment; filename="${rec?.identite?.kit?.nomZip || 'identite.zip'}"` : 'inline';
    // Envoi par morceaux : l'archive peut dépasser la taille admise pour une réponse d'un seul bloc
    const buf = f.buffer;
    const flux = new ReadableStream({
      start(ctrl) {
        for (let i = 0; i < buf.length; i += 262144) ctrl.enqueue(new Uint8Array(buf.subarray(i, i + 262144)));
        ctrl.close();
      },
    });
    return new Response(flux, {
      headers: { 'Content-Type': f.contentType || 'application/octet-stream', 'Content-Disposition': telecharge, 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  },
  { agency: true }
);
