'use client';
// Onglet « Apparence » de l'espace du site : couleurs, polices, boutons, coins, tailles et espaces.
// Le client choisit parmi les couleurs et polices de son style, dans des bornes sûres ;
// l'agence a les mains libres (apparence.js). L'aperçu à côté change tout de suite.
import { useMemo } from 'react';
import { Section } from './Rubriques.jsx';
import { Choix } from './Champs.jsx';
import { BORNES } from '../../../engine/reglages.js';
import { CLES_COULEURS, BORNES_AGENCE, TAILLES, BOUTONS, COINS, COULEURS_LIBRES, palettesPour, policesPour, palette as paletteDe, police as policeDe, nomStyle, alertesLisibilite } from '../../../engine/apparence.js';

const PAS = { titre: 0.01, texte: 0.5, interligne: 0.01, espace: 0.01 };
const aff = (k, v) => (TAILLES[k].unite === '%' ? `${Math.round(v * 100)} %` : TAILLES[k].unite === 'px' ? `${String(v).replace('.', ',')} px` : String(v).replace('.', ','));

function Pastilles({ p }) {
  return (
    <span className="ap-pastilles" aria-hidden="true" style={{ background: p.bg }}>
      {[p.surface, p.text, p.primary, p.accent].map((c, i) => (
        <i key={i} style={{ background: c }} />
      ))}
    </span>
  );
}

const lienPolices = (liste) => {
  const specs = [...new Set(liste.flatMap((x) => [x.fonts.display?.spec, x.fonts.body?.spec]).filter(Boolean))];
  return specs.length ? 'https://fonts.googleapis.com/css2?' + specs.map((s) => 'family=' + s).join('&') + '&display=swap' : '';
};

