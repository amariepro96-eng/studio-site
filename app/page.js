import { ClientShell } from '../src/ui/Chrome.jsx';
import { getSettings } from '../src/server/store.js';
import { NOM_APPLI } from '../src/engine/marque.js';

export const dynamic = 'force-dynamic';

// Accueil : vitrine pour les visiteurs et les clients. L'agence ouvre son appli par /agence
// (ou par l'icône installée) : aucun lien vers elle ici.
export default async function Home() {
  let s = { studioName: NOM_APPLI, ownerName: '', email: '', phone: '' };
  try {
    s = await getSettings();
  } catch {}
  const studio = { studioName: s.studioName, ownerName: s.ownerName, email: s.email, phone: s.phone };
  return (
    <ClientShell studio={studio}>
      <section className="home">
        <h1>Des sites internet faits pour votre activité</h1>
        <p className="lead">
          {s.studioName} crée le site des commerces, artisans et indépendants : vous répondez à un questionnaire, nous vous proposons plusieurs modèles rédigés pour vous, vous choisissez, et nous nous occupons de la mise en ligne.
        </p>
        <ol className="journey journey-lg">
          <li>Vous répondez au questionnaire</li>
          <li>Vous recevez une sélection de modèles</li>
          <li>Vous choisissez celui qui vous ressemble</li>
          <li>Nous mettons votre site en ligne</li>
        </ol>
        <div className="home-note">
          <h2>Vous avez reçu un lien ?</h2>
          <p>Ouvrez-le directement depuis le message reçu : il mène à votre dossier, avec votre questionnaire, vos modèles et votre espace.</p>
        </div>
      </section>
    </ClientShell>
  );
}
