// Identité de marque d'un client : les 12 éléments du dossier, fabriqués à partir d'une « direction »
// (symbole dessiné, cadre, nom, 5 couleurs, polices). Tout ce fichier est du calcul pur : il tourne
// aussi bien dans le navigateur (aperçus) que sur le serveur (fichiers à livrer).
import { hexToRgb, contrast, mix, isHex, ensureContrast, luminance } from './color.js';
import { esc } from './util.js';

// Les 12 éléments, dans l'ordre du dossier livré (modèle : le dossier de marque Viet Connect)
export const ETAPES_IDENTITE = [
  { n: 1, dossier: '01 - Logo principal', nom: 'Logo principal', quoi: 'Le symbole et le nom, dans leur cadre' },
  { n: 2, dossier: '02 - Monogramme', nom: 'Monogramme', quoi: 'Le symbole seul, pour les réseaux et l’icône du site' },
  { n: 3, dossier: '03 - Déclinaisons horizontales', nom: 'Logo en version large', quoi: 'Pour les en-têtes et les bandeaux' },
  { n: 4, dossier: '04 - Déclinaisons verticales', nom: 'Logo en version haute', quoi: 'Pour les formats étroits' },
  { n: 5, dossier: '05 - Motifs', nom: 'Motif', quoi: 'Le symbole répété, pour les fonds et les emballages' },
  { n: 6, dossier: '06 - Palette de couleurs et polices', nom: 'Couleurs et écritures', quoi: 'Les 5 couleurs avec leurs codes, et les polices' },
  { n: 7, dossier: '07 - Charte graphique', nom: 'Charte graphique', quoi: 'Le livret de 20 pages qui explique chaque choix' },
  { n: 8, dossier: '08 - Mockups', nom: 'Mises en situation', quoi: 'Le logo posé sur une carte, une enseigne, un sac, un téléphone' },
  { n: 9, dossier: '09 - Carte de visite', nom: 'Carte de visite', quoi: 'Recto et verso, prêts pour l’imprimeur' },
  { n: 10, dossier: '10 - Fichiers source', nom: 'Fichiers d’origine', quoi: 'Les dessins modifiables' },
  { n: 11, dossier: '11 - Contrat cession des droits', nom: 'Contrat de cession des droits', quoi: 'Projet de contrat, à faire relire avant signature' },
  { n: 12, dossier: '12 - Facture & devis', nom: 'Modèles de devis et de facture', quoi: 'En-têtes aux couleurs de la marque' },
];

// Polices proposées à l'IA : toutes libres (SIL Open Font License), fournies avec l'application
export const POLICES_TITRE = ['Lato', 'Montserrat', 'Playfair Display', 'Poppins', 'Cormorant Garamond', 'Raleway', 'Oswald', 'Nunito'];
export const POLICES_TEXTE = ['Lato', 'Montserrat', 'Poppins', 'Raleway', 'Nunito'];
export const POLICE_ACCENT = 'Dancing Script';
export const CADRES = ['ovale', 'cercle', 'carre', 'ecusson', 'aucun'];
export const VARIANTES = ['principal', 'monogramme', 'horizontal', 'vertical'];
export const ROLES_COULEUR = ['Couleur principale', 'Couleur secondaire', 'Couleur d’accent', 'Couleur douce', 'Couleur neutre'];

