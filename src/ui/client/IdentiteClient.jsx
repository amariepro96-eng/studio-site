'use client';
// Page du client pour son logo : il découvre la sélection du graphiste, demande une correction
// avec ses mots, puis valide le logo qui lui plaît.
import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { ClientShell, Spinner } from '../Chrome.jsx';
import { logoSvg, principale } from '../../engine/identite.js';

const fmt = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');

// Dessins fournis par le serveur, déjà nettoyés (formes simples, aucune balise active)
const Logo = ({ c, variante = 'principal', couleur, fond, hauteur = 190 }) => (
  <div className="idt-logo" style={{ background: fond, height: hauteur + 36 }} dangerouslySetInnerHTML={{ __html: logoSvg(c, variante, couleur).replace('<svg ', `<svg style="height:${hauteur}px;width:auto;max-width:100%" `) }} />
);

function Carte({ c, i, etat, choisi, restantes, busy, onCorriger, onValider }) {
  const [ouvert, setOuvert] = useState(false);
  const [demande, setDemande] = useState('');
  const [confirme, setConfirme] = useState(false);
  const P = principale(c);
  const fige = etat === 'valide';
  return (
    <article className={`idt-prop idt-client${choisi ? ' on' : ''}`}>
      <div className="idt-duo">
        <Logo c={c} couleur={P} fond="#fff" />
        <Logo c={c} couleur="#ffffff" fond={P} />
      </div>
      <div className="idt-duo">
        <Logo c={c} variante="horizontal" couleur={P} fond="#fff" hauteur={54} />
        <Logo c={c} variante="monogramme" couleur={P} fond="#fff" hauteur={54} />
      </div>
      <div className="idt-palette" style={{ height: 30 }}>
        {c.couleurs.map((k, j) => (
          <span key={j} title={k.nom} style={{ background: k.hex }} />
        ))}
      </div>
      <h3>
        Logo {i + 1} : {c.nom}
      </h3>
      <p>{c.idee}</p>
      {c.symbole?.explication && <p className="muted small">{c.symbole.explication}</p>}
      <p className="muted small">Couleurs : {c.couleurs.map((k) => k.nom).join(', ')}.</p>
      {c.slogan && <p className="muted small">Slogan proposé : « {c.slogan} »</p>}
      {fige ? (
        choisi && <p className="side-note">C’est le logo que vous avez validé.</p>
      ) : confirme ? (
        <div className="idt-confirme">
          <p>
            <b>Vous validez ce logo ?</b> Nous préparons ensuite tout votre dossier de marque avec lui : couleurs, charte, carte de visite, modèles de devis et de facture.
          </p>
          <div className="row-actions">
            <button type="button" className="btn primary" disabled={busy} onClick={() => onValider(i)}>
              {busy ? 'Un instant…' : 'Oui, je valide'}
            </button>
            <button type="button" className="btn-text" disabled={busy} onClick={() => setConfirme(false)}>
              Pas encore
            </button>
          </div>
        </div>
      ) : ouvert ? (
        <form
          className="idt-demande"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await onCorriger(i, demande)) {
              setDemande('');
              setOuvert(false);
            }
          }}
        >
          <label className="q-label" htmlFor={`demande-${i}`}>
            Que souhaitez-vous changer ?
          </label>
          <textarea id={`demande-${i}`} rows={4} maxLength={1200} value={demande} onChange={(e) => setDemande(e.target.value)} placeholder="Ex. Un bleu plus clair, le dessin plus rond, sans le cadre." autoFocus />
          <div className="row-actions">
            <button type="submit" className="btn primary" disabled={busy || demande.trim().length < 3}>
              {busy ? 'Le graphiste corrige…' : 'Envoyer au graphiste'}
            </button>
            <button type="button" className="btn-text" disabled={busy} onClick={() => setOuvert(false)}>
              Annuler
            </button>
            {busy && <Spinner />}
          </div>
          {busy && <p className="muted small">Comptez une à deux minutes. Restez sur cette page : le logo corrigé va s’afficher.</p>}
        </form>
      ) : (
        <div className="row-actions">
          <button type="button" className="btn primary" disabled={busy} onClick={() => setConfirme(true)}>
            Je valide ce logo
          </button>
          {restantes > 0 && (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => setOuvert(true)}>
              Demander une correction
            </button>
          )}
        </div>
      )}
    </article>
  );
}

export default function IdentiteClient({ id }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => {
    api(`/api/identite/${id}`)
      .then(setData)
      .catch((e) => setErr(e.message));
  }, [id]);

  async function envoyer(body) {
    setBusy(true);
    setErr('');
    setNote('');
    try {
      const d = await api(`/api/identite/${id}`, { method: 'POST', body });
      setData((x) => ({ ...x, client: d.client }));
      if (body.action === 'corriger') setNote(d.corrige ? 'Votre logo a été corrigé : regardez la nouvelle version ci-dessous.' : 'Votre demande est bien transmise. Nous revenons vers vous avec la correction.');
      return true;
    } catch (e) {
      setErr(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const c = data?.client;
  return (
    <ClientShell studio={data?.studio} dossier={c?.pret ? id : undefined}>
      {!data && !err && <Spinner />}
      {err && !data && (
        <p className="q-error" role="alert">
          {err}
        </p>
      )}
      {c && !c.pret && (
        <section className="card panel">
          <h1>Votre logo arrive</h1>
          <p>Notre graphiste y travaille. Vous recevrez un message dès que la sélection sera prête.</p>
        </section>
      )}
      {c?.pret && (
        <div className="idt idt-page">
          <header>
            <h1>{c.etat === 'valide' ? 'Votre logo est validé' : `Vos logos pour ${c.nom}`}</h1>
            {c.etat === 'valide' ? (
              <p>Merci ! Nous préparons votre dossier de marque complet avec ce logo. Votre interlocuteur vous le remet très vite.</p>
            ) : (
              <p>
                Notre graphiste vous propose {c.propositions.length} logos. Prenez votre temps. Si l’un vous plaît presque, demandez une correction avec vos mots : il la fait tout de suite. Quand un logo vous convient, validez-le.
              </p>
            )}
            {c.etat === 'attente' && <p className="side-note">Votre demande de correction est transmise. Nous revenons vers vous avec la nouvelle version.</p>}
            {note && (
              <p className="side-note" role="status">
                {note}
              </p>
            )}
            {err && (
              <p className="q-error" role="alert">
                {err}
              </p>
            )}
          </header>
          <div className="idt-props">
            {c.propositions.map((p, i) => (c.etat === 'valide' && c.choix !== i ? null : <Carte key={i} c={p} i={i} etat={c.etat} choisi={c.choix === i} restantes={c.correctionsRestantes} busy={busy} onCorriger={(index, demande) => envoyer({ action: 'corriger', index, demande })} onValider={(index) => envoyer({ action: 'valider', index })} />))}
          </div>
          {c.etat !== 'valide' && c.correctionsRestantes === 0 && <p className="muted small">Vous avez utilisé toutes les corrections prévues. Votre interlocuteur prend le relais pour la suite.</p>}
          {c.echanges.length > 0 && (
            <section className="card side-card">
              <h2>Vos échanges avec le graphiste</h2>
              <ol className="idt-echanges">
                {c.echanges.map((x, k) => (
                  <li key={k} className={x.qui}>
                    <b>{x.qui === 'client' ? 'Vous' : 'Le graphiste'}</b> <span className="muted small">{fmt(x.le)}, {x.logo}</span>
                    <br />
                    {x.texte}
                  </li>
                ))}
              </ol>
            </section>
          )}
        </div>
      )}
    </ClientShell>
  );
}
