// Mesures de mise en forme d'un site visité : tailles et graisses des titres et du texte,
// interlignes, espaces entre les sections, boutons, cartes, couleurs, polices.
// `mesurerDesign` s'exécute DANS la page visitée (Chromium) : elle ne doit rien utiliser
// de ce fichier. Le reste (nettoyage, repères d'un métier, texte pour l'IA) tourne côté serveur
// ou dans l'interface.

export const VERSION_MESURES = 1;

/* eslint-disable no-restricted-globals */
export function mesurerDesign() {
  const cs = (el) => getComputedStyle(el);
  const px = (v) => parseFloat(v) || 0;
  const vue = { l: window.innerWidth, h: window.innerHeight };
  const haut = (el) => el.getBoundingClientRect().top + window.scrollY;
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = cs(el);
    return r.width > 2 && r.height > 2 && s.visibility !== 'hidden' && s.display !== 'none' && parseFloat(s.opacity || '1') > 0.05;
  };
  const texteDe = (el) => String(el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
  const horsCadre = (el) => !!el.closest('header, footer, nav, [role="navigation"], [role="dialog"], [aria-modal="true"], [class*="cookie" i], [id*="cookie" i], [class*="consent" i], [id*="consent" i]');
  const famille = (f) =>
    String(f || '')
      .split(',')[0]
      .replace(/["']/g, '')
      .trim()
      .slice(0, 40);
  const hex = (c) => {
    const m = String(c || '').match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)(?:\s*[,/]\s*([\d.]+%?))?/i);
    if (!m) return '';
    const a = m[4] === undefined ? 1 : m[4].endsWith('%') ? parseFloat(m[4]) / 100 : parseFloat(m[4]);
    if (a < 0.6) return '';
    return '#' + [m[1], m[2], m[3]].map((n) => Math.max(0, Math.min(255, +n)).toString(16).padStart(2, '0')).join('');
  };
  const mediane = (l) => {
    const t = l.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
    if (!t.length) return null;
    const m = Math.floor(t.length / 2);
    return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2;
  };
  const arrondi = (x, n = 0) => (x === null || !Number.isFinite(x) ? null : Math.round(x * 10 ** n) / 10 ** n);
  const enCapitales = (el, s) => s.textTransform === 'uppercase' || (/[A-ZÀ-Ý]{3}/.test(texteDe(el)) && texteDe(el) === texteDe(el).toUpperCase() && /[A-Z]/.test(texteDe(el)));
  const typo = (el) => {
    if (!el) return null;
    const s = cs(el);
    const taille = px(s.fontSize);
    if (!taille) return null;
    const lh = s.lineHeight === 'normal' ? 1.2 : px(s.lineHeight) / taille;
    const ls = s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing) / taille;
    return {
      police: famille(s.fontFamily),
      taille: arrondi(taille, 1),
      graisse: parseInt(s.fontWeight, 10) || 400,
      interligne: arrondi(lh, 2),
      approche: arrondi(ls, 3),
      capitales: enCapitales(el, s),
      italique: s.fontStyle === 'italic',
    };
  };

  // Titre principal : le h1 visible du haut de page, sinon le plus gros texte du premier écran
  const h1s = Array.from(document.querySelectorAll('h1')).filter((el) => visible(el) && texteDe(el) && haut(el) < vue.h * 1.4);
  let titreEl = h1s.sort((a, b) => px(cs(b).fontSize) - px(cs(a).fontSize))[0] || null;
  if (!titreEl || px(cs(titreEl).fontSize) < 20) {
    let max = 0;
    for (const el of Array.from(document.querySelectorAll('h1, h2, h3, p, div, span, a, strong')).slice(0, 4000)) {
      if (haut(el) > vue.h * 1.2 || !visible(el) || horsCadre(el)) continue;
      const direct = Array.from(el.childNodes).some((n) => n.nodeType === 3 && n.textContent.trim().length > 3);
      if (!direct) continue;
      const t = px(cs(el).fontSize);
      if (t > max) {
        max = t;
        titreEl = el;
      }
    }
  }

  // Titres de section
  const h2s = Array.from(document.querySelectorAll('h2')).filter((el) => visible(el) && texteDe(el).length > 2 && !horsCadre(el));
  const h2Typos = h2s.map(typo).filter(Boolean);
  const h2 = h2Typos.length
    ? {
        police: h2Typos[0].police,
        taille: arrondi(mediane(h2Typos.map((t) => t.taille)), 1),
        graisse: mediane(h2Typos.map((t) => t.graisse)),
        interligne: arrondi(mediane(h2Typos.map((t) => t.interligne)), 2),
        approche: arrondi(mediane(h2Typos.map((t) => t.approche)), 3),
        capitales: h2Typos.filter((t) => t.capitales).length / h2Typos.length >= 0.5,
      }
    : null;

  // Texte courant : paragraphes de plus de 60 caractères, hors en-tête et pied de page
  const ps = Array.from(document.querySelectorAll('main p, article p, section p, p')).filter((el, i, l) => l.indexOf(el) === i && visible(el) && texteDe(el).length > 60 && !horsCadre(el)).slice(0, 60);
  // Le texte courant pèse par sa longueur : une grande phrase d'accroche ne compte pas plus qu'un paragraphe
  const medianePesee = (l) => {
    const t = l.filter((x) => Number.isFinite(x.v)).sort((a, b) => a.v - b.v);
    const total = t.reduce((s, x) => s + x.p, 0);
    let c = 0;
    for (const x of t) if ((c += x.p) >= total / 2) return x.v;
    return null;
  };
  const courants = ps.filter((el) => px(cs(el).fontSize) <= 24);
  const pTypos = courants.map((el) => ({ ...typo(el), poids: texteDe(el).length })).filter((t) => t.taille);
  const parLigne = [];
  for (const el of courants) {
    const s = cs(el);
    const lh = s.lineHeight === 'normal' ? px(s.fontSize) * 1.2 : px(s.lineHeight);
    const lignes = lh ? Math.round(el.getBoundingClientRect().height / lh) : 0;
    if (lignes >= 2) parLigne.push(texteDe(el).length / lignes);
  }
  const texte = pTypos.length
    ? {
        police: pTypos.slice().sort((a, b) => b.poids - a.poids)[0].police,
        taille: arrondi(medianePesee(pTypos.map((t) => ({ v: t.taille, p: t.poids }))), 1),
        graisse: medianePesee(pTypos.map((t) => ({ v: t.graisse, p: t.poids }))),
        interligne: arrondi(medianePesee(pTypos.map((t) => ({ v: t.interligne, p: t.poids }))), 2),
        caracteresParLigne: arrondi(mediane(parLigne)),
      }
    : null;

  // Espace avant chaque titre de section : distance entre le bas du contenu précédent et le titre
  // (les blocs visibles comptent aussi : carte ombrée, bande colorée, bloc bordé)
  const blocs = Array.from(document.querySelectorAll('div, article, aside, section, li'))
    .slice(0, 2500)
    .filter((el) => {
      const s = cs(el);
      return (hex(s.backgroundColor) || (s.boxShadow && s.boxShadow !== 'none') || px(s.borderBottomWidth) >= 1) && visible(el);
    })
    .slice(0, 600);
  const contenus = [...Array.from(document.querySelectorAll('p, li, img, picture, video, h1, h2, h3, h4, button, a, figure, blockquote, svg, input, textarea')).slice(0, 1500), ...blocs]
    .filter((el) => visible(el) && !el.closest('footer'))
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el, haut: r.top + window.scrollY, bas: r.bottom + window.scrollY };
    });
  const ecarts = [];
  for (const h of h2s.slice(0, 20)) {
    const t = haut(h);
    let bas = -Infinity;
    for (const c of contenus) if (c.el !== h && !h.contains(c.el) && !c.el.contains(h) && c.bas <= t - 1 && c.bas > bas) bas = c.bas;
    // Le surtitre juste au-dessus du titre fait partie de la section
    if (Number.isFinite(bas) && t - bas < 40) {
      const avant = contenus.filter((c) => c.bas <= bas - 1 && !h.contains(c.el)).reduce((m, c) => Math.max(m, c.bas), -Infinity);
      if (Number.isFinite(avant)) bas = avant;
    }
    if (Number.isFinite(bas) && t - bas > 8 && t - bas < 600) ecarts.push(t - bas);
  }

  // Marge et largeur utile : bord gauche des titres de section et des paragraphes
  const gauches = [...h2s, ...ps].map((el) => el.getBoundingClientRect().left).filter((x) => x >= 0 && x < vue.l / 2);
  const marge = mediane(gauches);

  // Boutons : liens et boutons avec un fond ou une bordure, de taille de bouton
  const boutons = [];
  for (const el of document.querySelectorAll('a, button, [role="button"], input[type="submit"]')) {
    if (boutons.length >= 40 || !visible(el)) continue;
    const r = el.getBoundingClientRect();
    const t = texteDe(el) || el.value || '';
    if (r.height < 28 || r.height > 90 || r.width > 460 || r.width < 40 || t.length < 2 || t.length > 40) continue;
    const s = cs(el);
    const fond = hex(s.backgroundColor);
    const bordure = px(s.borderTopWidth) >= 1 && hex(s.borderTopColor) ? px(s.borderTopWidth) : 0;
    if (!fond && !bordure) continue;
    const rayon = px(s.borderTopLeftRadius);
    boutons.push({
      haut: r.top + window.scrollY,
      hauteur: Math.round(r.height),
      rayon: Math.round(rayon),
      pilule: rayon >= r.height / 2 - 1,
      fond,
      bordure,
      couleurTexte: hex(s.color),
      taille: arrondi(px(s.fontSize), 1),
      graisse: parseInt(s.fontWeight, 10) || 400,
      capitales: enCapitales(el, s),
      ombre: s.boxShadow && s.boxShadow !== 'none',
      dansMenu: !!el.closest('header, nav'),
    });
  }
  const pleins = boutons.filter((b) => b.fond && !b.dansMenu);
  const principal = pleins.sort((a, b) => a.haut - b.haut)[0] || boutons.find((b) => b.fond) || boutons[0] || null;

  // Cartes : blocs arrondis, bordés ou ombrés qui contiennent un titre ou une image et du texte
  const cartes = [];
  for (const el of document.querySelectorAll('article, li, div, a')) {
    if (cartes.length >= 40) break;
    const r = el.getBoundingClientRect();
    if (r.width < 180 || r.width > 620 || r.height < 140 || r.height > 900 || horsCadre(el) || !visible(el)) continue;
    const s = cs(el);
    const ombre = s.boxShadow && s.boxShadow !== 'none';
    const bord = px(s.borderTopWidth) >= 1;
    const fond = hex(s.backgroundColor);
    if (!ombre && !bord && !fond) continue;
    if (!el.querySelector('h2, h3, h4, strong, img, picture') || !texteDe(el)) continue;
    cartes.push({ rayon: Math.round(px(s.borderTopLeftRadius)), ombre, bord });
  }

  // Couleurs : fond principal, texte, couleur d'action
  const fondDe = (el) => {
    for (let x = el; x; x = x.parentElement) {
      const f = hex(cs(x).backgroundColor);
      if (f) return f;
    }
    return '#ffffff';
  };
  const lum = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const fondsVus = {};
  for (const el of ps.slice(0, 30)) {
    const f = fondDe(el);
    fondsVus[f] = (fondsVus[f] || 0) + 1;
  }
  const fond = Object.entries(fondsVus).sort((a, b) => b[1] - a[1])[0]?.[0] || fondDe(document.body);
  const couleurTexte = ps.length ? hex(cs(ps[0]).color) : hex(cs(document.body).color);

  // Polices réellement utilisées, au poids du texte affiché
  const volumes = {};
  for (const el of Array.from(document.querySelectorAll('h1, h2, h3, h4, p, li, a, button, span')).slice(0, 1200)) {
    if (!visible(el)) continue;
    const direct = Array.from(el.childNodes)
      .filter((n) => n.nodeType === 3)
      .map((n) => n.textContent.trim())
      .join('');
    if (direct.length < 2) continue;
    const f = famille(cs(el).fontFamily);
    if (f) volumes[f] = (volumes[f] || 0) + direct.length;
  }
  const polices = Object.entries(volumes)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([nom]) => nom);

  // Surtitres : petites lignes en capitales espacées juste au-dessus d'un titre de section
  let surtitres = 0;
  for (const h of h2s) {
    const p = h.previousElementSibling;
    if (!p || !visible(p)) continue;
    const s = cs(p);
    if (enCapitales(p, s) && px(s.fontSize) < 15 && texteDe(p).length < 40) surtitres++;
  }

  const titre = typo(titreEl);
  return {
    version: 1,
    vue: vue.l,
    titre: titre ? { ...titre, vw: arrondi((titre.taille / vue.l) * 100, 2), lettres: texteDe(titreEl).length } : null,
    h2,
    texte,
    ecartSections: arrondi(mediane(ecarts)),
    nbEcarts: ecarts.length,
    marge: arrondi(marge),
    bouton: principal
      ? { forme: principal.pilule ? 'pilule' : principal.rayon <= 2 ? 'carre' : 'arrondi', rayon: principal.rayon, hauteur: principal.hauteur, fond: principal.fond, texte: principal.couleurTexte, contour: !principal.fond, taille: principal.taille, graisse: principal.graisse, capitales: principal.capitales, ombre: !!principal.ombre }
      : null,
    cartes: cartes.length ? { nb: cartes.length, rayon: mediane(cartes.map((c) => c.rayon)), ombre: cartes.filter((c) => c.ombre).length / cartes.length >= 0.5, bord: cartes.filter((c) => c.bord).length / cartes.length >= 0.5 } : null,
    couleurs: { fond, texte: couleurTexte, action: principal?.fond || '', sombre: lum(fond) < 0.18 },
    polices,
    surtitres,
    hauteurPage: document.documentElement.scrollHeight,
  };
}
/* eslint-enable no-restricted-globals */

