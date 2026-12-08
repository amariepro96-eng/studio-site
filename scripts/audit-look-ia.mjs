// Contrôle « look IA » des 48 versions de modèles (12 styles × 4 versions).
// Rend chaque version pour les clients d'exemple, l'ouvre dans un vrai Chromium et relève les
// tics des sites fabriqués par IA (d'après les règles de Hallmark et d'Impeccable, adaptées à
// Clic & Crayon). Lecture seule : rien n'est modifié.
//
//   node scripts/audit-look-ia.mjs                 rapport texte
//   node scripts/audit-look-ia.mjs --json r.json   rapport détaillé en JSON
//   node scripts/audit-look-ia.mjs --style tech    un seul style
//   node scripts/audit-look-ia.mjs --reglages '{"titre":1.15,"texte":19,"espace":0.8}'
//                                                  mêmes réglages (reglages.js) imposés à tous les modèles
//   CHROMIUM_PATH=/chemin/vers/chrome              navigateur à utiliser (sinon celui de Playwright)
//
// Sortie non nulle s'il reste un défaut « bloquant ».
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';
import { ARCHETYPES } from '../src/engine/archetypes.js';
import { versionsOf } from '../src/engine/variants.js';
import { renderPage, allPageSlugs } from '../src/engine/render.js';
import { EXAMPLES, emptyBrief } from '../src/engine/questions.js';
import { demoContent, demoConcepts, conceptsToModels } from '../src/engine/content.js';
import { DEFAUTS, mesurerPage, formulesTypeIA } from '../src/engine/lookia.js';

const args = process.argv.slice(2);
const opt = (k) => {
  const i = args.indexOf(k);
  return i >= 0 ? args[i + 1] : '';
};
const seulStyle = opt('--style');
const sortieJson = opt('--json');
const reglagesImposes = opt('--reglages') ? JSON.parse(opt('--reglages')) : null;

const exemples = EXAMPLES.map((ex) => ({ ...emptyBrief(), ...(ex.brief || ex) }));

// Les 4 versions de chaque style, pour chaque client d'exemple
function modeles(brief) {
  const concepts = demoConcepts(brief);
  const parStyle = new Map(conceptsToModels(concepts, brief).map((m) => [m.archetype, m]));
  const out = [];
  for (const a of ARCHETYPES) {
    if (seulStyle && a.id !== seulStyle) continue;
    // Les 2 styles que la démo n'a pas retenus pour ce client sont fabriqués à partir du premier
    const base = parStyle.get(a.id) || { ...conceptsToModels(concepts.slice(0, 1), brief)[0], archetype: a.id };
    out.push(...versionsOf(reglagesImposes ? { ...base, reglages: reglagesImposes } : base));
  }
  return out;
}

const dossier = await fs.mkdtemp(path.join(os.tmpdir(), 'audit-look-ia-'));
const navigateur = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--disable-gpu', '--font-render-hinting=none'] });
const resultats = [];
try {
  for (const [k, brief] of exemples.entries()) {
    const content = demoContent(brief);
    for (const model of modeles(brief)) {
      // Toutes les pages pour le premier exemple, l'accueil pour les autres
      const slugs = k === 0 ? allPageSlugs(brief, content).filter((s) => s !== 'mentions-legales') : ['index'];
      for (const slug of slugs) {
        const html = renderPage(slug, { brief, content, model, images: [], mode: 'export' });
        const fichier = path.join(dossier, `${k}-${model.id}-${slug}.html`);
        await fs.writeFile(fichier, html);
        const mesures = {};
        for (const [nom, vue] of [
          ['bureau', { width: 1440, height: 900 }],
          ['portable', { width: 1280, height: 800 }],
          ['mobile', { width: 390, height: 844 }],
        ]) {
          const page = await navigateur.newPage({ viewport: vue });
          await page.route(/^https?:/, (r) => (/fonts\.(googleapis|gstatic)\.com/.test(r.request().url()) ? r.continue() : r.abort()));
          await page.goto(pathToFileURL(fichier).href, { waitUntil: 'load', timeout: 30_000 }).catch(() => {});
          await page.evaluate(() => document.fonts?.ready).catch(() => {});
          mesures[nom] = await page.evaluate(mesurerPage, { vue: nom });
          await page.close();
        }
        const texte = mesures.bureau.texte || '';
        delete mesures.bureau.texte;
        resultats.push({ exemple: brief.businessName, style: model.archetype, version: model.flavor || 'origine', page: slug, defauts: DEFAUTS.filter((d) => !d.accueil || slug === 'index').flatMap((d) => d.trouver(mesures, html).map((detail) => ({ id: d.id, gravite: d.gravite, detail }))), copie: formulesTypeIA(texte) });
      }
    }
  }
} finally {
  await navigateur.close();
  await fs.rm(dossier, { recursive: true, force: true });
}

// ---------- Rapport ----------
const parDefaut = new Map();
for (const r of resultats) {
  for (const d of r.defauts) {
    const cle = d.id;
    if (!parDefaut.has(cle)) parDefaut.set(cle, { gravite: d.gravite, versions: new Map() });
    const v = `${r.style}/${r.version}`;
    const e = parDefaut.get(cle).versions;
    if (!e.has(v)) e.set(v, new Set());
    e.get(v).add(`${r.page}: ${d.detail}`);
  }
}
const titre = Object.fromEntries(DEFAUTS.map((d) => [d.id, d.titre]));
let bloquants = 0;
console.log(`\nContrôle « look IA » : ${resultats.length} pages, ${new Set(resultats.map((r) => r.style + r.version)).size} versions\n`);
for (const [id, { gravite, versions }] of [...parDefaut].sort((a, b) => (a[1].gravite === b[1].gravite ? b[1].versions.size - a[1].versions.size : a[1].gravite === 'bloquant' ? -1 : 1))) {
  if (gravite === 'bloquant') bloquants += versions.size;
  console.log(`${gravite === 'bloquant' ? '✗' : '!'} ${titre[id]} — ${versions.size} version(s)`);
  for (const [v, details] of [...versions].slice(0, 60)) console.log(`    ${v} : ${[...details].slice(0, 2).join(' | ').slice(0, 220)}`);
}
const copies = resultats.filter((r) => r.copie.length);
if (copies.length) console.log(`\n! Formules toutes faites dans les textes d'exemple : ${[...new Set(copies.flatMap((r) => r.copie))].join(', ')}`);
if (!parDefaut.size) console.log('Aucun défaut relevé.');
if (sortieJson) await fs.writeFile(sortieJson, JSON.stringify(resultats, null, 2));
process.exitCode = bloquants ? 1 : 0;
