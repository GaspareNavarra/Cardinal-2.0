// Lancia le prove di Cardinal: node run.mjs [parola]  (con una parola, solo le prove che la contengono nel nome)
// Ogni file *.test.mjs esporta un oggetto { 'nome della prova': async t => { ... } }.
// t.open(opzioni) apre l'app (vedi harness.mjs), t.check(nome, condizione, dettaglio) registra un controllo.
// Una prova fallisce se un controllo è falso, se lancia un errore o se la pagina ha errori JavaScript.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve, launch, openPage, wait, OUT } from './harness.mjs';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const filter = (process.argv[2] || '').toLowerCase();
const files = fs.readdirSync(DIR).filter(f => f.endsWith('.test.mjs')).sort();
fs.mkdirSync(OUT, { recursive: true });

// errori che non vengono dall'app ma dal modo in cui Chrome viene guidato
const HARMLESS = [/sessionStorage.*SecurityError|SecurityError.*sessionStorage/i];

const { base, close: stop } = await serve();
const browser = await launch();
let passed = 0, failed = 0;
const fails = [];
const t0 = Date.now();

for (const file of files) {
  const mod = await import(pathToFileURL(path.join(DIR, file)).href);
  const tests = Object.entries(mod.default || {});
  const group = file.replace('.test.mjs', '');
  for (const [name, fn] of tests) {
    const full = `${group} › ${name}`;
    if (filter && !full.toLowerCase().includes(filter)) continue;
    const pages = [];
    const checks = [];
    const t = {
      wait,
      out: f => path.join(OUT, f),
      // un intoppo di Chrome nel creare il profilo ("Protocol error") non è colpa dell'app: si riprova una volta
      open: async opts => { const pg = await openPage(browser, base, opts).catch(e => (/Protocol error/.test(e.message) ? wait(300).then(() => openPage(browser, base, opts)) : Promise.reject(e))); pages.push(pg); return pg; },
      check: (label, cond, detail) => { checks.push({ label, ok: !!cond, detail }); },
    };
    const started = Date.now();
    let error = null;
    try { await Promise.race([fn(t), wait(60000).then(() => { throw new Error('troppo lenta (oltre 60 s)'); })]); }
    catch (e) { error = e; }
    const pageErrors = pages.flatMap(pg => pg.errors).filter(m => !HARMLESS.some(r => r.test(m)));
    for (const pg of pages) await pg.close().catch(() => {});
    const bad = checks.filter(c => !c.ok);
    const ok = !error && !bad.length && !pageErrors.length;
    const ms = Date.now() - started;
    console.log(`${ok ? '✓' : '✗'} ${full}  (${(ms / 1000).toFixed(1)} s)`);
    if (!ok) {
      for (const c of bad) console.log(`    ✗ ${c.label}${c.detail !== undefined ? ' → ' + JSON.stringify(c.detail) : ''}`);
      if (error) console.log(`    errore: ${error.message}`);
      for (const m of pageErrors) console.log(`    errore nella pagina: ${m}`);
      failed++; fails.push(full);
    } else passed++;
  }
}

await browser.close();
stop();
const s = ((Date.now() - t0) / 1000).toFixed(0);
console.log(`\n${passed} riuscite, ${failed} fallite, in ${s} s`);
if (failed) { console.log('Fallite:\n' + fails.map(f => '  ' + f).join('\n')); process.exit(1); }
if (!passed) { console.log('Nessuna prova trovata' + (filter ? ` con "${filter}"` : '')); process.exit(1); }
process.exit(0);