const N = (v, d = 0) => (Number.isFinite(Number(v)) ? Number(v) : d);
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- Symbole : seules des formes simples sont gardées, en une seule couleur ----------
const BALISES = new Set(['path', 'circle', 'ellipse', 'rect', 'line', 'polyline', 'polygon', 'g']);
const ATTRS = new Set(['d', 'cx', 'cy', 'r', 'rx', 'ry', 'x', 'y', 'x1', 'y1', 'x2', 'y2', 'width', 'height', 'points', 'transform', 'fill', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'fill-rule', 'opacity']);
const VALEUR_SURE = /^[-\d\s.,a-zA-Z()%#]*$/;

// Nettoie le dessin reçu de l'IA : pas de script, pas de lien, pas d'image, pas de texte ;
// toute couleur devient « la couleur du logo » (currentColor) pour pouvoir le teinter.
export function nettoyerSymbole(svg) {
  const src = String(svg || '').slice(0, 12000);
  let out = '';
  let formes = 0;
  const pile = [];
  const re = /<\s*(\/?)\s*([a-zA-Z]+)([^<>]*?)(\/?)\s*>/g;
  let m;
  while ((m = re.exec(src))) {
    const ferme = m[1] === '/';
    const tag = m[2].toLowerCase();
    if (!BALISES.has(tag)) continue;
    if (ferme) {
      if (tag === 'g' && pile.length) {
        pile.pop();
        out += '</g>';
      }
      continue;
    }
    let attrs = '';
    const ra = /([a-zA-Z-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    let a;
    while ((a = ra.exec(m[3]))) {
      const k = a[1].toLowerCase();
      let v = (a[2] ?? a[3] ?? '').trim();
      if (!ATTRS.has(k) || v.length > 4000 || !VALEUR_SURE.test(v) || /url|javascript|expression/i.test(v)) continue;
      if (k === 'fill' || k === 'stroke') v = /^none$/i.test(v) ? 'none' : 'currentColor';
      if (k === 'stroke-width') v = String(Math.max(0.5, Math.min(14, N(v, 4))));
      if (k === 'opacity') v = String(Math.max(0.15, Math.min(1, N(v, 1))));
      attrs += ` ${k}="${v}"`;
    }
    if (tag === 'g') {
      if (m[4] === '/') continue;
      if (pile.length >= 4) continue;
      pile.push('g');
      out += `<g${attrs}>`;
    } else {
      formes++;
      if (formes > 60) break;
      out += `<${tag}${attrs}/>`;
    }
  }
  while (pile.pop()) out += '</g>';
  return formes ? out : '';
}

// Le symbole, placé dans un carré de côté « taille » dont le coin haut-gauche est en (x, y)
function symbole(c, x, y, taille) {
  const s = taille / 100;
  return `<g transform="translate(${r2(x)} ${r2(y)}) scale(${r2(s)})" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">${c.symbole?.svg || ''}</g>`;
}

// ---------- Texte du nom : des tracés (plus de police à installer pour ouvrir le logo) ----------
// trace = { d, w, cap } : dessin pour un corps de 1000, ligne de base en y = 0, y vers le bas
function texte(trace, cx, base, hauteurCap, largeurMax) {
  if (!trace?.d) return { svg: '', w: 0, h: 0 };
  let s = hauteurCap / (trace.cap || 700);
  if (largeurMax && trace.w * s > largeurMax) s = largeurMax / trace.w;
  const w = trace.w * s;
  return { svg: `<path fill="currentColor" stroke="none" transform="translate(${r2(cx - w / 2)} ${r2(base)}) scale(${r2(s * 1000) / 1000})" d="${trace.d}"/>`, w, h: (trace.cap || 700) * s };
}

function cadre(type, x, y, w, h, ep) {
  const p = `fill="none" stroke="currentColor" stroke-width="${ep}"`;
  if (type === 'cercle') return `<ellipse ${p} cx="${x + w / 2}" cy="${y + h / 2}" rx="${w / 2}" ry="${h / 2}"/>`;
  if (type === 'carre') return `<rect ${p} x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) * 0.14}"/>`;
  if (type === 'ecusson') {
    const b = y + h;
    return `<path ${p} stroke-linejoin="round" d="M${x} ${y + h * 0.08}Q${x} ${y} ${x + w * 0.08} ${y}L${x + w * 0.92} ${y}Q${x + w} ${y} ${x + w} ${y + h * 0.08}L${x + w} ${y + h * 0.58}Q${x + w} ${b - h * 0.12} ${x + w / 2} ${b}Q${x} ${b - h * 0.12} ${x} ${y + h * 0.58}Z"/>`;
  }
  // ovale : un rectangle aux bouts très arrondis, comme une étiquette
  return `<rect ${p} x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(w, h) * 0.46}"/>`;
}

function enveloppe(w, h, couleur, fond, contenu) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${r2(w)} ${r2(h)}" width="${r2(w)}" height="${r2(h)}">${fond ? `<rect width="100%" height="100%" fill="${fond}"/>` : ''}<g color="${couleur}">${contenu}</g></svg>`.replaceAll('currentColor', couleur);
}

// Un logo complet (SVG), dans une teinte. variante : principal, monogramme, horizontal, vertical
export function logoSvg(c, variante = 'principal', couleur = '#111111', { fond = '' } = {}) {
  const t = c.traces || {};
  const type = CADRES.includes(c.cadre) ? c.cadre : 'ovale';
  const avecLeger = Boolean(t.leger?.d);
  const M = 14; // marge autour du dessin

  if (variante === 'monogramme') {
    if (type === 'aucun') return enveloppe(200 + 2 * M, 200 + 2 * M, couleur, fond, symbole(c, M, M, 200));
    const w = type === 'ovale' ? 300 : 260;
    const h = 260;
    const taille = type === 'ecusson' ? 150 : 170;
    return enveloppe(w + 2 * M, h + 2 * M, couleur, fond, cadre(type, M, M, w, h, 9) + symbole(c, M + (w - taille) / 2, M + (h - taille) / 2 - (type === 'ecusson' ? 14 : 0), taille));
  }

  if (variante === 'horizontal') {
    const S = 150;
    const fort = texte(t.fort, 0, 0, avecLeger ? 62 : 74, 520);
    const leger = avecLeger ? texte(t.leger, 0, 0, 26, 520) : { w: 0, h: 0, svg: '' };
    const lw = Math.max(fort.w, leger.w);
    const W = M + S + 30 + lw + M;
    const H = S + 2 * M;
    const x0 = M + S + 30;
    const bloc = fort.h + (avecLeger ? 22 + leger.h : 0);
    const y0 = M + (S - bloc) / 2;
    const f = texte(t.fort, x0 + fort.w / 2, y0 + fort.h, avecLeger ? 62 : 74, 520);
    const l = avecLeger ? texte(t.leger, x0 + leger.w / 2, y0 + fort.h + 22 + leger.h, 26, 520) : { svg: '' };
    return enveloppe(W, H, couleur, fond, symbole(c, M, M, S) + f.svg + l.svg);
  }

  if (variante === 'vertical' || type === 'aucun') {
    const S = 200;
    const fort = texte(t.fort, 0, 0, 58, 330);
    const leger = avecLeger ? texte(t.leger, 0, 0, 24, 330) : { w: 0, h: 0 };
    const W = Math.max(S, fort.w, leger.w) + 2 * M;
    const yF = M + S + 26 + fort.h;
    const H = yF + (avecLeger ? 22 + leger.h : 0) + M;
    return enveloppe(
      W,
      H,
      couleur,
      fond,
      symbole(c, (W - S) / 2, M, S) + texte(t.fort, W / 2, yF, 58, 330).svg + (avecLeger ? texte(t.leger, W / 2, yF + 22 + leger.h, 24, 330).svg : '')
    );
  }

  // principal : symbole et nom à l'intérieur du cadre
  const w = type === 'cercle' ? 400 : 320;
  const h = type === 'cercle' ? 400 : type === 'carre' ? 390 : 440;
  const dedans = type === 'cercle' ? 236 : type === 'ecusson' ? 224 : 240;
  const S = type === 'cercle' ? 164 : 196;
  const capF = 48;
  const capL = 20;
  const fort = texte(t.fort, 0, 0, capF, dedans);
  const leger = avecLeger ? texte(t.leger, 0, 0, capL, dedans * 0.9) : { w: 0, h: 0 };
  const bloc = S + 22 + fort.h + (avecLeger ? 14 + 5 + 14 + leger.h : 0);
  const y0 = M + (h - bloc) / 2 - (type === 'ecusson' ? 22 : 0);
  const cx = M + w / 2;
  const yF = y0 + S + 22 + fort.h;
  const trait = Math.max(fort.w, leger.w, 90) + 16;
  let contenu = cadre(type, M, M, w, h, 9) + symbole(c, cx - S / 2, y0, S) + texte(t.fort, cx, yF, capF, dedans).svg;
  if (avecLeger) {
    contenu += `<rect fill="currentColor" stroke="none" x="${r2(cx - trait / 2)}" y="${r2(yF + 14)}" width="${r2(trait)}" height="4"/>`;
    contenu += texte(t.leger, cx, yF + 14 + 5 + 14 + leger.h, capL, dedans * 0.9).svg;
  }
  return enveloppe(w + 2 * M, h + 2 * M, couleur, fond, contenu);
}

// Motif : le symbole répété en quinconce, une fleur sur deux tournée
export function motifSvg(c, couleur = '#111111', fond = '#ffffff', { cote = 600, par = 4 } = {}) {
  const pas = cote / par;
  const taille = pas * 0.78;
  let g = '';
  for (let l = -1; l <= par; l++) {
    for (let k = -1; k <= par; k++) {
      const x = k * pas + (l % 2 ? pas / 2 : 0) + (pas - taille) / 2;
      const y = l * pas + (pas - taille) / 2;
      const rot = (k + l) % 2 ? 180 : 0;
      g += `<g transform="rotate(${rot} ${r2(x + taille / 2)} ${r2(y + taille / 2)})">${symbole(c, x, y, taille)}</g>`;
    }
  }
  return enveloppe(cote, cote, couleur, fond, g);
}

// ---------- Couleurs ----------
export function cmjn(hex) {
  const rgb = hexToRgb(hex) || [0, 0, 0];
  const [r, g, b] = rgb.map((v) => v / 255);
  const k = 1 - Math.max(r, g, b);
  if (k >= 1) return [0, 0, 0, 100];
  return [(1 - r - k) / (1 - k), (1 - g - k) / (1 - k), (1 - b - k) / (1 - k), k].map((v) => Math.round(v * 100));
}

export function codesCouleur(hex) {
  const rgb = hexToRgb(hex) || [0, 0, 0];
  const k = cmjn(hex);
  return { hex: String(hex).toUpperCase(), rvb: `R ${rgb[0]}  V ${rgb[1]}  B ${rgb[2]}`, cmjn: `C ${k[0]}  M ${k[1]}  J ${k[2]}  N ${k[3]}` };
}

// Les 7 teintes de chaque logo : noir, blanc, puis les 5 couleurs de la marque
export function teintes(c) {
  const liste = [
    { cle: 'noir', nom: 'Noir', hex: '#111111', fond: '' },
    { cle: 'blanc', nom: 'Blanc', hex: '#FFFFFF', fond: '' },
  ];
  (c.couleurs || []).slice(0, 5).forEach((k, i) => liste.push({ cle: `couleur-${i + 1}`, nom: k.nom, hex: k.hex, fond: '' }));
  return liste;
}

// Fond sur lequel montrer un logo d'une teinte donnée (aperçus, charte)
export function fondPour(c, hex) {
  const p = principale(c);
  return luminance(hex) > 0.45 ? p : '#FFFFFF';
}

export const principale = (c) => c.couleurs?.[0]?.hex || '#1B2A4A';
export const secondaire = (c) => c.couleurs?.[1]?.hex || '#2E8B6B';
export const accent = (c) => c.couleurs?.[2]?.hex || '#C9A227';
export const douce = (c) => c.couleurs?.[3]?.hex || '#E9D8D0';
export const neutre = (c) => c.couleurs?.[4]?.hex || '#E7E7E7';
// Fond très clair tiré de la couleur neutre (pages de la charte, cartes)
export const papier = (c) => mix(neutre(c), '#ffffff', 0.72);

// Nuancier Adobe (.ase) : s'ouvre dans Illustrator, Photoshop, InDesign et Affinity
export function nuancierAse(c) {
  const blocs = [];
  for (const k of (c.couleurs || []).slice(0, 5)) {
    const rgb = hexToRgb(k.hex);
    if (!rgb) continue;
    const nom = String(k.nom || k.hex).slice(0, 40);
    const corps = new DataView(new ArrayBuffer(2 + (nom.length + 1) * 2 + 4 + 12 + 2));
    let o = 0;
    corps.setUint16(o, nom.length + 1);
    o += 2;
    for (const ch of nom) {
      corps.setUint16(o, ch.charCodeAt(0));
      o += 2;
    }
    corps.setUint16(o, 0);
    o += 2;
    for (const ch of 'RGB ') corps.setUint8(o++, ch.charCodeAt(0));
    for (const v of rgb) {
      corps.setFloat32(o, v / 255);
      o += 4;
    }
    corps.setUint16(o, 0); // couleur globale
    blocs.push(new Uint8Array(corps.buffer));
  }
  const total = 12 + blocs.reduce((s, b) => s + 6 + b.length, 0);
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  out.set([0x41, 0x53, 0x45, 0x46]); // ASEF
  dv.setUint16(4, 1);
  dv.setUint16(6, 0);
  dv.setUint32(8, blocs.length);
  let p = 12;
  for (const b of blocs) {
    dv.setUint16(p, 1);
    dv.setUint32(p + 2, b.length);
    out.set(b, p + 6);
    p += 6 + b.length;
  }
  return out;
}

export function couleursTxt(c, nomMarque) {
  const L = [`COULEURS DE ${String(nomMarque || '').toUpperCase()}`, ''];
  (c.couleurs || []).slice(0, 5).forEach((k, i) => {
    const x = codesCouleur(k.hex);
    L.push(`${i + 1}. ${k.nom} (${ROLES_COULEUR[i]})`, `   Écran (web) : ${x.hex}`, `   Écran (RVB) : ${x.rvb}`, `   Impression (CMJN, valeur approchée) : ${x.cmjn}`, k.explication ? `   ${k.explication}` : '', '');
  });
  L.push('Le code CMJN est calculé : demandez à votre imprimeur de le vérifier sur une épreuve.', '', 'Le fichier nuancier.ase contient ces 5 couleurs : il s’ouvre dans Illustrator, Photoshop, InDesign et Affinity.');
  return L.filter((l) => l !== null).join('\r\n');
}

export function policesTxt(c) {
  const p = c.polices || {};
  const lien = (f) => `https://fonts.google.com/specimen/${encodeURIComponent(f).replaceAll('%20', '+')}`;
  const L = ['ÉCRITURES DE LA MARQUE', '', `Titres et nom de la marque : ${p.titre}`, `   À télécharger gratuitement : ${lien(p.titre)}`, '', `Textes courants : ${p.texte}`, `   À télécharger gratuitement : ${lien(p.texte)}`, '', `Touches manuscrites (un mot, une signature) : ${POLICE_ACCENT}`, `   À télécharger gratuitement : ${lien(POLICE_ACCENT)}`, ''];
  if (c.policeExplication) L.push(c.policeExplication, '');
  L.push('Ces polices sont libres (licence SIL Open Font License) : vous pouvez les utiliser partout, y compris pour vendre, sans rien payer.');
  return L.join('\r\n');
}

// ---------- Contrôle et mise en forme d'une direction ----------
const S = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

// Garde une direction propre, quelles que soient les données reçues (IA ou navigateur)
export function normaliserDirection(d, brief = {}) {
  const svg = nettoyerSymbole(d?.symbole?.svg ?? d?.symbole_svg);
  if (!svg) return null;
  const brut = Array.isArray(d?.couleurs) ? d.couleurs : [];
  const defaut = ['#1B2A4A', '#2E8B6B', '#C9A227', '#E9D8D0', '#E7E7E7'];
  const couleurs = defaut.map((h, i) => {
    const k = brut[i] || {};
    let hex = isHex(k.hex) ? '#' + String(k.hex).trim().replace('#', '').toUpperCase() : h;
    if (hex.length === 4) hex = '#' + [...hex.slice(1)].map((x) => x + x).join('');
    // La couleur principale porte les textes : elle doit rester lisible sur du blanc
    if (i === 0) hex = ensureContrast(hex, '#ffffff', 4.5).toUpperCase();
    return { nom: S(k.nom, 40) || ROLES_COULEUR[i], hex, explication: S(k.explication, 400) };
  });
  const nomComplet = S(brief.businessName, 60) || 'Votre marque';
  let fort = S(d?.nomFort ?? d?.nom_fort, 28);
  let leger = S(d?.nomLeger ?? d?.nom_leger, 34);
  // Le nom affiché doit rester celui du client : si l'IA l'a changé, on reprend le vrai
  const sansAccent = (s) => s.normalize('NFD').replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
  if (!fort || sansAccent(fort + leger) !== sansAccent(nomComplet)) {
    const mots = nomComplet.split(' ');
    if (mots.length > 1 && nomComplet.length > 9) {
      let milieu = Math.ceil(mots.length / 2);
      // Un petit mot (de, du, la…) ne termine pas la première ligne
      while (milieu > 1 && /^(de|du|des|la|le|les|l’|l'|et|&|à|au|aux|en)$/i.test(mots[milieu - 1])) milieu--;
      fort = mots.slice(0, milieu).join(' ');
      leger = mots.slice(milieu).join(' ');
    } else {
      fort = nomComplet;
      leger = '';
    }
  }
  const titre = POLICES_TITRE.includes(d?.polices?.titre ?? d?.police_titre) ? d?.polices?.titre ?? d?.police_titre : 'Lato';
  const txt = POLICES_TEXTE.includes(d?.polices?.texte ?? d?.police_texte) ? d?.polices?.texte ?? d?.police_texte : 'Lato';
  return {
    nom: S(d?.nom, 60) || 'Direction',
    idee: S(d?.idee, 600),
    symbole: { svg, explication: S(d?.symbole?.explication ?? d?.symbole_explication, 500) },
    cadre: CADRES.includes(d?.cadre) ? d.cadre : 'ovale',
    cadreExplication: S(d?.cadreExplication ?? d?.cadre_explication, 400),
    nomFort: fort,
    nomLeger: leger,
    casse: d?.casse === 'normal' ? 'normal' : 'capitales',
    polices: { titre, texte: txt, accent: POLICE_ACCENT },
    policeExplication: S(d?.policeExplication ?? d?.police_explication, 500),
    couleurs,
    slogan: S(d?.slogan, 90),
    ...(d?.exemple ? { exemple: true } : {}),
    // Relecture du graphiste : note sur 10, avis, dessin corrigé ou non
    ...(d?.relu ? { relu: true, note: Math.max(0, Math.min(10, N(d.note))), avis: S(d.avis, 400), ...(d.corrige ? { corrige: true } : {}) } : {}),
    ...(d?.traces ? { traces: d.traces } : {}),
  };
}

// Contrôles simples avant de livrer : ce que l'agence doit regarder
export function controlesDirection(c) {
  const avis = [];
  if (contrast(principale(c), '#ffffff') < 4.5) avis.push('La couleur principale est trop claire pour du texte sur fond blanc.');
  if (contrast(secondaire(c), principale(c)) < 2.2 && contrast(secondaire(c), '#ffffff') < 2.2) avis.push('La couleur secondaire se détache mal.');
  if ((c.nomFort || '').length > 18) avis.push('Le nom est long : vérifiez qu’il reste lisible en petit.');
  if (!c.traces?.fort?.d) avis.push('Le nom n’a pas pu être dessiné : relancez la proposition.');
  return avis;
}

export const nomFichier = (s) =>
  String(s || '')
    .normalize('NFD')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .toLowerCase()
    .slice(0, 40) || 'marque';

export { esc };
