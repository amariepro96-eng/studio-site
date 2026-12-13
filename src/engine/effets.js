// Effets d'un site visité : apparitions au défilement, parallaxe, fond qui change de couleur,
// bandeaux qui défilent, textes animés, survols, 3D, vidéo en fond, outils d'animation utilisés…
// `observerEffets` s'exécute DANS la page visitée (Chromium) : elle fait défiler la page elle-même
// et ne doit rien utiliser de ce fichier. Le reste (nettoyage, résumé, texte pour l'IA et pour
// l'interface) tourne côté serveur ou dans l'interface.

export const VERSION_EFFETS = 1;

// Catalogue : identifiant, nom affiché, poids dans le niveau (sobre / animé / spectaculaire)
export const EFFETS = [
  { id: 'apparitions', label: 'Blocs qui apparaissent au défilement', poids: 2 },
  { id: 'parallaxe', label: 'Parallaxe (des éléments glissent à des vitesses différentes)', poids: 2 },
  { id: 'defile-cote', label: 'Partie qui défile de côté quand on descend', poids: 3 },
  { id: 'fond-change', label: 'Fond qui change de couleur au défilement', poids: 3 },
  { id: 'collant', label: 'Sections qui restent collées pendant le défilement', poids: 1 },
  { id: 'defilement-doux', label: 'Défilement adouci (glisse en douceur)', poids: 1 },
  { id: 'bandeau', label: 'Bandeau de texte qui défile en continu', poids: 2 },
  { id: 'texte-anime', label: 'Titres animés (lettres ou mots qui arrivent un par un)', poids: 2 },
  { id: 'animations', label: 'Animations en continu (formes, dégradés, icônes)', poids: 2 },
  { id: 'degrade-texte', label: 'Textes en dégradé de couleurs', poids: 1 },
  { id: 'melange', label: 'Calques de couleurs qui se mélangent', poids: 1 },
  { id: 'verre', label: 'Effet verre dépoli (fond flouté derrière un bloc)', poids: 1 },
  { id: '3d', label: 'Scène 3D ou animation dessinée en direct', poids: 4 },
  { id: 'video-fond', label: 'Vidéo en fond', poids: 3 },
  { id: 'lottie', label: 'Illustrations animées', poids: 2 },
  { id: 'curseur', label: 'Curseur personnalisé qui suit la souris', poids: 2 },
  { id: 'survols', label: 'Survols travaillés (cartes et boutons qui bougent)', poids: 1 },
  { id: 'transitions-pages', label: 'Transitions animées entre les pages', poids: 2 },
  { id: 'carrousel', label: 'Carrousel ou diaporama', poids: 1 },
];
export const EFFET_MAP = Object.fromEntries(EFFETS.map((e) => [e.id, e]));

export const BIBLIOTHEQUES = {
  gsap: 'GSAP',
  scrolltrigger: 'GSAP ScrollTrigger',
  lenis: 'Lenis',
  locomotive: 'Locomotive Scroll',
  aos: 'AOS',
  framer: 'Framer Motion',
  three: 'Three.js',
  lottie: 'Lottie',
  swiper: 'Swiper',
  barba: 'Barba',
  swup: 'Swup',
  splitting: 'Découpe de texte (Splitting / SplitType)',
  webflow: 'Animations Webflow',
};

export const NIVEAUX = {
  sobre: { label: 'Sobre', detail: 'peu ou pas d’effets' },
  anime: { label: 'Animé', detail: 'quelques effets bien dosés' },
  spectaculaire: { label: 'Plein la vue', detail: 'beaucoup d’effets marquants' },
};

