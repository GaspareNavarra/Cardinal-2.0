// Cardinal: immagini da condividere (un obiettivo, il riepilogo dell'anno), disegnate su un canvas 1080 × 1350
// col colore di sistema e i caratteri dell'app. Si condividono come file dove il browser lo permette
// (telefono), altrimenti si scaricano.
import { toast } from './ui.js';

const W = 1080, H = 1350;
const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();

function base(ctx) {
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
function wrap(ctx, text, y, maxW, lh) {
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

export async function yearCard({ year, who, rows }) {
  await document.fonts?.ready;
  const cv = Object.assign(document.createElement('canvas'), { width: W, height: H }), ctx = cv.getContext('2d');
  const accent = base(ctx);
  ctx.textAlign = 'center';
  ctx.fillStyle = accent; ctx.font = '500 36px "Chakra Petch", sans-serif';
  ctx.fillText(who, W / 2, 170);
  ctx.fillStyle = '#E7E5F7'; ctx.font = '600 120px "Chakra Petch", sans-serif';
  ctx.fillText(`Il mio ${year}`, W / 2, 300);
  let y = 430;
  for (const [big, small] of rows) {
    ctx.fillStyle = '#E7E5F7'; ctx.font = '600 72px "JetBrains Mono", monospace';
    ctx.fillText(big, W / 2, y);
    ctx.fillStyle = '#A9A6C8'; ctx.font = '400 34px "Chakra Petch", sans-serif';
    ctx.fillText(small, W / 2, y + 50);
    y += 150;
  }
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
