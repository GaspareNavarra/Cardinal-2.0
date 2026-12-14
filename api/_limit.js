// Limite di richieste per le funzioni di api/ (il trattino basso iniziale: Vercel non lo pubblica come indirizzo).
// Ogni funzione accetta al massimo `max` richieste al minuto dallo stesso indirizzo IP; oltre risponde 429 con
// Retry-After. Serve a non farci bloccare da SBN, Open Library e MangaDex se qualcuno martella le funzioni,
// e a non consumare la quota gratuita di Vercel.
// Il conteggio sta nella memoria della funzione: niente database e niente IP salvati da nessuna parte; si perde
// quando Vercel spegne l'istanza, e istanze diverse contano ognuna per sé. Basta contro chi esagera, non è un muro.
// Le risposte riuscite restano nella cache di Vercel: chi chiede di nuovo la stessa cosa non arriva qui.
// Rifiuta anche le richieste che arrivano da pagine di altri siti (Sec-Fetch-Site: cross-site), per esempio
// le copertine di /api/mdcover messe in un altro sito. Senza l'intestazione (programmi, browser vecchi) passa.
const WINDOW = 60_000;
const hits = new Map(); // "nome|ip" -> [ore delle richieste nell'ultimo minuto]

const ipOf = req => {
  const h = req.headers || {};
  const raw = h['x-real-ip'] || String(h['x-forwarded-for'] || '').split(',')[0] || req.socket?.remoteAddress || '';
  return String(raw).trim() || 'sconosciuto';
};

// true = può passare; false = risposta già data (403 o 429)
function allow(req, res, name, max, now = Date.now()) {
  const site = (req.headers || {})['sec-fetch-site'];
  if (site === 'cross-site') {
    res.setHeader('Cache-Control', 'no-store');
    res.status(403).json({ error: 'Solo per Cardinal' });
    return false;
  }
  const key = name + '|' + ipOf(req);
  const list = (hits.get(key) || []).filter(t => now - t < WINDOW);
  if (list.length >= max) {
    hits.set(key, list);
    res.setHeader('Retry-After', String(Math.max(1, Math.ceil((list[0] + WINDOW - now) / 1000))));
    res.setHeader('Cache-Control', 'no-store');
    res.status(429).json({ error: 'Troppe richieste, riprova tra poco' });
    return false;
  }
  list.push(now);
  hits.set(key, list);
  // pulizia: la mappa non cresce all'infinito se passano tanti indirizzi diversi
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= WINDOW) hits.delete(k);
  return true;
}

module.exports = { allow, _hits: hits };
