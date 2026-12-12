// Cardinal: piccoli effetti che danno carattere all'app (richiesta dell'utente: "anche fini a se stessi").
// Tutti spenti con "riduci movimento"; l'inclinazione solo dove c'è un mouse. Solo transform e opacity.
// Provati e tolti su richiesta dell'utente: la luce che segue il mouse sulle schede ("dà fastidio") e i numeri
// che si decifrano ("casino inutile"). Non rimetterli.
import { MOTION } from './core.js';

const FINE = matchMedia('(hover: hover) and (pointer: fine)');

/* ---------------- Copertina e immagine del profilo che si inclinano ----------------
   Come una carta olografica: la scheda si inclina verso il mouse e un riflesso le scorre sopra. */
const TILT = '.detail .holo, .prof-av, .wl-card';
let tilted = null;
function tilt(el, e) {
  const r = el.getBoundingClientRect();
  const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
  el.classList.add('fx-tilt');
  el.style.transform = `perspective(900px) rotateX(${(-y * 9).toFixed(2)}deg) rotateY(${(x * 11).toFixed(2)}deg)`;
  el.style.setProperty('--sx', `${(x * 60).toFixed(1)}%`);
}
function untilt() {
  if (!tilted) return;
  tilted.style.transform = ''; tilted = null;
}
if (MOTION) {
  document.addEventListener('pointermove', e => {
    if (!FINE.matches || e.pointerType !== 'mouse') return;
    const t = e.target.closest?.(TILT);
    if (t !== tilted) untilt();
    if (t && !t.closest('.page-ghost, .is-editing')) { tilted = t; tilt(t, e); }
  }, { passive: true });
  document.addEventListener('pointerleave', untilt);
}

/* ---------------- Medaglie ed emblemi che girano ----------------
   Un tocco su una medaglia o sull'emblema di un obiettivo (fuori da link e pulsanti) la fa girare su se stessa. */
const spin = m => { m.classList.remove('fx-spin'); void m.offsetWidth; m.classList.add('fx-spin'); m.addEventListener('animationend', () => m.classList.remove('fx-spin'), { once: true }); };
document.addEventListener('click', e => {
  if (!MOTION) return;
  const m = e.target.closest('.medal:not(.mini), .achv-row .badge, .lv-tiers .badge, .lv-num');
  if (!m || (m.closest('a, button') && !m.matches('.lv-num'))) return;
  spin(m);
});

/* ---------------- Logo disturbato ----------------
   Un tocco breve sul logo lo fa tremolare per un attimo, come un segnale disturbato (la pressione lunga resta
   quella della modalità +18: lì il clic viene annullato e il disturbo non parte). */
document.addEventListener('click', e => {
  const a = e.target.closest('.top .brand');
  if (!a || e.defaultPrevented || !MOTION) return;
  a.classList.remove('fx-glitch'); void a.offsetWidth; a.classList.add('fx-glitch');
  setTimeout(() => a.classList.remove('fx-glitch'), 520);
});

/* ---------------- Coriandoli olografici ----------------
   Quando una serie diventa d'oro o di platino: rombi che esplodono dal centro e ricadono, nei colori della medaglia
   e del sistema. Un solo strato fisso, tolto alla fine. */
export function confetti(kind = 'au') {
  if (!MOTION || document.hidden) return;
  const cols = kind === 'pt' ? ['#FFFFFF', '#D3E3F7', '#8EA5C9', '#EEF5FF'] : ['#FFEBB0', '#E3AE45', '#FFF2CC', '#C98A2A'];
  const layer = document.createElement('div');
  layer.className = 'fx-confetti'; layer.setAttribute('aria-hidden', 'true');
  const W = innerWidth, H = innerHeight, n = Math.min(70, Math.round(W / 12));
  let last = null;
  for (let i = 0; i < n; i++) {
    const p = document.createElement('i');
    const s = 6 + Math.random() * 8;
    p.style.cssText = `width:${s}px;height:${s * (Math.random() < .5 ? 1 : 1.6)}px;left:${W / 2}px;top:${H * .38}px;--c:${i % 4 === 3 ? 'var(--accent)' : cols[i % cols.length]}`;
    layer.append(p);
    const ang = Math.random() * Math.PI * 2, sp = 140 + Math.random() * Math.min(W, 700) * .55;
    const dx = Math.cos(ang) * sp, dy = Math.sin(ang) * sp * .7 - 120, fall = H * (.45 + Math.random() * .4);
    const r = (Math.random() - .5) * 1440, dur = 1500 + Math.random() * 1100;
    last = p.animate([
      { transform: 'translate(-50%, -50%) scale(.2) rotate(0deg)', opacity: 1 },
      { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(1) rotate(${r / 2}deg)`, opacity: 1, offset: .35 },
      { transform: `translate(calc(-50% + ${dx * 1.2}px), calc(-50% + ${dy + fall}px)) scale(.9) rotate(${r}deg)`, opacity: 0 },
    ], { duration: dur, easing: 'cubic-bezier(.15, .7, .3, 1)', fill: 'forwards', delay: Math.random() * 120 });
  }
  document.body.append(layer);
  setTimeout(() => layer.remove(), 3000);
}

/* ---------------- Console nascosta ----------------
   Sul computer, "/" (fuori dai campi di testo) apre il prompt di Cardinal. Il codice si carica solo la prima volta. */
document.addEventListener('keydown', e => {
  if (e.key !== '/' || e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
  const t = e.target;
  if (t.closest?.('input, textarea, select, [contenteditable="true"], dialog')) return;
  if (document.body.classList.contains('auth-page') || $id('#view')?.closest('.auth-page')) return;
  e.preventDefault();
  import('./console.js').then(m => m.openConsole());
});
const $id = s => document.querySelector(s);
