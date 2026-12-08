'use client';
// Éléments communs : marque, barre agence, chemin de fer des étapes, cadre des pages client
import { useEffect, useState } from 'react';
import { STAGES, stageIndex } from '../engine/records.js';

// Le tampon de Clic & Crayon (crayon et flèche croisés), en petit à côté du nom
const TAMPON =
  'M395 200C395 307.7 307.7 395 200 395C92.3 395 5 307.7 5 200C5 92.3 92.3 5 200 5C307.7 5 395 92.3 395 200ZM381 200C381 100.04 299.96 19 200 19C100.04 19 19 100.04 19 200C19 299.96 100.04 381 200 381C299.96 381 381 299.96 381 200ZM114.07 92.05L156.22 113.34Q156.93 113.7 157.44 114.31L278.99 259.17Q284.97 266.3 284.16 275.58Q283.35 284.85 276.22 290.83Q269.09 296.82 259.81 296.01Q250.54 295.19 244.56 288.06L123 143.2Q122.49 142.6 122.26 141.83L108.61 96.63Q108.05 94.78 108.7 93.57Q109.35 92.36 111.2 91.8Q112.69 91.35 114.07 92.05ZM291.47 96.29L273.71 182.56Q272.93 186.36 269.14 185.58Q268.18 185.38 267.43 184.75L249.02 169.31L231.36 190.35L208.09 162.62L221.71 146.39L203.31 130.95Q200.34 128.46 202.83 125.49Q203.46 124.74 204.37 124.38L286.25 91.91Q289.85 90.48 291.28 94.08Q291.71 95.16 291.47 96.29ZM168.64 209.65L191.91 237.38L145.9 292.2Q141.16 297.85 133.8 298.5Q126.45 299.14 120.79 294.4Q115.14 289.65 114.49 282.29Q113.85 274.94 118.6 269.28ZM246.45 250.05L145.32 129.53L140.1 133.92L241.23 254.44ZM255.12 242.78L153.99 122.26L149.6 125.95L250.72 246.47ZM131.43 141.19L232.56 261.71L236.95 258.02L135.82 137.5ZM244.51 275.96L250.49 283.08Q254.41 287.75 260.49 288.29Q266.56 288.82 271.24 284.9Q275.91 280.98 276.44 274.9Q276.97 268.82 273.05 264.15L267.07 257.03ZM121.89 113.79L127.98 133.97L147.48 117.61L128.66 108.11Z';

export function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 400 400" aria-hidden="true" focusable="false">
      <circle cx="200" cy="200" r="194" fill="#FBF3E4" />
      <path fill="#B8432B" fillRule="evenodd" d={TAMPON} />
    </svg>
  );
}

// Dessins du menu (traits simples, même épaisseur partout)
const DESSINS = {
  accueil: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  clients: 'M16 20v-1.5a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4V20M9.5 10.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM21 20v-1.5a4 4 0 0 0-3-3.85M15.5 3.65a3.5 3.5 0 0 1 0 6.7',
  controle: 'M3 12a9 9 0 1 0 18 0 9 9 0 0 0-18 0zM3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.500 5.600 12 3z',
  finances: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  devis: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4',
  atelier: 'M9 3h6M10 3v6l-5 9a2 2 0 0 0 1.800 3h10.400a2 2 0 0 0 1.800-3l-5-9V3M7.500 15h9',
  inspiration: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.500 10.900c.6.5 1 1.200 1 2.100h5c0-.9.4-1.600 1-2.100A6 6 0 0 0 12 3z',
  reglages: 'M4 6h10M18 6h2M4 12h3M11 12h9M4 18h12M20 18h0M16 4v4M9 10v4M18 16v4',
  plus: 'M5 12h.01M12 12h.01M19 12h.01',
  sortie: 'M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3M10 16l4-4-4-4M14 12H4',
  installer: 'M12 4v11M7.500 10.500 12 15l4.500-4.500M5 20h14',
};
function Dessin({ nom }) {
  return (
    <svg className="ag-ico" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={DESSINS[nom]} />
    </svg>
  );
}

// Menu de l'appli agence. Sur ordinateur : colonne fixe à gauche. Sur téléphone : barre en bas
// (les 4 pages de tous les jours) et un bouton « Plus » pour le reste.
const MENU = [
  { titre: 'Gestion', liens: [
    ['accueil', '/accueil', 'Aujourd’hui', true],
    ['clients', '/agence', 'Clients', true],
    ['controle', '/controle', 'Sites en ligne', true],
    ['finances', '/controle/finances', 'Finances', true],
    ['devis', '/agence/devis', 'Devis et factures'],
  ] },
  { titre: 'Création', liens: [
    ['atelier', '/agence/atelier', 'Atelier libre'],
    ['inspiration', '/agence/inspiration', 'Inspiration'],
  ] },
  { titre: 'Outil', liens: [['reglages', '/agence/reglages', 'Réglages']] },
];

