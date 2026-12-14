// Riepiloghi (wrapped): date di uscita, numeri dallo storico dei volumi, sezione del profilo, archivio, schede e card.
import { series, tap } from './harness.mjs';

const T = (y, m, d = 10) => new Date(y, m, d, 12).getTime();
// storico tutto nel 2024 e 2025: le edizioni sono le stesse qualunque sia la data di oggi
const SEED = {
  1: series(1, 'Frieren', [1, 2, 3], 10, { genres: ['Fantasy'], authors: ['Kanehito Yamada'], read: [1], addedAt: T(2024, 5, 1),
    vt: { owned: { 1: T(2025, 0, 5), 2: T(2025, 2, 1), 3: T(2024, 5, 1) }, read: { 1: T(2025, 2, 10) } } }),
  2: series(2, 'Monster', [1, 2], 18, { genres: ['Mystery'], authors: ['Naoki Urasawa'], addedAt: T(2024, 9, 1),
    vt: { owned: { 1: T(2024, 9, 1), 2: T(2024, 9, 2) } } }),
};
const DATA = (p, fn, arg) => p.evaluate(async (fn, arg) => { const m = await import('/js/wrapped.js'); const st = await import('/js/state.js'); return new Function('m', 'st', 'arg', fn)(m, st, arg); }, fn, arg);

