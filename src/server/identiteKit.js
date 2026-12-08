// Agent d'identité, partie « fabrication » : à partir de la direction choisie, produit les 12
// dossiers à livrer au client (logos en 7 teintes et 3 formats, motif, palette, charte de
// 20 pages, mises en situation, carte de visite, fichiers d'origine, projet de contrat, modèles
// de devis et de facture) et les range dans une archive .zip.
// Les PDF et les images sortent du navigateur sans écran déjà utilisé par l'agent d'inspiration.
// Aucune page extérieure n'est ouverte : tout accès au réseau est coupé pendant la fabrication.
import JSZip from 'jszip';
import { ouvrirNavigateur } from './navigateur.js';
import { POLICES_WOFF } from './fonts/identite.js';
import { ETAPES_IDENTITE, VARIANTES, logoSvg, motifSvg, teintes, fondPour, nuancierAse, couleursTxt, policesTxt, principale, nomFichier, POLICE_ACCENT } from '../engine/identite.js';
import { charteHtml, carteHtml, enteteHtml, mockupsHtml, paletteHtml, contratHtml, infosMarque } from '../engine/identiteDocs.js';

const NOMS_VARIANTE = { principal: 'logo_principal', monogramme: 'monogramme', horizontal: 'declinaison_horizontale', vertical: 'declinaison_verticale' };
const DOSSIER_VARIANTE = { principal: 0, monogramme: 1, horizontal: 2, vertical: 3 };

// Les polices de la direction, embarquées dans chaque page (rien à télécharger)
export function policesCss(c) {
  const familles = [...new Set([c.polices.titre, c.polices.texte, POLICE_ACCENT])];
  let css = '';
  for (const f of familles) for (const g of [400, 700]) if (POLICES_WOFF[`${f} ${g}`]) css += `@font-face{font-family:'${f}';font-weight:${g};font-style:normal;src:url(data:font/woff;base64,${POLICES_WOFF[`${f} ${g}`]}) format('woff')}`;
  return css;
}

const lisezMoi = (m, c) => `IDENTITÉ DE MARQUE : ${m.nom.toUpperCase()}

Ce dossier contient tout ce qu'il faut pour utiliser votre marque partout.

${ETAPES_IDENTITE.map((x) => `${x.dossier}\r\n   ${x.quoi}.`).join('\r\n')}

QUEL FICHIER UTILISER ?
- PNG : pour le site, les réseaux sociaux, Word, les mails. Le fond est transparent.
- SVG : dessin qui s'agrandit sans perdre en qualité. Pour un graphiste ou un imprimeur.
- PDF : pour l'imprimeur.

LES 7 TEINTES
${teintes(c).map((t) => `- ${t.nom} (${t.hex})`).join('\r\n')}
Sur un fond clair, prenez une teinte foncée. Sur un fond foncé ou une photo, prenez le blanc.
`.replace(/\r?\n/g, '\r\n');

const sources = (m) => `FICHIERS D'ORIGINE

Les fichiers .svg de ce dossier sont les dessins d'origine du logo. Ils s'ouvrent et se modifient
dans Illustrator, Affinity Designer, Inkscape (gratuit), Figma et Canva.
Le nom de la marque y est déjà transformé en dessin : aucune police à installer pour les ouvrir.

- direction.json : la fiche technique de la marque ${m.nom} (couleurs, polices, dessin du symbole).
- charte_graphique.html : la charte, dans sa version modifiable (s'ouvre dans un navigateur).
`.replace(/\r?\n/g, '\r\n');

