// Cardinal: titoli e volumi di una serie.
import { DB } from './state.js';
import { itOf } from './italia.js';

/* ---------------- Utilità ---------------- */


export const titleOf = s => (DB.settings.titles === 'english' ? (s.titleEnglish || s.titleRomaji) : (s.titleRomaji || s.titleEnglish)) || s.titleNative || 'Senza titolo';
export const altTitleOf = s => (DB.settings.titles === 'english' ? s.titleRomaji : s.titleEnglish);
// volumi della serie: quelli scritti da te, altrimenti quelli usciti in Italia (Wikipedia), altrimenti quelli di AniList
export const baseVolumes = s => itOf(s.id)?.vols ?? s.apiVolumes ?? null;
export const totalOf = s => s.totalOverride ?? baseVolumes(s);
export const ownedOf = id => DB.series[id]?.owned || [];
export const slotsOf = s => Math.max(totalOf(s) || 0, ...(s.owned?.length ? s.owned : [0]));
export const volWord = n => (n === 1 ? 'volume' : 'volumi');
