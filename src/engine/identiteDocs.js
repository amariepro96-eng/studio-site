// Documents de l'identité de marque, en HTML : charte graphique (20 pages), carte de visite,
// en-têtes de devis et de facture, mises en situation, contrat de cession. Le serveur les
// transforme en PDF et en images avec son navigateur sans écran. Calcul pur, aucun accès réseau.
import { logoSvg, motifSvg, teintes, codesCouleur, principale, secondaire, accent, douce, neutre, papier, fondPour, ROLES_COULEUR, POLICE_ACCENT, esc } from './identite.js';
import { onColor, mix, contrast } from './color.js';
import { SECTORS } from './questions.js';

const e = (v) => esc(String(v ?? ''));
// Un logo dimensionné par sa hauteur (CSS)
const logo = (c, variante, couleur, style) => logoSvg(c, variante, couleur).replace('<svg ', `<svg style="${style}" `);
const motif = (c, couleur, fond, style, opts) => motifSvg(c, couleur, fond, opts).replace('<svg ', `<svg style="${style}" preserveAspectRatio="xMidYMid slice" `);

function base(c, policesCss, css) {
  const p = c.polices;
  return `<!doctype html><html lang="fr"><head><meta charset="utf-8"><style>${policesCss}
*{box-sizing:border-box;margin:0;padding:0}
html{-webkit-print-color-adjust:exact;print-color-adjust:exact}
body{font-family:'${p.texte}',sans-serif;color:#1c1c1c;--p:${principale(c)};--s:${secondaire(c)};--a:${accent(c)};--d:${douce(c)};--n:${neutre(c)};--papier:${papier(c)}}
.t{font-family:'${p.titre}',sans-serif;font-weight:700}
.accent{font-family:'${POLICE_ACCENT}',cursive}
svg{display:block}
${css}</style></head><body>`;
}

