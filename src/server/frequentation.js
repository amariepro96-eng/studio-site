// Fréquentation d'un site : son rang dans le classement Tranco (gratuit, mis à jour chaque jour),
// qui range le million de sites les plus visités au monde. Un site absent du classement est
// simplement « moins visité ». Les visites exactes (Similarweb, Semrush) sont payantes.
// API : GET https://tranco-list.eu/api/ranks/domain/{domaine} → { ranks: [{ date, rank }] }
// Limite : 1 requête par seconde ; une erreur ne bloque jamais l'agent (rang inconnu).

const API = 'https://tranco-list.eu/api/ranks/domain/';
let derniere = 0;
let file = Promise.resolve();

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Domaine enregistré (sans www ni sous-domaine courant), comme dans le classement
export function domaineClasse(url) {
  let h = '';
  try {
    h = new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase();
  } catch {
    return '';
  }
  h = h.replace(/^(www\d?|m|fr|shop|boutique)\./, '');
  return /^[a-z0-9.-]+\.[a-z]{2,}$/.test(h) ? h : '';
}

async function demander(domaine, { delai = 5000 } = {}) {
  const attente = derniere + 1100 - Date.now();
  if (attente > 0) await pause(attente);
  derniere = Date.now();
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), delai);
  try {
    const r = await fetch(API + encodeURIComponent(domaine), { signal: ctrl.signal, headers: { accept: 'application/json' } });
    if (!r.ok) return null;
    const data = await r.json().catch(() => null);
    const rangs = (Array.isArray(data?.ranks) ? data.ranks : []).map((x) => ({ date: String(x?.date || '').slice(0, 10), rang: Number(x?.rank) })).filter((x) => Number.isInteger(x.rang) && x.rang > 0);
    if (!rangs.length) return { rang: 0, date: new Date().toISOString().slice(0, 10) };
    rangs.sort((a, b) => b.date.localeCompare(a.date));
    // Rang du jour le plus récent, et le meilleur des 30 derniers jours (le classement bouge un peu)
    return { rang: rangs[0].rang, meilleur: Math.min(...rangs.map((x) => x.rang)), date: rangs[0].date };
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
}

/**
 * Rang Tranco d'un site. Renvoie { rang, meilleur, date, domaine } (rang 0 = pas dans le million),
 * ou null si le classement n'a pas répondu. Les appels sont mis en file (1 par seconde).
 */
export function rangTranco(url, opts) {
  const domaine = domaineClasse(url);
  if (!domaine) return Promise.resolve(null);
  const p = file.then(() => demander(domaine, opts)).then((r) => (r ? { ...r, domaine } : null));
  file = p.catch(() => null);
  return p;
}
