// Cardinal: immagini da condividere, disegnate su canvas col colore di sistema e i caratteri dell'app:
// un obiettivo (1080 × 1350) e la card di un riepilogo (1080 × 1920, il formato delle storie dei social). Si condividono come file dove il browser lo permette
// (telefono), altrimenti si scaricano.
import { toast } from './ui.js';

const W = 1080, H = 1350;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function base(ctx, W = 1080, H = 1350) {
  const accent = css('--accent') || '#9D8CFF';
  ctx.fillStyle = '#0A0B1A'; ctx.fillRect(0, 0, W, H);
  const g = ctx.createRadialGradient(W / 2, H * .36, 40, W / 2, H * .36, W * .8);
  g.addColorStop(0, accent + '55'); g.addColorStop(1, '#0A0B1A00');
  ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  // righe di scansione e griglia del pavimento, come lo sfondo dell'app
  ctx.fillStyle = 'rgba(255,255,255,.025)';
  for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 1);
  ctx.strokeStyle = accent + '22'; ctx.lineWidth = 1;
  for (let i = -10; i <= 10; i++) { ctx.beginPath(); ctx.moveTo(W / 2 + i * 30, H * .78); ctx.lineTo(W / 2 + i * 160, H); ctx.stroke(); }
  for (let k = 0; k < 6; k++) { const y = H * .78 + (k * k) * 9; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // angoli olografici
  ctx.strokeStyle = accent; ctx.lineWidth = 4;
  const c = (x, y, dx, dy) => { ctx.beginPath(); ctx.moveTo(x, y + dy * 46); ctx.lineTo(x, y); ctx.lineTo(x + dx * 46, y); ctx.stroke(); };
  c(48, 48, 1, 1); c(W - 48, 48, -1, 1); c(48, H - 48, 1, -1); c(W - 48, H - 48, -1, -1);
  ctx.fillStyle = '#E7E5F7'; ctx.font = '500 34px "Chakra Petch", sans-serif'; ctx.textAlign = 'center';
  ctx.letterSpacing = '10px';
  ctx.fillText('CARDINAL', W / 2, H - 92);
  ctx.letterSpacing = '0px';
  return accent;
}
// testo che va a capo entro una larghezza, centrato; restituisce l'altezza usata
function wrap(ctx, text, y, maxW, lh, W = 1080) {
  const words = String(text).split(/\s+/); let line = '', n = 0;
  for (const w of words) {
    const t = line ? `${line} ${w}` : w;
    if (ctx.measureText(t).width > maxW && line) { ctx.fillText(line, W / 2, y + n * lh); n++; line = w; } else line = t;
  }
  if (line) { ctx.fillText(line, W / 2, y + n * lh); n++; }
  return n * lh;
}
function badge(ctx, x, y, r, accent, label, tier) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.PI / 4);
  const g = ctx.createLinearGradient(-r, -r, r, r);
  g.addColorStop(0, tier >= 5 ? '#FFFFFF' : '#FFFFFF' + 'CC'); g.addColorStop(.35, accent); g.addColorStop(1, '#1a1840');
  ctx.shadowColor = accent; ctx.shadowBlur = 60;
  ctx.fillStyle = g; ctx.beginPath(); ctx.roundRect(-r, -r, 2 * r, 2 * r, 18); ctx.fill();
  ctx.shadowBlur = 0;
  if (tier >= 3) { ctx.strokeStyle = accent; ctx.lineWidth = 3; ctx.beginPath(); ctx.roundRect(-r - 22, -r - 22, 2 * r + 44, 2 * r + 44, 24); ctx.stroke(); }
  ctx.restore();
  ctx.fillStyle = '#0A0B1A'; ctx.font = '600 64px "JetBrains Mono", monospace'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(label, x, y + 4); ctx.textBaseline = 'alphabetic';
}

export async function achievementCard({ name, desc, tier, tierName, goal, track, date, level, rank, who }) {
  await document.fonts?.ready;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = cv.getContext('2d');
  const accent = base(ctx);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent; ctx.font = '500 36px "Chakra Petch", sans-serif';
  ctx.fillText('Obiettivo sbloccato', W / 2, 200);
  badge(ctx, W / 2, 440, 130, accent, goal >= 1000 ? `${goal / 1000}k` : String(goal), tier);
  ctx.fillStyle = '#E7E5F7'; ctx.font = '600 84px "Chakra Petch", sans-serif';
  let y = 720 + wrap(ctx, name, 720, W - 200, 92);
  ctx.fillStyle = '#A9A6C8'; ctx.font = '400 40px "Chakra Petch", sans-serif';
  y += 10 + wrap(ctx, desc, y + 10, W - 240, 52);
  ctx.fillStyle = accent; ctx.font = '500 34px "JetBrains Mono", monospace';
  ctx.fillText(`${tierName}, ${track}`, W / 2, y + 70);
  ctx.fillStyle = '#E7E5F7'; ctx.font = '500 38px "Chakra Petch", sans-serif';
  ctx.fillText(`${who}: livello ${level}, ${rank}`, W / 2, H - 250);
  ctx.fillStyle = '#A9A6C8'; ctx.font = '400 30px "Chakra Petch", sans-serif';
  if (date) ctx.fillText(date, W / 2, H - 200);
  return cv;
}


