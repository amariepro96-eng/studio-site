'use client';
// Identité de marque, vue du dossier : l'IA propose 3 logos, l'agence en retient un, le retouche,
// puis fait fabriquer les 12 éléments du dossier de marque (archive à remettre au client).
import { useState } from 'react';
import { api } from '../api.js';
import { Spinner } from '../Chrome.jsx';
import { ETAPES_IDENTITE, CADRES, POLICES_TITRE, logoSvg, principale, controlesDirection, fondPour } from '../../engine/identite.js';

const fmt = (iso) => (iso ? new Date(iso).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '');
const poids = (n) => (n > 1048576 ? (n / 1048576).toFixed(1).replace('.', ',') + ' Mo' : Math.round(n / 1024) + ' Ko');
const NOMS_CADRE = { ovale: 'Ovale', cercle: 'Rond', carre: 'Carré arrondi', ecusson: 'Écusson', aucun: 'Sans cadre' };

// Le dessin vient du serveur, déjà nettoyé (formes simples, aucune balise active)
const Logo = ({ c, variante = 'principal', couleur, fond, hauteur = 150 }) => (
  <div className="idt-logo" style={{ background: fond || '#fff', height: hauteur + 28 }} dangerouslySetInnerHTML={{ __html: logoSvg(c, variante, couleur).replace('<svg ', `<svg style="height:${hauteur}px;width:auto;max-width:100%" `) }} />
);

