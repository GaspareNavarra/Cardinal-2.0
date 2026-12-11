// Pannello delle novità: un blocco per giorno, che ricompare intero se si aggiungono punti.
import { NEWS, newsKey, series } from './harness.mjs';

const SEED = { 1: series(1, 'Alpha', [1, 2], 2) };
const open = async (t, news, opts = {}) => {
  const pg = await t.open({ seed: SEED, news, ...opts });
  await pg.go('#/');
  const shown = await pg.p.waitForSelector('dialog.news-dlg', { timeout: 4000 }).then(() => true, () => false);
  return { ...pg, shown };
};

export default {
  'già viste: niente pannello': async t => {
    const { shown } = await open(t, 'seen');
    t.check('nessun pannello', !shown);
  },
  'stesso blocco con punti in più: ricompare intero': async t => {
    const n = NEWS[0];
    const { p, shown } = await open(t, `${n.v}:${n.items.length - 1}`);
    t.check('pannello aperto', shown);
    if (!shown) return;
    await t.wait(500);
    const info = await p.$eval('dialog.news-dlg', d => ({ blocks: d.querySelectorAll('.nw-ver').length, items: d.querySelectorAll('li').length }));
    t.check('un solo blocco, con tutti i punti', info.blocks === 1 && info.items === n.items.length, info);
    await p.keyboard.press('Escape'); await t.wait(600);
    t.check('chiuso con Esc', !(await p.$('dialog.news-dlg')));
    t.check('segnate viste con la chiave nuova', (await p.evaluate(() => localStorage.getItem('cardinal-news'))) === newsKey());
  },
  'vecchia chiave senza punti (solo versione)': async t => {
    const old = NEWS[1]?.v;
    const { shown } = await open(t, old || '0.1');
    t.check('pannello aperto', shown);
  },
  'mai viste: solo l\'ultimo blocco': async t => {
    const { p, shown } = await open(t, null);
    t.check('pannello aperto', shown);
    if (shown) { await t.wait(500); t.check('un blocco', (await p.$$eval('dialog.news-dlg .nw-ver', x => x.length)) === 1); }
  },
  'senza account: mai il pannello': async t => {
    const { shown } = await open(t, null, { signedIn: false });
    t.check('nessun pannello', !shown);
  },
  'pannello lungo su telefono basso: sfuma dove c\'è altro, niente barra': async t => {
    const { p, shown } = await open(t, NEWS.at(-1).v, { height: 600 }); // dalla prima versione: tutti i blocchi dopo, pannello lungo
    t.check('pannello aperto', shown);
    if (!shown) return;
    await t.wait(700);
    const s = await p.$eval('.news-dlg .nw-scroll', e => { const cs = getComputedStyle(e); return { cls: e.className, bar: e.offsetWidth - e.clientWidth - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth), long: e.scrollHeight > e.clientHeight }; });
    t.check('il contenuto è più lungo del pannello', s.long, s);
    t.check('sfuma in basso', s.cls.includes('more-down') && !s.cls.includes('more-up'), s);
    t.check('niente barra di scorrimento', s.bar === 0, s);
    await p.$eval('.news-dlg .nw-scroll', e => { e.scrollTop = e.scrollHeight; }); await t.wait(250);
    const c = await p.$eval('.news-dlg .nw-scroll', e => e.className);
    t.check('in fondo sfuma solo in alto', c.includes('more-up') && !c.includes('more-down'), c);
    const top = await p.$eval('dialog.news-dlg', d => d.getBoundingClientRect().top);
    t.check('il pannello non esce dallo schermo in alto', top >= 0, top);
  },
};
