// Liste con nome, volumi mancanti e Da comprare.
import { series, range, tap, plain } from './harness.mjs';

const SEED = { 30002: series(30002, 'Berserk', range(10), 41), 30001: series(30001, 'Monster', range(18), 18) };
const hideToast = p => p.evaluate(() => document.querySelector('.toast')?.classList.remove('show'));

export default {
  'lista nuova e voce dalla scheda': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/liste'); await t.wait(1400);
    await p.click('#lst-new'); await p.type('#lst-name', 'Regali'); await p.keyboard.press('Enter'); await t.wait(900);
    t.check('pagina della lista nuova', (await p.$eval('h1', h => h.textContent)).includes('Regali'));
    await go('#/manga/30642'); await t.wait(1600);
    await tap(p, '#to-list'); await t.wait(500);
    await p.click('[data-dm="some"]'); await p.$eval('#dl-v', i => { i.value = ''; }); await p.type('#dl-v', '2, 4-6');
    await p.click('.dl-pick:not(.dl-buy)'); await t.wait(600);
    const l = Object.values((await db()).lists).find(x => x.name === 'Regali');
    t.check('voce con i volumi scritti', JSON.stringify(l?.items[0]?.vols) === '[2,4,5,6]', l?.items);
  },
  'volumi mancanti': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/liste/mancanti'); await t.wait(1400);
    const ids = await p.$$eval('.lst-item [data-buy]', b => b.map(x => x.dataset.buy));
    t.check('solo Berserk manca di qualcosa', ids.join() === '30002', ids);
  },
  'da comprare: carrello, prezzo, totale, preso e annulla, testo': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/liste/mancanti'); await t.wait(1400);
    await tap(p, '[data-buy="30002"]'); await t.wait(500);
    t.check('carrello acceso', await p.$eval('[data-buy="30002"]', b => b.classList.contains('on')));
    let d = await db();
    t.check('31 volumi da comprare', d.lists.dacomprare?.items[0]?.vols.length === 31, d.lists.dacomprare?.items[0]?.vols);
    await go('#/liste'); await t.wait(1000);
    t.check('scheda in Liste', (await p.$eval('.lst-buy small', e => e.textContent)).includes('31'));
    t.check('non tra le liste con nome', !(await p.$('.lst-grid .lst-card[href="#/liste/dacomprare"]')));
    await go('#/liste/dacomprare'); await t.wait(1200);
    await tap(p, '[data-price]'); await p.type('[data-price]', '5,9'); await p.keyboard.press('Enter'); await t.wait(500);
    const sum = plain(await p.$eval('#buy-sum', e => e.textContent));
    t.check('totale 182,90 €', sum.includes('182,90'), sum);
    await hideToast(p);
    await p.evaluate(() => document.querySelector('.buy-v[data-n="11"]').scrollIntoView({ block: 'center' })); await t.wait(150);
    await p.click('.buy-v[data-n="11"]'); await t.wait(600);
    d = await db();
    t.check('volume 11 in libreria', d.series[30002].owned.includes(11));
    t.check('e fuori dalla lista', !d.lists.dacomprare.items[0].vols.includes(11));
    await p.click('#toast button'); await t.wait(600);
    d = await db();
    t.check('annulla: fuori dalla libreria', !d.series[30002].owned.includes(11));
    t.check('annulla: di nuovo in lista, prezzo tenuto', d.lists.dacomprare.items[0].vols.includes(11) && d.lists.dacomprare.items[0].price === 590, d.lists.dacomprare.items[0]);
    const txt = await p.evaluate(async () => { let out = ''; navigator.clipboard.writeText = async s => { out = s; }; document.querySelector('#lst-copy').click(); await new Promise(r => setTimeout(r, 150)); return out; }).then(plain);
    t.check('testo copiato', txt === 'Da comprare\n\n• Berserk: volumi 11–41 (5,90 € l\'uno)\n\nTotale: 182,90 €', txt);
  },
  'da comprare dalla scheda di una serie nuova': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/manga/87216'); await t.wait(1600);
    await tap(p, '#to-list'); await t.wait(500);
    t.check('Da comprare è la prima voce', await p.$eval('.dl-pick', b => b.classList.contains('dl-buy')));
    await p.click('[data-dm="some"]'); await p.$eval('#dl-v', i => { i.value = ''; }); await p.type('#dl-v', '1-3');
    await p.click('.dl-pick.dl-buy'); await t.wait(600);
    const it = (await db()).lists.dacomprare?.items.find(i => i.id === 87216);
    t.check('Frieren 1-3 da comprare', JSON.stringify(it?.vols) === '[1,2,3]', it);
    t.check('ma non in libreria', !(await db()).series[87216]);
  },
};
