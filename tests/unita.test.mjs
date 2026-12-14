// Funzioni di calcolo, provate dentro l'app vera (stessi moduli che usa il browser).
export default {
  'storico dei volumi (volHistory)': async t => {
    const { p, go } = await t.open({});
    await go('#/'); await t.wait(1000);
    const r = await p.evaluate(async () => {
      const { volHistory, eventText, rangeText, HISTORY_SINCE } = await import('/js/history.js');
      const T = HISTORY_SINCE + 5 * 864e5 + 10 * 3600e3;
      const s = { vt: { owned: { 1: 100, 2: 100, 3: T, 4: T + 1000, 5: T + 2000, 7: T + 90e3, 9: -(T + 864e5) }, read: { 1: 100, 3: T + 864e5, 4: -(T + 864e5 + 5) } } };
      const h = volHistory(s, T + 2 * 864e5);
      return {
        days: h.days.map(d => d.label + ': ' + d.events.map(eventText).join(' | ')),
        before: h.before, count: h.count, r: rangeText([5, 1, 2, 3, 8, 10, 9]), empty: volHistory({}).count,
      };
    });
    t.check('intervalli', r.r === '1–3, 5, 8–10', r.r);
    t.check('prima dello storico senza data', JSON.stringify(r.before) === '{"owned":[1,2],"read":[1]}', r.before);
    t.check('per giorno, dal più recente', r.days.length === 2 && r.days[0].startsWith('Ieri: '), r.days);
    t.check('stesso minuto: un intervallo, minuto dopo: a parte', r.days[1].includes('Volume 7 aggiunto') && r.days[1].includes('Volumi 3–5 aggiunti'), r.days);
    t.check('tolto e non più letto', r.days[0].includes('Volume 9 tolto') && r.days[0].includes('Volume 4 non più letto') && r.days[0].includes('Volume 3 letto'), r.days);
    t.check('serie senza ore: niente', r.empty === 0, r.empty);
  },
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
