// Sincronizzazione della libreria con Supabase.
// Regola: per le impostazioni e per i dati di una serie vince la modifica più recente; i volumi di una serie
// (posseduti e letti) si uniscono volume per volume (js/merge.js), così due dispositivi non si cancellano a vicenda.
// Le serie tolte restano come "lapidi" (deleted = true), così la rimozione arriva anche agli altri dispositivi.

import { SUPABASE_URL, SUPABASE_KEY } from './config.js';
import { stampVols, mergeSeries, differs } from './js/merge.js';

const CDN = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.57.4/+esm';

export const configured = !!(SUPABASE_URL && SUPABASE_KEY);
export const state = { status: 'off', lastSync: null, error: null, email: null, uid: null, name: null, avatar: null, providers: [] };

let sb = null, app = null, session = null, timer = null, running = false, again = false;
const listeners = new Set();
export const onState = fn => listeners.add(fn);
const emit = () => listeners.forEach(fn => { try { fn(state); } catch {} });

export const ready = () => !!sb;
export const signedIn = () => !!session;

export async function init(api) {
  app = api;
  if (!configured) return;
  try {
    const { createClient } = await import(CDN);
    sb = createClient(SUPABASE_URL, SUPABASE_KEY, {
      // implicit: il link di conferma porta la sessione nell'indirizzo, così funziona anche aperto su un altro dispositivo
      auth: { persistSession: true, autoRefreshToken: true, storageKey: 'cardinal-auth', flowType: 'implicit', detectSessionInUrl: true },
    });
  } catch {
    state.error = 'Non riesco a caricare la sincronizzazione: serve la rete almeno la prima volta.';
    emit();
    return;
  }
  const { data } = await sb.auth.getSession();
  setSession(data.session);
  sb.auth.onAuthStateChange((_event, s) => {
    const before = session?.user?.id;
    setSession(s);
    if (s && s.user.id !== before) syncNow();
  });
  if (session) syncNow();
  addEventListener('online', () => syncNow());
  addEventListener('offline', () => { if (session) { state.status = 'offline'; emit(); } });
  // L'evento "online" non arriva sempre (iPhone): finché qualcosa non è andato, riprovo ogni 30 secondi.
  setInterval(() => { if (session && navigator.onLine && (state.status === 'offline' || state.status === 'error')) syncNow(); }, 30000);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
}

function setSession(s) {
  session = s;
  state.email = s?.user?.email || null;
  state.uid = s?.user?.id || null;
  // nome e foto dell'account Google: l'app li usa come profilo finché non ne scegli di tuoi
  const meta = s?.user?.user_metadata || {};
  state.name = meta.full_name || meta.name || null;
  state.avatar = meta.avatar_url || meta.picture || null;
  state.providers = (s?.user?.identities || []).map(i => i.provider);
  if (!s) { state.status = 'off'; state.lastSync = null; }
  else if (state.status === 'off') state.status = 'idle';
  emit();
}

function authError(e) {
  const m = (e?.message || '').toLowerCase();
  if (m.includes('invalid login')) return 'Email o password sbagliate.';
  if (m.includes('not confirmed')) return "Prima conferma l'email: apri il link che ti è arrivato, poi accedi.";
  if (m.includes('already registered')) return 'Esiste già un account con questa email: usa Accedi.';
  // due limiti diversi di Supabase: per indirizzo (60 s tra una mail e l'altra) e per progetto (poche mail all'ora)
  if (m.includes('security purposes')) return 'Hai appena chiesto una mail: aspetta un minuto prima di chiederne un\'altra.';
  if (m.includes('email rate limit')) return 'Per ora non si possono mandare altre mail: il limite orario è stato raggiunto. Riprova tra un\'ora.';
  if (m.includes('rate limit')) return 'Troppi tentativi di seguito. Aspetta qualche minuto e riprova.';
  if (m.includes('password')) return 'La password deve avere almeno 6 caratteri.';
  if (m.includes('fetch') || m.includes('network')) return 'Supabase non risponde. Controlla la rete o che il progetto non sia in pausa.';
  return e?.message || 'Accesso non riuscito.';
}

export async function signIn(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw new Error(authError(error));
}

// true se serve confermare l'email prima di accedere
export async function signUp(email, password) {
  const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: confirmURL() } });
  if (error) throw new Error(authError(error));
  return !data.session;
}

