// Les tics des sites « faits par une IA » : ce qui trahit un site généré plutôt que dessiné.
// Règles tirées de Hallmark (Nutlope/hallmark, MIT) et d'Impeccable (pbakaus/impeccable,
// Apache-2.0), adaptées aux sites vitrines de Clic & Crayon. Utilisé par le contrôle des 48 versions
// (scripts/audit-look-ia.mjs) et par la relecture des textes écrits par l'IA (FORMULES_IA).

// ---------- Textes : formules toutes faites ----------
// Expressions qui sonnent « texte d'IA » ou « plaquette générique » dans un site de TPE.
// Chacune est cherchée sans tenir compte des majuscules ni des accents.
export const FORMULES_IA = [
  "n'attendez plus",
  "n'hésitez pas à",
  'découvrez notre',
  'découvrez nos',
  'plongez dans',
  'laissez-vous séduire',
  'laissez-vous tenter',
  'au cœur de',
  "bien plus qu'un",
  "plus qu'un simple",
  'une expérience unique',
  'une expérience inoubliable',
  'une expérience sur mesure',
  'expérience client',
  'votre satisfaction est notre priorité',
  'notre priorité',
  'à votre écoute',
  'votre partenaire',
  'votre allié',
  'sublimer',
  'sublime votre',
  'subliment',
  'élever votre',
  'élevez votre',
  'faire la différence',
  'qui fait la différence',
  'alliant',
  'tradition et modernité',
  'qualité et passion',
  'avec passion',
  'passionnés',
  'savoir-faire unique',
  "savoir-faire d'exception",
  "d'exception",
  'de qualité supérieure',
  'haut de gamme',
  'excellence',
  'incontournable',
  'leader',
  'solutions innovantes',
  'innovant',
  'sans compromis',
  'un univers',
  'votre univers',
  'un voyage',
  'un véritable',
  'une véritable',
  'n°1',
];

