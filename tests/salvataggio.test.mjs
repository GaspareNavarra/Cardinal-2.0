// Salvataggio online: due dispositivi che segnano volumi diversi della stessa serie non si cancellano a vicenda.
import { series, range } from './harness.mjs';

export default {
  'unione dei volumi, uno per uno (mergeSeries)': async t => {
    const { p, go } = await t.open({});
    await go('#/'); await t.wait(800);
    const r = await p.evaluate(async () => {
      const { mergeSeries, stampVols } = await import('/js/merge.js');
      const S = (owned, vt, updatedAt, more = {}) => ({ id: 1, owned, read: [], vt: vt && { owned: vt }, updatedAt, ...more });
      const L = s => s.owned.join(',');
      const v = (pairs) => Object.fromEntries(pairs);
      // A ha aggiunto il 5 (150), B dopo ha aggiunto il 4 (200): restano tutti e due
      const a = S([1, 2, 3, 5], v([[1, 100], [2, 100], [3, 100], [5, 150]]), 150);
      const b = S([1, 2, 3, 4], v([[1, 100], [2, 100], [3, 100], [4, 200]]), 200);
      // A ha tolto il 2 dopo che B l'aveva
      const c = S([1, 3], v([[1, 100], [2, -300], [3, 100]]), 300);
      // B salvato da una versione vecchia (senza ore) a 250, senza il 3: il 3 va via; il 6 di A (300) resta
      const d = S([1, 2, 3, 6], v([[1, 100], [2, 100], [3, 100], [6, 300]]), 300);
      const e = S([1, 2], null, 250);
      // stessa ora, uno c'è e uno no: vince "c'è"
      const f = S([1], v([[1, 100], [2, -100]]), 100), g = S([1, 2], v([[1, 100], [2, 100]]), 100);
      // i letti si uniscono a parte
      const h = { id: 1, owned: [1, 2], read: [1], vt: { owned: { 1: 1, 2: 1 }, read: { 1: 50 } }, updatedAt: 50 };
      const i = { id: 1, owned: [1, 2], read: [2], vt: { owned: { 1: 1, 2: 1 }, read: { 2: 60 } }, updatedAt: 60 };
      // il resto della serie segue la copia più recente
      const j = S([1], v([[1, 1]]), 10, { totalOverride: 5 }), k = S([1], v([[1, 1]]), 20, { totalOverride: 9 });
      // stampVols: volume nuovo e volume tolto
      const st = S([1, 2], v([[1, 5], [2, 5]]), 5); st.owned = [1, 3]; stampVols(st, 99);
      return {
        ab: L(mergeSeries(a, b)), ba: L(mergeSeries(b, a)),
        bc: L(mergeSeries(b, c)), cb: L(mergeSeries(c, b)),
        de: L(mergeSeries(d, e)), ed: L(mergeSeries(e, d)),
        fg: L(mergeSeries(f, g)),
        hi: mergeSeries(h, i).read.join(','), hiO: L(mergeSeries(h, i)),
        jk: mergeSeries(j, k).totalOverride, kj: mergeSeries(k, j).totalOverride,
        st: JSON.stringify(st.vt.owned),
        orig: L(a) + '|' + L(b),
      };
    });
    t.check('volumi aggiunti su due dispositivi: restano tutti', r.ab === '1,2,3,4,5', r);
    t.check('l\'ordine non conta', r.ba === r.ab && r.cb === r.bc && r.ed === r.de, r);
    t.check('un volume tolto dopo resta tolto', r.bc === '1,3,4', r);
    t.check('copia di una versione vecchia: vale con l\'ora della serie', r.de === '1,2,6', r);
    t.check('a parità di ora vince il volume presente', r.fg === '1,2', r);
    t.check('letti uniti a parte', r.hi === '1,2' && r.hiO === '1,2', r);
    t.check('il resto dalla copia più recente', r.jk === 9 && r.kj === 9, r);
    t.check('ore segnate per volume nuovo e tolto', r.st === '{"1":5,"2":-99,"3":99}', r);
    t.check('le copie di partenza non cambiano', r.orig === '1,2,3,5|1,2,3,4', r);
  },

  'due dispositivi: i volumi segnati su tutti e due restano': async t => {
    const old = Date.now() - 3600e3;
    const seed = { 1: series(1, 'Frieren', [1, 2, 3], 10, { addedAt: old, updatedAt: old }) };
    const { p, go, db } = await t.open({ seed });
    await go('#/'); await t.wait(1500);
    const r = await p.evaluate(async (old) => {
      const st = await import('/js/state.js');
      await st.Sync.syncNow();
      // su questo dispositivo, offline: segno il 5
      st.DB.series[1].owned = [1, 2, 3, 5]; st.touch(1); st.persist();
      // intanto l'altro dispositivo, più tardi, ha segnato il 4 e tolto il 2
      const later = Date.now() + 5000;
      const other = { ...st.DB.series[1], owned: [1, 3, 4], vt: { owned: { 1: old, 2: -later, 3: old, 4: later } }, updatedAt: later };
      localStorage.setItem('fake-series', JSON.stringify([{ id: 1, data: other, deleted: false, updated_at: later }]));
      window.__seriesUp = [];
      await st.Sync.syncNow();
      const up = window.__seriesUp.filter(x => x.id === 1).pop();
      return { here: st.DB.series[1].owned.join(','), up: up && up.data.owned.join(','), newer: up && up.updated_at > later };
    }, old);
    t.check('qui: il 5 di qui, il 4 e il 2 tolto dall\'altro', r.here === '1,3,4,5', r);
    t.check('online va la copia unita, più recente di quella dell\'altro', r.up === '1,3,4,5' && r.newer, r);
    const d = await db();
    t.check('salvata anche in locale', d.series[1].owned.join(',') === '1,3,4,5', d.series[1].owned);
  },

  'versione vecchia dell\'app sull\'altro dispositivo: si unisce lo stesso': async t => {
    const old = Date.now() - 3600e3;
    const seed = { 1: series(1, 'Frieren', range(3), 10, { addedAt: old, updatedAt: old }) };
    const { p, go } = await t.open({ seed });
    await go('#/'); await t.wait(1500);
    const r = await p.evaluate(async () => {
      const st = await import('/js/state.js');
      await st.Sync.syncNow();
      st.DB.series[1].owned = [1, 2, 3, 7]; st.touch(1); st.persist();
      const later = Date.now() + 5000;
      const { vt, ...plain } = st.DB.series[1];
      localStorage.setItem('fake-series', JSON.stringify([{ id: 1, data: { ...plain, owned: [1, 2, 3, 4], updatedAt: later }, deleted: false, updated_at: later }]));
      await st.Sync.syncNow();
      return st.DB.series[1].owned.join(',');
    });
    // la copia vecchia non sa del 7 e ha un'ora più recente: vince lei (come prima di questo sistema), ma il 4 arriva
    t.check('il volume dell\'altro dispositivo arriva', r.includes('4'), r);
  },

  'errori dell\'app: arrivano online, senza dati personali': async t => {
    const { p, go, errors } = await t.open({ seed: { 1: series(1, 'Frieren', [1], 10) } });
    await go('#/s/AbCdEfGhIjKlMnOpQrStUv'); await t.wait(1500);
    // uno script della pagina (il codice di p.evaluate per il browser viene da fuori: "Script error.")
    await p.addScriptTag({ content: `
      for (let i = 0; i < 3; i++) setTimeout(() => { throw new Error('prova di errore'); });
      setTimeout(() => Promise.reject(new Error('promessa di prova')));
      setTimeout(() => { throw new Error('ResizeObserver loop completed with undelivered notifications.'); });` });
    await t.wait(400);
    errors.length = 0; // gli errori qui sono voluti
    const r = await p.evaluate(async () => {
      const { flushErrors } = await import('/js/errors.js');
      await flushErrors();
      return { up: window.__errorsUp || [], left: localStorage.getItem('cardinal-errors') };
    });
    const e1 = r.up.find(x => x.message === 'prova di errore'), e2 = r.up.find(x => x.message === 'promessa di prova');
    t.check('errore arrivato, ripetuti contati', e1 && e1.count === 3, r.up);
    t.check('anche le promesse rifiutate', e2 && e2.source === 'promessa', r.up);
    t.check('il rumore del browser no', !r.up.some(x => /ResizeObserver/.test(x.message)), r.up);
    t.check('pagina senza il codice del link', e1 && e1.page === '#/s/…', e1);
    t.check('versione e account, niente email', e1 && e1.version && e1.user_id === 'uT' && !JSON.stringify(r.up).includes('@'), e1);
    t.check('coda svuotata', r.left === null, r.left);
  },
};