// Il link di conferma riporta qui con ?confermato=1: l'app mostra "Email confermata" e fa entrare.
const confirmURL = () => `${location.origin}${location.pathname}?confermato=1`;

export async function resendConfirm(email) {
  const { error } = await sb.auth.resend({ type: 'signup', email, options: { emailRedirectTo: confirmURL() } });
  if (error) throw new Error(authError(error));
}

// Google: si lascia l'app e si torna con la sessione nell'indirizzo (?google=… dice all'app da dove arrivi)
const backURL = q => `${location.origin}${location.pathname}?${q}`;

export async function signInWithGoogle() {
  if (!navigator.onLine) throw new Error('Per entrare con Google serve la connessione.');
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: backURL('google=1'), queryParams: { prompt: 'select_account' } } });
  if (error) throw new Error(authError(error));
}

// Collega Google all'account in cui sei: da lì in poi quel Google apre questa libreria
export async function linkGoogle() {
  if (!navigator.onLine) throw new Error('Per collegare Google serve la connessione.');
  const { error } = await sb.auth.linkIdentity({ provider: 'google', options: { redirectTo: backURL('google=link'), queryParams: { prompt: 'select_account' } } });
  if (error) throw new Error(/manual link/i.test(error.message) ? 'Su Supabase va attivato "Allow manual linking".' : authError(error));
}

export async function unlinkGoogle() {
  if (!navigator.onLine) throw new Error('Per scollegare Google serve la connessione.');
  const { data, error } = await sb.auth.getUserIdentities();
  if (error) throw new Error(describe(error));
  const list = data.identities || [];
  const g = list.find(i => i.provider === 'google');
  if (!g) return;
  if (list.length < 2) throw new Error("Google è l'unico modo per entrare in questo account: non si può scollegare.");
  const { error: e } = await sb.auth.unlinkIdentity(g);
  if (e) throw new Error(describe(e));
  const { data: d } = await sb.auth.refreshSession();
  if (d?.session) setSession(d.session);
}

// Password dimenticata: la mail porta a <app>?nuova-password=1#access_token=…&type=recovery,
// che apre una sessione temporanea in cui si sceglie la password nuova.
// Supabase risponde "ok" anche se l'email non ha un account (non rivela chi è iscritto).
export async function sendReset(email) {
  if (!navigator.onLine) throw new Error('Per mandare la mail serve la connessione.');
  const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: backURL('nuova-password=1') });
  if (error) throw new Error(authError(error));
}

export async function setPassword(password) {
  if (!navigator.onLine) throw new Error('Per salvare la password serve la connessione.');
  const { error } = await sb.auth.updateUser({ password });
  if (!error) return;
  const m = (error.message || '').toLowerCase();
  if (m.includes('different')) throw new Error('La nuova password deve essere diversa da quella di prima.');
  if (m.includes('session') || m.includes('jwt')) throw new Error('Il link è scaduto. Chiedi una nuova mail da "Password dimenticata?".');
  throw new Error(authError(error));
}

// scope 'local': esce solo da questo dispositivo, gli altri restano collegati
export async function signOut() {
  clearTimeout(timer);
  const { error } = await sb.auth.signOut({ scope: 'local' });
  if (error) setSession(null);
}

