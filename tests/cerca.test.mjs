// Cerca: suggerimenti, ricerca, aggiunta veloce alla libreria, apertura della scheda.
import { series } from './harness.mjs';

export default {
  'ricerca e aggiunta veloce': async t => {
    const { p, go, db } = await t.open({ seed: { 30001: series(30001, 'Monster', [1], 18) } });
    await go('#/cerca'); await t.wait(1800);
    t.check('suggerimenti senza ricerca', (await p.$$eval('#view .card', c => c.length)) > 0);
    await p.type('#q', 'berserk'); await t.wait(1800);
    const titles = await p.$$eval('#view .card .card-t', c => c.map(x => x.textContent));
    t.check('risultato Berserk', titles.includes('Berserk'), titles);
    await p.click('[data-add="30002"]'); await t.wait(800);
    t.check('Berserk in libreria', !!(await db()).series[30002]);
  },
  'serie già in libreria: niente pulsante più': async t => {
    const { p, go } = await t.open({ seed: { 30001: series(30001, 'Monster', [1, 2], 18) } });
    await go('#/cerca'); await t.wait(1200);
    await p.type('#q', 'monster'); await t.wait(1800);
    t.check('segno "in libreria"', !!(await p.$('.owned-badge')));
    t.check('niente aggiunta veloce per Monster', !(await p.$('[data-add="30001"]')));
  },
  'dal risultato alla scheda': async t => {
    const { p, go } = await t.open({});
    await go('#/cerca'); await t.wait(1200);
    await p.type('#q', 'frieren'); await t.wait(1800);
    await p.click('#view a.card[href="#/manga/87216"]'); await t.wait(1600);
    t.check('scheda aperta', (await p.evaluate(() => location.hash)) === '#/manga/87216');
    t.check('titolo della scheda', (await p.evaluate(() => document.querySelector('#view h1')?.textContent || '')).includes('Frieren'));
  },
};
