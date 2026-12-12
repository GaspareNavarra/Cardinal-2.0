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
  "benvenuto: lo scaffale d'esempio si tocca": async t => {
    const { p, go } = await t.open({ signedIn: false, width: 1440, height: 900 });
    await go('#/benvenuto'); await t.wait(1800);
    { const n = await p.$$eval('#wl-shelves .run', r => r.length), w = await p.$eval('.wl-demo', e => e.clientWidth); t.check('quattro serie su un portatile', n === 4, { n, w }); }
    const spy = '#wl-shelves .run[data-k="1"]';
    t.check('Spy x Family a 12 su 13', (await p.$eval(`${spy} .tag-n`, e => e.textContent)) === '12/13');
    t.check('il volume che manca pulsa', !!(await p.$(`${spy} .spine:nth-child(13) .wl-ping`)));
    await p.click(`${spy} .spine:nth-child(13)`); await t.wait(300);
    t.check("segnato: 13 su 13 con l'oro", (await p.$eval(`${spy} .tag-n`, e => e.textContent)) === '13/13' && !!(await p.$(`${spy} .medal.au`)));
    t.check('statistiche aggiornate', (await p.$eval('#wl-stats', e => e.textContent)).includes('1 oro'));
    await p.click('[data-wm="read"]'); await t.wait(200);
    await p.click(`${spy} .spine:nth-child(7)`); await t.wait(300);
    t.check('letto il 7', (await p.$eval(`${spy} .spine:nth-child(7)`, e => e.classList.contains('read'))));
    await p.click('.wl-sw[data-hex="#5CE1E6"]'); await t.wait(100);
    t.check('colore provato', (await p.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))) === '#5CE1E6');
    await p.click('#wl-reset'); await t.wait(200);
    t.check('ricomincia', (await p.$eval(`${spy} .tag-n`, e => e.textContent)) === '12/13');
    await p.$eval('.wl-card', e => e.scrollIntoView({ block: 'center' })); await t.wait(1500);
    const c = await p.$eval('.wl-card', e => { const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
    await p.mouse.move(c.x, c.y); await p.mouse.move(c.x + 20, c.y + 10, { steps: 5 }); await t.wait(500);
    t.check('la scheda resta visibile sotto il mouse', (await p.$eval('.wl-card', e => getComputedStyle(e).opacity)) === '1');
    await p.evaluate(() => { location.hash = '#/accesso'; }); await t.wait(900);
    t.check('uscendo torna il colore di prima', (await p.evaluate(() => document.documentElement.style.getPropertyValue('--accent'))) === '#9D8CFF');
  },
  'benvenuto: sul telefono tre serie, niente pagina larga': async t => {
    const { p, go } = await t.open({ signedIn: false });
    await go('#/benvenuto'); await t.wait(1800);
    t.check('tre serie', (await p.$$('#wl-shelves .run')).length === 3);
    t.check('niente scorrimento di lato', !(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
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
  'telefono: niente zoom e in orizzontale chiede di girarlo': async t => {
    const { p, go } = await t.open({ width: 390, height: 844 });
    await go('#/'); await t.wait(1200);
    const vp = await p.$eval('meta[name=viewport]', m => m.content);
    t.check('zoom bloccato', vp.includes('user-scalable=no') && vp.includes('maximum-scale=1'), vp);
    t.check('in verticale niente telo', await p.$eval('.turn', e => getComputedStyle(e).display === 'none'));
    await p.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true, isLandscape: true }); await t.wait(400);
    t.check('in orizzontale il telo copre tutto', await p.$eval('.turn', e => { const r = e.getBoundingClientRect(); return getComputedStyle(e).display !== 'none' && r.width >= 844 && r.height >= 390; }));
    await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true }); await t.wait(400);
    t.check('rigirato, sparisce', await p.$eval('.turn', e => getComputedStyle(e).display === 'none'));
  },
};