function Retouches({ c, onChange, busy }) {
  const [slogan, setSlogan] = useState(c.slogan || '');
  const [fort, setFort] = useState(c.nomFort);
  const [leger, setLeger] = useState(c.nomLeger || '');
  return (
    <details className="idt-retouches">
      <summary>Retoucher ce logo</summary>
      <div className="idt-champs">
        <label>
          Cadre
          <select value={c.cadre} disabled={busy} onChange={(e) => onChange({ cadre: e.target.value })}>
            {CADRES.map((k) => (
              <option key={k} value={k}>
                {NOMS_CADRE[k]}
              </option>
            ))}
          </select>
        </label>
        <label>
          Écriture du nom
          <select value={c.polices.titre} disabled={busy} onChange={(e) => onChange({ policeTitre: e.target.value })}>
            {POLICES_TITRE.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </select>
        </label>
        <label>
          Lettres
          <select value={c.casse} disabled={busy} onChange={(e) => onChange({ casse: e.target.value })}>
            <option value="capitales">CAPITALES</option>
            <option value="normal">Normales</option>
          </select>
        </label>
      </div>
      <div className="idt-champs">
        <label>
          Nom, en gras
          <input value={fort} maxLength={28} onChange={(e) => setFort(e.target.value)} />
        </label>
        <label>
          Nom, en petit
          <input value={leger} maxLength={34} onChange={(e) => setLeger(e.target.value)} />
        </label>
        <button type="button" className="btn secondary small" disabled={busy || (fort === c.nomFort && leger === (c.nomLeger || ''))} onClick={() => onChange({ nomFort: fort, nomLeger: leger })}>
          Couper le nom ainsi
        </button>
      </div>
      <p className="muted small">Les deux parties doivent redonner le nom exact du client, sinon la coupe d’origine est gardée.</p>
      <div className="idt-champs">
        {c.couleurs.map((k, i) => (
          <label key={i} className="idt-couleur">
            {k.nom}
            <input type="color" value={k.hex.toLowerCase()} disabled={busy} onChange={(e) => onChange({ couleurs: c.couleurs.map((x, j) => (j === i ? e.target.value : x.hex)) })} />
          </label>
        ))}
      </div>
      <div className="idt-champs">
        <label style={{ flex: 1 }}>
          Slogan (facultatif)
          <input value={slogan} maxLength={90} onChange={(e) => setSlogan(e.target.value)} />
        </label>
        <button type="button" className="btn secondary small" disabled={busy || slogan === (c.slogan || '')} onClick={() => onChange({ slogan })}>
          Enregistrer le slogan
        </button>
      </div>
    </details>
  );
}

export default function IdentiteAgence({ rec, onRecord }) {
  const [busy, setBusy] = useState('');
  const [err, setErr] = useState('');
  const [remarque, setRemarque] = useState(rec.identite?.remarque || '');
  const idt = rec.identite || {};
  const props = idt.propositions || [];
  const choisie = Number.isInteger(idt.choix) ? props[idt.choix] : null;
  const kit = idt.kit;
  const nom = rec.brief?.businessName || rec.name;
  const lien = (f) => `/api/agence/clients/${rec.id}/identite?f=${encodeURIComponent(f)}${kit?.le ? `&v=${encodeURIComponent(kit.le)}` : ''}`;

  async function appel(quoi, body) {
    setBusy(quoi);
    setErr('');
    try {
      const d = await api(`/api/agence/clients/${rec.id}/identite`, { method: 'POST', body });
      onRecord?.(d.client);
      return true;
    } catch (e) {
      setErr(e.message);
      return false;
    } finally {
      setBusy('');
    }
  }

  return (
    <div className="idt">
      <section className="card side-card">
        <h2>Identité de marque</h2>
        <p className="muted small">
          L’agent crée pour {nom || 'ce client'} un dossier de marque complet, en 12 éléments : logo, monogramme, versions large et haute, motif, couleurs et écritures, charte de 20 pages, mises en situation, carte de visite, fichiers d’origine, projet de contrat, modèles de devis et de facture.
        </p>
        {!nom ? (
          <p className="side-note">Il manque le nom de l’entreprise : remplis d’abord le brief.</p>
        ) : (
          <>
            <label className="idt-remarque">
              Ce que tu veux voir (facultatif)
              <textarea rows={2} maxLength={500} value={remarque} onChange={(e) => setRemarque(e.target.value)} placeholder="Ex. un symbole lié à la mer, des tons chauds, pas de rond" />
            </label>
            <div className="row-actions">
              <button type="button" className={`btn ${props.length ? 'secondary' : 'primary'} small`} disabled={Boolean(busy)} onClick={() => appel('proposer', { action: 'proposer', remarque })}>
                {busy === 'proposer' ? 'L’IA dessine…' : props.length ? 'Demander 3 autres logos' : 'Proposer 3 logos'}
              </button>
              {busy === 'proposer' && <Spinner />}
            </div>
            {busy === 'proposer' && <p className="muted small">Compte une à deux minutes. Tu peux rester sur cette page.</p>}
          </>
        )}
        {err && (
          <p className="q-error" role="alert">
            {err}
          </p>
        )}
        {idt.source === 'exemple' && props.length > 0 && <p className="side-note">Ce sont 3 exemples tout faits, pas des créations pour ce client : la clé Claude (ANTHROPIC_API_KEY) n’est pas réglée.</p>}
      </section>

      {props.length > 0 && (
        <section className="card side-card">
          <h2>1. Choisis un logo</h2>
          <div className="idt-props">
            {props.map((c, i) => {
              const P = principale(c);
              const avis = controlesDirection(c);
              return (
                <article key={i} className={`idt-prop${idt.choix === i ? ' on' : ''}`}>
                  <div className="idt-duo">
                    <Logo c={c} couleur={P} fond="#fff" />
                    <Logo c={c} couleur="#ffffff" fond={P} />
                  </div>
                  <div className="idt-duo">
                    <Logo c={c} variante="horizontal" couleur={P} fond="#fff" hauteur={44} />
                    <Logo c={c} variante="monogramme" couleur={P} fond="#fff" hauteur={44} />
                  </div>
                  <div className="idt-palette">
                    {c.couleurs.map((k, j) => (
                      <span key={j} title={`${k.nom} ${k.hex}`} style={{ background: k.hex }} />
                    ))}
                  </div>
                  <h3>{c.nom}</h3>
                  <p className="small">{c.idee}</p>
                  <p className="muted small">
                    {c.polices.titre}
                    {c.polices.texte !== c.polices.titre ? ` et ${c.polices.texte}` : ''}
                    {c.slogan ? ` · « ${c.slogan} »` : ''}
                  </p>
                  {avis.map((a) => (
                    <p key={a} className="q-error small">
                      {a}
                    </p>
                  ))}
                  <button type="button" className={`btn ${idt.choix === i ? 'secondary' : 'primary'} small block`} disabled={Boolean(busy) || idt.choix === i} onClick={() => appel('choisir', { action: 'choisir', index: i })}>
                    {idt.choix === i ? 'Logo retenu' : 'Retenir ce logo'}
                  </button>
                  {idt.choix === i && <Retouches key={JSON.stringify([c.nomFort, c.nomLeger, c.slogan])} c={c} busy={Boolean(busy)} onChange={(champs) => appel('modifier', { action: 'modifier', index: i, champs })} />}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {choisie && (
        <section className="card side-card">
          <h2>2. Fais fabriquer le dossier</h2>
          <div className="idt-teintes">
            {[{ hex: '#111111' }, { hex: '#FFFFFF' }, ...choisie.couleurs].map((t, i) => (
              <Logo key={i} c={choisie} couleur={t.hex} fond={fondPour(choisie, t.hex)} hauteur={70} />
            ))}
          </div>
          <div className="row-actions">
            <button type="button" className="btn primary small" disabled={Boolean(busy)} onClick={() => appel('fabriquer', { action: 'fabriquer' })}>
              {busy === 'fabriquer' ? 'Fabrication en cours…' : kit ? 'Refabriquer le dossier' : 'Fabriquer les 12 éléments'}
            </button>
            {busy === 'fabriquer' && <Spinner />}
          </div>
          {busy === 'fabriquer' && <p className="muted small">Une centaine de fichiers : compte moins d’une minute.</p>}
          {kit && kit.direction !== choisie.nom && <p className="side-note">Le dossier ci-dessous a été fabriqué avec « {kit.direction} ». Refabrique-le pour le logo retenu.</p>}
        </section>
      )}

      {kit && (
        <section className="card side-card">
          <h2>3. Le dossier de marque</h2>
          <p className="muted small">
            Fabriqué le {fmt(kit.le)} : {kit.fichiers} fichiers, {poids(kit.taille)}.{kit.exemple ? ' Fait à partir d’un exemple, pas d’une création pour ce client.' : ''}
          </p>
          <div className="row-actions">
            <a className="btn primary small" href={lien('kit.zip')}>
              Télécharger le dossier (.zip)
            </a>
            <a className="btn secondary small" href={lien('charte.pdf')} target="_blank" rel="noopener noreferrer">
              Voir la charte ({kit.pagesCharte} pages)
            </a>
            {rec.brief && (
              <button type="button" className="btn secondary small" disabled={Boolean(busy)} onClick={() => appel('appliquer', { action: 'appliquer' })}>
                {busy === 'appliquer' ? 'Un instant…' : 'Utiliser ce logo et cette couleur pour le site'}
              </button>
            )}
          </div>
          {idt.appliqueLe && <p className="side-note">Logo et couleur principale repris pour le site le {fmt(idt.appliqueLe)}. Relance la génération des modèles pour les voir.</p>}
          <div className="idt-mockups">
            {(kit.apercus || [])
              .filter((f) => f.startsWith('mockup-'))
              .map((f) => (
                <a key={f} href={lien(f)} target="_blank" rel="noopener noreferrer">
                  <img src={lien(f)} alt="Mise en situation du logo" loading="lazy" />
                </a>
              ))}
          </div>
          <ol className="idt-etapes">
            {ETAPES_IDENTITE.map((x) => (
              <li key={x.n}>
                <b>{x.nom}</b>
                <span className="muted"> : {x.quoi.charAt(0).toLowerCase() + x.quoi.slice(1)}</span>
              </li>
            ))}
          </ol>
          <p className="side-note">
            À vérifier avant de remettre le dossier : le logo te plaît et ne ressemble à aucune marque connue ; les coordonnées de la carte de visite sont justes ; le contrat est un projet, à faire relire par un juriste (logo créé avec l’aide d’une IA).
          </p>
        </section>
      )}
    </div>
  );
}
