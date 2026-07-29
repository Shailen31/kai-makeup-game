/* ============ small helpers: dom, colour maths, storage ============ */

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const round = (v, d = 0) => {
  const m = 10 ** d;
  return Math.round(v * m) / m;
};

/* ---------- colour ---------- */

/** '#rrggbb' -> {h:0-360, s:0-1, l:0-1} */
export function hexToHsl(hex) {
  let h = hex.replace('#', '');
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let s = 0, hue = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0));
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue *= 60;
  }
  return { h: hue, s, l };
}

/** shortest distance between two hues, 0..180 */
export const hueDist = (a, b) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

/** a colour with no meaningful hue reads as neutral and never clashes */
export const isNeutral = ({ s, l }) => s < 0.18 || l < 0.14 || l > 0.92;

/** darken / lighten for auto-generated shading, returns css hsl() */
export function shade(hex, dl = -0.12, ds = 0) {
  const { h, s, l } = hexToHsl(hex);
  return `hsl(${round(h)} ${round(clamp(s + ds) * 100)}% ${round(clamp(l + dl) * 100)}%)`;
}

/* ---------- storage ---------- */
const KEY = 'kairo.makeup.save.v1';

export function load(fallback) {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? { ...fallback, ...JSON.parse(raw) } : { ...fallback };
  } catch {
    return { ...fallback };
  }
}
export function save(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch { /* private mode — run without persistence */ }
}
export function wipe() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
}
