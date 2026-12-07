// Référencement des sites générés : aperçu de partage (Open Graph), adresse de référence,
// fiche « entreprise » lue par Google (schema.org), plan du site et fichier pour les robots.
// Règle : rien n'est inventé. Seules les informations du brief sont reprises ; une information
// absente ou qu'on ne sait pas lire avec certitude (horaires en texte libre) est laissée de côté.
import { esc } from './util.js';
import { imageUtilisable } from './placement.js';

// ---------- Adresse du site ----------
// « https://exemple.fr » sans barre finale, ou '' si l'adresse n'est pas une adresse web publique
export function adressePropre(url) {
  const s = String(url || '').trim().replace(/\/+$/, '');
  return /^https?:\/\/[a-z0-9.-]+\.[a-z]{2,}(:\d+)?$/i.test(s) ? s : '';
}

export function adresseDePage(siteUrl, slug) {
  const base = adressePropre(siteUrl);
  if (!base) return '';
  return slug === 'index' ? `${base}/` : `${base}/${slug}.html`;
}

// ---------- Type d'entreprise (schema.org) selon le secteur du questionnaire ----------
const TYPES = {
  restaurant: 'Restaurant',
  boulangerie: 'Bakery',
  commerce: 'Store',
  beaute: 'BeautySalon',
  sante: 'HealthAndBeautyBusiness',
  sport: 'SportsActivityLocation',
  artisan: 'HomeAndConstructionBusiness',
  conseil: 'ProfessionalService',
  immobilier: 'RealEstateAgent',
  juridique: 'ProfessionalService',
  photo: 'ProfessionalService',
  mode: 'Store',
  tech: 'Organization',
  education: 'EducationalOrganization',
  evenementiel: 'ProfessionalService',
  tourisme: 'LodgingBusiness',
  auto: 'AutoRepair',
  association: 'Organization',
};
// Ces types ne sont pas des commerces : pas d'horaires d'ouverture dans leur fiche
const SANS_HORAIRES = new Set(['Organization', 'EducationalOrganization']);

export const typeEntreprise = (brief) => TYPES[brief?.sector] || 'LocalBusiness';

// ---------- Adresse postale ----------
// « 12 rue des Lilas, 69003 Lyon » → rue, code postal, ville. Sinon, l'adresse entière en une ligne de texte.
export function adressePostale(texte) {
  const s = String(texte || '').replace(/\s*\n\s*/g, ', ').replace(/\s+/g, ' ').trim();
  if (!s) return null;
  const m = s.match(/^(.*?)[\s,]*\b(\d{5})\s+([^\d,]+?)(?:\s*,\s*France)?$/i);
  const out = { '@type': 'PostalAddress' };
  if (m) {
    if (m[1].trim()) out.streetAddress = m[1].replace(/[\s,]+$/, '').trim();
    out.postalCode = m[2];
    out.addressLocality = m[3].trim();
  } else {
    // Pas de code postal reconnu : l'adresse est donnée telle quelle, sans la découper
    return s;
  }
  out.addressCountry = 'FR';
  return out;
}

// ---------- Horaires ----------
const JOURS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const J = '(lun|mar|mer|jeu|ven|sam|dim)[a-zé]*\\.?';
const sansAccent = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const indexJour = (mot) => ['lun', 'mar', 'mer', 'jeu', 'ven', 'sam', 'dim'].indexOf(sansAccent(mot).slice(0, 3));

