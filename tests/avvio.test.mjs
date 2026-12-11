// Avvio, accesso obbligatorio e giro di tutte le pagine.
import { series, range } from './harness.mjs';

const SEED = { 30002: series(30002, 'Berserk', range(10), 41), 30001: series(30001, 'Monster', range(18), 18) };
const PAGES = ['#/cerca', '#/liste', '#/liste/mancanti', '#/liste/dacomprare', '#/sistema', '#/novita', '#/profilo', '#/manga/30002', '#/'];

export default {
  'senza account: benvenuto, niente dati della libreria': async t => {
    const { p, go } = await t.open({ signedIn: false }); const wait = t.wait;
    await go('#/'); await wait(1500);
    t.check('indirizzo del benvenuto', (await p.evaluate(() => location.hash)) === '#/benvenuto');
    t.check('nessuna serie a schermo', !(await p.evaluate(() => document.body.innerText.includes('Berserk'))));
    await go('#/profilo'); await wait(1000);
    t.check('le pagine private rimandano fuori', ['#/benvenuto', '#/accesso'].includes(await p.evaluate(() => location.hash)));
  },
  'con account: libreria con le serie': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1800);
    const runs = await p.$$eval('#shelves .run', r => r.map(x => x.dataset.id));
    t.check('due serie sugli scaffali', runs.length === 2, runs);
    t.check('niente pannello novità (già viste)', !(await p.$('dialog.news-dlg')));
  },
  'tutte le pagine si aprono e mostrano qualcosa': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1500);
    for (const h of PAGES) {
      await p.evaluate(h => { location.hash = h; }, h); await t.wait(1300);
      const info = await p.evaluate(() => {
        const v = document.querySelector('#view');
        return { text: (v?.innerText || '').trim().length, op: v ? getComputedStyle(v).opacity : null, ghost: !!document.querySelector('.page-ghost'), over: document.documentElement.scrollWidth > innerWidth };
      });
      t.check(`${h}: ha contenuto`, info.text > 10, info);
      t.check(`${h}: visibile a fine cambio`, info.op === '1' && !info.ghost, info);
      t.check(`${h}: niente fuori schermo in larghezza`, !info.over);
    }
  },
  'computer largo: stesse pagine senza errori': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1440, height: 900 });
    await go('#/'); await t.wait(1500);
    for (const h of PAGES) { await p.evaluate(h => { location.hash = h; }, h); await t.wait(1100); }
    t.check('niente fuori schermo', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  },
};