/* eslint-disable no-restricted-globals */
export async function observerEffets(limite = 9000) {
  const pause = (ms) => new Promise((r) => setTimeout(r, ms));
  const cs = (el) => getComputedStyle(el);
  const vue = { l: window.innerWidth, h: window.innerHeight };
  const q = (s) => {
    try {
      return Array.from(document.querySelectorAll(s));
    } catch {
      return [];
    }
  };
  const html = document.documentElement.outerHTML.slice(0, 800000).toLowerCase();
  const scripts = q('script[src]').map((s) => s.src.toLowerCase()).join(' ');
  const w = window;
  const libs = {
    gsap: !!w.gsap || !!w.TweenMax || /gsap/.test(scripts),
    scrolltrigger: !!w.ScrollTrigger || /scrolltrigger/.test(scripts),
    lenis: !!w.Lenis || !!w.lenis || document.documentElement.classList.contains('lenis') || /lenis/.test(scripts),
    locomotive: !!w.LocomotiveScroll || !!document.querySelector('[data-scroll-container]') || /locomotive/.test(scripts),
    aos: !!w.AOS || !!document.querySelector('[data-aos]'),
    framer: !!document.querySelector('[data-framer-appear-id], [data-framer-component-type]') || /framer-motion|framerusercontent/.test(html),
    three: !!w.THREE || /three(\.module)?(\.min)?\.js/.test(scripts),
    lottie: !!w.lottie || !!w.bodymovin || !!document.querySelector('lottie-player, dotlottie-player, [data-animation-path]') || /lottie/.test(scripts),
    swiper: !!w.Swiper || !!document.querySelector('.swiper, .swiper-container, .slick-slider, .splide, .flickity-enabled, .glide'),
    barba: !!w.barba || !!document.querySelector('[data-barba]'),
    swup: !!w.swup || !!document.querySelector('#swup, [data-swup]'),
    splitting: !!w.Splitting || !!w.SplitType || q('.char, .word, [data-char], .split-char, .split-word').length > 12,
    webflow: !!document.querySelector('[data-w-id]') && (!!w.Webflow || /webflow/.test(scripts)),
  };

  // Styles visibles dans toute la page (bornés pour rester rapide)
  const tous = q('body *').slice(0, 4000);
  let degrade = 0;
  let melange = 0;
  let verre = 0;
  let collant = 0;
  let survolTransition = 0;
  let curseurCache = cs(document.body).cursor === 'none' || cs(document.documentElement).cursor === 'none';
  for (const el of tous) {
    const s = cs(el);
    if (s.backgroundClip === 'text' || s.webkitBackgroundClip === 'text') degrade++;
    if (s.mixBlendMode && s.mixBlendMode !== 'normal') melange++;
    if ((s.backdropFilter && s.backdropFilter !== 'none') || (s.webkitBackdropFilter && s.webkitBackdropFilter !== 'none')) verre++;
    if (s.position === 'sticky' && !el.closest('header, nav')) collant++;
    if (s.cursor === 'none' && el.getBoundingClientRect().width > vue.l * 0.5) curseurCache = true;
    if ((el.tagName === 'A' || el.tagName === 'BUTTON' || /card|carte|btn|button/i.test(el.className?.toString?.() || '')) && s.transitionDuration && s.transitionDuration !== '0s') survolTransition++;
  }
  // Petit élément fixe qui ne gêne pas les clics : souvent un curseur personnalisé
  const curseurPerso = q('[class*="cursor" i], [id*="cursor" i]').some((el) => {
    const s = cs(el);
    const r = el.getBoundingClientRect();
    return (s.position === 'fixed' || s.position === 'absolute') && s.pointerEvents === 'none' && r.width < 140 && r.height < 140;
  });

  // Règles de survol lisibles (feuilles du même site seulement)
  let survols = 0;
  for (const f of Array.from(document.styleSheets).slice(0, 40)) {
    let regles;
    try {
      regles = f.cssRules;
    } catch {
      continue;
    }
    for (const r of Array.from(regles || []).slice(0, 3000)) {
      const t = r.cssText || '';
      if (/:hover/.test(t) && /transform|box-shadow|scale|translate|rotate/.test(t)) survols++;
    }
  }

  // Vidéo en fond, 3D, animations en continu, bandeaux
  const videoFond = q('video').some((v) => {
    const r = v.getBoundingClientRect();
    return (v.autoplay || v.muted || v.loop) && r.width > vue.l * 0.6 && r.height > vue.h * 0.35;
  });
  const canvas3d = q('canvas').some((c) => {
    const r = c.getBoundingClientRect();
    return r.width > vue.l * 0.35 && r.height > vue.h * 0.3;
  });
  let continues = 0;
  let bandeau = false;
  let titresAnimes = 0;
  try {
    for (const a of document.getAnimations().slice(0, 400)) {
      const cible = a.effect?.target;
      const t = a.effect?.getTiming?.() || {};
      if (t.iterations === Infinity) {
        continues++;
        if (cible instanceof Element) {
          const r = cible.getBoundingClientRect();
          const s = cs(cible);
          if (r.width > vue.l * 1.2 && (s.whiteSpace === 'nowrap' || cible.scrollWidth > vue.l * 1.2)) bandeau = true;
        }
      }
      if (cible instanceof Element && cible.closest('h1, h2')) titresAnimes++;
    }
  } catch {}
  if (q('marquee, [class*="marquee" i], [class*="ticker" i]').length) bandeau = true;

  // Défilement réel : apparitions, parallaxe, défilement de côté, fond qui change
  const blocs = q('section *, main *, body > div *')
    .filter((el) => {
      const r = el.getBoundingClientRect();
      return r.top > vue.h * 1.05 && r.top < limite && r.width > 40 && r.height > 20 && el.children.length < 30;
    })
    .slice(0, 600);
  const etatAvant = new Map(blocs.map((el) => {
    const s = cs(el);
    return [el, { o: parseFloat(s.opacity || '1'), t: s.transform, c: s.clipPath, f: s.filter }];
  }));
  // Éléments suivis pour la parallaxe : position attendue = position de départ − défilement.
  // Dans une partie collante, seul le glissement de côté compte (le reste est normal).
  const dansCollant = (el) => {
    for (let n = el; n && n !== document.body; n = n.parentElement) {
      const p = cs(n).position;
      if (p === 'sticky' || p === 'fixed') return true;
    }
    return false;
  };
  const suivis = q('body *')
    .filter((el) => {
      if (el.children.length > 8 || /^(SCRIPT|STYLE|SVG|PATH|SOURCE|BR|SPAN|A|B|I|EM|STRONG)$/i.test(el.tagName)) return false;
      const r = el.getBoundingClientRect();
      return r.width > 60 && r.height > 60 && r.width < vue.l * 1.5 && r.top + window.scrollY < limite;
    })
    .slice(0, 400)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return { el, y: r.top + window.scrollY, x: r.left, colle: dansCollant(el) };
    });
  const fonds = new Set();
  // Fond de la page elle-même (un site qui change de couleur au défilement le change ici)
  const fondDe = () => cs(document.body).backgroundColor + '|' + cs(document.documentElement).backgroundColor;
  fonds.add(fondDe());
  let parallaxe = 0;
  let cote = 0;
  const fin = Math.min(document.documentElement.scrollHeight, limite);
  for (let y = 0; y < fin; y += 600) {
    window.scrollTo(0, y);
    await pause(160);
    fonds.add(fondDe());
    for (const s of suivis) {
      if (s.vu) continue;
      const r = s.el.getBoundingClientRect();
      if (r.bottom < 0 || r.top > vue.h) continue;
      const attendu = s.y - window.scrollY;
      if (!s.colle && Math.abs(r.top - attendu) > 90) {
        parallaxe++;
        s.vu = true;
      }
      if (Math.abs(r.left - s.x) > 120) {
        cote++;
        s.vu = true;
      }
    }
  }
  await pause(500);
  let apparitions = 0;
  for (const el of blocs) {
    const a = etatAvant.get(el);
    const s = cs(el);
    const o = parseFloat(s.opacity || '1');
    if ((a.o < 0.3 && o > 0.8) || (a.c && a.c !== 'none' && a.c !== s.clipPath) || (a.t !== 'none' && a.t !== s.transform && a.o < 0.9) || (a.f && a.f !== 'none' && a.f !== s.filter)) apparitions++;
  }
  window.scrollTo(0, 0);
  await pause(300);

  return {
    libs,
    apparitions,
    parallaxe,
    cote,
    fonds: fonds.size,
    collant,
    degrade,
    melange,
    verre,
    survols,
    survolTransition,
    curseur: curseurCache || curseurPerso,
    videoFond,
    canvas3d,
    continues,
    bandeau,
    titresAnimes,
    viewTransition: q('meta[name="view-transition"]').length > 0,
  };
}
/* eslint-enable no-restricted-globals */