function joursDe(debut) {
  const s = sansAccent(debut).replace(/^(du|le|les)\s+/, '').trim();
  if (/^(tous les jours|7\s*j(ours)?\s*(\/|sur)\s*7)$/.test(s)) return [0, 1, 2, 3, 4, 5, 6];
  // « lundi au vendredi », « lun - ven »
  let m = s.match(new RegExp(`^${J}\\s*(?:au|a|-|–|—)\\s*${J}$`));
  if (m) {
    const a = indexJour(m[1]);
    const b = indexJour(m[2]);
    const out = [];
    for (let i = a; ; i = (i + 1) % 7) {
      out.push(i);
      if (i === b) break;
    }
    return out;
  }
  // « lundi », « mardi et jeudi », « lundi, mercredi, vendredi »
  const mots = s.split(/\s*(?:,|et|&|\/)\s*/).filter(Boolean);
  if (mots.length && mots.every((x) => new RegExp(`^${J}$`).test(x))) return mots.map(indexJour);
  return null;
}

// « 9h », « 9h30 », « 09:00 », « 9 h 30 » ; les minutes ne sont jamais l'heure suivante (« 12h 14h »)
const H = '(\\d{1,2})\\s*(?:h|:)(?:\\s?(\\d{2})(?![\\d:]|\\s*h))?';
const PLAGE = new RegExp(`${H}\\s*(?:-|–|—|à|a|/)\\s*${H}`, 'gi');
const heure = (h, m) => {
  const hh = Number(h);
  const mm = Number(m || 0);
  return hh <= 24 && mm < 60 ? `${String(hh === 24 ? 0 : hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}` : null;
};

// Horaires du questionnaire (texte libre) → openingHoursSpecification.
// Renvoie null dès qu'une ligne n'est pas comprise avec certitude : mieux vaut ne rien dire à
// Google que lui donner des horaires faux.
export function horairesSchema(texte) {
  const lignes = String(texte || '').split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  if (!lignes.length) return null;
  const out = [];
  for (const ligne of lignes) {
    // La partie « jours » s'arrête au premier chiffre ou au mot « fermé »
    // « 7j/7 » commence par un chiffre : on le lit à part
    const tous = ligne.match(/^\s*(7\s*j(?:ours)?\s*(?:\/|sur)\s*7|tous les jours)\s*:?\s*(.*)$/i);
    const coupe = ligne.search(/\d|ferm[ée]/i);
    if (!tous && coupe <= 0) return null;
    const debut = tous ? tous[1] : ligne.slice(0, coupe).replace(/[\s:,-]+$/, '').replace(/[\s:]+de$/i, '').replace(/[\s:,-]+$/, '');
    const reste = tous ? tous[2] : ligne.slice(coupe);
    const jours = joursDe(debut);
    if (!jours || jours.includes(-1)) return null;
    if (/^ferm[ée]e?s?\.?$/i.test(reste.trim())) continue;
    const plages = [...reste.matchAll(PLAGE)];
    if (!plages.length) return null;
    // Rien d'autre que des plages horaires sur la ligne (« sur rendez-vous » : on s'abstient)
    if (reste.replace(PLAGE, '').replace(/[\s,/.&-]|et|puis|de/gi, '')) return null;
    for (const p of plages) {
      const opens = heure(p[1], p[2]);
      const closes = heure(p[3], p[4]);
      if (!opens || !closes) return null;
      out.push({ '@type': 'OpeningHoursSpecification', dayOfWeek: jours.map((i) => JOURS[i]), opens, closes });
    }
  }
  return out.length ? out : null;
}

// ---------- Fiche de l'entreprise (JSON-LD) ----------
const lienOk = (u) => (/^https?:\/\/\S+$/i.test(String(u || '').trim()) ? String(u).trim() : '');

export function ficheEntreprise({ brief = {}, content = {}, name, description, siteUrl, image }) {
  const type = typeEntreprise(brief);
  const d = { '@context': 'https://schema.org', '@type': type, name };
  if (description) d.description = description;
  const base = adressePropre(siteUrl);
  if (base) d.url = `${base}/`;
  if (image) d.image = image;
  if (brief.phone) d.telephone = String(brief.phone).trim();
  if (brief.email) d.email = String(brief.email).trim();
  const adr = adressePostale(brief.address);
  if (adr) d.address = adr;
  else if (brief.city) d.areaServed = String(brief.city).trim();
  if (!SANS_HORAIRES.has(type)) {
    const h = horairesSchema(brief.hours);
    if (h) d.openingHoursSpecification = h;
  }
  const reseaux = [brief.instagram, brief.facebook].map(lienOk).filter(Boolean);
  if (reseaux.length) d.sameAs = reseaux;
  return d;
}