export default {
  'date di uscita: primo lunedì di luglio e di dicembre': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1000);
    const r = await DATA(p, `
      const d = x => { const z = new Date(x); return z.getFullYear() + '-' + (z.getMonth() + 1) + '-' + z.getDate() + ' ' + z.getDay(); };
      const ids = now => m.editions(now).map(e => e.id).join(',');
      const e = m.edition(2026, 'estate');
      return {
        dic26: d(m.firstMonday(2026, 11)), lug27: d(m.firstMonday(2027, 6)), dic24: d(m.firstMonday(2024, 11)), dic25: d(m.firstMonday(2025, 11)),
        estTo: d(e.to), estFrom: d(e.from), annoTo: d(m.edition(2026, 'anno').to),
        before: ids(new Date(2025, 10, 30).getTime()), after: ids(new Date(2025, 11, 1, 9).getTime()), early: ids(new Date(2024, 5, 30).getTime()),
        next: m.nextEdition(new Date(2025, 10, 30).getTime()).id, next2: m.nextEdition(new Date(2025, 11, 2).getTime()).id,
      };`);
    t.check('primo lunedì', r.dic26 === '2026-12-7 1' && r.lug27 === '2027-7-5 1' && r.dic24 === '2024-12-2 1' && r.dic25 === '2025-12-1 1', r);
    t.check('estate = gennaio-giugno, anno = tutto', r.estFrom === '2026-1-1 4' && r.estTo === '2026-6-30 2' && r.annoTo === '2026-12-31 4', r);
    t.check('prima del lunedì l\'anno non è uscito', r.before === '2025-estate,2024-anno,2024-estate', r);
    t.check('dal lunedì sì', r.after === '2025-anno,2025-estate,2024-anno,2024-estate', r);
    t.check('niente edizioni prima della libreria', r.early === '', r);
    t.check('la prossima', r.next === '2025-anno' && r.next2 === '2026-estate', r);
  },

  'numeri dallo storico dei volumi': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1000);
    const r = await DATA(p, `
      const c = (Y, k) => m.computeWrapped(m.edition(Y, k), Date.now());
      const a = c(2025, 'anno'), e = c(2025, 'estate'), b = c(2024, 'anno');
      return { a: [a.acq, a.read, a.acqM[0], a.acqM[2], a.rdM[2], a.fresh, a.top[0].title, a.genre.name, a.days, a.streak, a.persona.id],
        e: [e.acq, e.read, e.acqM.length], b: [b.acq, b.read, b.fresh, b.top[0].title, b.streak] };`);
    t.check('anno 2025: entrati, letti, mesi', JSON.stringify(r.a) === JSON.stringify([2, 1, 1, 1, 1, 0, 'Frieren', 'Fantasy', 3, 1, 'esordiente']), r.a);
    t.check('estate 2025: sei mesi', JSON.stringify(r.e) === JSON.stringify([2, 1, 6]), r.e);
    t.check('anno 2024: serie nuove e giorni di fila', JSON.stringify(r.b) === JSON.stringify([3, 0, 2, 'Monster', 2]), r.b);
  },

  'un riepilogo finito si ferma: togliere una serie non lo cambia': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1000);
    const r = await DATA(p, `
      const e = m.edition(2025, 'anno');
      const d1 = m.wrappedData(e);
      st.bury('1'); st.save();
      const d2 = m.wrappedData(e), live = m.computeWrapped(e);
      return { d1: d1.acq, d2: d2.acq, live: live.acq };`);
    t.check('salvato e uguale', r.d1 === 2 && r.d2 === 2 && r.live === 0, r);
    t.check('va online con le impostazioni', !!(await db()).settings.wrapped?.['2025-anno']);
  },

  'profilo: ultimi 3, archivio con la ricerca per periodo': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1800);
    const tiles = await p.$$eval('.prof-wr [data-wr]', b => b.map(x => x.dataset.wr));
    t.check('i 3 più recenti', tiles.join(',') === '2025-anno,2025-estate,2024-anno', tiles);
    t.check('il più recente in evidenza, gli altri a striscia', (await p.$eval('.wr-hero', b => b.dataset.wr)) === '2025-anno' && (await p.$$('.wr-strip .wr-new')).length === 2);
    t.check('in cima al profilo', await p.$eval('.prof-rest', r => r.firstElementChild.classList.contains('prof-wr')));
    await tap(p, '#wr-all'); await p.waitForSelector('dialog.wr-dlg[open]'); await t.wait(300);
    const n = () => p.$$eval('.wr-dlg #wa-list [data-wr]', b => b.map(x => x.dataset.wr).join(','));
    t.check('tutti e 4', (await n()) === '2025-anno,2025-estate,2024-anno,2024-estate', await n());
    await p.click('.wr-dlg [data-k="estate"]'); await t.wait(100);
    t.check('solo estate', (await n()) === '2025-estate,2024-estate', await n());
    await p.select('#wa-from', '2025'); await t.wait(100);
    t.check('dal 2025', (await n()) === '2025-estate', await n());
    await p.select('#wa-to', '2024'); await t.wait(100);
    t.check('anni invertiti: va bene lo stesso', (await n()) === '2025-estate,2024-estate', await n());
    await p.click('.wr-dlg [data-k="anno"]'); await t.wait(100);
    t.check('anno', (await n()) === '2025-anno,2024-anno', await n());
    await p.keyboard.press('Escape'); await t.wait(500);
  },

  'schede del riepilogo e card da condividere': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1800);
    await tap(p, '.prof-wr [data-wr="2025-anno"]'); await p.waitForSelector('dialog.yr-dlg[open]'); await t.wait(500);
    const vs = await p.$$eval('.yr-slide', s => s.map(x => x.dataset.v));
    t.check('schede', vs[0] === 'intro' && vs.includes('acq') && vs.includes('top') && vs.at(-2) === 'persona' && vs.at(-1) === 'card', vs);
    t.check('titolo', (await p.$eval('.yr-slide h2', h => h.textContent)) === 'Il tuo 2025');
    await p.keyboard.press('ArrowRight'); await t.wait(300);
    const s1 = await p.$eval('.yr-slide:not([hidden])', s => s.textContent.replace(/\s+/g, ' '));
    t.check('entrati nel 2025', s1.includes('Entrati in libreria') && s1.includes(' 2 ') || s1.includes('libreria2'), s1);
    await p.keyboard.press('ArrowLeft'); await t.wait(300);
    t.check('si torna indietro', await p.$eval('.yr-slide:not([hidden])', s => s.dataset.i === '0'));
    for (let k = 0; k < vs.length; k++) { await p.keyboard.press('ArrowRight'); await t.wait(60); }
    t.check('ultima scheda con Condividi', !!(await p.$('.yr-slide:not([hidden]) #yr-share')));
    await p.waitForSelector('#yr-card-img:not([hidden])', { timeout: 8000 });
    const size = await p.$eval('#yr-card-img', i => [i.naturalWidth, i.naturalHeight]);
    t.check('card verticale 1080 × 1920', size[0] === 1080 && size[1] === 1920, size);
    await p.keyboard.press('Escape'); await t.wait(600);
    await go('#/'); await t.wait(900); await go('#/profilo'); await t.wait(1500);
    t.check('visto e uscito da più di 30 giorni: non più in evidenza', !(await p.$('.wr-hero')) && (await p.$$eval('.wr-strip [data-wr]', b => b[0].dataset.wr)) === '2025-anno');
  },
};