const plat = (s) =>
  String(s || '')
    .replace(/œ/gi, 'oe')
    .replace(/æ/gi, 'ae')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[’`]/g, "'")
    .toLowerCase();

// Formules trouvées dans un texte (liste vide si le texte est propre)
export function formulesTypeIA(texte) {
  const t = plat(texte);
  return FORMULES_IA.filter((f) => new RegExp(`(^|[^a-z])${plat(f).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`).test(t));
}

// Consigne ajoutée aux demandes de textes
export const CONSIGNE_ANTI_IA = `Écris comme le patron de l'entreprise parlerait à un client au comptoir, pas comme une plaquette. Phrases courtes, mots concrets (ce qu'on fait, pour qui, comment, où). Pas de formule passe-partout : ${FORMULES_IA.filter((f) => !['leader', 'n°1', 'excellence', 'innovant'].includes(f))
  .slice(0, 34)
  .map((f) => `« ${f} »`)
  .join(', ')}. Pas d'énumération en trois adjectifs (« simple, rapide et efficace »), pas de point médian pour enchaîner des mots (« A · B · C »), pas de flèche collée à un lien (« En savoir plus → »).`;

// ---------- Mesures faites dans la page (exécutées par Chromium) ----------
// Fonction autonome : pas de variable extérieure, elle est envoyée telle quelle au navigateur.
export function mesurerPage({ vue }) {
  const q = (s) => Array.from(document.querySelectorAll(s));
  const cs = (el) => getComputedStyle(el);
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = cs(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const nom = (el) => {
    const c = String(el.className && typeof el.className === 'string' ? el.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.');
    return el.tagName.toLowerCase() + (c ? '.' + c : '');
  };
  const texteDe = (el) => String(el.innerText || '').replace(/\s+/g, ' ').trim();
  const px = (v) => parseFloat(v) || 0;
  const rgb = (c) => {
    const m = String(c).match(/rgba?\(([^)]+)\)/);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const teinte = ({ r, g, b }) => {
    const R = r / 255, G = g / 255, B = b / 255;
    const max = Math.max(R, G, B), min = Math.min(R, G, B), d = max - min;
    const l = (max + min) / 2;
    const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
    let h = 0;
    if (d) h = max === R ? 60 * (((G - B) / d) % 6) : max === G ? 60 * ((B - R) / d + 2) : 60 * ((R - G) / d + 4);
    return { h: (h + 360) % 360, s, l };
  };
  const lum = ({ r, g, b }) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const contraste = (a, b) => {
    const x = lum(a), y = lum(b);
    return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
  };
  // Fond réel derrière un élément (null s'il y a une image ou un dégradé : on ne juge pas)
  const fondDe = (el) => {
    for (let e = el; e; e = e.parentElement) {
      const s = cs(e);
      if (s.backgroundImage && s.backgroundImage !== 'none') return null;
      const c = rgb(s.backgroundColor);
      if (c && c.a > 0.85) return c;
      if (c && c.a > 0.05) return null;
      // Une image ou une illustration posée sous le texte (héros photo, capsule) : on ne juge pas
      if (e !== el) {
        const r = el.getBoundingClientRect();
        for (const v of Array.from(e.children)) {
          if (v.contains(el) || !v.matches('.visual, .hero-bg, [class*="-img"], svg, picture')) continue;
          const b = v.getBoundingClientRect();
          if (b.height > 80 && b.left < r.right && b.right > r.left && b.top < r.bottom && b.bottom > r.top) return null;
        }
      }
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  const out = { vue, largeur: innerWidth, hauteur: innerHeight };

  // Défilement horizontal
  out.debordement = Math.max(document.documentElement.scrollWidth, document.body.scrollWidth) - innerWidth;

  // Dégradés et texte en dégradé
  out.degrades = [];
  out.texteDegrade = [];
  for (const el of q('body *')) {
    const s = cs(el);
    if (s.backgroundImage.includes('gradient') && visible(el)) {
      const stops = (s.backgroundImage.match(/rgba?\([^)]+\)/g) || []).map(rgb).filter((c) => c && c.a > 0.15).map(teinte).filter((t) => t.s > 0.25 && t.l > 0.12 && t.l < 0.9);
      const r = el.getBoundingClientRect();
      const voile = /radial-gradient/.test(s.backgroundImage) && /transparent|rgba\([^)]*,\s*0\)/.test(s.backgroundImage) && r.width * r.height > 200000;
      out.degrades.push({ el: nom(el), teintes: stops.map((t) => Math.round(t.h)), aire: Math.round(r.width * r.height), voile });
    }
    if ((s.webkitBackgroundClip === 'text' || s.backgroundClip === 'text') && texteDe(el)) out.texteDegrade.push(nom(el));
  }

  // Petits textes en capitales espacées (étiquettes, surtitres, menus)
  out.capitales = [];
  for (const el of q('body *')) {
    if (!visible(el) || el.children.length > 2) continue;
    const t = texteDe(el);
    if (!t || t.length < 3 || !/[a-zà-ÿ]/i.test(t)) continue;
    const s = cs(el);
    const taille = px(s.fontSize);
    if (taille > 15.5) continue;
    const espace = s.letterSpacing === 'normal' ? 0 : px(s.letterSpacing) / taille;
    const caps = s.textTransform === 'uppercase' || s.fontVariantCaps.includes('small-caps') || (t === t.toUpperCase() && t.length > 4 && /[A-Z]{4}/.test(t));
    if (caps || espace > 0.05) {
      if (el.closest('.logo') || el.matches('button, .btn')) continue;
      out.capitales.push({ el: nom(el), texte: t.slice(0, 30), taille: Math.round(taille), espace: Math.round(espace * 100) / 100, caps });
    }
  }

  // Surtitres : un petit texte inerte juste avant un titre, qui l'annonce
  out.surtitres = [];
  for (const h of q('h1, h2')) {
    if (!visible(h)) continue;
    let p = h.previousElementSibling;
    if (!p && h.parentElement) p = h.parentElement.previousElementSibling;
    if (!p || !visible(p) || p.matches('a, button, img, svg, .visual, .btn, figure, nav')) continue;
    const t = texteDe(p);
    if (!t || t.split(' ').length > 6 || t.length > 40) continue;
    const ratio = px(cs(p).fontSize) / px(cs(h).fontSize);
    if (ratio < 0.6) out.surtitres.push({ el: nom(p), texte: t.slice(0, 30), titre: h.tagName.toLowerCase() });
  }

  // Émojis, points médians, flèches collées
  const corps = String(document.body.innerText || '');
  out.emojis = [...new Set(corps.match(/\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F/gu) || [])];
  out.pointsMedians = [];
  for (const el of q('body *')) {
    if (el.children.length || !visible(el)) continue;
    const t = texteDe(el);
    if ((t.match(/ · /g) || []).length >= 1) out.pointsMedians.push({ el: nom(el.parentElement || el), texte: t.slice(0, 50) });
  }
  out.fleches = q('a, button').filter(visible).map(texteDe).filter((t) => /\S\s?[→⟶➔➜›»↗]$|^[←‹«]\s?\S/.test(t)).slice(0, 6);
  // Les décorations dessinées en CSS (::after) avec une flèche
  out.flechesCss = 0;
  for (const el of q('a.btn, a[class*="lien"], a[class*="link"], .btn')) {
    for (const pseudo of ['::after', '::before']) {
      const c = getComputedStyle(el, pseudo).content;
      if (/[→⟶➔➜›»↗]/.test(c)) out.flechesCss++;
    }
  }

  // Polices
  const premiere = (f) => String(f || '').split(',')[0].replace(/["']/g, '').trim();
  const h1 = q('h1').find(visible);
  out.policeTitres = h1 ? premiere(cs(h1).fontFamily) : '';
  const para = q('p').filter((p) => visible(p) && texteDe(p).length > 60);
  out.policeTexte = para[0] ? premiere(cs(para[0]).fontFamily) : '';
  out.policesTitres = [...new Set(q('h1, h2, h3').filter(visible).map((h) => premiere(cs(h).fontFamily)))];
  out.familles = [...new Set(q('body *').filter((e) => visible(e) && texteDe(e)).map((e) => premiere(cs(e).fontFamily)))];

  // Taille et longueur des lignes du texte courant
  out.textePetit = para.filter((p) => texteDe(p).length > 120 && px(cs(p).fontSize) < 15.5 && !p.closest('footer, .site-footer')).map((p) => ({ el: nom(p), taille: px(cs(p).fontSize) })).slice(0, 6);
  out.lignesLongues = [];
  out.interligneSerre = [];
  for (const p of para) {
    const s = cs(p);
    const lh = s.lineHeight === 'normal' ? px(s.fontSize) * 1.2 : px(s.lineHeight);
    const lignes = Math.round(p.getBoundingClientRect().height / lh);
    if (lignes >= 3 && px(s.fontSize) < 22) {
      const parLigne = texteDe(p).length / lignes;
      if (parLigne > 88) out.lignesLongues.push({ el: nom(p), caracteres: Math.round(parLigne) });
      if (lh / px(s.fontSize) < 1.35) out.interligneSerre.push({ el: nom(p), interligne: Math.round((lh / px(s.fontSize)) * 100) / 100 });
    }
  }

  // Haut de page : titre, phrase et bouton visibles sans défiler
  const hero = document.querySelector('.hero');
  if (hero && h1) {
    const btn = hero.querySelector('.btn');
    const lead = hero.querySelector('.lead');
    out.hero = {
      titreBas: Math.round(h1.getBoundingClientRect().bottom + scrollY),
      boutonBas: btn ? Math.round(btn.getBoundingClientRect().bottom + scrollY) : null,
      phraseBas: lead ? Math.round(lead.getBoundingClientRect().bottom + scrollY) : null,
      hauteur: Math.round(hero.getBoundingClientRect().height),
      centre: ['center'].includes(cs(h1).textAlign) && (!lead || cs(lead).textAlign === 'center'),
    };
  }

  // Les trois cartes identiques (icône au-dessus d'un titre, trois colonnes égales)
  out.cartes3 = [];
  for (const box of q('body *')) {
    const enfants = Array.from(box.children).filter(visible);
    if (enfants.length !== 3 && enfants.length !== 6) continue;
    const r = enfants.map((e) => e.getBoundingClientRect());
    if (r[0].width < 160) continue;
    const memeLargeur = r.every((x) => Math.abs(x.width - r[0].width) < 3);
    const memeLigne = Math.abs(r[0].top - r[1].top) < 3 && Math.abs(r[1].top - r[2].top) < 3;
    if (!memeLargeur || !memeLigne) continue;
    const iconeEnHaut = enfants.every((e) => {
      const ic = e.querySelector('svg, .f-icon, .icon, img');
      const t = e.querySelector('h3, h4, strong');
      return ic && t && ic.getBoundingClientRect().bottom <= t.getBoundingClientRect().top + 4 && ic.getBoundingClientRect().width < 90;
    });
    if (iconeEnHaut) out.cartes3.push({ el: nom(box), section: nom(box.closest('section') || box) });
  }

  // Écarts entre les sections
  const sections = q('main > section, body > section, main > div > section').filter(visible);
  out.ecarts = sections.map((s) => Math.round(px(cs(s).paddingTop) + px(cs(s).paddingBottom)));

  // Contrastes
  out.contrastes = [];
  for (const el of q('p, li, h1, h2, h3, h4, a, .btn, label, span, small')) {
    if (!visible(el) || !texteDe(el) || el.children.length > 3) continue;
    const s = cs(el);
    const c = rgb(s.color);
    const f = fondDe(el);
    if (!c || !f || c.a < 0.5) continue;
    const ratio = contraste(c, f);
    const grand = px(s.fontSize) >= 24 || (px(s.fontSize) >= 18.6 && Number(s.fontWeight) >= 700);
    if (ratio < (grand ? 3 : 4.5)) out.contrastes.push({ el: nom(el), texte: texteDe(el).slice(0, 24), ratio: Math.round(ratio * 100) / 100 });
  }

  // Mots dans le premier écran
  let mots = 0;
  const vus = new Set();
  for (const el of q('h1, h2, h3, p, li, a, .btn, span')) {
    if (!visible(el) || el.children.length) continue;
    const r = el.getBoundingClientRect();
    if (r.top > innerHeight || r.bottom < 0 || vus.has(el)) continue;
    vus.add(el);
    mots += texteDe(el).split(' ').filter(Boolean).length;
  }
  out.motsPremierEcran = mots;

  // Titres de section
  const h2 = q('main h2, body > section h2').filter(visible).map((h) => px(cs(h).fontSize)).sort((a, b) => a - b);
  out.h2Median = h2.length ? h2[Math.floor(h2.length / 2)] : 0;

  // Un mot du titre mis en avant (italique, couleur, surlignage)
  out.motEnAvant = [];
  for (const h of q('h1, h2').filter(visible)) {
    const hs = cs(h);
    for (const e of h.querySelectorAll('em, i, span, strong, mark, b')) {
      const s = cs(e);
      if (s.fontStyle !== hs.fontStyle || s.color !== hs.color || s.fontWeight !== hs.fontWeight || (s.backgroundColor !== 'rgba(0, 0, 0, 0)' && s.backgroundColor !== hs.backgroundColor)) out.motEnAvant.push({ titre: texteDe(h).slice(0, 30), mot: texteDe(e).slice(0, 20) });
    }
  }

  // Boutons dont le texte passe à la ligne
  out.boutonsCoupes = q('.btn, .nav-links a, header nav a:not(.logo):not(.som-tuile)')
    .filter(visible)
    .filter((b) => {
      // Nombre de lignes réellement occupées par le texte du bouton
      const fs = px(cs(b).fontSize);
      const hauts = [];
      const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        if (!n.textContent.trim() || px(cs(n.parentElement).fontSize) < fs * 0.9) continue;
        const r = document.createRange();
        r.selectNodeContents(n);
        for (const x of Array.from(r.getClientRects())) if (x.width > 2) hauts.push(x.top);
      }
      hauts.sort((x, y) => x - y);
      return hauts.some((h, i) => i && h - hauts[i - 1] > fs * 0.8);
    })
    .map((b) => texteDe(b).slice(0, 30));

  // Effets de survol et transitions, lus dans les feuilles de style
  out.survolMouvement = [];
  out.transitionAll = 0;
  for (const sheet of Array.from(document.styleSheets)) {
    let regles;
    try {
      regles = sheet.cssRules;
    } catch {
      continue;
    }
    for (const r of Array.from(regles || [])) {
      if (!r.style) continue;
      if (/:hover/.test(r.selectorText || '') && !/^\s*(\.[a-z-]+ )*\.btn[^ ,]*:hover\s*$/.test(r.selectorText) && /translate|scale|rotate/.test(r.style.transform || '')) out.survolMouvement.push(r.selectorText.slice(0, 60));
      if (/(^|,)\s*all(\s|$)/.test(r.style.transitionProperty || '') && r.style.transitionDuration && r.style.transitionDuration !== '0s') out.transitionAll++;
    }
  }

  // Ombres colorées et halos
  out.halos = [];
  for (const el of q('body *')) {
    const s = cs(el);
    if (s.boxShadow === 'none' || !visible(el)) continue;
    const c = (s.boxShadow.match(/rgba?\([^)]+\)/g) || []).map(rgb).filter(Boolean);
    const blur = (s.boxShadow.match(/(\d+(?:\.\d+)?)px/g) || []).map(px);
    if (c.some((x) => teinte(x).s > 0.4 && teinte(x).l > 0.3 && x.a > 0.25) && Math.max(0, ...blur) >= 24) out.halos.push(nom(el));
  }

  out.texte = vue === 'bureau' ? corps.slice(0, 20000) : '';
  return out;
}

// ---------- Les défauts recherchés ----------
// gravite : « bloquant » (à corriger) ou « reflexe » (à corriger sauf raison de style assumée)
const pourpreBleu = (t) => {
  const violet = t.some((h) => h >= 240 && h <= 300);
  const bleu = t.some((h) => h >= 175 && h < 240);
  const rose = t.some((h) => h > 300 && h <= 345);
  return violet && (bleu || rose);
};
const POLICES_BANALES = ['Inter', 'Roboto', 'Open Sans', 'Poppins', 'Lato', 'Montserrat', 'Arial', 'Helvetica', 'system-ui', '-apple-system', 'Segoe UI'];

export const DEFAUTS = [
  {
    id: 'degrade-violet',
    gravite: 'bloquant',
    titre: 'Dégradé violet-bleu ou violet-rose (la signature des sites IA)',
    trouver: (m) => m.bureau.degrades.filter((d) => pourpreBleu(d.teintes)).map((d) => `${d.el} (teintes ${d.teintes.join('/')})`).slice(0, 3),
  },
  {
    id: 'voile',
    gravite: 'reflexe',
    titre: 'Voile de couleur flou derrière le texte (« aurore »)',
    trouver: (m) => m.bureau.degrades.filter((d) => d.voile && d.teintes.length >= 2 && new Set(d.teintes.map((h) => Math.round(h / 40))).size > 1).map((d) => `${d.el} (teintes ${d.teintes.join('/')})`).slice(0, 2),
  },
  { id: 'texte-degrade', gravite: 'bloquant', titre: 'Texte rempli d’un dégradé', trouver: (m) => m.bureau.texteDegrade.slice(0, 3) },
  { id: 'emoji', gravite: 'bloquant', titre: 'Émoji utilisé comme icône', trouver: (m) => (m.bureau.emojis.length ? [m.bureau.emojis.join(' ')] : []) },
  {
    id: 'cartes-3',
    gravite: 'reflexe',
    titre: 'Trois cartes identiques, icône au-dessus du titre',
    trouver: (m) => [...new Set(m.bureau.cartes3.map((c) => c.section))].slice(0, 3),
  },
  {
    id: 'capitales-espacees',
    gravite: 'reflexe',
    titre: 'Petites étiquettes en capitales espacées',
    trouver: (m) => {
      const c = m.bureau.capitales.filter((x) => !/^nav|a\.?$/.test(x.el));
      return c.length >= 3 ? [`${c.length} étiquettes, ex. ${c.slice(0, 3).map((x) => `${x.el} « ${x.texte} »`).join(', ')}`] : [];
    },
  },
  {
    id: 'surtitre',
    gravite: 'reflexe',
    titre: 'Surtitre au-dessus des titres (« NOS SERVICES » puis le titre)',
    trouver: (m) => (m.bureau.surtitres.length >= 2 ? [`${m.bureau.surtitres.length} surtitres, ex. ${m.bureau.surtitres.slice(0, 2).map((s) => `${s.el} « ${s.texte} »`).join(', ')}`] : []),
  },
  {
    id: 'point-median',
    gravite: 'reflexe',
    titre: 'Mots enchaînés avec des points médians (A · B · C)',
    trouver: (m) => m.bureau.pointsMedians.slice(0, 2).map((p) => `${p.el} « ${p.texte} »`),
  },
  { id: 'fleche', gravite: 'reflexe', titre: 'Flèche collée au texte d’un lien ou d’un bouton', trouver: (m) => [...m.bureau.fleches.slice(0, 3), ...(m.bureau.flechesCss ? [`${m.bureau.flechesCss} flèche(s) ajoutée(s) en CSS`] : [])] },
  { id: 'police-banale', gravite: 'reflexe', titre: 'Police banale pour les titres (Inter, Roboto, Poppins…)', trouver: (m) => (POLICES_BANALES.includes(m.bureau.policeTitres) ? [m.bureau.policeTitres] : []) },
  { id: 'trop-de-polices', gravite: 'reflexe', titre: 'Plus de trois familles de polices', trouver: (m) => (m.bureau.familles.length > 3 ? [m.bureau.familles.join(', ')] : []) },
  { id: 'texte-petit', gravite: 'reflexe', titre: 'Texte courant de moins de 16 px', trouver: (m) => m.bureau.textePetit.slice(0, 2).map((t) => `${t.el} ${t.taille}px`) },
  { id: 'lignes-longues', gravite: 'reflexe', titre: 'Lignes de texte trop longues (plus de ~85 caractères)', trouver: (m) => m.bureau.lignesLongues.slice(0, 2).map((l) => `${l.el} ${l.caracteres} car.`) },
  { id: 'interligne', gravite: 'reflexe', titre: 'Paragraphes trop serrés (interligne sous 1,35)', trouver: (m) => m.bureau.interligneSerre.slice(0, 2).map((l) => `${l.el} ${l.interligne}`) },
  {
    id: 'hero-coupe',
    gravite: 'bloquant',
    titre: 'Haut de page : titre, phrase ou bouton invisibles sans défiler (écran 1280 × 800)',
    trouver: (m) => {
      const h = m.portable.hero;
      if (!h) return [];
      const bas = Math.max(h.titreBas, h.phraseBas || 0, h.boutonBas || 0);
      return bas > 800 ? [`bas du bouton à ${h.boutonBas}px, de la phrase à ${h.phraseBas}px`] : [];
    },
  },
  {
    id: 'hero-centre',
    gravite: 'reflexe',
    titre: 'Haut de page tout centré sur un seul axe',
    trouver: (m) => (m.bureau.hero?.centre ? ['titre et phrase centrés'] : []),
  },
  {
    id: 'ecarts-identiques',
    gravite: 'reflexe',
    titre: 'Toutes les sections séparées par le même écart',
    trouver: (m) => {
      const e = m.bureau.ecarts.slice(1, -1);
      return e.length >= 4 && new Set(e).size === 1 ? [`${e.length} sections à ${e[0]}px`] : [];
    },
  },
  { id: 'contraste', gravite: 'bloquant', titre: 'Texte peu lisible (contraste insuffisant)', trouver: (m) => m.bureau.contrastes.slice(0, 3).map((c) => `${c.el} « ${c.texte} » ${c.ratio}:1`) },
  { id: 'debordement', gravite: 'bloquant', titre: 'La page déborde sur le côté (téléphone)', trouver: (m) => (m.mobile.debordement > 1 ? [`${m.mobile.debordement}px de trop`] : []) },
  { id: 'mot-en-avant', gravite: 'reflexe', titre: 'Un mot du titre mis en avant (italique, couleur…)', trouver: (m) => m.bureau.motEnAvant.slice(0, 2).map((x) => `« ${x.mot} » dans « ${x.titre} »`) },
  { id: 'bouton-coupe', gravite: 'bloquant', titre: 'Texte de bouton ou de menu coupé sur deux lignes', trouver: (m) => [...new Set([...m.bureau.boutonsCoupes, ...m.mobile.boutonsCoupes])].slice(0, 3) },
  {
    id: 'survol-mouvement',
    gravite: 'reflexe',
    titre: 'Cartes qui bougent toutes au survol',
    trouver: (m) => (m.bureau.survolMouvement.length >= 3 ? [`${m.bureau.survolMouvement.length} règles, ex. ${m.bureau.survolMouvement.slice(0, 2).join(' ; ')}`] : []),
  },
  { id: 'transition-all', gravite: 'reflexe', titre: '« transition: all » (animations lourdes)', trouver: (m) => (m.bureau.transitionAll ? [`${m.bureau.transitionAll} règle(s)`] : []) },
  { id: 'halo', gravite: 'reflexe', titre: 'Halo ou ombre colorée diffuse', trouver: (m) => [...new Set(m.bureau.halos)].slice(0, 3) },
  { id: 'titres-petits', accueil: true, gravite: 'reflexe', titre: 'Titres de section trop petits (moins de 32 px sur ordinateur)', trouver: (m) => (m.bureau.h2Median && m.bureau.h2Median < 32 ? [`${m.bureau.h2Median}px`] : []) },
  { id: 'trop-de-mots', gravite: 'reflexe', titre: 'Trop de texte dans le premier écran (plus de 110 mots)', trouver: (m) => (m.bureau.motsPremierEcran > 110 ? [`${m.bureau.motsPremierEcran} mots`] : []) },
];
