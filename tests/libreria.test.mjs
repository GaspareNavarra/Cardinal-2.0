// Libreria: ordine, aspetto, pannello dell'ordine su telefono, filtro.
import { series, range } from './harness.mjs';

const D = 86400000, now = Date.now();
const SEED = {
  1: series(1, 'Bravo', [1, 2, 3], 10, { addedAt: now - 3 * D, updatedAt: now - 3 * D }),
  2: series(2, 'Alpha', range(5), 5, { addedAt: now - 1 * D, updatedAt: now - 1 * D }),
  3: series(3, 'Charlie', [1], 20, { addedAt: now - 2 * D, updatedAt: now - 2 * D }),
};
const order = p => p.$$eval('#shelves .run', r => r.map(x => x.dataset.id).join(','));

export default {
  'ordine: recenti, poi alfabetico dal pannello del telefono': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1600);
    t.check('recenti per primi', (await order(p)) === '2,3,1', await order(p));
    await p.click('#lib-opts'); await t.wait(500);
    t.check('pannello ordine aperto', await p.$eval('dialog.sort-dlg', d => d.open));
    const picked = await p.evaluate(() => { const b = [...document.querySelectorAll('.sort-dlg button')].find(x => /alfabetic/i.test(x.textContent)); b?.click(); return !!b; });
    t.check('voce alfabetico trovata', picked);
    await t.wait(300);
    await p.click('.sort-dlg .btn.primary'); await t.wait(900);
    t.check('pannello chiuso', !(await p.$('dialog.sort-dlg')));
    t.check('ordine alfabetico', (await order(p)) === '2,1,3', await order(p));
    t.check('ordine ricordato', (await db()).settings.libSort === 'alpha', (await db()).settings.libSort);
  },
  'aspetto: solo dorsi e con copertine': async t => {
    const { p, go } = await t.open({ seed: SEED, settings: { faceOut: true, spineArt: true } });
    await go('#/'); await t.wait(1600);
    t.check('copertine in vetrina', !!(await p.$('#shelves .face')));
    await p.click('[data-look="plain"]'); await t.wait(1100);
    t.check('senza copertine', !(await p.$('#shelves .face')));
    t.check('scaffale visibile alla fine', (await p.$eval('#shelves', e => getComputedStyle(e).opacity)) === '1');
  },
  'filtro per titolo, e si svuota uscendo': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1280, height: 900 });
    await go('#/'); await t.wait(1600);
    const f = await p.$('#lib-filter, input[type="search"]');
    t.check('campo del filtro', !!f);
    if (!f) return;
    await f.type('cha'); await t.wait(600);
    const vis = await p.$$eval('#shelves .run', r => r.filter(x => x.offsetParent).map(x => x.dataset.id));
    t.check('resta solo Charlie', vis.join() === '3', vis);
    await p.evaluate(() => { location.hash = '#/cerca'; }); await t.wait(1200);
    await p.evaluate(() => { location.hash = '#/'; }); await t.wait(1400);
    const v = await p.$eval('#lib-filter, input[type="search"]', e => e.value);
    t.check('filtro vuoto al ritorno', v === '', v);
  },
  'segnare un volume dalla scheda': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/manga/1'); await t.wait(1800);
    const slot = await p.$('.vt[data-n="4"]');
    t.check('slot del volume 4', !!slot);
    if (!slot) return;
    await p.evaluate(() => (document.querySelector('.vt[data-n="4"]')).scrollIntoView({ block: 'center' })); await t.wait(200);
    await slot.click(); await t.wait(700);
    t.check('volume 4 posseduto', (await db()).series[1].owned.includes(4), (await db()).series[1].owned);
  },
  'segnare tanti volumi trascinando, col mouse e col dito': async t => {
    const { p, go, db } = await t.open({ seed: SEED, width: 1280, height: 900 });
    await go('#/manga/1'); await t.wait(1800);
    const at = n => p.$eval(`.vt[data-n="${n}"]`, e => { e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    const a = await at(5), b = await at(8);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(b.x, b.y, { steps: 8 });
    t.check('anteprima mentre trascini', await p.$$eval('.vt.paint', x => x.length) === 4);
    await p.mouse.up(); await t.wait(700);
    t.check('dal 5 all\'8 segnati in un colpo', (await db()).series[1].owned.join() === '1,2,3,5,6,7,8', (await db()).series[1].owned);
    // di nuovo dal 6 al 7: erano segnati, quindi si tolgono
    const c = await at(6), d = await at(7);
    await p.mouse.move(c.x, c.y); await p.mouse.down(); await p.mouse.move(d.x, d.y, { steps: 6 }); await p.mouse.up(); await t.wait(700);
    t.check('partendo da uno segnato si tolgono', (await db()).series[1].owned.join() === '1,2,3,5,8', (await db()).series[1].owned);
    // col dito: tenere premuto, poi scorrere
    const cdp = await p.target().createCDPSession();
    const e9 = await at(9), e10 = await at(10);
    const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt.x, y: pt.y }] : [] });
    await touch('touchStart', e9); await t.wait(450); await touch('touchMove', { x: (e9.x + e10.x) / 2, y: e9.y }); await touch('touchMove', e10); await t.wait(100); await touch('touchEnd'); await t.wait(700);
    t.check('col dito: 9 e 10 segnati', (await db()).series[1].owned.join() === '1,2,3,5,8,9,10', (await db()).series[1].owned);
  },
};