// ---------- Côté serveur : la page visitée n'est pas de confiance, tout est borné ----------
const nombre = (v, min, max, n = 0) => {
  const x = Number(v);
  if (!Number.isFinite(x)) return null;
  const k = 10 ** n;
  return Math.round(Math.max(min, Math.min(max, x)) * k) / k;
};
const chaine = (v, n) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, n);
const couleur = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || '')) ? String(v).toLowerCase() : '');
const oui = (v) => v === true;

function typoPropre(t) {
  if (!t || typeof t !== 'object') return null;
  const taille = nombre(t.taille, 6, 400, 1);
  if (!taille) return null;
  return {
    police: chaine(t.police, 40),
    taille,
    graisse: nombre(t.graisse, 100, 1000),
    interligne: nombre(t.interligne, 0.6, 3, 2),
    ...(t.approche !== undefined ? { approche: nombre(t.approche, -0.2, 0.6, 3) } : {}),
    ...(t.capitales !== undefined ? { capitales: oui(t.capitales) } : {}),
    ...(t.italique !== undefined ? { italique: oui(t.italique) } : {}),
    ...(t.vw !== undefined ? { vw: nombre(t.vw, 0, 40, 2) } : {}),
    ...(t.lettres !== undefined ? { lettres: nombre(t.lettres, 0, 400) } : {}),
    ...(t.caracteresParLigne !== undefined ? { caracteresParLigne: nombre(t.caracteresParLigne, 5, 400) } : {}),
  };
}

