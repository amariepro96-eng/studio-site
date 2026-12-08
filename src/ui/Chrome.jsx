'use client';
// Éléments communs : marque, barre agence, chemin de fer des étapes, cadre des pages client
import { useEffect, useState } from 'react';
import { STAGES, stageIndex } from '../engine/records.js';

export function BrandMark() {
  return (
    <span className="brand-mark" aria-hidden="true">
      <span />
      <span />
      <span />
    </span>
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

export function AgencyBar({ studioName = 'Studio Site', current = 'clients' }) {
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
  const name = studio?.studioName || 'Studio Site';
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