// Fabrique tout. Renvoie { zip: Buffer, fichiers, apercus: { nom: { buffer, type } } }
export async function fabriquerKit(rec, c, { studio = 'Studio Site', responsable = '' } = {}) {
  const m = infosMarque(rec);
  const base = nomFichier(m.nom);
  const css = policesCss(c);
  const T = teintes(c);
  const zip = new JSZip();
  const racine = zip.folder(`Identite ${m.nom.replace(/[\\/:*?"<>|]/g, ' ').trim()}`);
  const D = ETAPES_IDENTITE.map((x) => racine.folder(x.dossier));
  const apercus = {};
  let fichiers = 0;
  let pagesCharte = 0;
  const poser = (dossier, nom, contenu) => {
    dossier.file(nom, contenu);
    fichiers++;
  };

  const browser = await ouvrirNavigateur();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1700, height: 1100 }, deviceScaleFactor: 1, javaScriptEnabled: false });
    // Aucune sortie vers Internet : seules les données déjà dans la page sont lues
    await ctx.route('**/*', (r) => (r.request().url().startsWith('data:') ? r.continue() : r.abort()));
    const page = await ctx.newPage();
    const pdf = async (html, opts = {}) => {
      await page.setContent(html, { waitUntil: 'load' });
      await page.evaluate(() => document.fonts.ready).catch(() => {});
      return page.pdf({ printBackground: true, preferCSSPageSize: true, ...opts });
    };

    // 01 à 04 : les logos, en SVG, PNG (fond transparent) et PDF
    let planche = '<body style="margin:0;background:transparent">';
    for (const v of VARIANTES) {
      for (const t of T) {
        const svg = logoSvg(c, v, t.hex);
        poser(D[DOSSIER_VARIANTE[v]].folder('SVG'), `${NOMS_VARIANTE[v]}_${nomFichier(t.nom)}.svg`, svg);
        if (t.cle === 'noir') poser(D[9], `${NOMS_VARIANTE[v]}.svg`, svg);
        planche += `<div id="l-${v}-${t.cle}" style="display:inline-block;margin:0 0 30px">${svg.replace('<svg ', `<svg style="${v === 'horizontal' ? 'width:1200px;height:auto' : 'height:1000px;width:auto'}" `)}</div><br>`;
      }
    }
    await page.setContent(planche, { waitUntil: 'load' });
    for (const v of VARIANTES) {
      for (const t of T) {
        const png = await page.locator(`#l-${v}-${t.cle}`).screenshot({ omitBackground: true, type: 'png' });
        poser(D[DOSSIER_VARIANTE[v]].folder('PNG'), `${NOMS_VARIANTE[v]}_${nomFichier(t.nom)}.png`, png);
        if (v === 'principal' && t.cle === 'couleur-1') apercus['logo.png'] = { buffer: png, type: 'image/png' };
      }
    }
    for (const v of VARIANTES) {
      const html = `<!doctype html><html><head><style>@page{size:210mm 210mm;margin:0}*{margin:0}.p{width:210mm;height:210mm;display:flex;align-items:center;justify-content:center;page-break-after:always}.p:last-child{page-break-after:auto}svg{max-width:150mm;max-height:150mm;width:auto;height:auto}</style></head><body>${T.map((t) => `<div class="p" style="background:${fondPour(c, t.hex)}">${logoSvg(c, v, t.hex).replace('<svg ', '<svg style="width:150mm;height:150mm" preserveAspectRatio="xMidYMid meet" ')}</div>`).join('')}</body></html>`;
      poser(D[DOSSIER_VARIANTE[v]].folder('PDF'), `${NOMS_VARIANTE[v]}.pdf`, await pdf(html));
    }

    // 05 : motifs
    let motifs = '<body style="margin:0">';
    const fondsMotif = T.map((t) => (t.cle === 'blanc' ? principale(c) : '#FFFFFF'));
    T.forEach((t, i) => {
      const svg = motifSvg(c, t.hex, fondsMotif[i], { cote: 1200, par: 5 });
      poser(D[4].folder('SVG'), `motif_${nomFichier(t.nom)}.svg`, svg);
      motifs += `<div id="m-${t.cle}" style="width:1200px;height:1200px;margin-bottom:20px">${svg}</div>`;
    });
    await page.setContent(motifs, { waitUntil: 'load' });
    for (const t of T) poser(D[4], `motif_${nomFichier(t.nom)}.png`, await page.locator(`#m-${t.cle}`).screenshot({ type: 'png' }));

    // 06 : palette et polices
    await page.setContent(paletteHtml(c, css), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    poser(D[5], 'palette.png', await page.locator('#palette').screenshot({ type: 'png' }));
    poser(D[5], 'nuancier.ase', Buffer.from(nuancierAse(c)));
    poser(D[5], 'couleurs.txt', '﻿' + couleursTxt(c, m.nom));
    poser(D[5], 'polices.txt', '﻿' + policesTxt(c));

    // 07 : charte graphique
    const charte = charteHtml(c, rec, css, { studio });
    pagesCharte = charte.pages;
    const chartePdf = await pdf(charte.html);
    poser(D[6], 'charte_graphique.pdf', chartePdf);
    apercus['charte.pdf'] = { buffer: chartePdf, type: 'application/pdf' };
    poser(D[9], 'charte_graphique.html', charte.html);

    // 08 : mises en situation
    const mk = mockupsHtml(c, rec, css);
    await page.setContent(mk.html, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready).catch(() => {});
    for (const id of mk.ids) {
      const jpg = await page.locator('#' + id).screenshot({ type: 'jpeg', quality: 88 });
      poser(D[7], `${id.replace('mockup-', '').replaceAll('-', '_')}.jpg`, jpg);
      apercus[`${id}.jpg`] = { buffer: jpg, type: 'image/jpeg' };
    }

    // 09 : carte de visite (PDF pour l'imprimeur, images pour voir)
    const carte = carteHtml(c, rec, css);
    poser(D[8], 'carte_de_visite_impression.pdf', await pdf(carte));
    const ctx3 = await browser.newContext({ viewport: { width: 500, height: 600 }, deviceScaleFactor: 3, javaScriptEnabled: false });
    await ctx3.route('**/*', (r) => (r.request().url().startsWith('data:') ? r.continue() : r.abort()));
    const p3 = await ctx3.newPage();
    await p3.setContent(carte, { waitUntil: 'load' });
    await p3.evaluate(() => document.fonts.ready).catch(() => {});
    const faces = p3.locator('.carte');
    poser(D[8], 'carte_de_visite_recto.png', await faces.nth(0).screenshot({ type: 'png' }));
    poser(D[8], 'carte_de_visite_verso.png', await faces.nth(1).screenshot({ type: 'png' }));
    poser(D[8], 'LISEZ-MOI.txt', '﻿Carte de visite 85 × 55 mm.\r\nLe PDF « impression » contient 3 mm de fond perdu de chaque côté (91 × 61 mm) : c’est le fichier à donner à l’imprimeur.\r\nVérifiez le nom, le téléphone et l’adresse avant d’imprimer.\r\n');

    // 12 : modèles de devis et de facture
    for (const type of ['DEVIS', 'FACTURE']) {
      const html = enteteHtml(c, rec, css, type);
      poser(D[11], `modele_${type.toLowerCase()}.pdf`, await pdf(html));
      await p3.setViewportSize({ width: 794, height: 1123 });
      await p3.setContent(html, { waitUntil: 'load' });
      await p3.evaluate(() => document.fonts.ready).catch(() => {});
      poser(D[11], `en-tete_${type.toLowerCase()}.png`, await p3.locator('.a4').screenshot({ type: 'png' }));
    }
    await ctx3.close();

    // 11 : projet de contrat
    poser(D[10], 'PROJET_contrat_cession_droits.pdf', await pdf(contratHtml(c, rec, css, { studio, responsable })));
    poser(D[10], 'A-LIRE-AVANT-DE-SIGNER.txt', '﻿Ce contrat est un PROJET. Faites-le relire par un juriste avant de le signer.\r\nLe logo a été créé avec l’aide d’une intelligence artificielle : la loi française ne dit pas encore clairement comment il est protégé.\r\nAvant de déposer la marque, faites vérifier à l’INPI que le nom et le logo sont libres.\r\n');
    await ctx.close();
  } finally {
    await browser.close().catch(() => {});
  }

  // 10 : fichiers d'origine
  const { traces, ...fiche } = c;
  poser(D[9], 'direction.json', JSON.stringify(fiche, null, 2));
  poser(D[9], 'LISEZ-MOI.txt', '﻿' + sources(m));
  poser(racine, 'LISEZ-MOI.txt', '﻿' + lisezMoi(m, c));

  const buffer = await zip.generateAsync({ type: 'nodebuffer', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  return { zip: buffer, fichiers, nomZip: `identite-${base.replaceAll('_', '-')}.zip`, apercus, pagesCharte };
}
