// Cardinal: errori dell'app sui dispositivi degli utenti (tabella client_errors, supabase/008_client_errors.sql).
// Si raccolgono gli errori JavaScript non gestiti e le promesse rifiutate; si mandano solo con l'account aperto
// (prima stanno in coda in localStorage). Niente dati personali: messaggio, file e riga, pila, pagina senza i codici
// dei link pubblici, versione e browser. Stesso errore = una riga con il conteggio; al massimo 20 per apertura.
// Codice al caricamento: solo cose di questo modulo (state.js si importa dentro le funzioni).

const QKEY = 'cardinal-errors';
const MAX_PER_RUN = 20, MAX_QUEUE = 30;
let sentThisRun = 0, timer = null;
const seen = new Map(); // impronta -> voce in coda (per contare i ripetuti)

// rumore che non dice niente di Cardinal: script di altri siti, estensioni, avvisi del browser
const IGNORE = [/^Script error\.?$/i, /ResizeObserver loop/i, /chrome-extension:|moz-extension:|safari-extension:/i,
  /^AbortError/i, /The operation was aborted/i, /Load failed$/i, /Failed to fetch$/i, /NetworkError when attempting/i];

const cut = (s, n) => (s == null ? null : String(s).slice(0, n));
const page = () => {
  const h = location.hash || '#/';
  return cut(h.replace(/^#\/s\/[^/?#]+/, '#/s/…').replace(/[?&](access_token|refresh_token|code|token)=[^&]*/g, ''), 200);
};
// percorsi del sito senza l'indirizzo (più corti e uguali tra locale e online)
const short = s => s && String(s).replaceAll(location.origin, '');


function readQueue() { try { const q = JSON.parse(localStorage.getItem(QKEY) || '[]'); return Array.isArray(q) ? q : []; } catch { return []; } }
function writeQueue(q) { try { if (q.length) localStorage.setItem(QKEY, JSON.stringify(q.slice(-MAX_QUEUE))); else localStorage.removeItem(QKEY); } catch {} }

export function reportError(err, where) {
  try {
    const message = cut(err?.message || (typeof err === 'string' ? err : String(err)) || 'Errore', 500);
    const source = cut(short(where), 300);
    const stack = cut(short(err?.stack), 2000);
    if (IGNORE.some(r => r.test(message) || (source && r.test(source)) || (stack && r.test(stack)))) return;
    if (/^https?:/.test(source || '') ) return; // file di altri siti
    const key = message + '|' + source;
    const q = readQueue();
    const same = q.find(x => x.message + '|' + x.source === key);
    if (same) same.count = Math.min(1000, (same.count || 1) + 1);
    else {
      if (seen.size >= MAX_PER_RUN) return;
      q.push({ message, source, stack, page: page(), ua: cut(navigator.userAgent, 300), count: 1 });
    }
    seen.set(key, true);
    writeQueue(q);
    flushSoon();
  } catch {}
}

function flushSoon() { clearTimeout(timer); timer = setTimeout(flushErrors, 4000); }

// manda la coda se c'è l'account; se la tabella non c'è ancora la coda si butta (niente tentativi infiniti)
export async function flushErrors() {
  const q = readQueue();
  if (!q.length || sentThisRun >= MAX_PER_RUN) return;
  try {
    const { Sync } = await import('./state.js');
    if (!Sync?.signedIn?.() || !navigator.onLine) return;
    const { NEWS } = await import('../news.js');
    const version = cut(NEWS[0] ? `${NEWS[0].v} (${NEWS[0].date})` : null, 40);
    const batch = q.slice(0, MAX_PER_RUN - sentThisRun).map(x => ({ ...x, version: x.version || version }));
    const r = await Sync.reportErrors(batch);
    if (r === 'retry') return;
    sentThisRun += batch.length;
    writeQueue(readQueue().slice(batch.length));
  } catch {}
}

addEventListener('error', e => {
  if (!e.error && !e.message) return; // risorse che non si caricano (immagini): non sono errori del codice
  reportError(e.error || e.message, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : null);
});
addEventListener('online', () => flushSoon());
addEventListener('unhandledrejection', e => {
  const r = e.reason;
  reportError(r instanceof Error ? r : (r?.message ? r : String(r)), 'promessa');
});