export function nettoyerDesign(d, mobile = null) {
  if (!d || typeof d !== 'object') return null;
  const b = d.bouton && typeof d.bouton === 'object' ? d.bouton : null;
  const c = d.cartes && typeof d.cartes === 'object' ? d.cartes : null;
  const out = {
    version: VERSION_MESURES,
    vue: nombre(d.vue, 200, 4000),
    titre: typoPropre(d.titre),
    h2: typoPropre(d.h2),
    texte: typoPropre(d.texte),
    ecartSections: nombre(d.ecartSections, 0, 600),
    marge: nombre(d.marge, 0, 2000),
    bouton: b
      ? {
          forme: ['pilule', 'arrondi', 'carre'].includes(b.forme) ? b.forme : 'arrondi',
          rayon: nombre(b.rayon, 0, 200),
          hauteur: nombre(b.hauteur, 0, 200),
          fond: couleur(b.fond),
          texte: couleur(b.texte),
          contour: oui(b.contour),
          taille: nombre(b.taille, 6, 60, 1),
          graisse: nombre(b.graisse, 100, 1000),
          capitales: oui(b.capitales),
          ombre: oui(b.ombre),
        }
      : null,
    cartes: c ? { rayon: nombre(c.rayon, 0, 200), ombre: oui(c.ombre), bord: oui(c.bord) } : null,
    couleurs: {
      fond: couleur(d.couleurs?.fond),
      texte: couleur(d.couleurs?.texte),
      action: couleur(d.couleurs?.action),
      sombre: oui(d.couleurs?.sombre),
    },
    polices: (Array.isArray(d.polices) ? d.polices : []).map((p) => chaine(p, 40)).filter(Boolean).slice(0, 4),
    surtitres: nombre(d.surtitres, 0, 50),
  };
  if (mobile && typeof mobile === 'object') {
    out.mobile = { titre: nombre(mobile.titre?.taille, 6, 200, 1), texte: nombre(mobile.texte?.taille, 6, 60, 1), ecartSections: nombre(mobile.ecartSections, 0, 600) };
  }
  return out;
}