export function ficheFaq(content = {}) {
  const q = (content.faq || []).filter((f) => f?.q && f?.a);
  if (!q.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: q.map((f) => ({ '@type': 'Question', name: String(f.q), acceptedAnswer: { '@type': 'Answer', text: String(f.a) } })),
  };
}

// Dans une balise <script>, « </script> » ou « <!-- » dans un texte casserait la page
const jsonLd = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;

// ---------- Image de l'aperçu de partage ----------
// Une adresse complète est obligatoire : sans adresse du site, seules les images déjà en ligne conviennent.
export function imagePartage(images, siteUrl) {
  const base = adressePropre(siteUrl);
  const liste = (Array.isArray(images) ? images : []).filter((i) => i && (i.file || i.url) && imageUtilisable(i));
  const ordre = [...liste.filter((i) => ['lieu', 'ambiance', 'produit'].includes(i.role)), ...liste];
  for (const img of ordre) {
    if (img.file && base) return { url: `${base}/${img.file}`, alt: img.alt || '' };
    if (!img.file && /^https:\/\//i.test(img.url || '')) return { url: img.url, alt: img.alt || '' };
  }
  return null;
}

// ---------- Balises ajoutées dans l'en-tête de chaque page (site exporté ou publié) ----------
export function balisesSeo(slug, { brief = {}, content = {}, name, title, description, images }) {
  const siteUrl = adressePropre(brief.siteUrl);
  const desc = String(description || '').slice(0, 160);
  const out = [];
  if (brief.noindex) out.push('<meta name="robots" content="noindex,nofollow">');
  const page = adresseDePage(siteUrl, slug);
  if (page) out.push(`<link rel="canonical" href="${esc(page)}">`);
  out.push(`<meta property="og:type" content="website">`, `<meta property="og:locale" content="fr_FR">`, `<meta property="og:site_name" content="${esc(name)}">`, `<meta property="og:title" content="${esc(title)}">`);
  if (desc) out.push(`<meta property="og:description" content="${esc(desc)}">`);
  if (page) out.push(`<meta property="og:url" content="${esc(page)}">`);
  const img = imagePartage(images, siteUrl);
  if (img) {
    out.push(`<meta property="og:image" content="${esc(img.url)}">`);
    if (img.alt) out.push(`<meta property="og:image:alt" content="${esc(img.alt)}">`);
  }
  out.push(`<meta name="twitter:card" content="${img ? 'summary_large_image' : 'summary'}">`);
  if (!brief.noindex) {
    if (slug === 'index') out.push(jsonLd(ficheEntreprise({ brief, content, name, description: desc, siteUrl, image: img?.url })));
    if (slug === 'faq') {
      const faq = ficheFaq(content);
      if (faq) out.push(jsonLd(faq));
    }
  }
  return out.join('');
}

// ---------- Plan du site et robots ----------
const xml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// Pas de date dans le plan : le fichier reste identique tant que le site ne change pas
export function planDuSite(siteUrl, slugs) {
  const base = adressePropre(siteUrl);
  if (!base) return '';
  const urls = (slugs || []).filter((s) => s !== 'mentions-legales').map((s) => `  <url><loc>${xml(adresseDePage(base, s))}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function robotsTxt(siteUrl, { noindex = false } = {}) {
  // Site d'essai : les pages portent déjà « noindex » ; il faut laisser les robots les lire pour qu'ils le voient
  const base = noindex ? '' : adressePropre(siteUrl);
  return `User-agent: *\nAllow: /\n${base ? `\nSitemap: ${base}/sitemap.xml\n` : ''}`;
}
