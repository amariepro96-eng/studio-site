'use client';
// Page Inspiration : la bibliothèque des sites visités par l'agent (captures, style, fonctionnalités,
// idées). Elle grandit à chaque questionnaire reçu et sert d'un client à l'autre du même métier.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { AgencyBar, Spinner } from '../Chrome.jsx';
import { SECTORS } from '../../engine/questions.js';
import { FONCTIONNALITES, DANS_LE_BRIEF, labelFonctionnalite, nomArchetype } from '../../engine/inspiration.js';
import { TRAME_MAP, TRAMES_INSPIRATION } from '../../engine/trames.js';
import { SOURCES, vignette } from './InspirationDossier.jsx';
import { lignesReperes, niveauFrequentation, reperesDe, resumeDesign } from '../../engine/mesures.js';
import Collecte from './Collecte.jsx';
import { EFFETS, NIVEAUX, lignesEffets } from '../../engine/effets.js';

const fmtJour = (iso) => (iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
const metierLabel = (id) => SECTORS.find((s) => s.id === id)?.label || id;
const etoiles = (n) => '★'.repeat(Math.max(0, Math.min(5, n || 0))) + '☆'.repeat(5 - Math.max(0, Math.min(5, n || 0)));
const urlCapture = (c, fiche) => `/api/agence/inspiration/captures/${c.id}?v=${encodeURIComponent(fiche.visiteLe || '')}`;
const ONGLETS = [
  ['accueil', 'Ordinateur'],
  ['mobile', 'Téléphone'],
  ['page-1', 'Page intérieure'],
  ['page-2', 'Autre page'],
];

function Fiche({ id, usage = 0, onFermer, onRetire }) {
  const [fiche, setFiche] = useState(null);
  const [err, setErr] = useState('');
  const [onglet, setOnglet] = useState('accueil');
  const [retrait, setRetrait] = useState(false);
  useEffect(() => {
    setFiche(null);
    setErr('');
    api(`/api/agence/inspiration/sites/${id}`)
      .then((d) => setFiche(d.fiche))
      .catch((e) => setErr(e.message));
  }, [id]);
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onFermer();
    window.addEventListener('keydown', k);
    // La page derrière la fiche ne défile pas pendant qu'elle est ouverte
    const avant = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', k);
      document.body.style.overflow = avant;
    };
  }, [onFermer]);

  async function retirer() {
    try {
      await api(`/api/agence/inspiration/sites/${id}`, { method: 'DELETE' });
      onRetire(id);
    } catch (e) {
      setErr(e.message);
    }
  }

  const a = fiche?.analyse || {};
  const caps = fiche?.captures || [];
  const visibles = ONGLETS.filter(([nom]) => caps.some((c) => c.nom === nom));
  const cap = caps.find((c) => c.nom === onglet) || caps.find((c) => c.nom === 'accueil');
  return (
    <div className="insp-fiche-fond" role="dialog" aria-modal="true" aria-label={fiche ? a.nom || fiche.domaine : 'Fiche du site'} onClick={(e) => e.target === e.currentTarget && onFermer()}>
      <article className="insp-fiche">
        <header className="insp-fiche-tete">
          <div>
            <h2>{fiche ? a.nom || fiche.domaine : 'Chargement…'}</h2>
            {fiche && (
              <p className="muted small">
                <a href={fiche.urlFinale || fiche.url} target="_blank" rel="noopener noreferrer nofollow">
                  {fiche.domaine} ↗
                </a>{' '}
                {a.specialite ? ` · ${a.specialite}` : ''} · vu le {fmtJour(fiche.visiteLe)} · <span title={`Intérêt ${a.note}/5`}>{etoiles(a.note)}</span>
                {a.originalite ? ` · originalité ${a.originalite}/5` : ''}
                {fiche.frequentation ? ` · fréquentation : ${niveauFrequentation(fiche.frequentation.rang).label.toLowerCase()}` : ''}
                {fiche.source ? ` · ${SOURCES[fiche.source] || ''}` : ''}
              </p>
            )}
          </div>
          <button type="button" className="btn secondary small" onClick={onFermer}>
            Fermer
          </button>
        </header>
        {err && (
          <p className="q-error" role="alert">
            {err}
          </p>
        )}
        {!fiche && !err && <Spinner />}
        {fiche && (
          <div className="insp-fiche-corps">
            <div className="insp-captures">
              <div className="insp-onglets" role="tablist" aria-label="Captures">
                {visibles.map(([nom, label]) => (
                  <button key={nom} type="button" role="tab" aria-selected={onglet === nom} className={onglet === nom ? 'on' : ''} onClick={() => setOnglet(nom)}>
                    {label}
                  </button>
                ))}
              </div>
              {cap && (
                <div className={`insp-capture ${cap.nom === 'mobile' ? 'mobile' : ''}`}>
                  <img src={urlCapture(cap, fiche)} alt={`Capture : ${ONGLETS.find(([n]) => n === cap.nom)?.[1] || cap.nom}`} />
                </div>
              )}
              {cap?.page && <p className="muted small insp-page">{cap.page}</p>}
            </div>
            <div className="insp-analyse">
              {a.resume && <p className="insp-resume">{a.resume}</p>}
              {a.ambiance?.length > 0 && (
                <ul className="insp-chips">
                  {a.ambiance.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              )}
              {a.atouts?.length > 0 && (
                <>
                  <h3>Ses atouts</h3>
                  <ul className="insp-liste">
                    {a.atouts.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
              {a.palette?.length > 0 && (
                <>
                  <h3>Couleurs</h3>
                  <ul className="insp-palette">
                    {a.palette.map((c) => (
                      <li key={c.hex + c.usage}>
                        <span className="insp-pastille" style={{ background: c.hex }} aria-hidden="true" />
                        <code>{c.hex}</code> <span className="muted small">{c.usage}</span>
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {(a.typographies?.titres || a.typographies?.texte) && (
                <>
                  <h3>Typographies</h3>
                  <p className="small">
                    Titres : {a.typographies.titres || '—'}
                    <br />
                    Texte : {a.typographies.texte || '—'}
                  </p>
                </>
              )}
              {fiche.releve?.design && (
                <>
                  <h3>Mesures de la page</h3>
                  <ul className="insp-liste small">
                    {lignesReperes(reperesDe([{ design: resumeDesign(fiche.releve.design) }], { min: 1 }), { seul: true }).map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                    {fiche.frequentation?.rang > 0 && <li>Rang {fiche.frequentation.rang.toLocaleString('fr-FR')} dans le classement mondial des sites les plus visités (Tranco).</li>}
                  </ul>
                </>
              )}
              {fiche.releve?.effets && (
                <>
                  <h3>Effets</h3>
                  <ul className="insp-liste small">
                    {lignesEffets(fiche.releve.effets).map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
              {a.styleProche && (
                <p className="small">
                  <strong>Style proche dans Clic & Crayon :</strong> {nomArchetype(a.styleProche)}
                </p>
              )}
              {TRAME_MAP[a.trameProche] && (
                <p className="small">
                  <strong>Mise en page proche :</strong> {TRAME_MAP[a.trameProche].label}
                </p>
              )}
              {a.miseEnPage?.length > 0 && (
                <>
                  <h3>Mise en page</h3>
                  <ul className="insp-liste">
                    {a.miseEnPage.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
              {a.fonctionnalites?.length > 0 && (
                <>
                  <h3>Fonctionnalités</h3>
                  <ul className="insp-chips">
                    {a.fonctionnalites.map((f) => (
                      <li key={f}>{labelFonctionnalite(f)}</li>
                    ))}
                  </ul>
                </>
              )}
              {a.trouvailles?.length > 0 && (
                <>
                  <h3>Trouvailles</h3>
                  <ul className="insp-liste">
                    {a.trouvailles.map((t, i) => (
                      <li key={i}>
                        <strong>{t.titre}</strong>
                        {t.description ? ` : ${t.description}` : ''}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {a.idees?.length > 0 && (
                <>
                  <h3>Idées à retenir</h3>
                  <ul className="insp-liste">
                    {a.idees.map((x, i) => (
                      <li key={i}>{x}</li>
                    ))}
                  </ul>
                </>
              )}
              {a.identite && (
                <p className="small">
                  <strong>Identité à garder :</strong> {a.identite}
                </p>
              )}
              {usage > 0 && (
                <p className="muted small">
                  A servi aux pistes de {usage} client{usage > 1 ? 's' : ''} : l’agent le propose moins souvent aux suivants, pour que chacun ait des sites différents.
                </p>
              )}
              <p className="muted small insp-rappel">Une source d’idées : rien de ce site (textes, photos, logo) ne doit être repris tel quel.</p>
              <div className="side-row">
                {retrait ? (
                  <span className="small">
                    Retirer ce site et ses captures de la bibliothèque ?{' '}
                    <button type="button" className="btn-text small danger" onClick={retirer}>
                      Retirer
                    </button>{' '}
                    <button type="button" className="btn-text small" onClick={() => setRetrait(false)}>
                      Annuler
                    </button>
                  </span>
                ) : (
                  <button type="button" className="btn-text small quiet" onClick={() => setRetrait(true)}>
                    Retirer de la bibliothèque
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </article>
    </div>
  );
}

// Ce que l'agent a repéré, tous sites confondus (ou pour un métier) : fonctionnalités courantes et
// trouvailles originales. Touche une fonctionnalité : la grille des sites qui l'ont.
function Catalogue({ sites, onFonction, onOuvrir }) {
  const total = sites.length;
  const comptes = FONCTIONNALITES.map((f) => ({ ...f, n: sites.filter((s) => (s.fonctionnalites || []).includes(f.id)).length }))
    .filter((f) => f.n > 0)
    .sort((a, b) => b.n - a.n);
  const meilleurs = sites.filter((s) => (s.note || 0) >= 4);
  const mises = TRAMES_INSPIRATION.map((id) => ({ id, label: TRAME_MAP[id].label, n: meilleurs.filter((s) => s.trameProche === id).length }))
    .filter((x) => x.n > 0)
    .sort((a, b) => b.n - a.n);
  const trouvailles = [];
  for (const s of sites) for (const t of s.trouvailles || []) trouvailles.push({ titre: t, site: s });
  trouvailles.sort((a, b) => (b.site.originalite || 0) - (a.site.originalite || 0) || (b.site.note || 0) - (a.site.note || 0));
  if (!total) return <p className="muted">Aucun site pour ce métier pour l’instant.</p>;
  return (
    <div className="insp-catalogue">
      <section>
        <h2>Fonctionnalités repérées</h2>
        <p className="muted small">
          Sur {total} site{total > 1 ? 's' : ''}. « Clic & Crayon le fait » : déjà proposé dans le questionnaire. Les autres sont des idées à proposer en option.
        </p>
        <ul className="insp-compteurs">
          {comptes.map((f) => (
            <li key={f.id}>
              <button type="button" onClick={() => onFonction(f.id)}>
                <span className="insp-compteur-nom">
                  {f.label}
                  {DANS_LE_BRIEF[f.id] && <span className="tag ok">Clic & Crayon le fait</span>}
                </span>
                <span className="insp-compteur-barre" aria-hidden="true">
                  <span style={{ width: `${Math.max(4, Math.round((f.n / total) * 100))}%` }} />
                </span>
                <span className="insp-compteur-n">
                  {f.n} <span className="muted small">({Math.round((f.n / total) * 100)} %)</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </section>
      {mises.length > 0 && (
        <section>
          <h2>Mises en page des meilleurs sites</h2>
          <p className="muted small">Sur les sites notés 4 ou 5. Les agencements les plus fréquents d’un métier sont conseillés aux premiers modèles générés pour ses clients.</p>
          <ul className="insp-compteurs">
            {mises.map((x) => (
              <li key={x.id}>
                <span className="insp-compteur-ligne">
                  <span className="insp-compteur-nom">{x.label}</span>
                  <span className="insp-compteur-barre" aria-hidden="true">
                    <span style={{ width: `${Math.max(4, Math.round((x.n / mises[0].n) * 100))}%` }} />
                  </span>
                  <span className="insp-compteur-n">{x.n}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <section>
        <h2>Trouvailles originales</h2>
        <p className="muted small">Les idées qui sortent de l’ordinaire, relevées par l’agent. Touche une ligne pour voir le site.</p>
        {trouvailles.length === 0 ? (
          <p className="muted small">Pas encore de trouvailles : elles sont relevées sur les sites visités depuis la mise à jour « Collecte ».</p>
        ) : (
          <ul className="insp-trouvailles">
            {trouvailles.slice(0, 120).map((t, i) => (
              <li key={i}>
                <button type="button" onClick={() => onOuvrir(t.site.id)}>
                  <strong>{t.titre}</strong>
                  <span className="muted small">
                    {t.site.nom}
                    {t.site.specialite ? ` · ${t.site.specialite}` : ''}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

// Repères de mise en forme d'un métier : ce que font les sites mesurés, les plus visités comptant davantage
// Effets des sites (sobre / animé / plein la vue) et relevé des sites collectés avant cette mesure
function Effets({ sites, onOuvrir, onReleve }) {
  const [restants, setRestants] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [msg, setMsg] = useState('');
  useEffect(() => {
    api('/api/agence/inspiration/effets')
      .then((d) => setRestants(d.restants))
      .catch(() => {});
  }, []);
  async function relever() {
    setEnCours(true);
    setMsg('');
    try {
      let r = { restants: restants || 1 };
      let tours = 0;
      // Un appel travaille environ 3 minutes ; on rappelle tant qu'il en reste et que ça avance
      while (r.restants > 0 && tours < 30) {
        r = await api('/api/agence/inspiration/effets', { method: 'POST', body: {} });
        setRestants(r.restants);
        onReleve?.();
        tours++;
        if (!r.faits) break;
      }
      setMsg(r.restants > 0 ? `Arrêté : ${r.restants} site${r.restants > 1 ? 's' : ''} restent à relever. Tu peux relancer.` : 'Tous les sites ont leurs effets relevés.');
    } catch (e) {
      setMsg(e.message);
    } finally {
      setEnCours(false);
    }
  }
  const avec = sites.filter((s) => s.effets);
  const parNiveau = Object.keys(NIVEAUX).map((n) => ({ n, l: avec.filter((s) => s.effets.niveau === n) }));
  const courants = EFFETS.map((e) => ({ ...e, nb: avec.filter((s) => s.effets.liste.includes(e.id)).length })).filter((e) => e.nb > 0).sort((a, b) => b.nb - a.nb);
  const spectaculaires = avec.filter((s) => s.effets.niveau !== 'sobre').sort((a, b) => b.effets.score - a.effets.score);
  return (
    <section>
      <h2>Effets</h2>
      <p className="muted small">
        L’agent fait défiler chaque site et note ses effets : blocs qui apparaissent, parallaxe, fond qui change de couleur, bandeaux qui défilent, titres animés, 3D, vidéo en fond, survols… Il classe
        le site en « sobre », « animé » ou « plein la vue ».
      </p>
      {avec.length > 0 && (
        <ul className="insp-liste">
          {parNiveau.map(({ n, l }) => (
            <li key={n}>
              <strong>{NIVEAUX[n].label}</strong> : {l.length} site{l.length > 1 ? 's' : ''} ({NIVEAUX[n].detail})
            </li>
          ))}
          {courants.length > 0 && <li>Les plus fréquents : {courants.slice(0, 6).map((e) => `${e.label.toLowerCase()} (${e.nb})`).join(' · ')}</li>}
        </ul>
      )}
      {restants > 0 && (
        <p className="small">
          {restants} site{restants > 1 ? 's' : ''} {restants > 1 ? 'ont été collectés' : 'a été collecté'} avant ce relevé.{' '}
          <button type="button" className="btn secondary small" onClick={relever} disabled={enCours}>
            {enCours ? 'Relevé en cours…' : 'Relever leurs effets'}
          </button>{' '}
          <span className="muted">Sans IA, aucun frais : une visite de la page d’accueil par site (environ 15 secondes chacun).</span>
        </p>
      )}
      {enCours && <Spinner />}
      {msg && <p className="small">{msg}</p>}
      {spectaculaires.length > 0 && (
        <ul className="insp-trouvailles">
          {spectaculaires.slice(0, 12).map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onOuvrir(s.id)}>
                <strong>{s.nom}</strong>
                <span className="muted small">
                  {NIVEAUX[s.effets.niveau].label} · {s.effets.liste.map((id) => EFFETS.find((e) => e.id === id)?.label.split(' (')[0].toLowerCase()).filter(Boolean).slice(0, 3).join(' · ')}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MiseEnForme({ sites, onOuvrir, onReleve }) {
  const mesures = sites.filter((s) => s.design);
  const r = reperesDe(mesures.map((s) => ({ design: s.design, rang: s.rang, note: s.note })));
  const visites = sites.filter((s) => (s.rang || 0) > 0).sort((a, b) => a.rang - b.rang);
  return (
    <div className="insp-catalogue">
      <Effets sites={sites} onOuvrir={onOuvrir} onReleve={onReleve} />
      <section>
        <h2>Repères de mise en forme</h2>
        {r ? (
          <>
            <p className="muted small">
              Mesurés dans {r.nb} site{r.nb > 1 ? 's' : ''}
              {r.tresVisites ? `, dont ${r.tresVisites} parmi les plus visités` : ''}. Ce sont des médianes : les sites les plus visités et les mieux notés comptent davantage.
            </p>
            <ul className="insp-liste">
              {lignesReperes(r).map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </>
        ) : (
          <p className="muted small">
            Pas encore assez de sites mesurés ici. L’agent mesure chaque site qu’il visite (tailles de texte, espacements, boutons, couleurs) : lance une actualisation « Les plus visités » pour ce métier.
          </p>
        )}
      </section>
      {visites.length > 0 && (
        <section>
          <h2>Les plus visités</h2>
          <p className="muted small">Classement mondial Tranco (gratuit, mis à jour chaque jour). Les visites exactes ne sont pas publiques.</p>
          <ul className="insp-trouvailles">
            {visites.slice(0, 20).map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => onOuvrir(s.id)}>
                  <strong>{s.nom}</strong>
                  <span className="muted small">
                    {niveauFrequentation(s.rang).label} · rang {Number(s.rang).toLocaleString('fr-FR')}
                    {s.design ? '' : ' · pas encore mesuré'}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

export default function Inspiration({ studioName, dossierId = '', siteInitial = '' }) {
  const [sites, setSites] = useState(null);
  const [dossier, setDossier] = useState(null);
  const [dispo, setDispo] = useState(null);
  const [geants, setGeants] = useState([]);
  const [err, setErr] = useState('');
  const [metier, setMetier] = useState('');
  const [texte, setTexte] = useState('');
  const [tri, setTri] = useState('recents');
  const [fonction, setFonction] = useState('');
  const [vue, setVue] = useState('sites');
  const [ouvert, setOuvert] = useState(siteInitial);
  // « Voir les sites de la collecte » : { titre, ids?, collecte? }
  const [deCollecte, setDeCollecte] = useState(null);

  // Rechargé quand la collecte ajoute des sites
  const recharger = useCallback(() => {
    if (dossierId) return;
    api('/api/agence/inspiration')
      .then((d) => setSites(d.sites))
      .catch(() => {});
  }, [dossierId]);

  useEffect(() => {
    if (dossierId) {
      api(`/api/agence/inspiration?dossier=${dossierId}`)
        .then((d) => {
          setDossier(d);
          setDispo(d.disponible);
          setSites(d.inspiration?.sites || []);
        })
        .catch((e) => setErr(e.message));
    } else {
      api('/api/agence/inspiration')
        .then((d) => {
          setSites(d.sites);
          setDispo(d.disponible);
          setGeants(d.geants || []);
        })
        .catch((e) => setErr(e.message));
    }
  }, [dossierId]);

  // L'adresse suit la fiche ouverte (lien partageable entre tes onglets, retour arrière du navigateur)
  function ouvrir(id) {
    setOuvert(id);
    const u = new URL(window.location.href);
    if (id) u.searchParams.set('site', id);
    else u.searchParams.delete('site');
    window.history.replaceState(null, '', u);
  }

  const metiers = useMemo(() => [...new Set((sites || []).flatMap((s) => s.metiers || []))].sort((a, b) => metierLabel(a).localeCompare(metierLabel(b))), [sites]);
  const duMetier = useMemo(
    () =>
      (sites || []).filter(
        (s) => (!metier || (s.metiers || []).includes(metier)) && (!deCollecte || deCollecte.ids?.includes(s.id) || (deCollecte.collecte && s.collecte === deCollecte.collecte))
      ),
    [sites, metier, deCollecte]
  );
  function voirCollecte(f) {
    setDeCollecte(f);
    setMetier('');
    setTexte('');
    setFonction('');
    setVue('sites');
    setTimeout(() => document.getElementById('insp-grille-titre')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
  }
  const liste = useMemo(() => {
    const t = texte.trim().toLowerCase();
    const out = duMetier.filter(
      (s) =>
        (!fonction || (s.fonctionnalites || []).includes(fonction)) &&
        (!t || [s.nom, s.domaine, s.specialite, ...(s.ambiance || []), ...(s.trouvailles || []), ...(s.fonctionnalites || []).map(labelFonctionnalite)].join(' ').toLowerCase().includes(t))
    );
    if (tri === 'notes') out.sort((a, b) => (b.note || 0) - (a.note || 0));
    if (tri === 'originaux') out.sort((a, b) => (b.originalite || 0) - (a.originalite || 0) || (b.note || 0) - (a.note || 0));
    if (tri === 'effets') out.sort((a, b) => (b.effets?.score || 0) - (a.effets?.score || 0) || (b.note || 0) - (a.note || 0));
    if (tri === 'visites') out.sort((a, b) => (a.rang > 0 ? a.rang : Infinity) - (b.rang > 0 ? b.rang : Infinity));
    return out;
  }, [duMetier, texte, tri, fonction]);
  const fonctionsPresentes = useMemo(() => FONCTIONNALITES.filter((f) => duMetier.some((s) => (s.fonctionnalites || []).includes(f.id))), [duMetier]);

  return (
    <div className="ss ag">
      <AgencyBar studioName={studioName} current="inspiration" />
      <main className="page page-wide">
        <div className="page-head">
          <div>
            {dossierId && (
              <a className="back" href={`/agence/clients/${dossierId}`}>
                {dossier?.nom || 'Dossier'}
              </a>
            )}
            <h1>{dossierId ? `Inspiration pour ${dossier?.nom || '…'}` : 'Inspiration'}</h1>
            <p className="muted">
              {dossierId
                ? 'Les sites que l’agent a visités pour ce client, et les pistes qu’il en tire.'
                : 'Les sites visités par l’agent d’inspiration : à chaque questionnaire reçu, et quand tu remplis la bibliothèque à l’avance. Ils servent d’idées pour les modèles : rien n’est copié, et les captures ne sont visibles que par toi.'}
            </p>
          </div>
          {dossierId && (
            <a className="btn secondary small" href="/agence/inspiration">
              Toute la bibliothèque
            </a>
          )}
        </div>
        {dispo && !dispo.configured && <div className="alert soft">Agent d’inspiration indisponible : il manque {dispo.missing.join(' et ')}.</div>}
        {err && (
          <div className="alert" role="alert">
            {err}
          </div>
        )}
        {!sites && !err && <Spinner />}

        {dossier?.inspiration?.pistes?.resume && (
          <div className="card insp-bandeau">
            <p>{dossier.inspiration.pistes.resume}</p>
            {dossier.inspiration.pistes.stylesConseilles?.length > 0 && (
              <p className="small muted">Styles conseillés : {dossier.inspiration.pistes.stylesConseilles.map((s) => nomArchetype(s.archetype)).join(' · ')}</p>
            )}
          </div>
        )}

        {!dossierId && dispo?.configured !== false && <Collecte onNouveauxSites={recharger} onVoir={voirCollecte} />}

        {!dossierId && geants.length > 0 && (
          <details className="card insp-bandeau">
            <summary>
              <strong>En renfort : {geants.length} sites très connus</strong> (Notion, Linear, Vercel, Airbnb, Apple…)
            </summary>
            <p className="small muted">
              Leur mise en forme (polices proches, tailles, espaces, boutons, couleurs de fond) complète ta bibliothèque quand un client n’a pas dix bons sites. Tes sites passent toujours devant. Ils n’ont ni
              capture ni fiche : ce sont seulement des mesures.
            </p>
            <p className="small">{geants.join(' · ')}</p>
          </details>
        )}

        {deCollecte && !dossierId && (
          <div className="card insp-bandeau" id="insp-grille-titre">
            <p>
              <strong>{deCollecte.titre}</strong> : {duMetier.length} site{duMetier.length > 1 ? 's' : ''} affiché{duMetier.length > 1 ? 's' : ''}.{' '}
              <button type="button" className="btn-text small" onClick={() => setDeCollecte(null)}>
                Toute la bibliothèque
              </button>
            </p>
          </div>
        )}

        {sites && sites.length > 0 && !dossierId && (
          <div className="insp-vues" role="tablist" aria-label="Affichage">
            <button type="button" role="tab" aria-selected={vue === 'sites'} className={vue === 'sites' ? 'on' : ''} onClick={() => setVue('sites')}>
              Sites
            </button>
            <button type="button" role="tab" aria-selected={vue === 'fonctions'} className={vue === 'fonctions' ? 'on' : ''} onClick={() => setVue('fonctions')}>
              Fonctionnalités
            </button>
            <button type="button" role="tab" aria-selected={vue === 'forme'} className={vue === 'forme' ? 'on' : ''} onClick={() => setVue('forme')}>
              Mise en forme et effets
            </button>
          </div>
        )}

        {sites && sites.length > 0 && !dossierId && (
          <div className="insp-filtres">
            <label>
              <span className="sr-only">Métier</span>
              <select value={metier} onChange={(e) => setMetier(e.target.value)}>
                <option value="">Tous les métiers ({deCollecte ? duMetier.length : sites.length})</option>
                {metiers.map((m) => (
                  <option key={m} value={m}>
                    {metierLabel(m)} ({sites.filter((s) => (s.metiers || []).includes(m)).length})
                  </option>
                ))}
              </select>
            </label>
            {vue === 'sites' && (
              <>
                <label className="insp-recherche">
                  <span className="sr-only">Rechercher</span>
                  <input type="search" value={texte} onChange={(e) => setTexte(e.target.value)} placeholder="Rechercher : nom, spécialité, ambiance, réservation…" />
                </label>
                <label>
                  <span className="sr-only">Fonctionnalité</span>
                  <select value={fonction} onChange={(e) => setFonction(e.target.value)}>
                    <option value="">Toutes les fonctionnalités</option>
                    {fonctionsPresentes.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                    {fonction && !fonctionsPresentes.some((f) => f.id === fonction) && <option value={fonction}>{labelFonctionnalite(fonction)}</option>}
                  </select>
                </label>
                <label>
                  <span className="sr-only">Trier</span>
                  <select value={tri} onChange={(e) => setTri(e.target.value)}>
                    <option value="recents">Les plus récents</option>
                    <option value="notes">Les mieux notés</option>
                    <option value="originaux">Les plus originaux</option>
                    <option value="visites">Les plus visités</option>
                    <option value="effets">Les plus animés</option>
                  </select>
                </label>
              </>
            )}
          </div>
        )}

        {sites && sites.length === 0 && (
          <div className="card empty">
            <p>
              {dossierId
                ? 'Aucun site pour ce client pour l’instant.'
                : 'Aucun site pour l’instant. Remplis la bibliothèque à l’avance avec « Actualiser la bibliothèque », ou laisse l’agent la compléter à chaque questionnaire reçu.'}
            </p>
          </div>
        )}

        {vue === 'fonctions' && !dossierId && sites && sites.length > 0 && (
          <Catalogue
            sites={duMetier}
            onOuvrir={ouvrir}
            onFonction={(id) => {
              setFonction(id);
              setTexte('');
              setVue('sites');
            }}
          />
        )}

        {vue === 'forme' && !dossierId && sites && sites.length > 0 && <MiseEnForme sites={duMetier} onOuvrir={ouvrir} onReleve={recharger} />}

        {vue === 'sites' && sites && sites.length > 0 && liste.length === 0 && <p className="muted">Aucun site ne correspond.</p>}

        {vue === 'sites' && (
        <ul className="insp-grille" id="insp-grille">
          {liste.map((s) => (
            <li key={s.id}>
              <button type="button" className="insp-carte" onClick={() => ouvrir(s.id)}>
                <span className="insp-vignette">{vignette(s) ? <img src={vignette(s)} alt="" loading="lazy" /> : null}</span>
                <span className="insp-carte-texte">
                  <strong>{s.nom}</strong>
                  <span className="muted small">
                    {s.domaine} · <span aria-label={`${s.note} sur 5`}>{etoiles(s.note)}</span>
                  </span>
                  {s.ambiance?.length > 0 && <span className="small">{s.ambiance.slice(0, 3).join(' · ')}</span>}
                  <span className="muted small">
                    {s.specialite || (s.metiers || []).map(metierLabel).slice(0, 2).join(' · ')}
                    {s.originalite >= 4 ? ' · très original' : ''}
                    {niveauFrequentation(s.rang).poids >= 2 ? ' · très visité' : ''}
                    {s.effets?.niveau === 'spectaculaire' ? ' · plein la vue' : s.effets?.niveau === 'anime' ? ' · animé' : ''}
                    {s.source && SOURCES[s.source] && s.source !== 'metier' && s.source !== 'collecte' ? ` · ${SOURCES[s.source]}` : ''}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
        )}
      </main>
      {ouvert && (
        <Fiche
          id={ouvert}
          usage={(sites || []).find((x) => x.id === ouvert)?.utilisePar?.length || 0}
          onFermer={() => ouvrir('')}
          onRetire={(id) => {
            setSites((l) => (l || []).filter((s) => s.id !== id));
            ouvrir('');
          }}
        />
      )}
    </div>
  );
}
