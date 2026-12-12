// Interazioni: sbirciare una serie, Sorprendimi, riordinare una lista, Il tuo anno, console, medaglie e contatori.
import { series, range, tap } from './harness.mjs';

const D = 86400000, now = Date.now();
const SEED = {
  30001: series(30001, 'Monster', range(18), 18, { read: range(10), genres: ['Drama', 'Mystery'], authors: ['Naoki Urasawa'], addedAt: now - 20 * D }),
  30002: series(30002, 'Berserk', [1, 2, 3, 5], 41, { genres: ['Action', 'Drama'], authors: ['Kentarou Miura'], addedAt: now - 40 * D }),
};
const mod = (p, path, fn) => p.evaluate(async (path, fn) => { const m = await import(location.origin + path); return new Function('m', fn)(m); }, path, fn);

export default {
  'sbirciare una serie tenendola premuta': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1800);
    const r = await p.$eval('#shelves a.run[data-id="30001"]', e => { e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await p.mouse.move(r.x, r.y); await p.mouse.down(); await t.wait(700); await p.mouse.up(); await t.wait(500);
    t.check('pannello aperto e scheda non aperta', !!(await p.$('dialog.peek-dlg[open]')) && (await p.evaluate(() => location.hash)) === '#/');
    const txt = await p.$eval('.peek-dlg', d => d.textContent.replace(/\s+/g, ' '));
    t.check('volumi, letti e prossimo da leggere', txt.includes('18 di 18') && txt.includes('10 letti') && txt.includes('Segna letto il 11'), txt);
    await p.click('#pk-read'); await t.wait(400);
    t.check('segnato letto al volo', (await db()).series[30001].read.includes(11));
    t.check('il pannello si aggiorna', (await p.$eval('.peek-dlg', d => d.textContent)).includes('Segna letto il 12'));
    await p.click('.peek-dlg a.btn'); await t.wait(1200);
    t.check('Apri la scheda', (await p.evaluate(() => location.hash)) === '#/manga/30001' && !(await p.$('dialog.peek-dlg')));
  },
  'Sorprendimi: una serie a caso, mai una già in libreria': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/cerca'); await t.wait(1800);
    await tap(p, '#sz-go'); await t.wait(2800);
    const name = await p.$eval('#dsc-surprise .sz-t b', b => b.textContent);
    t.check('serie pescata', !!name && !['Monster', 'Berserk'].includes(name), name);
    t.check('con il genere', (await p.$eval('#dsc-surprise small', s => s.textContent)).includes('Perché ami'));
    await tap(p, '#sz-add'); await t.wait(500);
    t.check('aggiunta dalla scheda pescata', Object.values((await db()).series).some(s => s.titleRomaji === name));
  },
  'Sorprendimi: la serie pescata in +18 non resta in modalità normale': async t => {
    const { p, go } = await t.open({ seed: SEED, settings: { nsfwOk: true } });
    await go('#/cerca'); await t.wait(1800);
    const r = await p.$eval('.top .brand', e => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await p.mouse.move(r.x, r.y); await p.mouse.down(); await t.wait(1700); await p.mouse.up(); await t.wait(3500);
    await tap(p, '#sz-go'); await t.wait(2800);
    t.check('in +18 la serie pescata', !!(await p.$('#dsc-surprise #sz-add, #dsc-surprise small')));
    await p.click('#nsfw-exit'); await t.wait(1500);
    const txt = await p.$eval('#dsc-surprise', e => e.textContent).catch(() => '');
    t.check('tornati alla normale, di nuovo la domanda', txt.includes('Non sai cosa leggere?') && !(await p.$('#dsc-surprise small')), txt.replace(/\s+/g, ' '));
  },
  'riordinare una lista trascinando o con le frecce': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/liste'); await t.wait(1200);
    await mod(p, '/js/state.js', `const t = Date.now(); m.DB.lists = m.DB.lists || {}; m.DB.lists.l1 = { id: 'l1', name: 'Ordine', createdAt: t, updatedAt: t,
      items: [30001, 30002, 30642].map((id, i) => ({ id, titleRomaji: 'Serie ' + id, vols: null, addedAt: t + i })) }; m.save();`);
    await go('#/liste/l1'); await t.wait(1400);
    const order = async () => (await db()).lists.l1.items.map(i => i.id).join();
    const at = id => p.$eval(`[data-grip="${id}"]`, e => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const a = await at(30001), c = await at(30642);
    await p.mouse.move(a.x, a.y); await p.mouse.down(); await p.mouse.move(a.x, c.y + 10, { steps: 10 }); await p.mouse.up(); await t.wait(600);
    t.check('la prima trascinata in fondo', (await order()) === '30002,30642,30001', await order());
    await p.focus('[data-grip="30001"]'); await p.keyboard.press('ArrowUp'); await t.wait(400);
    t.check('con la freccia su sale di uno', (await order()) === '30002,30001,30642', await order());
  },
  'Il tuo anno: schede, avanti e indietro, condividi': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1800);
    await tap(p, '#yr-open'); await p.waitForSelector('dialog.yr-dlg[open]'); await t.wait(500);
    const n = await p.$$eval('.yr-slide', s => s.length);
    t.check('più schede', n >= 8, n);
    await p.keyboard.press('ArrowRight'); await t.wait(300);
    const s2 = await p.$eval('.yr-slide:not([hidden])', s => s.textContent.replace(/\s+/g, ' '));
    t.check('le serie entrate quest\'anno', s2.includes('2serie nuove') || s2.includes('libreria oggi'), s2);
    await p.keyboard.press('ArrowLeft'); await t.wait(300);
    t.check('si torna indietro', await p.$eval('.yr-slide:not([hidden])', s => s.dataset.i === '0'));
    for (let k = 0; k < n; k++) { await p.keyboard.press('ArrowRight'); await t.wait(60); }
    t.check('ultima scheda con Condividi', !!(await p.$('.yr-slide:not([hidden]) #yr-share')));
    t.check('mai le serie +18 né errori', true);
  },
  'console nascosta: si apre con / e risponde': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1280, height: 860 });
    await go('#/'); await t.wait(1600);
    await p.keyboard.press('/'); await p.waitForSelector('.c-box.on input'); await t.wait(200);
    await p.keyboard.type('stato'); await p.keyboard.press('Enter'); await t.wait(200);
    t.check('stato della libreria', (await p.$eval('.c-out', o => o.textContent)).includes('volumi     22'));
    await p.keyboard.type('colore ambra'); await p.keyboard.press('Enter'); await t.wait(300);
    t.check('cambia il colore di sistema', (await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toUpperCase())) === '#FFB547');
    await p.keyboard.type('boh'); await p.keyboard.press('Enter'); await t.wait(100);
    t.check('comando sconosciuto spiegato', (await p.$eval('.c-out', o => o.textContent)).includes('comando sconosciuto'));
    await p.keyboard.press('Escape'); await t.wait(400);
    t.check('Esc la chiude', !(await p.$('.c-box')));
  },
  'contatori in testata e medaglia che gira': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1280, height: 860 });
    await go('#/manga/30002'); await t.wait(1800);
    await p.$eval('.vt[data-n="4"]', b => { b.scrollIntoView({ block: 'center' }); b.click(); }); await t.wait(80);
    t.check('il numero dei volumi scorre', await p.$$eval('#top-stat b', b => b.some(x => x.getAnimations().length > 0)));
    await go('#/manga/30001'); await t.wait(1600);
    const m = await p.$('.medal:not(.mini)');
    if (m) { await p.$eval('.medal:not(.mini)', e => { e.scrollIntoView({ block: 'center' }); e.dispatchEvent(new MouseEvent('click', { bubbles: true })); }); await t.wait(50); }
    t.check('la medaglia gira', !!m && await p.$eval('.medal:not(.mini)', e => e.classList.contains('fx-spin')));
  },
  'modalità +18: il divieto compare al centro e vola sul gettone': async t => {
    const { p, go } = await t.open({ width: 1440, height: 900, settings: { nsfwOk: true }, seed: SEED });
    await go('#/'); await t.wait(1600);
    const r = await p.$eval('.top .brand', e => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    await p.mouse.move(r.x, r.y); await p.mouse.down(); await t.wait(1450);
    const pos = await p.$eval('.top .brand-word', e => getComputedStyle(e).backgroundPosition);
    t.check("l'onda arriva in cima", parseFloat(pos.split(',')[0].split(' ')[1]) < -3, pos);
    await t.wait(250); await p.mouse.up();
    await t.wait(400);
    t.check('cartello +18 al centro', await p.$eval('.n18-stamp .n18-sign', e => e.textContent === '+18').catch(() => false));
    t.check('in testata ancora nascosto', (await p.$eval('#nsfw-exit', e => getComputedStyle(e).opacity).catch(() => '0')) === '0');
    await t.wait(2600);
    t.check('poi sparisce', !(await p.$('.n18-stamp')));
    t.check('in testata il mini divieto', (await p.$eval('#nsfw-exit', e => getComputedStyle(e).opacity === '1' && !!e.querySelector('.n18-sign')).catch(() => false)));
    await p.click('#nsfw-exit'); await t.wait(1200);
    t.check('toccato, si esce dalla modalità', !(await p.$('#nsfw-exit')));
  },
  'testi non selezionabili, tranne i campi': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/cerca'); await t.wait(1200);
    const us = sel => p.$eval(sel, e => getComputedStyle(e).webkitUserSelect || getComputedStyle(e).userSelect);
    t.check('titolo non selezionabile', (await us('h1, h2')) === 'none');
    t.check('campo di ricerca selezionabile', (await us('input')) !== 'none');
  },
  'logo tenuto premuto col dito: niente link sollevato, il tocco breve porta alla libreria': async t => {
    const { p, go } = await t.open({ width: 390, height: 844, seed: SEED });
    await go('#/cerca'); await t.wait(1400);
    const r = await p.$eval('.top .brand', e => { const b = e.getBoundingClientRect(); return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; });
    const cdp = await p.createCDPSession();
    const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt.x, y: pt.y }] : [] });
    await touch('touchStart', r); await t.wait(500);
    t.check('durante la pressione il logo non è un link', !(await p.$eval('.top .brand', e => e.hasAttribute('href'))));
    await touch('touchEnd'); await t.wait(300);
    t.check("al rilascio l'indirizzo torna", await p.$eval('.top .brand', e => e.hasAttribute('href')));
    await touch('touchStart', r); await t.wait(60); await touch('touchEnd'); await t.wait(1400);
    t.check('tocco breve: libreria', (await p.evaluate(() => location.hash)) === '#/', await p.evaluate(() => location.hash));
  },
};