// Immagini del profilo in Supabase Storage (supabase/007_profile_images.sql): contenitore pubblico "profile",
// ognuno scrive solo in <id utente>/. Si caricano file nuovi (nome con l'ora), mai sovrascritti: così nessuna cache
// mostra quello vecchio. Nel profilo resta solo l'indirizzo pubblico.
const BUCKET = 'profile';
export async function uploadImage(kind, blob) {
  if (!sb || !session) throw new Error("Serve l'accesso per salvare le immagini.");
  const path = `${session.user.id}/${kind}-${Date.now()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000', upsert: false });
  if (error) {
    const t = `${error.statusCode || ''} ${error.message || ''}`;
    if (/fetch|network/i.test(t)) throw new Error("Serve la connessione per salvare l'immagine.");
    if (/bucket|not found|404/i.test(t)) throw new Error('Le immagini non sono ancora attive sul server. Riprova più tardi.');
    if (/size|large|413/i.test(t)) throw new Error("L'immagine è troppo pesante.");
    throw new Error("Non riesco a salvare l'immagine. Riprova.");
  }
  return sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
// toglie le immagini che non si usano più (solo le nostre: gli indirizzi di Google o i data URL si ignorano)
export async function removeImages(urls) {
  if (!sb || !session) return;
  const mark = `/object/public/${BUCKET}/`;
  const paths = urls.filter(u => typeof u === 'string' && u.includes(mark)).map(u => decodeURIComponent(u.split(mark)[1].split('?')[0]))
    .filter(p => p.startsWith(session.user.id + '/'));
  if (paths.length) await sb.storage.from(BUCKET).remove(paths).catch(() => {});
}
async function removeAllImages() {
  if (!sb || !session) return;
  const dir = session.user.id;
  const { data } = await sb.storage.from(BUCKET).list(dir, { limit: 100 });
  if (data?.length) await sb.storage.from(BUCKET).remove(data.map(f => `${dir}/${f.name}`));
}

// Elimina l'account e tutto quello che è salvato online (funzione delete_my_account, supabase/003_delete_account.sql).
export async function deleteAccount() {
  clearTimeout(timer);
  await removeAllImages().catch(() => {}); // i file in Storage non spariscono da soli con l'account
  const { error } = await sb.rpc('delete_my_account');
  if (error) {
    const t = `${error.code || ''} ${error.message || ''}`;
    if (/fetch|network/i.test(t)) throw new Error("Serve la connessione per eliminare l'account.");
    if (/PGRST202|delete_my_account/i.test(t)) throw new Error('Eliminazione non ancora attiva sul server. Riprova più tardi.');
    throw new Error(error.message || 'Eliminazione non riuscita.');
  }
  await sb.auth.signOut({ scope: 'local' }).catch(() => {});
  setSession(null);
}

// Memoria condivisa dei codici ISBN (supabase/004_isbn.sql). Tutte e due non bloccano mai la scansione:
// se la tabella non c'è ancora o manca la rete, isbnLookup risponde null e isbnConfirm non fa niente.
export async function isbnLookup(isbn) {
  if (!sb || !session || !navigator.onLine) return null;
  try {
    const { data, error } = await sb.rpc('isbn_lookup', { p_isbn: isbn });
    if (error) return null;
    const r = Array.isArray(data) ? data[0] : data;
    return r?.anilist_id ? { id: Number(r.anilist_id), volume: Number(r.volume), votes: Number(r.votes) || 1 } : null;
  } catch { return null; }
}
export async function isbnConfirm(isbn, id, volume) {
  if (!sb || !session || !navigator.onLine) return false;
  try {
    const { error } = await sb.from('isbn_votes').upsert({ isbn, user_id: session.user.id, anilist_id: Number(id), volume: Number(volume), updated_at: new Date().toISOString() }, { onConflict: 'isbn,user_id' });
    return !error;
  } catch { return false; }
}

// errori dell'app (js/errors.js, tabella client_errors): 'ok', 'drop' (da buttare) o 'retry' (riprovare dopo)
export async function reportErrors(rows) {
  if (!sb || !session) return 'retry';
  const { error } = await sb.from('client_errors').insert(rows.map(r => ({ ...r, user_id: session.user.id })));
  if (!error) return 'ok';
  // tabella che non c'è ancora (42P01, PGRST205) o riga rifiutata (23…, 42501): inutile riprovare
  if (/^(42P01|PGRST2|23|42501)/.test(error.code || '')) return 'drop';
  return 'retry';
}

export function schedule() {
  if (!session) return;
  clearTimeout(timer);
  timer = setTimeout(syncNow, 1500);
}

export async function syncNow() {
  if (!sb || !session) return;
  if (running) { again = true; return; }
  if (!navigator.onLine) { state.status = 'offline'; emit(); return; }
  running = true; state.status = 'syncing'; state.error = null; emit();
  try {
    const changed = await run();
    state.status = 'idle'; state.lastSync = Date.now();
    if (changed) app.onRemoteChange();
  } catch (e) {
    state.status = 'error'; state.error = describe(e);
  }
  running = false; emit();
  if (again) { again = false; syncNow(); }
}

// Tag univoco: su user_tags c'è un vincolo unique, quindi due account non possono avere lo stesso tag.
// Al primo accesso ne viene assegnato uno casuale (niente 0/O e 1/I, che si confondono).
const TAG_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const randomTag = () => Array.from({ length: 5 }, () => TAG_CHARS[Math.floor(Math.random() * TAG_CHARS.length)]).join('');

async function ensureTag(uid) {
  const { data, error } = await sb.from('user_tags').select('tag').maybeSingle();
  if (error) throw error;
  if (data?.tag) return data.tag;
  for (let i = 0; i < 6; i++) {
    const tag = randomTag();
    const { error: e } = await sb.from('user_tags').insert({ user_id: uid, tag });
    if (!e) return tag;
    if (e.code !== '23505') throw e;
  }
  throw new Error('Non riesco ad assegnare un tag.');
}

export async function claimTag(tag) {
  if (!sb || !session) throw new Error('Devi aver fatto l\'accesso.');
  if (!navigator.onLine) throw new Error('Per cambiare il tag serve la connessione: va controllato che nessun altro lo usi.');
  const { error } = await sb.from('user_tags').upsert({ user_id: session.user.id, tag, updated_at: new Date().toISOString() }, { onConflict: 'user_id' });
  if (!error) return tag;
  if (error.code === '23505') throw new Error(`#${tag} è già di qualcun altro. Provane un altro.`);
  throw new Error(describe(error));
}

