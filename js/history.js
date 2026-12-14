// Cardinal: storico dei volumi di una serie, dalle ore che merge.js tiene in `vt`.
// vt tiene solo l'ultimo cambio di ogni volume (entrato/tolto, letto/non più letto): lo storico mostra quello,
// raggruppato per giorno, e i volumi cambiati insieme (stessa azione nello stesso minuto) diventano un intervallo.
// Le ore esistono dal 14 dicembre 2026: prima l'app non le salvava e alle serie vecchie è stata data l'ora
// dell'ultima modifica. Quei volumi finiscono in "Prima dello storico", senza data, per non inventarla.
// Senza dipendenze da altri moduli dell'app: dati semplici dentro, dati semplici fuori.

export const HISTORY_SINCE = new Date(2026, 11, 14).getTime();
const MIN = 60_000;
const WD = ['dom', 'lun', 'mar', 'mer', 'gio', 'ven', 'sab'];
const MO = ['gen', 'feb', 'mar', 'apr', 'mag', 'giu', 'lug', 'ago', 'set', 'ott', 'nov', 'dic'];

// [1,2,3,5,7,8] -> "1–3, 5, 7–8"
export function rangeText(list) {
  const v = [...new Set(list)].sort((a, b) => a - b), out = [];
  for (let i = 0; i < v.length; i++) {
    let j = i; while (j + 1 < v.length && v[j + 1] === v[j] + 1) j++;
    out.push(j > i ? `${v[i]}–${v[j]}` : String(v[i])); i = j;
  }
  return out.join(', ');
}

const dayKey = ts => { const d = new Date(ts); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
export function dayLabel(ts, now = Date.now()) {
  const d = new Date(ts), t = new Date(now);
  const diff = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 864e5);
  if (diff === 0) return 'Oggi';
  if (diff === 1) return 'Ieri';
  return `${WD[d.getDay()]} ${d.getDate()} ${MO[d.getMonth()]}${d.getFullYear() !== t.getFullYear() ? ' ' + d.getFullYear() : ''}`;
}
export const timeLabel = ts => { const d = new Date(ts); return `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`; };

// "Volumi 3–5 aggiunti", "Volume 2 letto", "Volume 7 tolto", "Volume 4 non più letto"
export function eventText(e) {
  const many = e.vols.length > 1;
  const what = e.field === 'owned' ? (e.add ? (many ? 'aggiunti' : 'aggiunto') : (many ? 'tolti' : 'tolto'))
    : (e.add ? (many ? 'letti' : 'letto') : 'non più ' + (many ? 'letti' : 'letto'));
  return `${many ? 'Volumi' : 'Volume'} ${rangeText(e.vols)} ${what}`;
}

// -> { days: [{ key, ts, label, events: [{ ts, field, add, vols }] }] (dal più recente), before: { owned: [..], read: [..] } }
export function volHistory(s, now = Date.now()) {
  const evs = [], before = { owned: [], read: [] };
  for (const field of ['owned', 'read']) {
    const m = s?.vt?.[field] || {};
    for (const [k, v] of Object.entries(m)) {
      const n = +k, ts = Math.abs(v), add = v > 0;
      if (!n || !ts) continue;
      if (ts < HISTORY_SINCE) { if (add) before[field].push(n); continue; }
      evs.push({ ts, field, add, n });
    }
  }
  evs.sort((a, b) => b.ts - a.ts || a.n - b.n);
  // stessa azione nello stesso minuto = un solo evento con più volumi
  const grouped = [];
  for (const e of evs) {
    const g = grouped.find(x => x.field === e.field && x.add === e.add && Math.floor(x.ts / MIN) === Math.floor(e.ts / MIN));
    if (g) g.vols.push(e.n); else grouped.push({ ts: e.ts, field: e.field, add: e.add, vols: [e.n] });
  }
  const days = [];
  for (const e of grouped) {
    const key = dayKey(e.ts);
    let d = days.find(x => x.key === key);
    if (!d) days.push(d = { key, ts: e.ts, label: dayLabel(e.ts, now), events: [] });
    d.events.push(e);
  }
  before.owned.sort((a, b) => a - b); before.read.sort((a, b) => a - b);
  return { days, before, count: grouped.length };
}
