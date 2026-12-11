// Movimenti: cambio pagina in due tempi, pannelli che sfumano, immagini che compaiono piano, niente barre di scorrimento.
import { series, range } from './harness.mjs';

const SEED = { 1: series(1, 'Alpha', [1, 2], 2), 2: series(2, 'Bravo', range(3), 5) };

export default {
  'cambio pagina: prima esce la vecchia, poi entra la nuova': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1600);
    const samples = await p.evaluate(async () => {
      location.hash = '#/sistema';
      const out = [];
      const t0 = performance.now();
      while (performance.now() - t0 < 1100) {
        await new Promise(r => requestAnimationFrame(r));
        const g = document.querySelector('.page-ghost');
        out.push({ t: performance.now() - t0, ghost: g ? +getComputedStyle(g).opacity : null, view: +getComputedStyle(document.querySelector('#view')).opacity });
      }
      return out;
    });
    // dal primo fotogramma in cui il cambio è partito (prima c'è ancora la pagina vecchia, da sola)
    const start = samples.findIndex(s => s.ghost != null);
    const early = samples.slice(Math.max(0, start)).filter(s => s.t < samples[Math.max(0, start)].t + 250);
    t.check('la vecchia sfuma per prima', early.some(s => s.ghost != null && s.ghost < 1 && s.ghost > 0), early.slice(0, 5));
    t.check('la nuova resta invisibile mentre la vecchia esce', early.every(s => s.view < 0.05), early.map(s => s.view));
    const end = samples.at(-1);
    t.check('alla fine: nuova visibile e vecchia tolta', end.view === 1 && end.ghost === null, end);
  },
  'pannelli: entrano ed escono in dissolvenza': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1600);
    await p.click('#lib-opts'); await t.wait(500);
    t.check('pannello aperto', await p.$eval('dialog.sort-dlg', d => d.open));
    await p.keyboard.press('Escape'); await t.wait(60);
    t.check('Esc: prima sfuma (ancora aperto)', await p.$eval('dialog.sort-dlg', d => d.open && d.classList.contains('closing')));
    await t.wait(500);
    t.check('poi tolto', !(await p.$('dialog.sort-dlg')));
  },
  'pannelli: la pagina sotto non scorre e un tocco fuori li chiude': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1600);
    await p.click('#lib-opts'); await t.wait(500);
    t.check('pagina sotto bloccata', await p.evaluate(() => getComputedStyle(document.documentElement).overflow === 'hidden'));
    await p.mouse.click(6, 836); await t.wait(500);
    t.check('tocco fuori: chiuso', !(await p.$('dialog.sort-dlg')));
    t.check('la pagina torna a scorrere', await p.evaluate(() => getComputedStyle(document.documentElement).overflow !== 'hidden'));
    await p.click('#lib-opts'); await t.wait(500);
    const b = await p.$eval('dialog.sort-dlg .dl-in', e => { const r = e.getBoundingClientRect(); return { x: r.x + 20, y: r.y + 20 }; });
    await p.mouse.click(b.x, b.y); await t.wait(400);
    t.check('tocco dentro: resta aperto', await p.$eval('dialog.sort-dlg', d => d.open));
  },
  'libro che vola: se scorri arriva dove sta la copertina': async t => {
    const many = {}; for (let i = 1; i <= 2; i++) many[i] = SEED[i];
    const { p, go } = await t.open({ seed: many, height: 600 });
    await go('#/'); await t.wait(1800);
    const r = await p.evaluate(async () => {
      document.querySelector('a.run[href="#/manga/2"]').click();
      let last = null; const t0 = performance.now();
      while (performance.now() - t0 < 1500) {
        await new Promise(r => requestAnimationFrame(r));
        if (performance.now() - t0 > 250 && scrollY === 0) scrollTo(0, 120);
        const f = document.querySelector('.book-fly'), c = document.querySelector('.detail .holo img');
        if (f && c && f.getAnimations()[0]?.effect.getComputedTiming().progress > 0.97) last = { fly: f.getBoundingClientRect().top, cover: c.getBoundingClientRect().top, y: scrollY };
      }
      return last;
    });
    t.check('ha volato e la pagina è scesa', !!r && r.y > 0, r);
    t.check('arriva sulla copertina', r && Math.abs(r.fly - r.cover) < 6, r);
  },
  'immagini nuove: trasparenti finché non arrivano, poi visibili': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/'); await t.wait(1600);
    const im = await p.evaluate(async () => {
      const i = new Image(); i.src = 'icon-512.png?r=' + Math.random(); document.querySelector('#view').append(i);
      await new Promise(r => setTimeout(r, 0));
      const before = i.classList.contains('img-wait');
      await new Promise(r => (i.complete ? r() : (i.onload = r)));
      await new Promise(r => setTimeout(r, 700));
      const after = !i.classList.contains('img-wait') && getComputedStyle(i).opacity === '1';
      i.remove(); return { before, after };
    });
    t.check('aspetta trasparente', im.before); t.check('poi visibile', im.after);
  },
  'niente barre di scorrimento, nemmeno su computer': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1280, height: 500 });
    for (const h of ['#/', '#/sistema', '#/novita', '#/profilo']) {
      await go(h); await t.wait(1300);
      const bar = await p.evaluate(() => innerWidth - document.documentElement.clientWidth);
      t.check(`${h}: niente barra della pagina`, bar === 0, bar);
    }
  },
  'riduci movimento: nessuna animazione nel cambio pagina': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await p.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
    await go('#/'); await t.wait(1200);
    await p.evaluate(() => { location.hash = '#/sistema'; }); await t.wait(150);
    const s = await p.evaluate(() => ({ ghost: !!document.querySelector('.page-ghost'), op: getComputedStyle(document.querySelector('#view')).opacity }));
    t.check('pagina subito visibile', s.op === '1' && !s.ghost, s);
  },
};
