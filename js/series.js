// Cardinal: libreria: operazioni sulle serie.
import { DB, save, touch } from './state.js';
import { NSFW } from './nsfw.js';
import { updateTopStat } from './ui.js';

/* ---------------- Libreria: operazioni ---------------- */
export function ensureInLib(s) {
  if (!DB.series[s.id]) {
    DB.series[s.id] = { ...s, owned: [], totalOverride: null, addedAt: Date.now(), ...(NSFW || s.ani18 ? { adult: true } : {}) };
    touch(s.id);
    return true;
  }
  return false;
}
export function mergeInfo(s) {
  const cur = DB.series[s.id]; if (!cur) return;
  for (const [k, v] of Object.entries(s)) if (v !== undefined) cur[k] = v;
}
export function setVols(id, field, list) {
  DB.series[id][field] = [...new Set(list)].filter(n => n > 0).sort((a, b) => a - b);
  touch(id);
  save(); updateTopStat();
}
function setOwned(id, list) {
  DB.series[id].owned = [...new Set(list)].filter(n => n > 0).sort((a, b) => a - b);
  touch(id);
  save(); updateTopStat();
}

export function parseRange(str) {
  const out = new Set();
  const clean = str.replace(/\s*[-–]\s*/g, '-').trim();
  if (!clean) return null;
  for (const part of clean.split(/[,;\s]+/)) {
    if (!part) continue;
    const m = part.match(/^(\d{1,4})(?:-(\d{1,4}))?$/);
    if (!m) return null;
    let a = +m[1], b = m[2] ? +m[2] : a;
    if (a > b) [a, b] = [b, a];
    if (b - a > 1000) return null;
    for (let i = Math.max(1, a); i <= b; i++) out.add(i);
  }
  return out.size ? out : null;
}
