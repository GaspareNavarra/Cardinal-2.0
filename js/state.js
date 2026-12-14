// Cardinal: stato: dati dell'account, salvataggio, sincronizzazione.
import { DEFAULTS, KEY, readJSON } from './core.js';
import { stampVols } from './merge.js';
import { resetNsfw } from './nsfw.js';
import { applySettings, toast, updateTopStat } from './ui.js';
import { libUI, setShelvesEntered } from './library.js';
import { searchState } from './search.js';
import { setDetail } from './detail.js';
import { drawNet } from './account.js';
import { announce, checkAchievements, setProfileEditing } from './profile.js';

/* ---------------- Stato ---------------- */
// Ogni account ha la sua copia locale (chiave cardinal-v1:<id utente>): senza accesso non si vede nessun dato.
// cardinal-look conserva solo l'aspetto (colore, vetro…) per la pagina di accesso.
export const LOOK_KEY = 'cardinal-look';
const LOOK_FIELDS = ['accent', 'glass', 'blur', 'depth', 'scan'];
export let UID = null;
export const keyFor = uid => `${KEY}:${uid}`;
const normalize = d => (d && d.series ? { series: d.series, settings: { ...DEFAULTS, ...d.settings }, deleted: d.deleted || {}, settingsAt: d.settingsAt || 0, syncedAt: d.syncedAt || 0, tag: d.tag || null, lists: d.lists || {}, listsDeleted: d.listsDeleted || {}, shares: d.shares || {}, shareSig: d.shareSig || {} } : null);
const blankDB = () => ({ series: {}, settings: { ...DEFAULTS, ...(readJSON(LOOK_KEY) || {}) }, deleted: {}, settingsAt: 0, lists: {}, listsDeleted: {}, shares: {}, shareSig: {} });
/** @type {any} */
export let DB = blankDB();

export function persist() {
  if (!UID) return;
  try {
    localStorage.setItem(keyFor(UID), JSON.stringify(DB));
    localStorage.setItem(LOOK_KEY, JSON.stringify(Object.fromEntries(LOOK_FIELDS.map(k => [k, DB.settings[k]]))));
  } catch { toast('Non riesco a salvare: lo spazio del browser è pieno. Esporta un backup da Sistema.'); }
}

// Cambio di account (accesso, uscita): carica la libreria di quell'account e azzera tutto il resto.
// La libreria salvata prima che esistessero gli account (chiave cardinal-v1) passa al primo account che entra.
export function switchUser(uid) {
  if (uid === UID) return;
  UID = uid;
  if (uid) {
    try { localStorage.setItem('cardinal-known', '1'); } catch {}
    /** @type {any} */ let d = normalize(readJSON(keyFor(uid)));
    if (!d) {
      d = normalize(readJSON(KEY)) || blankDB();
      try { localStorage.removeItem(KEY); localStorage.removeItem('cardinal-gate'); } catch {}
      DB = d; persist();
    }
    DB = d;
    // le serie salvate prima delle ore per volume le prendono dall'ultima modifica della serie (vedi merge.js)
    for (const s of Object.values(DB.series)) if (!s.vt) stampVols(s, s.updatedAt || s.addedAt || 1);
  } else DB = blankDB();
  setDetail(null);
  resetNsfw();
  Object.assign(searchState, { q: '', results: null, error: null, loading: false, genre: null });
  libUI.filter = '';
  setShelvesEntered(false);
  setProfileEditing(false);
  applySettings(); updateTopStat();
}
export const signedIn = () => !!UID;
export function save() {
  const fresh = checkAchievements();
  persist(); Sync?.schedule(); drawNet();
  if (fresh.length) announce(fresh);
}
export let Sync = null;
// started: l'app è partita (prima pagina mostrata); syncFailed: sync.js non si è caricato; syncLoaded: la promessa del caricamento
export let started = false, syncFailed = false, syncLoaded = null;
// le variabili di stato si cambiano solo dal loro modulo: dagli altri si passa da queste funzioni
export function setSync(m) { Sync = m; }
export function setStarted(v) { started = v; }
export function setSyncFailed(v) { syncFailed = v; }
export function setSyncLoaded(p) { syncLoaded = p; }

// ogni modifica a una serie o alle impostazioni lascia l'ora: in sincronizzazione vince la più recente
// (per i volumi, volume per volume: touch segna l'ora dei volumi aggiunti o tolti, vedi merge.js)
export function touch(id) {
  const s = DB.series[id];
  if (s) { const now = Date.now(); stampVols(s, now); s.updatedAt = now; }
  delete DB.deleted[id];
}
export function bury(id) { DB.deleted[id] = Date.now(); delete DB.series[id]; }
export function settingsTouched() { DB.settingsAt = Date.now(); }
// le liste con nome funzionano come le serie: ora dell'ultima modifica e lapidi per quelle eliminate
export function touchList(id) { if (DB.lists[id]) DB.lists[id].updatedAt = Date.now(); delete DB.listsDeleted[id]; }
export function buryList(id) { DB.listsDeleted[id] = Date.now(); delete DB.lists[id]; }