// Résumé gardé dans l'index de la bibliothèque (léger : sert aux repères par métier)
export function resumeDesign(d) {
  if (!d) return null;
  return {
    titre: d.titre ? { taille: d.titre.taille, graisse: d.titre.graisse, interligne: d.titre.interligne, approche: d.titre.approche, capitales: d.titre.capitales, police: d.titre.police } : null,
    h2: d.h2 ? { taille: d.h2.taille, graisse: d.h2.graisse } : null,
    texte: d.texte ? { taille: d.texte.taille, interligne: d.texte.interligne, caracteresParLigne: d.texte.caracteresParLigne, police: d.texte.police } : null,
    ecartSections: d.ecartSections,
    marge: d.marge,
    bouton: d.bouton ? { forme: d.bouton.forme, rayon: d.bouton.rayon, hauteur: d.bouton.hauteur, capitales: d.bouton.capitales } : null,
    cartes: d.cartes ? { rayon: d.cartes.rayon, ombre: d.cartes.ombre } : null,
    sombre: !!d.couleurs?.sombre,
    surtitres: d.surtitres || 0,
    mobile: d.mobile ? { titre: d.mobile.titre, texte: d.mobile.texte } : null,
  };
}

// ---------- Fréquentation (classement Tranco : les sites les plus visités au monde) ----------
export function niveauFrequentation(rang) {
  const r = Number(rang);
  if (!Number.isFinite(r) || r <= 0) return { id: 'inconnue', label: 'Non classé (moins visité)', poids: 0 };
  if (r <= 20_000) return { id: 'tres-forte', label: 'Très forte', poids: 3 };
  if (r <= 150_000) return { id: 'forte', label: 'Forte', poids: 2 };
  if (r <= 1_000_000) return { id: 'moyenne', label: 'Moyenne', poids: 1 };
  return { id: 'inconnue', label: 'Non classé (moins visité)', poids: 0 };
}

