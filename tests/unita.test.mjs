// Funzioni di calcolo, provate dentro l'app vera (stessi moduli che usa il browser).
export default {
  'volumi scritti a mano (parseRange)': async t => {
    const { p, go } = await t.open({});
    await go('#/'); await t.wait(1000);
    const r = await p.evaluate(async () => {
      const { parseRange } = await import('/js/series.js');
      const f = s => { const x = parseRange(s); return x ? [...x].sort((a, b) => a - b).join(',') : null; };
      return { a: f('1, 3-5'), b: f('5-3'), c: f('2 – 4'), d: f(''), e: f('abc'), f: f('1-2000'), g: f('0-2'), h: f('7;8 9') };
    });
    t.check('elenco e intervallo', r.a === '1,3,4,5', r);
    t.check('intervallo al contrario', r.b === '3,4,5', r);
    t.check('trattino lungo e spazi', r.c === '2,3,4', r);
    t.check('vuoto e testo: niente', r.d === null && r.e === null, r);
    t.check('intervalli enormi rifiutati', r.f === null, r);
    t.check('lo zero non conta', r.g === '1,2', r);
    t.check('punto e virgola e spazi', r.h === '7,8,9', r);
  },
  'totale dei volumi (totalOf)': async t => {
    const { p, go } = await t.open({});
    await go('#/'); await t.wait(1000);
    const r = await p.evaluate(async () => {
      const { totalOf, volWord } = await import('/js/util.js');
      return {
        api: totalOf({ id: -1, apiVolumes: 12 }),
        hand: totalOf({ id: -1, apiVolumes: 12, totalOverride: 20 }),
        none: totalOf({ id: -1, apiVolumes: null }),
        w1: volWord(1), w2: volWord(2),
      };
    });
    t.check('da AniList', r.api === 12, r);
    t.check('scritto a mano vince', r.hand === 20, r);
    t.check('sconosciuto', r.none === null, r);
    t.check('volume/volumi', r.w1 === 'volume' && r.w2 === 'volumi', r);
  },
};
