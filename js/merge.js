// Cardinal: unione di due copie della stessa serie (questo dispositivo e online), volume per volume.
// Senza dipendenze: lo usano state.js (a ogni modifica) e sync.js (quando arriva la copia online).
//
// Ogni serie tiene in `vt` l'ora dell'ultimo cambio di ogni volume, per "Li ho" e per "Letti":
//   vt.owned[n] = +ora  il volume c'è da quell'ora;  -ora  è stato tolto a quell'ora.
// Unendo due copie, per ogni volume vince il cambio più recente; a parità vince "c'è" (meglio un volume in più
// che uno perso). Così un volume segnato sul telefono offline e uno segnato sul computer restano tutti e due.
// Una copia senza ore (salvata da una versione vecchia dell'app) vale tutta con l'ora della sua ultima modifica;
// in una copia con le ore, un volume senza ora vale "da sempre" (ora 0).
// Il resto della serie (totale scritto a mano, +18…) segue la copia modificata per ultima.

export const VOL_FIELDS = ['owned', 'read'];

// Aggiorna vt guardando le liste di adesso: volumi nuovi = "c'è da ts", volumi spariti = "tolto a ts".
// Restituisce true se ha cambiato qualcosa.
export function stampVols(s, ts) {
  if (!s) return false;
  let changed = false;
  const vt = s.vt && typeof s.vt === 'object' ? s.vt : {};
  for (const f of VOL_FIELDS) {
    const list = Array.isArray(s[f]) ? s[f] : [];
    const have = new Set(list);
    const m = vt[f] && typeof vt[f] === 'object' ? vt[f] : {};
    for (const n of have) if (!(m[n] > 0)) { m[n] = ts; changed = true; }
    for (const k of Object.keys(m)) if (m[k] > 0 && !have.has(+k)) { m[k] = -ts; changed = true; }
    if (Object.keys(m).length) vt[f] = m; else delete vt[f];
  }
  if (Object.keys(vt).length) s.vt = vt; else delete s.vt;
  return changed;
}

const sameList = (a, b) => (a || []).length === (b || []).length && (a || []).every((x, i) => x === b[i]);

// Unisce due copie della stessa serie. Non cambia gli originali.
export function mergeSeries(a, b) {
  const ta = a.updatedAt || a.addedAt || 0, tb = b.updatedAt || b.addedAt || 0;
  const out = { ...(tb > ta ? b : a) };
  const vt = {};
  for (const f of VOL_FIELDS) {
    const ha = new Set(a[f] || []), hb = new Set(b[f] || []);
    const ma = a.vt?.[f] || {}, mb = b.vt?.[f] || {};
    const za = a.vt ? 0 : ta, zb = b.vt ? 0 : tb; // ora dei volumi senza ora
    const nums = new Set([...ha, ...hb, ...Object.keys(ma).map(Number), ...Object.keys(mb).map(Number)]);
    const list = [], m = {};
    for (const n of nums) {
      if (!(n > 0)) continue;
      const va = ma[n] ?? (ha.has(n) ? za : -za), vb = mb[n] ?? (hb.has(n) ? zb : -zb);
      const pa = ma[n] != null ? va > 0 : ha.has(n), pb = mb[n] != null ? vb > 0 : hb.has(n);
      const aa = Math.abs(va), ab = Math.abs(vb);
      const present = aa === ab ? (pa || pb) : (aa > ab ? pa : pb);
      const when = Math.max(aa, ab);
      if (present) list.push(n);
      if (when) m[n] = present ? when : -when;
    }
    out[f] = list.sort((x, y) => x - y);
    if (Object.keys(m).length) vt[f] = m;
  }
  if (Object.keys(vt).length) out.vt = vt; else delete out.vt;
  out.updatedAt = Math.max(ta, tb);
  return out;
}

// La copia unita è diversa da questa? (volumi o, se ha vinto l'altra, il resto)
export function differs(x, y) {
  if (!x || !y) return true;
  for (const f of VOL_FIELDS) if (!sameList(x[f], y[f])) return true;
  const { updatedAt: _a, ...rx } = x, { updatedAt: _b, ...ry } = y;
  return canon(rx) !== canon(ry);
}

// JSON con le chiavi in ordine, così due copie uguali scritte in ordine diverso risultano uguali
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v ?? null);
}
