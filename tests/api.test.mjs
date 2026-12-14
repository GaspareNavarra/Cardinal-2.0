// Funzioni del server (api/): il limite di richieste, provato in Node senza rete.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { allow, _hits } = require('../api/_limit.js');

const fakeRes = () => {
  const r = { code: 200, headers: {}, body: null };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.status = c => { r.code = c; return r; };
  r.json = b => { r.body = b; return r; };
  return r;
};
const req = (ip, extra = {}) => ({ headers: { 'x-forwarded-for': ip + ', 10.0.0.1', ...extra } });

export default {
  'api: limite di richieste': async t => {
    _hits.clear();
    const t0 = 1_000_000;
    let ok = 0, last;
    for (let i = 0; i < 5; i++) { last = fakeRes(); if (allow(req('1.1.1.1'), last, 'prova', 3, t0 + i)) ok++; }
    t.check('passano le prime 3, poi 429', ok === 3 && last.code === 429, { ok, code: last.code });
    t.check('429 con Retry-After e senza cache', +last.headers['retry-after'] >= 59 && last.headers['cache-control'] === 'no-store', last.headers);
    t.check('un altro indirizzo non è toccato', allow(req('2.2.2.2'), fakeRes(), 'prova', 3, t0 + 10));
    t.check('un\'altra funzione conta per sé', allow(req('1.1.1.1'), fakeRes(), 'altra', 3, t0 + 10));
    t.check('dopo un minuto si riparte', allow(req('1.1.1.1'), fakeRes(), 'prova', 3, t0 + 60_001));
    const x = fakeRes();
    t.check('da un altro sito: 403', !allow(req('3.3.3.3', { 'sec-fetch-site': 'cross-site' }), x, 'prova', 3, t0) && x.code === 403, x.code);
    t.check('dalla stessa app passa', allow(req('3.3.3.3', { 'sec-fetch-site': 'same-origin' }), fakeRes(), 'prova', 3, t0));
    _hits.clear();
    for (let i = 0; i < 5100; i++) allow(req('9.0.' + (i >> 8) + '.' + (i & 255)), fakeRes(), 'pieno', 3, t0);
    allow(req('8.8.8.8'), fakeRes(), 'pieno', 3, t0 + 120_000);
    t.check('la memoria si svuota da sola', _hits.size < 10, _hits.size);
  },
};
