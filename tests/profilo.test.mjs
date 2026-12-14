// Profilo: numeri e statistiche, senza mai le serie +18.
import path from 'node:path';
import { series, range, ROOT, tap } from './harness.mjs';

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
  dl: [...document.querySelectorAll('.st-dl b')].map(e => e.textContent.trim()),
  near: [...document.querySelectorAll('.st-near li')].map(e => e.textContent.replace(/\s+/g, ' ').trim()),
  bars: [...document.querySelectorAll('.st-bars')].map(b => b.innerText.replace(/\n/g, ' ')),
  cols: document.querySelectorAll('.st-cols li').length,
  gapsNote: [...document.querySelectorAll('.st-card .st-note')].map(e => e.textContent).find(t => t.includes('buchi')),
  growth: document.querySelectorAll('.st-axis li').length,
  growthEnd: document.querySelector('.st-lv.end')?.textContent,
  order: [...document.querySelectorAll('.prof > .prof-head, .prof-rest > *')].map(e => [...e.classList].find(c => c.startsWith('prof-'))).join(),
  adult: document.body.innerText.includes('Adulto X') || document.body.innerText.includes('Autore X'),
  over: document.documentElement.scrollWidth > innerWidth,
}));

export default {
  'modifica sul posto: stessa intestazione, sfondo e immagini in Storage': async t => {
    for (const width of [390, 1280]) {
      const { p, go, db } = await t.open({ seed: SEED, width });
      await go('#/profilo'); await t.wait(1500);
      const r0 = await p.$eval('.prof-head', e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width }; });
      await p.$eval('#prof-edit', b => b.click()); await t.wait(900);
      const r1 = await p.$eval('.prof-head', e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, form: e.tagName }; });
      t.check(`${width}: stessa intestazione, ora modificabile`, r1.form === 'FORM' && Math.abs(r1.x - r0.x) < 1 && Math.abs(r1.y - r0.y) < 1 && Math.abs(r1.w - r0.w) < 1, [r0, r1]);
      t.check(`${width}: il resto è attenuato e non si tocca`, await p.$eval('.prof-rest', e => e.inert && getComputedStyle(e).opacity < 0.6));
      t.check(`${width}: icone per immagine e sfondo`, !!(await p.$('#av-btn svg')) && !!(await p.$('#bg-edit svg')));
      t.check(`${width}: scelte dell'immagine nascoste`, await p.$eval('#av-menu', m => getComputedStyle(m).visibility === 'hidden'));
      await tap(p, '#av-btn'); await t.wait(500);
      t.check(`${width}: l'icona apre Cambia immagine`, await p.$eval('#av-menu', m => getComputedStyle(m).visibility === 'visible' && getComputedStyle(m).opacity === '1' && m.textContent.includes('immagine')));
      await p.keyboard.press('Escape'); await t.wait(450);
      t.check(`${width}: Esc le richiude`, await p.$eval('#av-menu', m => getComputedStyle(m).visibility === 'hidden'));
      await tap(p, '#bg-edit'); await p.waitForSelector('dialog.bn-dlg[open]'); await t.wait(400);
      await p.$eval('.bn-tile[data-id="circuito"]', b => b.click()); await t.wait(200);
      t.check(`${width}: lo sfondo si vede subito`, await p.$eval('.prof-head > .ph-bg', e => e.dataset.bg === 'circuito'));
      // foto: il ritaglio ha la forma dell'intestazione su questo schermo, e l'immagine non si deforma
      const ratio = r1.w / await p.$eval('.prof-head', e => e.getBoundingClientRect().height);
      await (await p.$('#bn-file')).uploadFile(path.join(ROOT, 'og.png'));
      await p.waitForSelector('dialog.crop-dlg[open]', { timeout: 4000 }); await t.wait(600);
      const st = await p.$eval('.crop-stage', e => { const b = e.getBoundingClientRect(), i = e.querySelector('img'); return { r: b.width / b.height, k: (parseFloat(i.style.width) / parseFloat(i.style.height)) }; });
      t.check(`${width}: ritaglio con la forma dell'intestazione`, Math.abs(st.r - ratio) < 0.03, [st.r, ratio]);
      t.check(`${width}: immagine non deformata`, Math.abs(st.k - 1200 / 630) < 0.01, st.k);
      await p.click('#crop-ok'); await t.wait(600);
      t.check(`${width}: foto nell'intestazione, a riempire`, await p.$eval('.prof-head > .ph-bg img', i => getComputedStyle(i).objectFit === 'cover'));
      await tap(p, '#profile-form button[type="submit"]'); await t.wait(900);
      const pr = (await db()).settings.profile || {}, up = await p.evaluate(() => window.__uploads || []);
      t.check(`${width}: sfondo caricato in Storage e salvato`, pr.banner === 'foto' && !!pr.bannerImg && up.some(x => /^uT\/banner-\d+\.jpg$/.test(x)), { banner: pr.banner, up });
      t.check(`${width}: tornati al profilo, con la foto`, (await p.evaluate(() => location.hash)) === '#/profilo' && !!(await p.$('header.prof-head > .ph-bg[data-bg="foto"] img')));
    }
  },
  'account in Sistema, non nel profilo': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1500);
    t.check('niente account nel profilo', !(await p.$('#sign-out, #del-ask, #g-link, .prof-acct')));
    await go('#/sistema'); await t.wait(1500);
    const secs = await p.$$eval('.sys-sec h2', h => h.map(x => x.textContent.trim()).join());
    t.check('sezioni di Sistema', secs === 'Personalizza,Dati,Account,Cardinal', secs);
    t.check('Esci, Google ed Elimina in Sistema', !!(await p.$('#sign-out')) && !!(await p.$('#g-link, #g-unlink')) && !!(await p.$('#del-ask')));
    t.check('niente Salva ora', !(await p.$('#sync-now')));
  },
  'statistiche su telefono': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1800);
    const s = await stats(p);
    t.check('percentuale letta 65%', s.hero?.includes('65'), s.hero);
    t.check('complete, a un passo, le altre: 2, 3, 1', s.dl.join() === '2,3,1', s.dl);
    t.check('serie con buchi nella nota', s.gapsNote?.includes('2 serie hanno dei buchi'), s.gapsNote);
    t.check('crescita: 12 mesi, ultimo valore 6', s.growth === 12 && s.growthEnd === '6', s);
    t.check('ordine: chi sei, riepiloghi, traguardi, statistiche, obiettivi', /^prof-head,prof-wr,(prof-next,)?prof-num,prof-achv$/.test(s.order), s.order);
    t.check('quasi complete con i numeri', s.near.some(x => x.includes('Frieren') && x.includes('manca il volume 8')) && s.near.some(x => x.includes('Monster') && x.includes('17 e 18')), s.near);
    t.check('generi in italiano', s.bars[0]?.includes('Azione') && s.bars[0]?.includes('Drammatico'), s.bars[0]);
    t.check('autori', s.bars[1]?.includes('Tatsuki Fujimoto'), s.bars[1]);
    t.check('12 mesi nel grafico', s.cols === 12, s.cols);
    t.check('mai le serie +18', !s.adult);
    t.check('niente fuori schermo', !s.over);
  },
  'statistiche interattive: ogni dato apre le sue serie': async t => {
    const { p, go } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(1800);
    await tap(p, '[data-k="near"]'); await p.waitForSelector('dialog.st-dlg[open]'); await t.wait(400);
    const near = await p.$$eval('.st-dlg li', l => l.map(x => x.textContent.replace(/\s+/g, ' ').trim()));
    t.check('A un passo: le 3 serie con quello che manca', near.length === 3 && near.some(x => x.includes('Frieren') && x.includes('8')), near);
    await p.keyboard.press('Escape'); await t.wait(450);
    await tap(p, '[data-k="toread"]'); await p.waitForSelector('dialog.st-dlg[open]'); await t.wait(400);
    const first = await p.$eval('.st-dlg li', x => x.textContent.replace(/\s+/g, ' ').trim());
    t.check('Da leggere: prima la serie con più volumi', first.includes('Monster') === false && first.includes('volumi'), first);
    t.check('mai le serie +18', !(await p.$eval('.st-dlg', d => d.textContent.includes('Adulto X'))));
    await p.$eval('.st-dlg li a', a => a.click()); await t.wait(1200);
    t.check('toccando una serie si apre la scheda e il pannello si chiude', /^#\/manga\/\d+$/.test(await p.evaluate(() => location.hash)) && !(await p.$('dialog.st-dlg')));
    await go('#/profilo'); await t.wait(1600);
    await p.$eval('.st-line', e => e.focus()); await p.keyboard.press('Home');
    const v = await p.$eval('.st-line', e => ({ txt: e.getAttribute('aria-valuetext'), on: e.classList.contains('scrub') }));
    t.check('crescita: si scorre anche con la tastiera', v.on && /\d+ serie$/.test(v.txt) && v.txt.includes(new Date(Date.now() - 330 * 86400000).getFullYear()), v);
    t.check('mesi vuoti non toccabili', await p.$$eval('.st-colb', b => b.some(x => x.disabled) && b.some(x => !x.disabled)));
  },
  'obiettivi: percorsi a livelli, segreti, interattivi': async t => {
    const { p, go, db } = await t.open({ seed: SEED });
    await go('#/profilo'); await t.wait(2000);
    const got = (await db()).settings.achievements || {};
    t.check('gli id di prima restano (vol1, comp1, read1)', !!(got.vol1 && got.comp1 && got.read1), Object.keys(got));
    t.check('molti obiettivi, pochi già presi', await p.$eval('#achv-h + .sub', e => { const m = e.textContent.match(/(\d+) di (\d+)/); return +m[2] >= 80 && +m[1] < +m[2] / 3; }));
    t.check('livello del lettore', await p.$eval('.prof-head .prof-lv', e => /Livello \d+ di 30/.test(e.textContent)));
    const sec = await p.$$eval('.achv-cat[data-cat="secret"] .achv', b => b.map(x => x.textContent));
    t.check('segreti nascosti finché non li sblocchi', sec.length === 3 && sec.every(x => x.includes('Obiettivo segreto') && !x.includes('La risposta')), sec);
    await tap(p, '.achv[data-track="gold"]'); await p.waitForSelector('dialog.achv-dlg[open]'); await t.wait(400);
    const d = await p.$eval('.achv-dlg', e => ({ rows: e.querySelectorAll('.achv-row').length, on: e.querySelectorAll('.achv-row.on').length, txt: e.textContent }));
    t.check('pannello: tutti i livelli, quelli presi segnati', d.rows === 6 && d.on === 1, d.rows + ' ' + d.on);
    t.check('pannello: le serie più vicine all\'oro', d.txt.includes('Frieren') && d.txt.includes('Monster'));
    t.check('mai le serie +18', !d.txt.includes('Adulto X'));
    await p.keyboard.press('Escape'); await t.wait(450);
    await p.$eval('.achv-filter [data-f="done"]', b => b.click()); await t.wait(100);
    const vis = await p.$$eval('.achv-li', l => l.filter(x => !x.hidden).map(x => x.dataset.state));
    t.check('filtro Sbloccati: solo percorsi con almeno un livello', vis.length > 0 && vis.every(s => s !== 'none'), vis);
  },
  'nome lungo su computer: va a capo solo tra le parole': async t => {
    const { p, go } = await t.open({ seed: SEED, width: 1440, height: 900, settings: { profile: { name: 'Gaspare Navarra Bartolomeo', bio: '' } } });
    await go('#/profilo'); await t.wait(1600);
    const r = await p.$eval('.prof-name > span', e => { const rects = [...e.getClientRects()]; return { lines: rects.length, w: e.getBoundingClientRect().width }; });
    t.check('il nome sta su una riga', r.lines === 1, r);
  },
  'immagine del profilo: si apre a tutto schermo e si chiude': async t => {
    const av = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const { p, go } = await t.open({ seed: SEED, settings: { profile: { name: 'Lettore', bio: '', avatar: av } } });
    await go('#/profilo'); await t.wait(1600);
    await p.click('#av-open'); await t.wait(400);
    t.check('visore aperto', await p.$eval('.av-view', e => e.classList.contains('on') && !!e.querySelector('img')));
    await p.keyboard.press('Escape'); await t.wait(400);
    t.check('Esc lo chiude', !(await p.$('.av-view')));
    await p.click('#av-open'); await t.wait(400);
    await p.click('.av-view .cv-x'); await t.wait(400);
    t.check('anche la X', !(await p.$('.av-view')));
  },
  'immagine nuova: ritaglio spostato e ingrandito, salvato a 800 px': async t => {
    for (const width of [390, 1280]) {
      const { p, go, db } = await t.open({ seed: SEED, width, height: 844, settings: { profile: { name: 'Lettore', bio: '' } } });
      await go('#/profilo'); await t.wait(1500);
      await p.$eval('#prof-edit', b => b.click()); await t.wait(900);
      const input = await p.$('#av-file');
      await input.uploadFile(path.join(ROOT, 'og.png')); // 1200 × 630: più larga che alta
      await p.waitForSelector('dialog.crop-dlg[open]', { timeout: 4000 }); await t.wait(600);
      const before = await p.$eval('.crop-stage img', i => i.style.transform);
      const r = await p.$eval('.crop-stage', e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width }; });
      await p.mouse.move(r.x + r.w / 2, r.y + r.w / 2); await p.mouse.down();
      await p.mouse.move(r.x + r.w / 2 + 400, r.y + r.w / 2, { steps: 6 }); await p.mouse.up();
      const dragged = await p.$eval('.crop-stage img', i => i.style.transform);
      t.check(`${width}: trascinando l'immagine si sposta`, dragged !== before, [before, dragged]);
      t.check(`${width}: ma il quadrato resta pieno (bordo sinistro a 0)`, /translate\(0px/.test(dragged), dragged);
      t.check(`${width}: − spento all'inizio`, await p.$eval('#crop-out', b => b.disabled));
      await p.click('#crop-in'); await t.wait(100); await p.click('#crop-in'); await t.wait(150);
      const sz = await p.$eval('.crop-stage img', i => parseFloat(i.style.height));
      t.check(`${width}: due tocchi su + = 2×`, Math.abs(sz - r.w * 2) < 2 && (await p.$eval('#crop-zv', o => o.textContent)) === '2×', [sz, r.w]);
      const pv = await p.evaluate(() => { const st = document.querySelector('.crop-stage'), im = st.querySelector('img');
        return [...document.querySelectorAll('.crop-prev')].map(b => { const i = b.querySelector('img'); return Math.abs(i.offsetHeight / b.clientWidth - im.offsetHeight / st.clientWidth) < 0.02; }); });
      t.check(`${width}: anteprima tonda con lo stesso ritaglio`, pv.length === 1 && pv.every(Boolean), pv);
      const sizes = await p.evaluate(() => [document.querySelector('.crop-stage').getBoundingClientRect(), document.querySelector('.crop-prev.round').getBoundingClientRect()].map(b => ({ w: Math.round(b.width), top: Math.round(b.top), right: Math.round(b.right) })));
      t.check(`${width}: quadrato e tondo affiancati, grandi uguali e dentro lo schermo`, Math.abs(sizes[0].w - sizes[1].w) <= 2 && sizes[0].top === sizes[1].top && sizes[1].right <= width && sizes[0].w >= 140, sizes);
      await p.click('#crop-ok'); await t.wait(600);
      t.check(`${width}: pannello chiuso`, !(await p.$('dialog.crop-dlg')));
      const dim = await p.$eval('#av-preview img', i => new Promise(res => { const im = new Image(); im.onload = () => res([im.naturalWidth, im.naturalHeight]); im.src = i.src; }));
      t.check(`${width}: anteprima quadrata 800 × 800`, dim.join() === '800,800', dim);
      await tap(p, '#profile-form button[type="submit"]'); await t.wait(700);
      const av = (await db()).settings.profile?.avatar || '';
      t.check(`${width}: salvata nel profilo`, av.startsWith('data:image/jpeg') && av.length < 400000, av.length);
    }
  },
  'si cambia anche un campo solo: solo la foto, poi solo la descrizione': async t => {
    const { p, go, db } = await t.open({ seed: SEED });  // nessun nome scelto: si usa quello dell'account
    await go('#/profilo'); await t.wait(1500);
    const shown = await p.$eval('.prof-name > span', e => e.textContent);
    await p.$eval('#prof-edit', b => b.click()); await t.wait(900);
    t.check('pagina dedicata', (await p.evaluate(() => location.hash)) === '#/profilo/modifica');
    t.check('nome già scritto con quello in uso', (await p.$eval('#pf-name', i => i.value)) === shown, shown);
    await (await p.$('#av-file')).uploadFile(path.join(ROOT, 'og.png'));
    await p.waitForSelector('dialog.crop-dlg[open]', { timeout: 4000 }); await t.wait(500);
    await p.click('#crop-ok'); await t.wait(500);
    await tap(p, '#profile-form button[type="submit"]'); await t.wait(800);
    t.check('salvato senza scrivere il nome', !(await p.$('#profile-form')), await p.$eval('#pf-msg', e => e.textContent).catch(() => ''));
    let pr = (await db()).settings.profile;
    t.check('foto salvata', pr?.avatar?.startsWith('data:image/jpeg'));
    t.check('di nuovo sul profilo', (await p.evaluate(() => location.hash)) === '#/profilo');
    t.check('nome invariato e ancora quello dell\'account', (await p.$eval('.prof-name > span', e => e.textContent)) === shown && !pr.name, pr.name);
    await p.$eval('#prof-edit', b => b.click()); await t.wait(900);
    await p.$eval('#pf-tag', i => { i.value = ''; });
    await p.type('#pf-bio', 'Leggo seinen');
    await tap(p, '#profile-form button[type="submit"]'); await t.wait(800);
    pr = (await db()).settings.profile;
    t.check('solo la descrizione, col tag svuotato: salvato e tag tenuto', !(await p.$('#profile-form')) && pr.bio === 'Leggo seinen' && !!pr.avatar, pr && { bio: pr.bio, av: !!pr.avatar });
  },
  'modifica: tag unico ma cambiabile, nome qualunque, Annulla torna indietro': async t => {
    const { p, go, db } = await t.open({ seed: SEED, settings: { profile: { name: 'Gaspare', bio: 'Ciao' } } });
    await go('#/profilo'); await t.wait(1500);
    const tag0 = await p.$eval('.prof-tag', e => e.textContent);
    await p.$eval('#prof-edit', b => b.click()); await t.wait(1200);
    const f = await p.evaluate(() => ({ name: document.querySelector('#pf-name').value, tag: document.querySelector('#pf-tag').value, bio: document.querySelector('#pf-bio').value }));
    t.check('campi già compilati', f.name === 'Gaspare' && '#' + f.tag === tag0 && f.bio === 'Ciao', [f, tag0]);
    await p.$eval('#pf-tag', i => { i.value = ''; }); await p.type('#pf-tag', 'preso');
    await tap(p, '#profile-form button[type="submit"]'); await t.wait(600);
    const msg = await p.$eval('#pf-msg', e => e.textContent);
    t.check('tag di un altro: rifiutato e si resta sulla pagina', msg.includes('#PRESO è già di qualcun altro') && (await p.evaluate(() => location.hash)) === '#/profilo/modifica', msg);
    await p.$eval('#pf-tag', i => { i.value = ''; }); await p.type('#pf-tag', 'admin');
    await p.$eval('#pf-name', i => { i.value = ''; }); await p.type('#pf-name', 'Mario Rossi');
    await tap(p, '#profile-form button[type="submit"]'); await t.wait(1300);
    t.check('salvato: di nuovo sul profilo', (await p.evaluate(() => location.hash)) === '#/profilo');
    t.check('tag nuovo #ADMIN', (await p.$eval('.prof-tag', e => e.textContent)) === '#ADMIN');
    t.check('nome nuovo', (await p.$eval('.prof-name > span', e => e.textContent)) === 'Mario Rossi' && (await db()).settings.profile.name === 'Mario Rossi');
    await p.$eval('#prof-edit', b => b.click()); await t.wait(1200);
    await p.$eval('#pf-bio', i => { i.value = 'Cambiata'; });
    await tap(p, '#pf-cancel'); await t.wait(1300);
    const after = { h: await p.evaluate(() => location.hash), bio: (await db()).settings.profile.bio };
    t.check('Annulla: torna al profilo senza salvare', after.h === '#/profilo' && after.bio === 'Ciao', after);
  },
  'ritaglio: Annulla lascia l\'immagine di prima': async t => {
    const { p, go } = await t.open({ seed: SEED, settings: { profile: { name: 'Lettore', bio: '' } } });
    await go('#/profilo'); await t.wait(1500);
    await p.$eval('#prof-edit', b => b.click()); await t.wait(900);
    const prev = await p.$eval('#av-preview', e => e.innerHTML);
    await (await p.$('#av-file')).uploadFile(path.join(ROOT, 'og.png'));
    await p.waitForSelector('dialog.crop-dlg[open]', { timeout: 4000 }); await t.wait(500);
    await p.keyboard.press('Escape'); await t.wait(500);
    t.check('pannello chiuso', !(await p.$('dialog.crop-dlg')));
    t.check('anteprima invariata', (await p.$eval('#av-preview', e => e.innerHTML)) === prev);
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
