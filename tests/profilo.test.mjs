// Profilo: numeri e statistiche, senza mai le serie +18.
import { series, range } from './harness.mjs';

const D = 86400000, now = Date.now();
const S = (id, t, o, tot, { read = [], g = [], a = [], ago = 0, ...more } = {}) =>
  series(id, t, o, tot, { read, genres: g, authors: a, addedAt: now - ago * D, updatedAt: now - ago * D, ...more });
const SEED = {
  11: S(11, 'Chainsaw Man', range(17), 17, { read: range(12), g: ['Action', 'Horror', 'Comedy'], a: ['Tatsuki Fujimoto'], ago: 300 }),
  12: S(12, 'Frieren', [1, 2, 3, 4, 5, 6, 7, 9, 10], 10, { read: range(5), g: ['Adventure', 'Fantasy', 'Drama'], a: ['Kanehito Yamada'], ago: 200 }),
  13: S(13, 'Look Back', [1], 1, { read: [1], g: ['Drama'], a: ['Tatsuki Fujimoto'], ago: 120 }),
  14: S(14, 'Berserk', [1, 2, 3, 5, 8], 41, { g: ['Action', 'Fantasy', 'Horror', 'Drama'], a: ['Kentarou Miura'], ago: 60 }),
  15: S(15, 'Dandadan', range(9), 12, { read: range(3), g: ['Action', 'Comedy', 'Supernatural'], a: ['Yukinobu Tatsu'], ago: 20 }),
  16: S(16, 'Monster', range(16), 18, { read: range(16), g: ['Mystery', 'Psychological', 'Drama'], a: ['Naoki Urasawa'], ago: 20 }),
  17: S(17, 'Adulto X', [1, 2], 2, { g: ['Ecchi'], a: ['Autore X'], ago: 5, adult: true }),
};

const stats = p => p.evaluate(() => ({
  hero: document.querySelector('.st-hero b')?.textContent,
  dl: [...document.querySelectorAll('.st-dl dd')].map(e => e.textContent.trim()),
  near: [...document.querySelectorAll('.st-near li')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
  bars: [...document.querySelectorAll('.st-bars')].map(b => b.innerText.replace(/\n/g, ' ')),
  cols: document.querySelectorAll('.st-cols li').length,
  adult: document.body.innerText.includes('Adulto X') || document.body.innerText.includes('Autore X'),
  over: document.documentElement.scrollWidth > innerWidth,
}));

export default {
  'statistiche su telefono': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1800);
    const s = await stats(p);
    t.check('percentuale letta 65%', s.hero?.includes('65'), s.hero);
    t.check('complete, a un passo, con buchi: 2, 3, 2', s.dl.join() === '2,3,2', s.dl);
    t.check('quasi complete con i numeri', s.near.some(x => x.includes('Frieren') && x.includes('manca il volume 8')) && s.near.some(x => x.includes('Monster') && x.includes('17 e 18')), s.near);
    t.check('generi in italiano', s.bars[0]?.includes('Azione') && s.bars[0]?.includes('Drammatico'), s.bars[0]);
    t.check('autori', s.bars[1]?.includes('Tatsuki Fujimoto'), s.bars[1]);
    t.check('12 mesi nel grafico', s.cols === 12, s.cols);
    t.check('mai le serie +18', !s.adult);
    t.check('niente fuori schermo', !s.over);
  },
  'statistiche su computer': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1440, height: 900 });
    await go('#/profilo'); await t.wait(1800);
    const s = await stats(p);
    t.check('ci sono', s.dl.length === 3, s);
    t.check('niente fuori schermo', !s.over);
  },
  'libreria vuota: niente statistiche rotte': async t => {
    const { p, go } = await t.open({});
    await go('#/profilo'); await t.wait(1600);
    const txt = await p.evaluate(() => document.querySelector('#view').innerText);
    t.check('niente NaN o undefined', !/NaN|undefined|Infinity/.test(txt));
  },
};
