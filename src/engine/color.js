// Outils couleur : contraste, mélange, couleur de texte lisible

export function hexToRgb(hex) {
  let h = String(hex ?? '').trim().replace('#', '');
  if (h.length === 3) h = h.split('').map((c) => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

export function rgbToHex(rgb) {
  return '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

export function isHex(hex) {
  return !!hexToRgb(hex);
}

export function luminance(hex) {
  const rgb = hexToRgb(hex);
  if (!rgb) return 0;
  const a = rgb.map((v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * a[0] + 0.7152 * a[1] + 0.0722 * a[2];
}

export function contrast(a, b) {
  const l1 = luminance(a);
  const l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export function mix(a, b, t) {
  const A = hexToRgb(a);
  const B = hexToRgb(b);
  if (!A || !B) return a;
  return rgbToHex(A.map((v, i) => v + (B[i] - v) * t));
}

// Texte lisible posé sur une couleur de fond
export function onColor(bg) {
  // Blanc s'il est bien lisible (4,5:1) ; sinon la plus lisible des deux
  const blanc = contrast(bg, '#ffffff');
  return blanc >= 4.5 || blanc >= contrast(bg, '#111111') ? '#ffffff' : '#111111';
}

// Ajuste une couleur jusqu'à obtenir un contraste suffisant sur un fond
export function ensureContrast(fg, bg, min = 4.5) {
  if (!isHex(fg) || !isHex(bg)) return fg;
  const target = luminance(bg) > 0.35 ? '#000000' : '#ffffff';
  let c = fg;
  for (let i = 0; i < 12 && contrast(c, bg) < min; i++) c = mix(c, target, 0.14);
  return c;
}

export function alpha(hex, a) {
  const rgb = hexToRgb(hex);
  if (!rgb) return hex;
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${a})`;
}

// ---------- Couleurs de marque du questionnaire ----------
// Le client peut donner plusieurs couleurs : la 1re est la principale, les suivantes sont
// secondaires. Rangées dans brief.colors ; brief.color garde toujours la principale, pour les
// dossiers d'avant (une seule couleur) et pour ce qui ne lit qu'elle.
export const MAX_COULEURS_MARQUE = 3;
const enHex = (c) => {
  // Codes à 6 chiffres seulement, comme le questionnaire (« bad » n'est pas une couleur)
  const rgb = /^#?[0-9a-fA-F]{6}$/.test(String(c ?? '').trim()) ? hexToRgb(c) : null;
  return rgb ? rgbToHex(rgb).toUpperCase() : null;
};
export function couleursMarque(brief) {
  const brut = Array.isArray(brief?.colors) && brief.colors.length ? brief.colors : [brief?.color];
  const out = [];
  for (const c of brut) {
    const h = enHex(c);
    if (h && !out.includes(h)) out.push(h);
  }
  return out.slice(0, MAX_COULEURS_MARQUE);
}
// { principale, secondaires } (principale vide s'il n'y a aucune couleur)
export function marqueDe(brief) {
  const [principale = '', ...secondaires] = couleursMarque(brief);
  return { principale, secondaires };
}
// Range la liste dans le dossier : colors (toutes) et color (la principale)
export function avecCouleurs(brief, liste) {
  const propres = couleursMarque({ colors: liste });
  return { ...brief, colors: propres, color: propres[0] || '' };
}