// Relevé brut → liste d'effets bornée, niveau et outils (côté serveur)
export function nettoyerEffets(b) {
  if (!b || typeof b !== 'object') return null;
  const n = (x) => Math.max(0, Math.min(999, Math.round(Number(x) || 0)));
  const L = b.libs || {};
  const oui = new Set();
  if (n(b.apparitions) >= 3 || L.aos || (L.scrolltrigger && n(b.apparitions) >= 1)) oui.add('apparitions');
  if (n(b.parallaxe) >= 2) oui.add('parallaxe');
  if (n(b.cote) >= 2) oui.add('defile-cote');
  if (n(b.fonds) >= 2) oui.add('fond-change');
  if (n(b.collant) >= 1) oui.add('collant');
  if (L.lenis || L.locomotive) oui.add('defilement-doux');
  if (b.bandeau) oui.add('bandeau');
  if (L.splitting || n(b.titresAnimes) >= 2) oui.add('texte-anime');
  if (n(b.continues) >= 3) oui.add('animations');
  if (n(b.degrade) >= 1) oui.add('degrade-texte');
  if (n(b.melange) >= 1) oui.add('melange');
  if (n(b.verre) >= 1) oui.add('verre');
  if (b.canvas3d || L.three) oui.add('3d');
  if (b.videoFond) oui.add('video-fond');
  if (L.lottie) oui.add('lottie');
  if (b.curseur) oui.add('curseur');
  if (n(b.survols) >= 5 || n(b.survolTransition) >= 8) oui.add('survols');
  if (L.barba || L.swup || b.viewTransition) oui.add('transitions-pages');
  if (L.swiper) oui.add('carrousel');
  const liste = EFFETS.filter((e) => oui.has(e.id)).map((e) => e.id);
  const score = liste.reduce((s, id) => s + EFFET_MAP[id].poids, 0);
  const niveau = score >= 8 ? 'spectaculaire' : score >= 3 ? 'anime' : 'sobre';
  const outils = Object.keys(BIBLIOTHEQUES).filter((k) => L[k]);
  return { version: VERSION_EFFETS, liste, score, niveau, outils };
}

// Résumé gardé dans l'index de la bibliothèque (léger)
export function resumeEffets(e) {
  if (!e?.liste) return null;
  return { niveau: NIVEAUX[e.niveau] ? e.niveau : 'sobre', score: Math.max(0, Math.min(60, +e.score || 0)), liste: e.liste.filter((id) => EFFET_MAP[id]).slice(0, 19) };
}

// Phrases pour l'IA et pour la fiche du site
export function lignesEffets(e) {
  if (!e?.liste) return [];
  const niv = NIVEAUX[e.niveau] || NIVEAUX.sobre;
  const lignes = [`Niveau d'effets : ${niv.label.toLowerCase()} (${niv.detail}).`];
  for (const id of e.liste) if (EFFET_MAP[id]) lignes.push(EFFET_MAP[id].label + '.');
  if (e.outils?.length) lignes.push(`Outils d'animation repérés : ${e.outils.map((k) => BIBLIOTHEQUES[k] || k).join(', ')}.`);
  if (!e.liste.length) lignes.push('Aucun effet marquant : site statique.');
  return lignes;
}