function describe(e) {
  const m = `${e?.code || ''} ${e?.message || e || ''}`;
  if (/42P01|PGRST205|does not exist|schema cache/i.test(m)) return 'Su Supabase mancano le tabelle: esegui supabase/schema.sql nel SQL Editor del progetto.';
  if (/JWT|401|403|row-level/i.test(m)) return 'Supabase ha rifiutato la richiesta: esci e rientra.';
  if (/fetch|network|Failed/i.test(m)) return 'Supabase non risponde. Riprovo alla prossima modifica.';
  return `Errore di sincronizzazione: ${e?.message || e}`;
}

async function syncLists(uid) {
  const DB = app.db();
  DB.lists ||= {}; DB.listsDeleted ||= {};
  const { data: rows, error } = await sb.from('user_lists').select('id, data, deleted, updated_at');
  if (error) throw error;
  let changed = false;
  const remoteTs = {};
  for (const r of rows) {
    const ts = Number(r.updated_at);
    remoteTs[r.id] = ts;
    const local = DB.lists[r.id];
    const localTs = local ? (local.updatedAt || 0) : (DB.listsDeleted[r.id] ?? -1);
    if (ts <= localTs) continue;
    if (r.deleted) {
      if (local) { delete DB.lists[r.id]; changed = true; }
      DB.listsDeleted[r.id] = ts;
    } else if (r.data) {
      DB.lists[r.id] = { ...r.data, id: r.id, updatedAt: ts };
      delete DB.listsDeleted[r.id];
      changed = true;
    }
  }
  const up = [];
  for (const l of Object.values(DB.lists)) {
    const ts = l.updatedAt || 1;
    if (ts > (remoteTs[l.id] ?? -1)) up.push({ user_id: uid, id: l.id, data: { ...l, updatedAt: ts }, deleted: false, updated_at: ts });
  }
  for (const [id, ts] of Object.entries(DB.listsDeleted)) {
    if (!DB.lists[id] && ts > (remoteTs[id] ?? -1)) up.push({ user_id: uid, id, data: null, deleted: true, updated_at: ts });
  }
  for (let i = 0; i < up.length; i += 100) {
    const { error: e } = await sb.from('user_lists').upsert(up.slice(i, i + 100), { onConflict: 'user_id,id' });
    if (e) throw e;
  }
  return changed;
}

/* ---------------- Link pubblici (supabase/006_shares.sql) ----------------
   Un link = una riga di shares con un codice casuale e la copia di quello che si vede.
   La fonte è il server (come il tag): DB.shares è solo la copia locale, { chiave: { token, kind, listId } }
   con chiave 'missing', 'library' o 'list:<id>'. A ogni salvataggio online la copia si rifà e, se è
   cambiata (DB.shareSig, impronta per token), si ricarica. */