// copertina per il canvas: serve il permesso CORS (AniList lo dà); se non arriva, al suo posto il colore della serie
function loadImg(url) {
  return new Promise(res => {
    if (!url) return res(null);
    const im = new Image(); im.crossOrigin = 'anonymous'; im.decoding = 'async';
    const t = setTimeout(() => res(null), 5000);
    im.onload = () => { clearTimeout(t); res(im); }; im.onerror = () => { clearTimeout(t); res(null); };
    im.src = url + (url.includes('?') ? '&' : '?') + 'cv=1'; // indirizzo diverso da quello già in cache senza CORS
  });
}
function coverAt(ctx, im, color, x, y, w, h, accent) {
  ctx.save(); ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.clip();
  if (im) {
    const k = Math.max(w / im.width, h / im.height), iw = im.width * k, ih = im.height * k; // riempie, non deforma
    ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
  } else { ctx.fillStyle = color || accent; ctx.fillRect(x, y, w, h); }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,255,255,.18)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.stroke();
}
// testo su una riga, accorciato con … se non ci sta
function fit(ctx, text, maxW) {
  let t = String(text);
  if (ctx.measureText(t).width <= maxW) return t;
  while (t.length > 1 && ctx.measureText(t + '…').width > maxW) t = t.slice(0, -1);
  return t.trimEnd() + '…';
}

// La card di un riepilogo (e = edizione, d = dati di js/wrapped.js): titolo, le 5 serie del periodo con le copertine,
// quattro numeri, il tipo di lettore.
export async function storyCard(e, d) {
  await document.fonts?.ready;
  const W = 1080, H = 1920;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = cv.getContext('2d');
  const accent = base(ctx, W, H);
  const imgs = await Promise.all(d.top.slice(0, 5).map(c => loadImg(c.thumb)));
  ctx.textAlign = 'center';
  ctx.fillStyle = accent; ctx.font = '500 38px "Chakra Petch", sans-serif';
  ctx.fillText(fit(ctx, d.who, W - 240), W / 2, 170);
  // titolo su una riga: il carattere scende finché ci sta
  ctx.fillStyle = '#E7E5F7';
  let fs = 112; do { ctx.font = `600 ${fs}px "Chakra Petch", sans-serif`; fs -= 4; } while (fs > 60 && ctx.measureText(e.mine).width > W - 160);
  ctx.fillText(e.mine, W / 2, 290);
  ctx.fillStyle = '#A9A6C8'; ctx.font = '400 34px "Chakra Petch", sans-serif';
  ctx.fillText(e.period, W / 2, 356);
  let y = 450;
  // le serie del periodo
  ctx.textAlign = 'left';
  if (d.top.length) {
    ctx.fillStyle = accent; ctx.font = '500 34px "Chakra Petch", sans-serif';
    ctx.fillText('Le mie serie', 110, y); y += 34;
    d.top.slice(0, 5).forEach((c, i) => {
      const top = y + i * 130;
      ctx.fillStyle = i ? '#A9A6C8' : accent; ctx.font = '600 50px "JetBrains Mono", monospace';
      ctx.fillText(String(i + 1), 110, top + 80);
      coverAt(ctx, imgs[i], c.color, 180, top + 6, 78, 117, accent);
      ctx.fillStyle = '#E7E5F7'; ctx.font = '600 44px "Chakra Petch", sans-serif';
      ctx.fillText(fit(ctx, c.title, W - 290 - 110), 290, top + 60);
      ctx.fillStyle = '#A9A6C8'; ctx.font = '400 30px "Chakra Petch", sans-serif';
      ctx.fillText([c.a ? `${c.a} in libreria` : '', c.r ? `${c.r} letti` : ''].filter(Boolean).join(', '), 290, top + 104);
    });
    y += Math.min(5, d.top.length) * 130 + 30;
  }
  // quattro numeri
  const nums = [[d.acq, 'volumi entrati'], [d.read, 'volumi letti'], [d.fresh, 'serie nuove'], [d.streak, 'giorni di fila']];
  const bw = (W - 220 - 24) / 2, bh = 150;
  nums.forEach(([n, l], k) => {
    const x = 110 + (k % 2) * (bw + 24), by = y + Math.floor(k / 2) * (bh + 24);
    ctx.fillStyle = 'rgba(231,229,247,.05)'; ctx.strokeStyle = accent + '55'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.roundRect(x, by, bw, bh, 14); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#E7E5F7'; ctx.font = '600 76px "JetBrains Mono", monospace';
    ctx.fillText(String(n), x + 34, by + 82);
    ctx.fillStyle = '#A9A6C8'; ctx.font = '400 30px "Chakra Petch", sans-serif';
    ctx.fillText(l, x + 34, by + 124);
  });
  y += 2 * bh + 24 + 80;
  // genere e tipo di lettore
  ctx.textAlign = 'center';
  if (d.genre) {
    ctx.fillStyle = '#A9A6C8'; ctx.font = '400 32px "Chakra Petch", sans-serif';
    ctx.fillText(`Genere: ${d.genre.name}`, W / 2, y); y += 60;
  }
  ctx.fillStyle = accent; ctx.font = '500 34px "Chakra Petch", sans-serif';
  ctx.fillText('Che lettore sono stato', W / 2, y + 10);
  ctx.fillStyle = '#E7E5F7'; ctx.font = '600 84px "Chakra Petch", sans-serif';
  ctx.shadowColor = accent; ctx.shadowBlur = 40;
  ctx.fillText(fit(ctx, d.persona.name, W - 200), W / 2, y + 110);
  ctx.shadowBlur = 0;
  return cv;
}

export async function shareCanvas(cv, file, text) {
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob) { toast('Non riesco a preparare l\'immagine.'); return; }
  const f = new File([blob], file, { type: 'image/png' });
  if (navigator.canShare?.({ files: [f] })) {
    try { await navigator.share({ files: [f], text }); } catch {}
    return;
  }
  const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: file });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  toast('Immagine scaricata');
}
