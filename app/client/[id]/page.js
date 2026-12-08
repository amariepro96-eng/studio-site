import { ClientShell } from '../../../src/ui/Chrome.jsx';
import { getClient } from '../../../src/server/store.js';
import { studioInfo } from '../../../src/server/public.js';
import { espaceActif } from '../../../src/server/espace.js';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Votre dossier', robots: { index: false, follow: false } };

// Portail du client : un seul lien pour tout son parcours. Il montre où il en est et
// ce qu'il a à faire, puis mène au questionnaire, aux propositions et à son espace
// (les anciens liens directs marchent toujours). Rien de l'agence n'apparaît ici.
function etapes(rec, id) {
  const s = rec.status;
  const avant = (liste) => liste.includes(s);
  const adresse = s === 'live' ? rec.liveUrl || (rec.publication?.domain ? `https://${rec.publication.domain}` : '') : '';
  const q = avant(['sent'])
    ? { etat: 'afaire', texte: rec.qStep > 0 ? 'Vous avez commencé : reprenez là où vous vous êtes arrêté.' : 'Une dizaine de minutes. Vos réponses sont enregistrées à chaque étape.', bouton: rec.qStep > 0 ? 'Reprendre le questionnaire' : 'Répondre au questionnaire' }
    : { etat: 'fait', texte: 'Vos réponses sont bien arrivées.', lien: s === 'answered' ? 'Revoir ou modifier mes réponses' : '' };
  const m = avant(['sent'])
    ? { etat: 'plustard', texte: 'Après vos réponses, nous préparons plusieurs modèles rédigés pour vous.' }
    : avant(['answered', 'generated'])
      ? { etat: 'attente', texte: 'Nous préparons vos modèles. Vous serez prévenu dès qu’ils sont prêts.' }
      : s === 'proposed'
        ? { etat: 'afaire', texte: 'Vos modèles sont prêts : ouvrez-les en grand et choisissez celui que vous préférez.', bouton: 'Découvrir mes modèles' }
        : { etat: 'fait', texte: 'Votre modèle est choisi.', lien: 'Revoir mon modèle' };
  const l = avant(['chosen'])
    ? { etat: 'attente', texte: 'Nous préparons la mise en ligne de votre site.' }
    : s === 'live'
      ? { etat: 'fait', texte: 'Votre site est en ligne.', lien: adresse ? 'Voir mon site' : '', href: adresse, dehors: true }
      : { etat: 'plustard', texte: 'Une fois votre modèle choisi, nous nous occupons de tout.' };
  const e = espaceActif(rec)
    ? { etat: 'ouvert', texte: 'Modifiez vous-même vos horaires, vos prix, vos annonces et vos photos.', bouton: 'Ouvrir mon espace' }
    : { etat: 'plustard', texte: 'Il s’ouvre avec la mise en ligne : vous pourrez y modifier vos horaires, vos prix et vos photos.' };
  return [
    { titre: 'Votre questionnaire', href: `/questionnaire/${id}`, ...q },
    { titre: 'Vos modèles', href: `/propositions/${id}`, ...m },
    { titre: 'La mise en ligne', ...l },
    { titre: 'Votre espace', href: `/espace/${id}`, ...e },
  ];
}

const MOTS = { fait: 'Fait', afaire: 'À vous', attente: 'En cours chez nous', plustard: 'Plus tard', ouvert: 'Ouvert' };

export default async function PortailClient({ params }) {
  const { id } = await params;
  let rec = null;
  let studio = null;
  try {
    [rec, studio] = await Promise.all([getClient(id), studioInfo()]);
  } catch {}
  if (!rec) {
    return (
      <ClientShell studio={studio}>
        <section className="public-card">
          <h1>Ce lien ne fonctionne pas</h1>
          <p className="lead">Ce lien n’est plus valable. Demandez un nouveau lien à votre interlocuteur.</p>
        </section>
      </ClientShell>
    );
  }
  const nom = rec.brief?.businessName || rec.name;
  const liste = etapes(rec, id);
  const aFaire = liste.find((x) => x.etat === 'afaire');
  return (
    <ClientShell studio={studio}>
      <section className="public-card portail">
        <p className="portail-sur">Votre dossier</p>
        <h1>{nom}</h1>
        <p className="lead">{aFaire ? 'Une étape vous attend.' : rec.status === 'live' ? 'Votre site est en ligne.' : 'Rien à faire pour l’instant : nous avançons de notre côté.'}</p>
        <ol className="portail-etapes">
          {liste.map((x, i) => (
            <li key={x.titre} className={`portail-etape est-${x.etat}`}>
              <span className="portail-num" aria-hidden="true">
                {x.etat === 'fait' ? '✓' : i + 1}
              </span>
              <div className="portail-corps">
                <div className="portail-tete">
                  <h2>{x.titre}</h2>
                  <span className="portail-mot">{MOTS[x.etat]}</span>
                </div>
                <p>{x.texte}</p>
                {x.bouton && (
                  <a className={`btn ${x.etat === 'afaire' ? 'primary' : 'secondary'}`} href={x.href}>
                    {x.bouton}
                  </a>
                )}
                {x.lien && x.href && (
                  <a className="portail-lien" href={x.href} {...(x.dehors ? { target: '_blank', rel: 'noopener' } : {})}>
                    {x.lien}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ol>
        <p className="portail-note">Gardez ce lien : il vous ramène toujours ici, à chaque étape.</p>
      </section>
    </ClientShell>
  );
}