const shareKey = (kind, listId) => (kind === 'list' ? `list:${listId}` : kind);
// impronta a 53 bit del testo (cyrb53): basta a capire se la copia è cambiata
function sig(str) {
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const c = str.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + ':' + str.length;
}
const newToken = () => { const b = new Uint8Array(16); crypto.getRandomValues(b); return btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
function shareError(e) {
  const m = `${e?.code || ''} ${e?.message || e || ''}`;
  if (/42P01|PGRST205|PGRST202|does not exist|schema cache|shared_get/i.test(m)) return 'I link pubblici non sono ancora attivi sul server (manca supabase/006_shares.sql).';
  if (/too large|octet_length|check constraint/i.test(m)) return 'Troppi dati per un link: la libreria è enorme.';
  return describe(e);
}

export async function createShare(kind, listId, data) {
  if (!sb || !session) throw new Error('Devi aver fatto l\'accesso.');
  if (!navigator.onLine) throw new Error('Per creare il link serve la connessione.');
  const DB = app.db(), body = JSON.stringify(data);
  const row = { token: newToken(), user_id: session.user.id, kind, list_id: kind === 'list' ? listId : null, data, updated_at: Date.now() };
  let { error } = await sb.from('shares').insert(row);
  if (error?.code === '23505') {
    // c'era già (creato da un altro dispositivo): si usa quello, con la copia di adesso
    let q = sb.from('shares').select('token').eq('kind', kind);
    q = kind === 'list' ? q.eq('list_id', listId) : q.is('list_id', null);
    const { data: old, error: e2 } = await q.maybeSingle();
    if (e2 || !old) throw new Error(shareError(e2 || error));
    row.token = old.token;
    ({ error } = await sb.from('shares').update({ data, updated_at: Date.now() }).eq('token', row.token));
  }
  if (error) throw new Error(shareError(error));
  DB.shares ||= {}; DB.shareSig ||= {};
  DB.shares[shareKey(kind, listId)] = { token: row.token, kind, listId: row.list_id };
  DB.shareSig[row.token] = sig(body);
  app.persist();
  return row.token;
}

export async function deleteShare(token) {
  if (!sb || !session) throw new Error('Devi aver fatto l\'accesso.');
  if (!navigator.onLine) throw new Error('Per revocare il link serve la connessione.');
  const { error } = await sb.from('shares').delete().eq('token', token);
  if (error) throw new Error(shareError(error));
  const DB = app.db();
  for (const [k, s] of Object.entries(DB.shares || {})) if (s.token === token) delete DB.shares[k];
  if (DB.shareSig) delete DB.shareSig[token];
  app.persist();
}

// Lettura pubblica: funziona anche senza account. null = link inesistente o revocato.
export async function getShared(token) {
  if (!sb) throw new Error('Non riesco a raggiungere Cardinal. Controlla la connessione e riprova.');
  const { data, error } = await sb.rpc('shared_get', { p_token: token });
  if (error) throw new Error(/fetch|network|Failed/i.test(error.message || '') ? 'Non riesco a raggiungere Cardinal. Controlla la connessione e riprova.' : shareError(error));
  return data || null;
}

async function syncShares() {
  const DB = app.db();
  const { data: rows, error } = await sb.from('shares').select('token, kind, list_id');
  if (error) throw error;
  const before = JSON.stringify(DB.shares || {});
  const shares = {}, sigs = DB.shareSig || {};
  for (const r of rows) {
    if (r.kind === 'list' && !DB.lists[r.list_id]) {
      // lista eliminata: il link va via (dopo un minuto, così "Annulla" fa in tempo a riportarla)
      const gone = DB.listsDeleted[r.list_id];
      if (gone && Date.now() - gone > 60000) { await sb.from('shares').delete().eq('token', r.token); delete sigs[r.token]; }
      continue;
    }
    shares[shareKey(r.kind, r.list_id)] = { token: r.token, kind: r.kind, listId: r.list_id };
    const data = app.shareData(r.kind, r.list_id);
    if (!data) continue;
    const s = sig(JSON.stringify(data));
    if (sigs[r.token] === s) continue;
    const { error: e } = await sb.from('shares').update({ data, updated_at: Date.now() }).eq('token', r.token);
    if (e) throw e;
    sigs[r.token] = s;
  }
  for (const t of Object.keys(sigs)) if (!rows.some(r => r.token === t)) delete sigs[t];
  DB.shares = shares; DB.shareSig = sigs;
  return JSON.stringify(shares) !== before;
}

async function run() {
  const uid = session.user.id;
  const startedAt = Date.now();
  const DB = app.db();
  let changed = false;

  // 1. scarico tutte le serie dell'account e le unisco a quelle di qui
  const { data: rows, error } = await sb.from('series').select('id, data, deleted, updated_at');
  if (error) throw error;
  // volumi cambiati senza passare da touch: prendono l'ora dell'ultima modifica della serie
  for (const s of Object.values(DB.series)) stampVols(s, s.updatedAt || s.addedAt || 1);
  const remoteTs = {};
  for (const r of rows) {
    const ts = Number(r.updated_at);
    remoteTs[r.id] = ts;
    const local = DB.series[r.id];
    const localTs = local ? (local.updatedAt || local.addedAt || 0) : (DB.deleted[r.id] ?? -1);
    if (r.deleted || !r.data) {
      // serie tolta: vince la più recente tra la rimozione e l'ultima modifica di qui
      if (r.deleted && ts > localTs) {
        if (local) { delete DB.series[r.id]; changed = true; }
        DB.deleted[r.id] = ts;
      }
      continue;
    }
    if (!local) {
      if (ts > localTs) { DB.series[r.id] = { ...r.data, updatedAt: ts }; delete DB.deleted[r.id]; changed = true; }
      continue;
    }
    if (ts === localTs) continue; // stessa versione
    // c'è da tutte e due le parti: volumi uniti uno per uno, il resto dalla copia più recente
    const merged = mergeSeries(local, { ...r.data, updatedAt: ts });
    if (differs(merged, r.data)) merged.updatedAt = Math.max(merged.updatedAt, ts + 1); // online manca qualcosa: si ricarica al passo 2
    if (differs(merged, local)) { DB.series[r.id] = merged; changed = true; }
    else local.updatedAt = merged.updatedAt;
  }

  // 2. carico quello che qui è più recente che online
  const up = [];
  for (const s of Object.values(DB.series)) {
    const ts = s.updatedAt || s.addedAt || 1;
    if (ts > (remoteTs[s.id] ?? -1)) up.push({ user_id: uid, id: Number(s.id), data: { ...s, updatedAt: ts }, deleted: false, updated_at: ts });
  }
  for (const [id, ts] of Object.entries(DB.deleted)) {
    if (!DB.series[id] && ts > (remoteTs[id] ?? -1)) up.push({ user_id: uid, id: Number(id), data: null, deleted: true, updated_at: ts });
  }
  for (let i = 0; i < up.length; i += 200) {
    const { error: e } = await sb.from('series').upsert(up.slice(i, i + 200), { onConflict: 'user_id,id' });
    if (e) throw e;
  }

  // 3. impostazioni: un'unica riga, vince la più recente
  const { data: st, error: e2 } = await sb.from('user_settings').select('data, updated_at').maybeSingle();
  if (e2) throw e2;
  const rts = st ? Number(st.updated_at) : -1;
  const lts = DB.settingsAt || 0;
  if (rts > lts) { app.setSettings(st.data, rts); changed = true; }
  else if (lts > rts || !st) {
    const { error: e3 } = await sb.from('user_settings').upsert({ user_id: uid, data: DB.settings, updated_at: lts || 1 }, { onConflict: 'user_id' });
    if (e3) throw e3;
  }

  // 3b. liste con nome (supabase/005_lists.sql): come le serie. Se la tabella non c'è ancora, il resto va avanti.
  try {
    if (await syncLists(uid)) changed = true;
    state.listsError = null;
  } catch (e) { state.listsError = describe(e); }

  // 4. tag: la fonte è il server. Se la tabella non c'è ancora, il resto della sincronizzazione funziona lo stesso.
  try {
    const tag = await ensureTag(uid);
    if (DB.tag !== tag) { DB.tag = tag; changed = true; }
    state.tagError = null;
  } catch (e) { state.tagError = describe(e); }

  // 5. link pubblici: si rifà la copia di quello che mostrano (dopo il tag, che ci va dentro).
  // Se le liste non si sono sincronizzate non si tocca niente: una lista che manca non vuol dire eliminata.
  if (!state.listsError) {
    try {
      if (await syncShares()) changed = true;
      state.sharesError = null;
    } catch (e) { state.sharesError = shareError(e); }
  }

  DB.syncedAt = startedAt; // tutto quello modificato prima di questo momento ora è anche online
  app.persist();
  return changed;
}
