// Nom de l'agence, à un seul endroit pour toute l'appli : titres, pages des clients, e-mails, PDF.
// L'ancien nom n'est plus affiché nulle part, même s'il est resté dans les Réglages enregistrés
// ou dans la variable NEXT_PUBLIC_APP_NAME de Vercel : il est remplacé par le nouveau.
export const NOM_AGENCE = 'Clic & Crayon';

const ANCIEN_NOM = /^studio[\s-]?site$/i;
const propre = (nom) => {
  const n = String(nom ?? '').trim();
  return n && !ANCIEN_NOM.test(n) ? n : '';
};

// Nom par défaut : celui de Vercel (NEXT_PUBLIC_APP_NAME) s'il est rempli, sinon « Clic & Crayon »
let nomVercel = '';
try {
  nomVercel = process.env.NEXT_PUBLIC_APP_NAME || '';
} catch {}
export const NOM_APPLI = propre(nomVercel) || NOM_AGENCE;

// Nom à afficher : celui des Réglages s'il est rempli, sinon le nom par défaut
export const nomAgence = (nom) => propre(nom) || NOM_APPLI;

// Petite image de l'onglet du navigateur : le tampon (dessin net, puis image de secours)
export const ICONE_ONGLET = [
  { url: '/icons/clic-et-crayon.svg', type: 'image/svg+xml' },
  { url: '/icons/pilotage-192.png', type: 'image/png', sizes: '192x192' },
];