// ---------- Repères d'un métier : ce que font les sites mesurés, en donnant plus de poids aux plus visités ----------
function medianePonderee(valeurs) {
  const t = valeurs.filter((v) => Number.isFinite(v.x) && v.p > 0).sort((a, b) => a.x - b.x);
  if (!t.length) return null;
  const total = t.reduce((s, v) => s + v.p, 0);
  let cumul = 0;
  for (const v of t) {
    cumul += v.p;
    if (cumul >= total / 2) return v.x;
  }
  return t[t.length - 1].x;
}
const part = (valeurs) => {
  const t = valeurs.filter((v) => typeof v.x === 'boolean' && v.p > 0);
  const total = t.reduce((s, v) => s + v.p, 0);
  return total ? Math.round((t.filter((v) => v.x).reduce((s, v) => s + v.p, 0) / total) * 100) / 100 : null;
};

/**
 * entrees : [{ design (résumé), rang, note }] (entrées de l'index ou fiches).
 * Renvoie null s'il y a moins de `min` sites mesurés (2 par défaut).
 */
export function reperesDe(entrees, { min = 2 } = {}) {
  const mesures = (entrees || []).filter((e) => e?.design && (e.design.titre || e.design.texte));
  if (mesures.length < min || !mesures.length) return null;
  const poids = (e) => 1 + niveauFrequentation(e.rang).poids + ((e.note || 0) >= 4 ? 1 : 0);
  const v = (f) => mesures.map((e) => ({ x: f(e.design), p: poids(e) }));
  const med = (f, n = 0) => {
    const x = medianePonderee(v(f));
    return x === null ? null : Math.round(x * 10 ** n) / 10 ** n;
  };
  const formes = {};
  for (const e of mesures) if (e.design.bouton?.forme) formes[e.design.bouton.forme] = (formes[e.design.bouton.forme] || 0) + poids(e);
  const forme = Object.entries(formes).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  const polices = {};
  for (const e of mesures) for (const p of [e.design.titre?.police, e.design.texte?.police].filter(Boolean)) polices[p] = (polices[p] || 0) + poids(e);
  const classes = mesures.filter((e) => niveauFrequentation(e.rang).poids > 0).length;
  return {
    nb: mesures.length,
    tresVisites: classes,
    titre: { taille: med((d) => d.titre?.taille), graisse: med((d) => d.titre?.graisse), interligne: med((d) => d.titre?.interligne, 2), approche: med((d) => d.titre?.approche, 3), capitales: part(v((d) => (d.titre ? !!d.titre.capitales : undefined))) },
    h2: { taille: med((d) => d.h2?.taille), graisse: med((d) => d.h2?.graisse) },
    texte: { taille: med((d) => d.texte?.taille, 1), interligne: med((d) => d.texte?.interligne, 2), caracteresParLigne: med((d) => d.texte?.caracteresParLigne) },
    mobile: { titre: med((d) => d.mobile?.titre), texte: med((d) => d.mobile?.texte, 1) },
    ecartSections: med((d) => d.ecartSections),
    marge: med((d) => d.marge),
    bouton: { forme, rayon: med((d) => d.bouton?.rayon), hauteur: med((d) => d.bouton?.hauteur), capitales: part(v((d) => (d.bouton ? !!d.bouton.capitales : undefined))) },
    cartes: { rayon: med((d) => d.cartes?.rayon), ombre: part(v((d) => (d.cartes ? !!d.cartes.ombre : undefined))) },
    sombre: part(v((d) => !!d.sombre)),
    surtitres: part(v((d) => (d.surtitres || 0) >= 2)),
    polices: Object.entries(polices)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
      .map(([nom]) => nom),
  };
}