export function Apparence({ etat, maj, lecture, agence, couleurs = agence, modele, nom }) {
  const ap = etat.apparence || {};
  const style = modele?.arch?.id || '';
  const pm = modele ? modele.arch.palettes[modele.paletteIndex % modele.arch.palettes.length] : null;
  const cleModele = pm ? JSON.stringify(pm) : '';
  const palettes = useMemo(() => {
    const l = palettesPour(style, agence).filter((x) => JSON.stringify(x.p) !== cleModele);
    return agence ? [...l.filter((x) => x.style === style), ...l.filter((x) => x.style !== style)] : l;
  }, [style, agence, cleModele]);
  // Les polices du modèle sont déjà le premier choix (« Comme le modèle »)
  const fontsModele = [modele?.arch?.fonts?.display?.name, modele?.arch?.fonts?.body?.name || modele?.arch?.fonts?.display?.name].join('|');
  const polices = useMemo(() => {
    const l = policesPour(style, agence).filter((x) => `${x.titre}|${x.corps}` !== fontsModele);
    // L'agence voit d'abord le style du site, puis les autres
    return agence ? [...l.filter((x) => x.style === style), ...l.filter((x) => x.style !== style)] : l;
  }, [style, agence, fontsModele]);
  const lien = useMemo(() => lienPolices(polices), [polices]);
  const bornes = agence ? BORNES_AGENCE : BORNES;
  const regler = (k, v) =>
    maj((b) => {
      const a = { ...(b.apparence || {}) };
      if (v === '' || v === null || v === undefined) delete a[k];
      else a[k] = v;
      b.apparence = a;
    });
  if (!modele) return <p className="muted small">L’apparence n’est pas disponible pour ce site.</p>;

  // Valeurs de départ du modèle (pour les curseurs et « Comme le modèle »)
  const k = modele.arch.tokens;
  const depart = {
    titre: 1,
    texte: parseFloat(k.bodySize) || 17,
    interligne: Number(k.bodyLh) || 1.62,
    espace: 1,
    ...Object.fromEntries(['titre', 'texte', 'interligne', 'espace'].filter((x) => modele.reglages?.[x]).map((x) => [x, modele.reglages[x]])),
  };
  const paletteModele = modele.arch.palettes[modele.paletteIndex % modele.arch.palettes.length];
  const paletteVue = { ...(ap.palette ? paletteDe(ap.palette)?.p : paletteModele), ...Object.fromEntries(COULEURS_LIBRES.filter((x) => ap[x.k]).map((x) => [x.p, ap[x.k]])) };
  const alertes = agence ? alertesLisibilite(paletteVue) : [];
  // Réglage posé par l'agence hors du style : montré au client, sans qu'il puisse le reprendre
  const horsStylePalette = ap.palette && !palettes.some((x) => x.id === ap.palette) ? paletteDe(ap.palette) : null;
  const horsStylePolice = ap.polices && !polices.some((x) => x.id === ap.polices) ? policeDe(ap.polices) : null;
  const vide = !Object.keys(ap).length;

  return (
    <div className="ap">
      {lien && <link rel="stylesheet" href={lien} />}
      {agence && <p className="ap-agence">Mode agence : tous les styles, couleurs sur mesure et tailles libres. Le client, lui, ne voit que les choix de son style.</p>}

      {couleurs && (
      <Section id="ap-couleurs" titre="Couleurs" intro={agence ? 'Les couleurs de tous les styles. Le texte et les boutons restent lisibles : Clic & Crayon ajuste leur contraste tout seul.' : `Les jeux de couleurs du style « ${nomStyle(style)} ». Le texte et les boutons restent toujours lisibles.`}>
        <div className="ap-grille" role="radiogroup" aria-label="Jeu de couleurs">
          <button type="button" role="radio" aria-checked={!ap.palette} className={!ap.palette ? 'on' : ''} disabled={lecture} onClick={() => regler('palette', '')}>
            <Pastilles p={paletteModele} />
            <span>Comme le modèle</span>
          </button>
          {horsStylePalette && (
            <button type="button" role="radio" aria-checked="true" className="on" disabled>
              <Pastilles p={horsStylePalette.p} />
              <span>Choisi par votre agence</span>
            </button>
          )}
          {palettes.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={ap.palette === x.id} className={ap.palette === x.id ? 'on' : ''} disabled={lecture} onClick={() => regler('palette', x.id)} title={x.nom}>
              <Pastilles p={x.p} />
              <span>{x.nom}</span>
            </button>
          ))}
        </div>
        <div className="ap-couleur">
          <label>
            <span className="q-label">Couleur principale</span>
            <span className="q-hint">Boutons, liens et touches de couleur. Par exemple la couleur de votre logo.</span>
            <span className="ap-couleur-ligne">
              <input type="color" value={(ap.couleur || paletteVue.primary || '#000000').toLowerCase()} disabled={lecture} onChange={(e) => regler('couleur', e.target.value.toUpperCase())} />
              <span className="muted small">{ap.couleur || 'Celle du modèle'}</span>
              {ap.couleur && !lecture && (
                <button type="button" className="btn-text small" onClick={() => regler('couleur', '')}>
                  Remettre
                </button>
              )}
            </span>
          </label>
        </div>
        {agence && (
          <div className="ap-libres">
            {COULEURS_LIBRES.map((x) => (
              <label key={x.k} className="ap-couleur-ligne">
                <input type="color" value={(ap[x.k] || paletteVue[x.p] || '#000000').toLowerCase()} disabled={lecture} onChange={(e) => regler(x.k, e.target.value.toUpperCase())} />
                <span>{x.label}</span>
                {ap[x.k] && !lecture && (
                  <button type="button" className="btn-text small" onClick={() => regler(x.k, '')}>
                    Remettre
                  </button>
                )}
              </label>
            ))}
          </div>
        )}
        {alertes.length > 0 && (
          <ul className="ap-alertes" role="status">
            {alertes.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
        )}
      </Section>
      )}

      <Section id="ap-polices" titre="Polices" intro={agence ? 'Les polices de tous les styles, avec leur graisse et leur casse.' : `Les polices du style « ${nomStyle(style)} », choisies pour aller ensemble.`}>
        <div className="ap-polices" role="radiogroup" aria-label="Polices">
          <button type="button" role="radio" aria-checked={!ap.polices} className={!ap.polices ? 'on' : ''} disabled={lecture} onClick={() => regler('polices', '')}>
            <span className="ap-police-nom">Comme le modèle</span>
            <small>{[modele.arch.fonts.display?.name, modele.arch.fonts.body?.name].filter(Boolean).join(' et ')}</small>
          </button>
          {horsStylePolice && (
            <button type="button" role="radio" aria-checked="true" className="on" disabled>
              <span className="ap-police-nom" style={{ fontFamily: `'${horsStylePolice.titre}'` }}>
                {nom}
              </span>
              <small>Choisies par votre agence</small>
            </button>
          )}
          {polices.map((x) => (
            <button key={x.id} type="button" role="radio" aria-checked={ap.polices === x.id} className={ap.polices === x.id ? 'on' : ''} disabled={lecture} onClick={() => regler('polices', x.id)}>
              <span className="ap-police-nom" style={{ fontFamily: `'${x.titre}'`, fontWeight: x.typo.displayWeight, textTransform: x.typo.case }}>
                {nom}
              </span>
              <small style={{ fontFamily: `'${x.corps}'` }}>{x.nom}</small>
            </button>
          ))}
        </div>
      </Section>

      <Section id="ap-formes" titre="Boutons et coins">
        <Choix legende="Forme des boutons" options={BOUTONS.map((b) => ({ id: b.v, label: b.label }))} value={ap.boutons || ''} onChange={(v) => regler('boutons', v)} disabled={lecture} />
        <Choix legende="Coins des photos et des cartes" options={COINS.map((b) => ({ id: b.v, label: b.label }))} value={ap.coins || ''} onChange={(v) => regler('coins', v)} disabled={lecture} />
      </Section>

      <Section id="ap-tailles" titre="Tailles et espaces" intro={agence ? 'Bornes larges : vérifie l’aperçu sur téléphone.' : 'Dans des limites sûres : le site reste confortable à lire sur téléphone.'}>
        {Object.entries(TAILLES).map(([cle, d]) => {
          const v = ap[cle] ?? depart[cle];
          const { min, max } = bornes[cle];
          return (
            <div key={cle} className="ap-curseur">
              <label htmlFor={`ap-${cle}`} className="q-label">
                {d.label} <span className="muted">{aff(cle, v)}</span>
              </label>
              <span className="ap-curseur-ligne">
                <input id={`ap-${cle}`} type="range" min={min} max={max} step={PAS[cle]} value={Math.max(min, Math.min(max, v))} disabled={lecture} onChange={(e) => regler(cle, Number(e.target.value))} />
                {ap[cle] !== undefined && !lecture && (
                  <button type="button" className="btn-text small" onClick={() => regler(cle, '')}>
                    Remettre
                  </button>
                )}
              </span>
            </div>
          );
        })}
      </Section>

      {!vide && !lecture && (
        <button type="button" className="btn ghost small" onClick={() => maj((b) => void (b.apparence = couleurs ? {} : Object.fromEntries(CLES_COULEURS.filter((k) => ap[k]).map((k) => [k, ap[k]]))))}>
          Tout remettre comme le modèle
        </button>
      )}
    </div>
  );
}