export function infosMarque(rec) {
  const b = rec.brief || {};
  const domaine = String(b.domain || '').trim().replace(/^https?:\/\//, '').replace(/\/$/, '');
  return {
    nom: String(b.businessName || rec.name || 'Votre marque').trim(),
    personne: String(b.publisher || '').trim(),
    activite: String((b.sector === 'autre' ? b.sectorOther : SECTORS.find((x) => x.id === b.sector)?.label) || '').trim(),
    tel: String(b.phone || '').trim(),
    email: String(b.email || '').trim(),
    site: domaine ? (domaine.startsWith('www.') ? domaine : 'www.' + domaine) : '',
    adresse: String(b.address || b.siege || '').trim(),
    siret: String(b.siret || '').trim(),
    ville: String(b.city || '').trim(),
  };
}

// ---------- Charte graphique : 20 pages au format paysage ----------
export function charteHtml(c, rec, policesCss, { studio = 'Studio Site' } = {}) {
  const m = infosMarque(rec);
  const P = principale(c);
  const T = teintes(c);
  const sur = (hex) => onColor(hex);
  const css = `
@page{size:297mm 167mm;margin:0}
.p{width:297mm;height:167mm;position:relative;overflow:hidden;page-break-after:always;background:#fff;padding:16mm 20mm}
.p:last-child{page-break-after:auto}
.num{position:absolute;right:12mm;bottom:8mm;font-size:9pt;color:#777}
.pied{position:absolute;left:20mm;bottom:8mm;font-size:7.5pt;letter-spacing:.14em;text-transform:uppercase;color:#999}
h1{font-family:'${c.polices.titre}',sans-serif;font-weight:700;font-size:38pt;line-height:1.1;color:var(--p)}
h2{font-family:'${c.polices.titre}',sans-serif;font-weight:700;font-size:27pt;color:var(--p);margin-bottom:6mm}
.sur{font-size:10pt;letter-spacing:.22em;text-transform:uppercase;color:var(--s);font-weight:700;margin-bottom:3mm}
p{font-size:14.5pt;line-height:1.55;color:#333}
.centre{display:flex;align-items:center;justify-content:center}
.deux{display:grid;grid-template-columns:1fr 1fr;gap:14mm;height:100%;align-items:center}
.carreau{background:var(--papier);border-radius:2mm;display:flex;align-items:center;justify-content:center;height:112mm}
.note{font-size:11.5pt;color:#555;line-height:1.5}
.grille{display:grid;gap:5mm}
.case{border-radius:2mm;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:2mm}
.case small{font-size:9pt;letter-spacing:.08em}
.non{position:relative;overflow:hidden}
.non:after{content:'';position:absolute;inset:0;background:linear-gradient(to top right,transparent calc(50% - .4mm),#c62828 calc(50% - .4mm),#c62828 calc(50% + .4mm),transparent calc(50% + .4mm))}
.bande{height:26mm;border-radius:1.5mm}
.codes{font-size:12.5pt;line-height:1.9;color:#333;font-variant-numeric:tabular-nums}
.codes b{display:inline-block;width:44mm;font-weight:700;color:#111}
`;
  const pages = [];
  const page = (html, style = '') => pages.push({ html, style });

  // 1. Couverture
  page(
    `<div class="centre" style="height:100%;flex-direction:column;gap:9mm">${logo(c, 'principal', sur(P), 'height:74mm;width:auto')}<div style="text-align:center;color:${sur(P)}"><div style="font-size:11pt;letter-spacing:.32em;text-transform:uppercase;opacity:.8">Charte graphique</div>${c.slogan ? `<div class="accent" style="font-size:24pt;margin-top:3mm">${e(c.slogan)}</div>` : ''}</div></div>`,
    `background:${P}`
  );
  // 2. L'idée
  page(
    `<div class="deux"><div><div class="sur">L’idée</div><h1>${e(m.nom)}</h1><p style="margin-top:7mm">${e(c.idee || 'Une image simple, reconnaissable et cohérente sur tous les supports.')}</p><p class="note" style="margin-top:6mm">Cette charte rassemble les règles d’utilisation du logo, des couleurs et des écritures. La suivre, c’est garder la même image partout : site, réseaux, carte de visite, devis, emballages.</p></div><div class="carreau">${logo(c, 'principal', P, 'height:84mm;width:auto')}</div></div>`
  );
  // 3. Logo principal
  page(`<div class="centre" style="height:100%"><div class="carreau" style="width:150mm;height:130mm">${logo(c, 'principal', '#111111', 'height:104mm;width:auto')}</div></div>`);
  // 4. Logo principal : explication
  page(
    `<div class="deux"><div class="carreau">${logo(c, 'principal', P, 'height:80mm;width:auto')}</div><div><div class="sur">Logo principal</div><h2>Le symbole et le nom</h2><p>${e(c.symbole.explication)}</p>${c.cadreExplication ? `<p style="margin-top:4mm">${e(c.cadreExplication)}</p>` : ''}<p class="note" style="margin-top:5mm">C’est la version à utiliser en priorité, dès que la place le permet.</p></div></div>`
  );
  // 5. Monogramme
  page(
    `<div class="deux"><div><div class="sur">Logo icône</div><h2>Le monogramme</h2><p>Le symbole seul, sans le nom. Il sert quand la place manque : photo de profil des réseaux sociaux, icône du site, tampon, étiquette.</p><p class="note" style="margin-top:5mm">À n’utiliser que là où le nom de la marque est déjà écrit à côté.</p></div><div class="carreau">${logo(c, 'monogramme', P, 'height:78mm;width:auto')}</div></div>`
  );
  // 6. Déclinaisons
  page(
    `<div class="sur">Les variations</div><h2>Version large et version haute</h2><div class="grille" style="grid-template-columns:1.5fr 1fr;height:104mm"><div class="case" style="background:var(--papier)">${logo(c, 'horizontal', P, 'height:34mm;width:auto;max-width:130mm')}<small>Version large : en-têtes, bandeaux, signatures de mail</small></div><div class="case" style="background:var(--papier)">${logo(c, 'vertical', P, 'height:66mm;width:auto')}<small>Version haute : formats étroits</small></div></div>`
  );
  // 7. Zone de protection et taille minimale
  page(
    `<div class="deux"><div class="carreau"><div style="padding:10mm;border:.3mm dashed ${accent(c)}">${logo(c, 'principal', P, 'height:66mm;width:auto')}</div></div><div><div class="sur">Règles d’usage</div><h2>Laisser respirer le logo</h2><p>Autour du logo, gardez toujours un espace vide au moins égal à la hauteur de son nom. Aucun texte, aucune image, aucun bord de page ne doit entrer dans cette zone.</p><p style="margin-top:4mm"><b>Taille minimale :</b> 20 mm de haut à l’impression, 80 pixels à l’écran. En dessous, utilisez le monogramme.</p></div></div>`
  );
  // 8. Les 7 teintes
  page(
    `<div class="sur">Les teintes</div><h2>Le logo dans chaque couleur</h2><div class="grille" style="grid-template-columns:repeat(7,1fr);height:96mm">${T.map((t) => {
      const f = fondPour(c, t.hex);
      return `<div class="case" style="background:${f};${f === '#FFFFFF' ? 'border:.2mm solid #e4e4e4' : ''}">${logo(c, 'principal', t.hex, 'height:44mm;width:auto;max-width:30mm')}<small style="color:${onColor(f)}">${e(t.nom)}</small></div>`;
    }).join('')}</div><p class="note" style="margin-top:5mm">Sur un fond clair, prenez une teinte foncée. Sur un fond foncé ou une photo, prenez le blanc.</p>`
  );
  // 9. Les interdits
  const interdits = [
    ['Ne pas étirer', `transform:scaleX(1.5)`, P],
    ['Ne pas pencher', `transform:rotate(-14deg)`, P],
    ['Ne pas changer les couleurs', ``, '#E91E63'],
    ['Ne pas poser sur un fond qui gêne la lecture', ``, mix(secondaire(c), '#ffffff', 0.25)],
  ];
  page(
    `<div class="sur">Règles d’usage</div><h2>Ce qu’il ne faut pas faire</h2><div class="grille" style="grid-template-columns:repeat(4,1fr);height:92mm">${interdits
      .map(([txt, tr, col], i) => `<div><div class="case non" style="height:74mm;background:${i === 3 ? secondaire(c) : 'var(--papier)'}">${logo(c, 'principal', col, `height:46mm;width:auto;${tr}`)}</div><p class="note" style="margin-top:3mm;text-align:center">${txt}</p></div>`)
      .join('')}</div>`
  );
  // 10. Palette
  page(
    `<div class="sur">Palette de couleurs</div><h2>Les 5 couleurs de la marque</h2><div class="grille" style="grid-template-columns:2fr 1.4fr 1fr 1fr 1fr;height:88mm">${c.couleurs
      .map((k, i) => `<div class="case" style="background:${k.hex};align-items:flex-start;justify-content:flex-end;padding:5mm;color:${onColor(k.hex)}"><b style="font-size:13pt">${e(k.nom)}</b><small>${k.hex}</small><small style="opacity:.8">${ROLES_COULEUR[i]}</small></div>`)
      .join('')}</div><p class="note" style="margin-top:5mm">La largeur de chaque bande montre la place à donner à la couleur : la principale domine, l’accent reste rare.</p>`
  );
  // 11 à 15. Une page par couleur
  c.couleurs.forEach((k, i) => {
    const x = codesCouleur(k.hex);
    page(
      `<h1 style="text-align:center;color:#111">${e(k.nom)}</h1><div style="margin-top:9mm;display:grid;grid-template-columns:1fr 1fr;gap:6mm"><div class="bande" style="height:54mm;background:${k.hex};${contrast(k.hex, '#ffffff') < 1.25 ? 'border:.2mm solid #ddd' : ''}"></div><div class="bande centre" style="height:54mm;background:${fondPour(c, k.hex) === '#FFFFFF' ? papier(c) : fondPour(c, k.hex)}">${logo(c, 'horizontal', k.hex, 'height:24mm;width:auto;max-width:110mm')}</div></div><div style="display:grid;grid-template-columns:1fr 1fr;gap:14mm;margin-top:9mm"><p>${e(k.explication || ROLES_COULEUR[i])}</p><div class="codes"><div><b>${ROLES_COULEUR[i]}</b></div><div><b>Écran (web)</b>${x.hex}</div><div><b>Écran (RVB)</b>${x.rvb}</div><div><b>Impression (CMJN)</b>${x.cmjn}</div></div></div>`
    );
  });
  // 16. Polices
  page(
    `<div class="deux"><div class="carreau" style="background:#fff">${logo(c, 'principal', '#111111', 'height:70mm;width:auto')}</div><div style="text-align:center"><div style="font-size:10pt;letter-spacing:.2em;font-weight:700;text-transform:uppercase">Ceci est un sur-titre</div><div class="t" style="font-size:40pt;margin-top:3mm">Je suis le titre</div><div style="font-family:'${c.polices.titre}';font-size:21pt;margin-top:2mm">Ceci est le sous-titre</div><p style="margin-top:6mm;letter-spacing:.06em">Je suis le corps de texte. Il se lit facilement, sur un écran comme sur le papier, en petit comme en grand.</p><div class="accent" style="font-size:34pt;margin-top:5mm;color:var(--p)">Accents</div></div></div>`
  );
  // 17. Polices : explication
  page(
    `<div class="sur">Les écritures</div><h2>${e(c.polices.titre)}${c.polices.texte !== c.polices.titre ? ' et ' + e(c.polices.texte) : ''}</h2><div class="deux" style="height:auto;align-items:start"><div><p>${e(c.policeExplication || 'Des écritures nettes et lisibles, en accord avec le logo.')}</p><p class="note" style="margin-top:5mm"><b>Titres et nom :</b> ${e(c.polices.titre)}, en gras.<br><b>Textes :</b> ${e(c.polices.texte)}.<br><b>Touches manuscrites :</b> ${POLICE_ACCENT}, pour un mot ou une signature, jamais pour un paragraphe.</p><p class="note" style="margin-top:5mm">Ces trois polices sont libres et gratuites (Google Fonts).</p></div><div><div class="t" style="font-size:54pt;line-height:1.05;color:var(--p)">Aa Bb Cc<br>123 €</div><div style="font-size:15pt;margin-top:6mm;letter-spacing:.04em">abcdefghijklmnopqrstuvwxyz<br>éèàçùâêîôû 0123456789</div></div></div>`
  );
  // 18. Motif
  page(
    `<div style="position:absolute;inset:0;width:50%">${motif(c, P, '#ffffff', 'width:100%;height:100%')}</div><div style="position:absolute;left:50%;top:0;bottom:0;right:0">${motif(c, mix(P, '#ffffff', 0.25), P, 'width:100%;height:100%')}</div><div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:#fff;padding:9mm 12mm;border-radius:2mm;text-align:center;width:124mm;box-shadow:0 2mm 8mm rgba(0,0,0,.18)"><div class="sur">Le motif</div><p class="note">Le symbole répété forme un motif. Il habille un fond, un emballage, du papier de soie ou l’arrière d’une carte.</p></div>`,
    'padding:0'
  );
  // 19. Applications
  page(
    `<div class="sur">En situation</div><h2>La marque sur ses supports</h2><div class="grille" style="grid-template-columns:1fr 1fr 1fr;height:96mm"><div class="case" style="background:${P}">${logo(c, 'principal', sur(P), 'height:60mm;width:auto')}</div><div class="case" style="background:var(--papier);gap:5mm"><div style="width:62mm;height:38mm;background:#fff;box-shadow:0 1.5mm 5mm rgba(0,0,0,.16);display:flex;align-items:center;justify-content:center">${logo(c, 'horizontal', P, 'height:13mm;width:auto;max-width:50mm')}</div><div style="width:62mm;height:38mm;background:${P};box-shadow:0 1.5mm 5mm rgba(0,0,0,.16);display:flex;align-items:center;justify-content:center">${logo(c, 'monogramme', sur(P), 'height:22mm;width:auto')}</div></div><div class="case" style="background:${douce(c)}"><div style="width:30mm;height:30mm;border-radius:50%;background:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 1.5mm 5mm rgba(0,0,0,.14)">${logo(c, 'monogramme', P, 'height:19mm;width:auto')}</div><small style="margin-top:3mm">Photo de profil</small></div></div>`
  );
  // 20. Dos
  page(
    `<div class="centre" style="height:100%;flex-direction:column;gap:7mm;color:${sur(P)}">${logo(c, 'monogramme', sur(P), 'height:44mm;width:auto')}<div style="text-align:center;font-size:12pt;line-height:1.8"><b style="font-size:17pt">${e(m.nom)}</b><br>${[m.tel, m.email, m.site].filter(Boolean).map(e).join(' · ')}</div><div style="font-size:7.5pt;letter-spacing:.18em;text-transform:uppercase;opacity:.7">Identité conçue avec ${e(studio)}</div></div>`,
    `background:${P}`
  );

  const corps = pages
    .map((pg, i) => `<section class="p" style="${pg.style}">${pg.html}${i > 0 && i < pages.length - 1 ? `<div class="pied">${e(m.nom)} · Charte graphique</div><div class="num">${i + 1}</div>` : ''}</section>`)
    .join('');
  return { html: base(c, policesCss, css) + corps + '</body></html>', pages: pages.length };
}

// ---------- Carte de visite : 85 × 55 mm, avec 3 mm de fond perdu de chaque côté ----------
const ICONES = {
  tel: '<path d="M6.6 10.8a15 15 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z"/>',
  mail: '<path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm8 9 8-5V6l-8 5-8-5v2z"/>',
  web: '<path d="M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 6h-2.95a15.6 15.6 0 0 0-1.38-3.56A8 8 0 0 1 18.9 8zM12 4c.83 1.2 1.48 2.53 1.91 4h-3.82c.43-1.47 1.08-2.8 1.91-4zM4.26 14a8.2 8.2 0 0 1 0-4h3.38a16.5 16.5 0 0 0 0 4zm.84 2h2.95c.32 1.25.78 2.45 1.38 3.56A8 8 0 0 1 5.1 16zm2.95-8H5.1a8 8 0 0 1 4.33-3.56A15.6 15.6 0 0 0 8.05 8zM12 20a14 14 0 0 1-1.91-4h3.82A14 14 0 0 1 12 20zm2.34-6H9.66a14.7 14.7 0 0 1 0-4h4.68a14.7 14.7 0 0 1 0 4zm.23 5.56c.6-1.11 1.06-2.31 1.38-3.56h2.95a8 8 0 0 1-4.33 3.56zM16.36 14a16.5 16.5 0 0 0 0-4h3.38a8.2 8.2 0 0 1 0 4z"/>',
  lieu: '<path d="M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z"/>',
};
const ico = (k, couleur, t = '3.4mm') => `<svg viewBox="0 0 24 24" style="width:${t};height:${t};flex:none" fill="${couleur}">${ICONES[k]}</svg>`;

function cartes(c, rec) {
  const m = infosMarque(rec);
  const P = principale(c);
  const S = secondaire(c);
  const clair = onColor(P);
  // Sur la couleur principale, la couleur secondaire sert aux titres si elle se lit bien, sinon l'accent, sinon le blanc
  const vif = contrast(S, P) >= 3 ? S : contrast(accent(c), P) >= 3 ? accent(c) : clair;
  const lignes = [
    ['tel', m.tel || '00 00 00 00 00'],
    ['mail', m.email || 'contact@votre-domaine.fr'],
    ['web', m.site || 'www.votre-domaine.fr'],
    ['lieu', m.adresse || 'Votre adresse'],
  ];
  const recto = `<div class="carte" style="background:${P};color:${clair}"><div style="position:absolute;inset:0;opacity:.07">${motif(c, clair, P, 'width:100%;height:100%', { cote: 600, par: 5 })}</div><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;gap:7mm"><div style="background:#fff;padding:3.5mm;border-radius:1.2mm">${logo(c, 'principal', P, 'height:30mm;width:auto')}</div><div style="max-width:36mm">${m.activite ? `<div class="t" style="font-size:9.5pt;letter-spacing:.06em;text-transform:uppercase;color:${vif}">${e(m.activite)}</div>` : ''}${c.slogan ? `<div style="font-size:7.5pt;font-style:italic;margin-top:2mm;line-height:1.4">« ${e(c.slogan)} »</div>` : ''}${!m.activite && !c.slogan ? `<div class="t" style="font-size:10pt;letter-spacing:.06em;color:${vif}">${e(m.nom)}</div>` : ''}</div></div></div>`;
  const verso = `<div class="carte" style="background:#fff"><div style="position:absolute;left:0;top:0;bottom:0;width:36mm;background:${P};color:${clair};display:flex;flex-direction:column;justify-content:center;padding:0 5mm 0 8mm"><div class="t" style="font-size:11pt;line-height:1.2;color:${vif}">${e(m.personne || 'Prénom Nom')}</div><div style="font-size:7.5pt;margin-top:1.5mm;letter-spacing:.04em">${e(m.nom)}</div></div><div style="position:absolute;left:41mm;right:7mm;top:0;bottom:0;display:flex;flex-direction:column;justify-content:center;gap:3.2mm;color:${P};font-size:7.6pt;letter-spacing:.05em">${lignes
    .map(([k, v]) => `<div style="display:flex;gap:3mm;align-items:center">${ico(k, P)}<span>${e(v)}</span></div>`)
    .join('')}</div></div>`;
  return { recto, verso };
}

export function carteHtml(c, rec, policesCss) {
  const { recto, verso } = cartes(c, rec);
  const css = `@page{size:91mm 61mm;margin:0}.carte{width:91mm;height:61mm;position:relative;overflow:hidden;page-break-after:always}.carte:last-child{page-break-after:auto}`;
  return base(c, policesCss, css) + recto + verso + '</body></html>';
}

// ---------- En-tête de devis ou de facture : une page A4 à remplir ----------
export function enteteHtml(c, rec, policesCss, type = 'DEVIS') {
  const m = infosMarque(rec);
  const P = principale(c);
  const css = `@page{size:210mm 297mm;margin:0}
.a4{width:210mm;height:297mm;position:relative;overflow:hidden;padding:16mm 16mm 14mm;font-size:9pt;color:#222}
.haut{display:flex;justify-content:space-between;align-items:flex-start}
.titre{font-family:'${c.polices.titre}';font-weight:700;font-size:26pt;color:var(--p);letter-spacing:.04em;text-align:right}
.bloc{line-height:1.6}
.bloc b{color:var(--p)}
table{width:100%;border-collapse:collapse;margin-top:8mm}
th{background:var(--p);color:${onColor(P)};text-align:left;padding:2.6mm 3mm;font-size:8pt;letter-spacing:.06em;text-transform:uppercase;font-weight:700}
td{padding:3mm;border-bottom:.2mm solid #ddd;height:9mm}
.tot{margin-left:auto;width:74mm;margin-top:6mm}
.tot div{display:flex;justify-content:space-between;padding:1.8mm 3mm}
.tot .fin{background:var(--p);color:${onColor(P)};font-weight:700}
.bas{position:absolute;left:16mm;right:16mm;bottom:10mm;border-top:.4mm solid var(--s);padding-top:3mm;font-size:7.5pt;color:#666;display:flex;justify-content:space-between}`;
  const lignesVides = Array.from({ length: 7 }, () => '<tr><td></td><td></td><td></td><td></td><td></td></tr>').join('');
  return (
    base(c, policesCss, css) +
    `<div class="a4"><div style="position:absolute;top:0;left:0;right:0;height:5mm;background:var(--p)"></div><div style="position:absolute;top:5mm;left:0;width:60mm;height:1.4mm;background:var(--s)"></div>
<div class="haut"><div>${logo(c, 'horizontal', P, 'height:22mm;width:auto;max-width:90mm')}${c.slogan ? `<div style="font-size:7.5pt;font-style:italic;color:#555;margin-top:2mm">« ${e(c.slogan)} »</div>` : ''}</div><div><div class="titre">${type}</div><div style="text-align:right;margin-top:1mm">N° 000000<br>Date : JJ/MM/AAAA</div></div></div>
<div class="haut" style="margin-top:12mm"><div class="bloc"><b>${e(m.nom)}</b><br>${e(m.adresse || 'Adresse')}<br>${e(m.tel || 'Téléphone')}<br>${e(m.email || 'E-mail')}<br>SIRET : ${e(m.siret || '000 000 000 00000')}</div><div class="bloc" style="width:74mm;background:var(--papier);padding:4mm 5mm;border-left:1mm solid var(--s)"><b>Client</b><br>Nom Prénom<br>Adresse<br>Code postal, ville</div></div>
<div style="margin-top:8mm"><b style="color:var(--p)">Objet :</b> titre de la prestation</div>
<table><tr><th style="width:50%">Désignation</th><th>Qté</th><th>Prix unitaire HT</th><th>TVA</th><th>Montant HT</th></tr>${lignesVides}</table>
<div class="tot"><div><span>Total HT</span><span>0,00 €</span></div><div><span>TVA</span><span>0,00 €</span></div><div class="fin"><span>Total TTC</span><span>0,00 €</span></div></div>
<div style="margin-top:9mm;font-size:8pt;color:#555;line-height:1.6">${type === 'DEVIS' ? 'Devis valable 30 jours. Bon pour accord, date et signature :' : 'Règlement à réception. Coordonnées bancaires : IBAN FR00 0000 0000 0000 0000 0000 000'}</div>
<div style="position:absolute;right:-18mm;bottom:22mm;opacity:.06">${logo(c, 'monogramme', P, 'height:90mm;width:auto')}</div>
<div class="bas"><span>${e(m.nom)}${m.siret ? ' · SIRET ' + e(m.siret) : ''}</span><span>${[m.tel, m.email, m.site].filter(Boolean).map(e).join(' · ')}</span></div></div></body></html>`
  );
}

// ---------- Mises en situation : scènes dessinées (1600 × 1067), pas des photos ----------
export function mockupsHtml(c, rec, policesCss) {
  const m = infosMarque(rec);
  const P = principale(c);
  const clair = onColor(P);
  const { recto, verso } = cartes(c, rec);
  const css = `.scene{width:1600px;height:1067px;position:relative;overflow:hidden;margin-bottom:20px}
.carte{width:91mm;height:61mm;position:relative;overflow:hidden;border-radius:1.5mm;box-shadow:0 14px 34px rgba(0,0,0,.28),0 2px 5px rgba(0,0,0,.18)}`;
  const fondDoux = `background:radial-gradient(ellipse at 30% 20%,#fff 0%,${papier(c)} 55%,${mix(neutre(c), '#888888', 0.18)} 100%)`;
  const scenes = [
    // 1. Cartes de visite
    `<div class="scene" id="mockup-carte-de-visite" style="${fondDoux}"><div style="position:absolute;left:240px;top:200px;transform:scale(1.75) rotate(-7deg);transform-origin:top left">${recto}</div><div style="position:absolute;left:800px;top:500px;transform:scale(1.75) rotate(5deg);transform-origin:top left">${verso}</div></div>`,
    // 2. Enseigne sur une façade
    `<div class="scene" id="mockup-enseigne" style="background:linear-gradient(#dfe6ee 0%,#eef1f4 46%,#cfc8bd 46%,#b9b1a4 100%)"><div style="position:absolute;left:150px;right:150px;top:150px;bottom:0;background:${mix(P, '#000000', 0.08)};box-shadow:0 30px 60px rgba(0,0,0,.25)"><div style="height:230px;display:flex;align-items:center;justify-content:center;border-bottom:10px solid ${mix(P, '#000000', 0.3)}">${logo(c, 'horizontal', clair, 'height:120px;width:auto;max-width:900px')}</div><div style="position:absolute;left:70px;top:290px;width:640px;bottom:0;background:linear-gradient(135deg,#f7fafc 0%,#cfdbe4 60%,#e8eff4 100%);border:14px solid ${mix(P, '#000000', 0.3)};border-bottom:0;display:flex;align-items:center;justify-content:center">${logo(c, 'monogramme', mix(P, '#ffffff', 0.15), 'height:230px;width:auto;opacity:.85')}</div><div style="position:absolute;right:70px;top:290px;width:400px;bottom:0;background:linear-gradient(135deg,#eef3f6,#c9d6df);border:14px solid ${mix(P, '#000000', 0.3)};border-bottom:0"><div style="position:absolute;left:26px;top:48%;width:14px;height:90px;border-radius:7px;background:${accent(c)}"></div></div></div></div>`,
    // 3. Sac et étiquette
    `<div class="scene" id="mockup-sac" style="${fondDoux}"><div style="position:absolute;left:330px;top:210px;width:520px;height:700px;background:linear-gradient(100deg,#c9a57a,#d8b98f 45%,#c29b6e);box-shadow:0 30px 50px rgba(0,0,0,.25);display:flex;align-items:center;justify-content:center"><div style="position:absolute;top:-110px;left:150px;width:220px;height:200px;border:12px solid #8a6a45;border-bottom:0;border-radius:110px 110px 0 0"></div>${logo(c, 'principal', mix(P, '#000000', 0.1), 'height:330px;width:auto')}</div><div style="position:absolute;left:950px;top:330px;width:330px;height:480px;background:#fff;border-radius:14px;box-shadow:0 20px 40px rgba(0,0,0,.2);transform:rotate(6deg);overflow:hidden"><div style="height:150px">${motif(c, clair, P, 'width:100%;height:100%', { cote: 400, par: 4 })}</div><div style="position:absolute;left:50%;top:14px;width:26px;height:26px;margin-left:-13px;border-radius:50%;background:${papier(c)};box-shadow:inset 0 2px 4px rgba(0,0,0,.3)"></div><div style="display:flex;align-items:center;justify-content:center;height:330px">${logo(c, 'vertical', P, 'height:230px;width:auto;max-width:270px')}</div></div></div>`,
    // 4. Téléphone : profil sur un réseau social
    `<div class="scene" id="mockup-reseaux" style="background:linear-gradient(135deg,${douce(c)},${papier(c)})"><div style="position:absolute;left:560px;top:70px;width:480px;height:930px;border-radius:58px;background:#111;box-shadow:0 40px 70px rgba(0,0,0,.3);padding:16px"><div style="width:100%;height:100%;border-radius:44px;background:#fff;overflow:hidden;position:relative"><div style="height:200px">${motif(c, mix(P, '#ffffff', 0.3), P, 'width:100%;height:100%', { cote: 448, par: 4 })}</div><div style="position:absolute;left:30px;top:130px;width:140px;height:140px;border-radius:50%;background:#fff;border:6px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,.2);display:flex;align-items:center;justify-content:center">${logo(c, 'monogramme', P, 'height:92px;width:auto')}</div><div style="padding:90px 30px 0"><div class="t" style="font-size:30px;color:#111">${e(m.nom)}</div><div style="font-size:19px;color:#666;margin-top:6px">${e(m.activite || m.ville || 'Page professionnelle')}</div><div style="display:flex;gap:12px;margin-top:22px"><div style="flex:1;background:${P};color:${clair};text-align:center;padding:14px;border-radius:12px;font-weight:700;font-size:19px">Suivre</div><div style="flex:1;background:${papier(c)};color:${P};text-align:center;padding:14px;border-radius:12px;font-weight:700;font-size:19px">Contacter</div></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:26px"><div style="aspect-ratio:1;background:${P};display:flex;align-items:center;justify-content:center">${logo(c, 'monogramme', clair, 'height:74px;width:auto')}</div><div style="aspect-ratio:1">${motif(c, P, douce(c), 'width:100%;height:100%', { cote: 300, par: 3 })}</div><div style="aspect-ratio:1;background:${secondaire(c)}"></div><div style="aspect-ratio:1;background:${papier(c)};display:flex;align-items:center;justify-content:center">${logo(c, 'vertical', P, 'height:90px;width:auto;max-width:110px')}</div><div style="aspect-ratio:1;background:${accent(c)}"></div><div style="aspect-ratio:1">${motif(c, clair, P, 'width:100%;height:100%', { cote: 300, par: 3 })}</div></div></div></div></div></div>`,
  ];
  return { html: base(c, policesCss, css) + scenes.join('') + '</body></html>', ids: ['mockup-carte-de-visite', 'mockup-enseigne', 'mockup-sac', 'mockup-reseaux'] };
}

// ---------- Palette (image) ----------
export function paletteHtml(c, policesCss) {
  const css = `.pal{width:1600px;height:900px;display:grid;grid-template-columns:repeat(5,1fr)}.pal div{display:flex;flex-direction:column;justify-content:flex-end;padding:40px;gap:8px}.pal b{font-family:'${c.polices.titre}';font-size:34px}.pal span{font-size:22px;letter-spacing:.04em}`;
  return (
    base(c, policesCss, css) +
    `<div class="pal" id="palette">${c.couleurs
      .map((k, i) => {
        const x = codesCouleur(k.hex);
        return `<div style="background:${k.hex};color:${onColor(k.hex)}"><b>${e(k.nom)}</b><span>${ROLES_COULEUR[i]}</span><span>${x.hex}</span><span>${x.rvb}</span><span>${x.cmjn}</span></div>`;
      })
      .join('')}</div></body></html>`
  );
}

// ---------- Contrat de cession des droits : un PROJET, à faire relire ----------
export function contratHtml(c, rec, policesCss, { studio = 'Studio Site', responsable = '' } = {}) {
  const m = infosMarque(rec);
  const b = rec.brief || {};
  const css = `@page{size:210mm 297mm;margin:18mm 20mm}
body{font-size:10.5pt;line-height:1.6;color:#1c1c1c}
h1{font-family:'${c.polices.titre}';font-size:17pt;text-align:center;margin:6mm 0 2mm;color:var(--p)}
h2{font-family:'${c.polices.titre}';font-size:11.5pt;margin:6mm 0 1.5mm;color:var(--p)}
p{margin-bottom:2.5mm;text-align:justify}
.avis{border:.5mm solid #c62828;color:#8e1c1c;padding:4mm 5mm;font-size:9.5pt;border-radius:1.5mm;background:#fdf3f3}
.sig{display:grid;grid-template-columns:1fr 1fr;gap:14mm;margin-top:12mm}
.sig div{border-top:.3mm solid #999;padding-top:2mm;height:30mm;font-size:9.5pt}
.trou{background:#fff7d6;padding:0 1mm}`;
  const trou = (v, defaut) => (String(v || '').trim() ? e(v) : `<span class="trou">[${defaut}]</span>`);
  return (
    base(c, policesCss, css) +
    `<div class="avis"><b>Projet de contrat, à faire relire par un juriste avant toute signature.</b> Ce logo a été créé avec l’aide d’une intelligence artificielle, puis choisi et retouché par l’agence. En droit français, la protection par le droit d’auteur d’une création assistée par IA n’est pas certaine. Ce modèle transmet au client tous les droits que l’agence détient et lui garantit un usage libre, sans promettre plus que ce que la loi permet. Les passages surlignés sont à compléter.</div>
<h1>Contrat de cession des droits</h1><p style="text-align:center">Identité visuelle « ${e(m.nom)} »</p>
<h2>Entre</h2>
<p>${e(studio)}, représenté par ${trou(responsable, 'nom du responsable')}, ${trou('', 'forme, adresse et SIRET de l’agence')}, ci-après « l’Agence »,</p>
<p>et ${trou(b.legalName || m.nom, 'nom du client')}, ${trou(b.siege || b.address, 'adresse du client')}, SIRET ${trou(b.siret, 'SIRET du client')}, représenté par ${trou(b.publisher, 'nom du représentant')}, ci-après « le Client ».</p>
<h2>Article 1. Objet</h2>
<p>L’Agence a conçu pour le Client une identité visuelle comprenant : le logo principal, le monogramme, les versions large et haute du logo, le motif, la palette de couleurs, la charte graphique, les modèles de carte de visite, de devis et de facture, ci-après « les Créations ». Les propositions non retenues ne sont pas concernées.</p>
<h2>Article 2. Cession</h2>
<p>L’Agence cède au Client, à titre exclusif, l’ensemble des droits qu’elle détient sur les Créations, dans la mesure où de tels droits existent : droits de reproduction, de représentation, d’adaptation et de modification, sur tous supports connus ou à venir (papier, numérique, enseigne, emballage, textile, audiovisuel), pour toute exploitation commerciale ou non.</p>
<p>Le Client peut modifier les Créations, les faire évoluer et les déposer à titre de marque ou de dessin et modèle, en son nom et à ses frais.</p>
<h2>Article 3. Territoire et durée</h2>
<p>La cession vaut pour le monde entier et pour toute la durée légale de protection des droits, prolongations comprises.</p>
<h2>Article 4. Fichiers</h2>
<p>L’Agence remet au Client les fichiers des Créations dans des formats ouverts (SVG, PDF, PNG). Ces fichiers deviennent la propriété du Client.</p>
<h2>Article 5. Mode de création et garanties</h2>
<p>Le Client est informé que les Créations ont été réalisées avec l’aide d’outils d’intelligence artificielle, sous la direction de l’Agence, qui a fait les choix et les retouches. L’Agence déclare ne pas avoir copié volontairement une œuvre ou une marque existante. Elle ne peut pas garantir qu’aucun signe ressemblant n’existe ailleurs.</p>
<p>Avant tout dépôt de marque ou toute utilisation à grande échelle, il revient au Client de faire vérifier la disponibilité du logo et du nom (recherche d’antériorités auprès de l’INPI).</p>
<p>Les polices utilisées sont sous licence libre SIL Open Font License : leur usage commercial est permis sans redevance.</p>
<h2>Article 6. Prix</h2>
<p>La cession est comprise dans le prix de la prestation, soit ${trou('', 'montant')} euros ${trou('', 'HT ou TTC')}. Elle prend effet au paiement complet de ce prix.</p>
<h2>Article 7. Référence</h2>
<p>Sauf refus écrit du Client, l’Agence peut montrer les Créations parmi ses réalisations.</p>
<h2>Article 8. Droit applicable</h2>
<p>Le présent contrat est soumis au droit français.</p>
<p style="margin-top:6mm">Fait à ${trou('', 'ville')}, le ${trou('', 'date')}, en deux exemplaires.</p>
<div class="sig"><div>Pour l’Agence<br>${trou(responsable, 'nom')}</div><div>Pour le Client<br>${trou(b.publisher, 'nom')}</div></div></body></html>`
  );
}

// ---------- Planche d'aperçu pour l'écran de l'agence (une image) ----------
export function plancheLogosHtml(c, policesCss) {
  const T = teintes(c);
  const css = `.pl{display:grid;grid-template-columns:repeat(7,200px);gap:0;width:1400px}.pl div{height:220px;display:flex;align-items:center;justify-content:center}`;
  return (
    base(c, policesCss, css) +
    `<div class="pl" id="planche">${['principal', 'monogramme', 'horizontal', 'vertical']
      .map((v) => T.map((t) => `<div style="background:${fondPour(c, t.hex)}">${logo(c, v, t.hex, 'max-height:170px;max-width:170px;width:auto;height:auto')}</div>`).join(''))
      .join('')}</div></body></html>`
  );
}
