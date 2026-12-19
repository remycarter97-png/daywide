// Where the buttons go on an iPhone Duo.
// Its clock and Wi-Fi sit in an 84pt strip down the right side of the screen.
//   "in"      the page reaches the strip, so the buttons go under the clock
//   "beside"  iOS ends a Home Screen app's window at the strip and reports no
//             safe area for it (iOS 27.2), so the buttons go right next to it
import { saveSettings, state } from './store.js';

const root = document.documentElement, STRIP = 84;
const meta = document.querySelector('meta[name=viewport]'), NORMAL = meta.content;
const installed = navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const probe = document.createElement('div');
probe.id = 'insets';
probe.setAttribute('aria-hidden', 'true');
document.body.append(probe);
const right = () => probe.offsetWidth, left = () => probe.offsetHeight;
const near = (a, b) => Math.abs(a - b) <= 5;

let shape = null; // the window iOS gave us, before any widening: 'open' or 'shut'
let wide = false, onMove = () => {}, trial = 0;

function look() {
  if (!installed || innerHeight < 540) return null;
  return near(innerWidth, 867) || near(innerWidth, 871) ? 'open' : near(innerWidth, 382) || near(innerWidth, 386) ? 'shut' : null;
}
export const canGoUnder = () => !!shape && right() < 40;
export const isUnder = () => root.dataset.strip === 'in';
const frames = (n) => new Promise((ok) => { const f = () => (n-- ? requestAnimationFrame(f) : ok()); f(); });

function place() {
  const before = root.dataset.strip;
  const now = wide || (right() > 40 && left() < 20) ? 'in' : shape === 'open' ? 'beside' : '';
  if (now) root.dataset.strip = now; else delete root.dataset.strip;
  root.style.setProperty('--strip', `${wide ? STRIP : right()}px`);
  if (before !== root.dataset.strip) onMove();
}

// Asks iOS to lay the page out at the full screen size, so it runs under the strip.
async function widen() {
  if (wide || !shape || right() > 40) return false;
  const [w, h] = shape === 'open' ? [951, 669] : [466, 678];
  meta.content = `width=${w}, height=${h}, initial-scale=1, minimum-scale=1, maximum-scale=1, viewport-fit=cover`;
  await frames(4);
  if (root.clientWidth < w - 5) { meta.content = NORMAL; await frames(2); return false; }
  wide = true; place();
  return true;
}
async function narrow() {
  if (!wide) return;
  wide = false; meta.content = NORMAL;
  await frames(4); shape = look(); place();
}

let checking = false;
export async function checkStrip() {
  // The keyboard changes the visible size; that isn't folding.
  if (checking || document.activeElement?.matches('input, textarea, select')) return;
  checking = true;
  try {
    // Folding or unfolding: go back to a normal window, then measure again.
    const seen = visualViewport?.width || innerWidth;
    if (wide && !near(seen, 951) && !near(seen, 867) && shape === 'open') await narrow();
    else if (wide && shape === 'shut' && seen > 600) await narrow();
    if (!wide) { shape = look(); place(); if (state.settings.under) await widen(); }
  } finally { checking = false; }
}

// Turns the strip on as a trial: it stays only if a button in the strip gets tapped.
export async function tryUnder(say) {
  if (!await widen()) { say("Your iPhone won't let the app use that space, so the buttons stay beside it."); return false; }
  say('Tap any button under the clock within 20 seconds to keep them there.');
  clearTimeout(trial);
  trial = setTimeout(async () => { trial = 0; await narrow(); say('Put back, because no tap came through from under the clock.'); }, 20_000);
  return true;
}
export async function stopUnder() { clearTimeout(trial); trial = 0; saveSettings({ under: false }); await narrow(); }

export function startDuo(moved) {
  onMove = moved;
  // iOS can settle these after launch without any resize event.
  new ResizeObserver(() => checkStrip()).observe(probe);
  visualViewport?.addEventListener('resize', () => checkStrip());
  visualViewport?.addEventListener('scroll', () => { if (wide && visualViewport.offsetLeft) scrollTo(0, 0); });
  // iOS may not turn touches in the strip into taps, so do that here.
  let from = null;
  const inStrip = (t) => wide && t.clientX > root.clientWidth - STRIP;
  document.addEventListener('touchstart', (e) => { const t = e.touches[0]; from = e.touches.length === 1 && inStrip(t) ? [t.clientX, t.clientY] : null; }, { passive: true, capture: true });
  document.addEventListener('touchend', (e) => {
    const t = e.changedTouches[0];
    if (!from || !inStrip(t) || Math.hypot(t.clientX - from[0], t.clientY - from[1]) > 14 || document.querySelector('dialog[open]')) return;
    const b = [...document.querySelectorAll('#nav button')].find((x) => { const r = x.getBoundingClientRect(); return t.clientX >= r.left && t.clientX <= r.right && t.clientY >= r.top && t.clientY <= r.bottom; });
    if (!b) return;
    e.preventDefault();
    b.click();
  }, { passive: false, capture: true });
  document.addEventListener('click', (e) => {
    if (trial && wide && e.target.closest('#nav button')) { clearTimeout(trial); trial = 0; saveSettings({ under: true }); }
  }, true);
  shape = look(); place(); checkStrip();
}

export const screenInfo = () => `${innerWidth} × ${innerHeight}, edges ${right()}/${left()}, ${installed ? 'installed' : 'browser'}${root.dataset.strip ? `, ${root.dataset.strip}` : ''}`;