export function AgencyBar({ studioName = 'Clic & Crayon', current = 'clients' }) {
  const [ouvert, setOuvert] = useState(false);
  const [invite, setInvite] = useState(null); // proposition d'installation du navigateur (Chrome, Edge)
  const [aideIphone, setAideIphone] = useState(false);
  useEffect(() => {
    const installee = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
    if (installee) return undefined;
    const ua = window.navigator.userAgent || '';
    const iphone = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && window.navigator.maxTouchPoints > 1);
    if (iphone) setAideIphone(true);
    const garder = (e) => {
      e.preventDefault();
      setInvite(e);
    };
    const finie = () => setInvite(null);
    window.addEventListener('beforeinstallprompt', garder);
    window.addEventListener('appinstalled', finie);
    return () => {
      window.removeEventListener('beforeinstallprompt', garder);
      window.removeEventListener('appinstalled', finie);
    };
  }, []);
  async function installer() {
    if (!invite) return;
    try {
      invite.prompt();
      await invite.userChoice;
    } catch {}
    setInvite(null);
  }
  async function logout() {
    try {
      await fetch('/api/agence-login', { method: 'DELETE' });
    } catch {}
    window.location.href = '/accueil';
  }
  const dansPlus = !MENU.some((g) => g.liens.some(([id, , , bas]) => bas && id === current));
  return (
    <header className={`app-header ag-side${ouvert ? ' ag-ouvert' : ''}`}>
      <a className="brand" href="/accueil">
        <BrandMark />
        <span className="brand-name">{studioName}</span>
      </a>
      <nav className="app-nav" aria-label="Menu de l’agence">
        {MENU.map((g) => (
          <div className="ag-groupe" key={g.titre}>
            <p className="ag-groupe-titre">{g.titre}</p>
            {g.liens.map(([id, href, label, bas]) => (
              <a key={id} href={href} data-nav={id} data-bas={bas ? '' : undefined} aria-current={current === id ? 'page' : undefined}>
                <Dessin nom={id} />
                <span>{label}</span>
              </a>
            ))}
          </div>
        ))}
        <div className="ag-groupe ag-pied">
          {invite && (
            <button type="button" className="ag-lien" onClick={installer}>
              <Dessin nom="installer" />
              <span>Installer l’appli</span>
            </button>
          )}
          {aideIphone && (
            <p className="ag-aide">
              Pour l’avoir comme une appli : bouton <strong>Partager</strong> de Safari, puis <strong>Sur l’écran d’accueil</strong>.
            </p>
          )}
          <button type="button" className="ag-lien" onClick={logout}>
            <Dessin nom="sortie" />
            <span>Se déconnecter</span>
          </button>
        </div>
      </nav>
      <button type="button" className="ag-plus" aria-expanded={ouvert} aria-current={dansPlus && !ouvert ? 'page' : undefined} onClick={() => setOuvert((v) => !v)}>
        <Dessin nom="plus" />
        <span>{ouvert ? 'Fermer' : 'Plus'}</span>
      </button>
      {ouvert && <button type="button" className="ag-voile" aria-label="Fermer le menu" onClick={() => setOuvert(false)} />}
    </header>
  );
}

// Les 6 étapes d'un dossier. `turn` indique qui doit agir sur l'étape en cours.
export function StageStrip({ status }) {
  const cur = stageIndex(status);
  return (
    <ol className="milestones" aria-label="Avancement du dossier">
      {STAGES.map((s, i) => {
        const state = i < cur || status === 'live' ? 'done' : i === cur ? 'current' : 'todo';
        const turn = state === 'current' ? s.waiting : null;
        return (
          <li key={s.id} className={`milestone ${state}`} data-turn={turn || undefined} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="ms-bar" aria-hidden="true" />
            <span className="ms-num" aria-hidden="true">
              {state === 'done' ? '✓' : i + 1}
            </span>
            <span className="ms-label">{s.label}</span>
            {turn && <span className="ms-turn">{turn === 'agence' ? 'À vous' : 'Chez le client'}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function MiniStages({ status }) {
  const cur = stageIndex(status);
  const turn = STAGES[cur]?.waiting;
  return (
    <span className="mini-stages" aria-hidden="true" data-turn={status === 'live' ? 'done' : turn || undefined}>
      {STAGES.map((s, i) => (
        <i key={s.id} className={i < cur || status === 'live' ? 'done' : i === cur ? 'current' : ''} />
      ))}
    </span>
  );
}

// Cadre des pages ouvertes par le client
// `dossier` : identifiant du dossier, pour le lien « Mon dossier » qui ramène au portail du client
export function ClientShell({ studio, children, aside, dossier }) {
  const name = studio?.studioName || 'Clic & Crayon';
  return (
    <div className="ss ss-public">
      <header className={`public-header${dossier ? ' avec-dossier' : ''}`}>
        <span className="brand">
          <BrandMark />
          {name}
        </span>
        {dossier && (
          <a className="public-dossier" href={`/client/${dossier}`}>
            Mon dossier
          </a>
        )}
      </header>
      <main className="public-main">{children}</main>
      <footer className="public-footer">
        {aside}
        <p>
          Une question ? {studio?.ownerName || 'Votre interlocuteur'}
          {studio?.phone ? (
            <>
              {' '}
              au <a href={`tel:${studio.phone.replace(/[^\d+]/g, '')}`}>{studio.phone}</a>
            </>
          ) : null}
          {studio?.email ? (
            <>
              {studio?.phone ? ' ou ' : ' : '}
              <a href={`mailto:${studio.email}`}>{studio.email}</a>
            </>
          ) : null}
          {!studio?.phone && !studio?.email ? ' vous répond par le moyen habituel.' : '.'}
        </p>
      </footer>
    </div>
  );
}

export function Spinner({ label = 'Chargement…' }) {
  return (
    <div className="loading" role="status">
      <span className="gen-dot" aria-hidden="true" />
      {label}
    </div>
  );
}