// ---------- En mots simples (interface et consigne de l'IA) ----------
const fr = (x, n = 0) => (x === null || x === undefined ? '' : Number(x).toLocaleString('fr-FR', { maximumFractionDigits: n }));
const pourcent = (x) => `${Math.round((x || 0) * 100)} %`;
const FORMES = { pilule: 'en pilule (bouts ronds)', arrondi: 'aux coins arrondis', carre: 'aux coins carrés' };

export function lignesReperes(r, { seul = false } = {}) {
  if (!r) return [];
  const l = [];
  if (r.titre?.taille) {
    l.push(
      `Grand titre du haut de page : ${fr(r.titre.taille)} px sur ordinateur${r.mobile?.titre ? `, ${fr(r.mobile.titre)} px sur téléphone` : ''}${r.titre.graisse ? `, graisse ${fr(r.titre.graisse)}` : ''}${r.titre.interligne ? `, interligne ${fr(r.titre.interligne, 2)}` : ''}${r.titre.capitales !== null && r.titre.capitales >= 0.5 ? (seul ? ', en capitales' : ', souvent en capitales') : ''}.`
    );
  }
  if (r.h2?.taille) l.push(`Titres de section : ${fr(r.h2.taille)} px${r.h2.graisse ? `, graisse ${fr(r.h2.graisse)}` : ''}.`);
  if (r.texte?.taille) {
    l.push(
      `Texte courant : ${fr(r.texte.taille, 1)} px${r.mobile?.texte ? ` (${fr(r.mobile.texte, 1)} px sur téléphone)` : ''}${r.texte.interligne ? `, interligne ${fr(r.texte.interligne, 2)}` : ''}${r.texte.caracteresParLigne ? `, environ ${fr(r.texte.caracteresParLigne)} caractères par ligne` : ''}.`
    );
  }
  if (r.ecartSections) l.push(`Espace avant chaque section : environ ${fr(r.ecartSections)} px sur ordinateur${r.marge ? ` ; marge sur les côtés : ${fr(r.marge)} px (écran de 1 366 px)` : ''}.`);
  if (r.bouton?.forme) l.push(`Boutons ${FORMES[r.bouton.forme] || ''}${r.bouton.hauteur ? `, ${fr(r.bouton.hauteur)} px de haut` : ''}${r.bouton.capitales !== null && r.bouton.capitales >= 0.5 ? ', texte en capitales' : ''}.`);
  if (r.cartes?.rayon !== null && r.cartes?.rayon !== undefined) l.push(`Cartes et blocs : coins de ${fr(r.cartes.rayon)} px${r.cartes.ombre !== null ? (r.cartes.ombre >= 0.5 ? ', avec ombre' : ', sans ombre (bordure ou aplat)') : ''}.`);
  if (r.sombre !== null && r.sombre !== undefined) {
    if (seul) l.push(r.sombre >= 0.5 ? 'Fond sombre.' : 'Fond clair.');
    else l.push(r.sombre >= 0.5 ? `Fond sombre sur ${pourcent(r.sombre)} des sites.` : `Fond clair sur ${pourcent(1 - r.sombre)} des sites.`);
  }
  if (r.polices?.length) l.push(`${seul ? 'Polices' : 'Polices les plus vues'} : ${r.polices.slice(0, 4).join(', ')}.`);
  return l;
}
