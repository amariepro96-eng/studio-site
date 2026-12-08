// Agent d'identité, suivi avec le client : ce que le client voit de la sélection, ses demandes de
// correction, sa validation, puis la fabrication du dossier de marque qui s'enchaîne.
import { getSettings, updateClient, saveFichierIdentite, fichierIdentiteValide } from './store.js';
import { fabriquerKit } from './identiteKit.js';
import { ETAPES_IDENTITE } from '../engine/identite.js';

// Nombre de corrections que le client peut demander par envoi de la sélection
export const MAX_CORRECTIONS = 6;

const journal = (r, what) => (r.log = [...(r.log || []), { at: new Date().toISOString(), what: what.slice(0, 200) }]);

// Fabrique les 12 éléments pour la direction donnée et les range dans le dossier
export async function fabriquerEtRanger(id, rec, choisie, { par = 'agence' } = {}) {
  const settings = await getSettings();
  const kit = await fabriquerKit(rec, choisie, { studio: settings.studioName, responsable: settings.ownerName });
  await saveFichierIdentite(id, 'kit.zip', kit.zip, 'application/zip');
  const apercus = [];
  for (const [nom, f] of Object.entries(kit.apercus)) {
    if (!fichierIdentiteValide(nom)) continue;
    await saveFichierIdentite(id, nom, f.buffer, f.type);
    apercus.push(nom);
  }
  return updateClient(id, (r) => {
    r.identite = { ...r.identite, kit: { le: new Date().toISOString(), direction: choisie.nom, fichiers: kit.fichiers, taille: kit.zip.length, nomZip: kit.nomZip, pagesCharte: kit.pagesCharte, apercus, exemple: Boolean(choisie.exemple) } };
    journal(r, `Identité : dossier de marque fabriqué${par === 'client' ? ' après la validation du client' : ''} (${ETAPES_IDENTITE.length} éléments, ${kit.fichiers} fichiers)`);
    return r;
  });
}

// Ce que le client voit : les logos envoyés, sans les notes internes du graphiste
export function identiteView(rec) {
  const idt = rec.identite || {};
  const suivi = idt.client;
  const nom = rec.brief?.businessName || rec.name || '';
  if (!suivi?.envoyeLe) return { id: rec.id, pret: false, nom };
  const propositions = (idt.propositions || []).map(({ note, avis, relu, corrige, exemple, ...c }) => c);
  return {
    id: rec.id,
    pret: true,
    nom,
    etat: suivi.etat,
    choix: Number.isInteger(idt.choix) ? idt.choix : null,
    propositions,
    echanges: (suivi.echanges || []).slice(-20),
    correctionsRestantes: Math.max(0, MAX_CORRECTIONS - (suivi.corrections || 0)),
    valideLe: suivi.valideLe || null,
  };
}
