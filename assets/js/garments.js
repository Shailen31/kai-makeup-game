/* ============ photographic garment layers ============
   Each outfit SHAPE has one baked photo (assets/img/garments/<shape>.webp,
   generated via dev/comfy — see dev/comfy/README.md). The catalogue has 63
   outfit items because every shape ships in several colourways, so rather than
   generating 63 images the single photo is recoloured with a CSS filter derived
   from the HSL delta between the item's colour and the colour that was fed to
   the generator.

   The photo covers the full 720x1456 canvas, which maps onto the rig's
   300x620 box with the same preserveAspectRatio the control image used — so it
   lands exactly where the flat <path> used to be.
=========================================================== */
import { hexToHsl, clamp, round } from './util.js';

/** the colour each shape was generated in — see PROMPTS in dev/comfy/run.py */
export const GARMENT_BASE = {
  /* Each shape is generated in a SATURATED colour on purpose. Draining colour out for a
     charcoal or ivory colourway works fine, but hue-rotate cannot put chroma INTO a grey
     photo — generating the neutral colourway first would strand every coloured variant on
     the vector fallback. Bridal is the one exception: it has to be white. */
  tennis: '#ff6f7d',
  tshirt: '#2ea8ff',
  skater: '#ff6f7d',
  sundress: '#ff6f7d',
  kaftan: '#2ec5c0',
  shirt: '#1f3f9c',
  mini: '#ff2e9a',
  boho: '#ffc341',
  slip: '#c0163c',
  sheath: '#5b1230',
  sequin: '#e8b13a',
  cocktail: '#0f7a52',
  gown: '#c0163c',
  ballgown: '#1f3f9c',
  bridal: '#fbf6ef',
};

export const photoSrc = (shape) => `assets/img/garments/${shape}.webp`;

let seq = 0;

/**
 * Place a baked cut-out, recoloured by whichever route can actually reach the target.
 *
 * hue-rotate is used where both ends have chroma to work with. Duotone is used when
 * either end does not — and the TARGET matters as much as the base: recolouring a
 * saturated photo to charcoal or ivory used to apply saturate(0.04), which crushed the
 * cel shading and left a flat silhouette that read exactly like the old vector art.
 * Duotone remaps the luminance ramp instead, so the folds survive.
 */
export function tintedImage(href, box, baseHex, hex) {
  const attrs = `x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}"`
    + ' preserveAspectRatio="xMidYMid meet"';
  if (needsDuotone(baseHex) || targetNeedsDuotone(hex)) {
    const id = `dt-${++seq}`;
    return `<defs>${duotoneFilter(id, hex)}</defs><image href="${href}" ${attrs} filter="url(#${id})"/>`;
  }
  const f = filterFor(baseHex, hex);
  const style = f && f !== 'none' ? ` style="filter:${f}"` : '';
  return `<image href="${href}" ${attrs}${style}/>`;
}

/**
 * CSS filter that recolours a shape's photo towards `hex`, or null when the
 * recolour cannot work and the flat SVG path should be used instead.
 *
 * hue-rotate only moves existing colour around: it cannot add chroma to a
 * near-grey photo. So a charcoal suit cannot become emerald, and those items
 * keep the vector fill rather than showing the wrong colour.
 */
export function photoFilter(shape, hex) {
  const base = GARMENT_BASE[shape];
  if (!base) return null;
  return filterFor(base, hex);
}

/**
 * True when an asset's base colour has too little usable chroma for hue-rotate.
 *
 * HSL saturation is the wrong measure at the extremes: #f4ece0 reports s=0.48 despite
 * being near-white and #161528 reports s=0.31 despite being effectively black, because
 * saturation is relative to lightness. Absolute chroma catches both, and very dark or
 * very light bases go the same way — there is nothing there to rotate.
 */
export function needsDuotone(baseHex) {
  const { chroma, l } = chromaOf(baseHex);
  return chroma < 0.25 || l < 0.22 || l > 0.85;
}

/**
 * The same question asked of the TARGET, and it needs a stricter threshold.
 *
 * Reusing the base test here made pastels dusty: blush and mint have little chroma in
 * absolute terms and are very light, so they were being duotoned when hue-rotate reaches
 * them perfectly well and keeps them vivid. Only genuinely achromatic targets — greys,
 * ivories, near-blacks — need the ramp remapped.
 */
export function targetNeedsDuotone(hex) {
  const { chroma, l } = chromaOf(hex);
  return chroma < 0.12 || l < 0.22 || l > 0.93;
}

function chromaOf(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const ch = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  return { chroma: Math.max(...ch) - Math.min(...ch), l: hexToHsl(hex).l };
}

/**
 * SVG duotone filter: flatten the asset to luminance, then map that ramp onto `hex`.
 *
 * hue-rotate cannot put chroma into a near-grey image, which left black sunglasses and
 * white gloves rendering identically in every colourway. Remapping the luminance ramp
 * works from either end — a black lens becomes a dark tinted lens, a white glove becomes
 * a pale tinted glove — and keeps the cel shading, because shading IS the ramp.
 *
 * The low end is lifted off zero and the high end pushed past the raw value, or a very
 * dark asset stays black no matter what colour is asked for.
 */
export function duotoneFilter(id, hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
  const ch = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  /* The ramp has to scale with how light the TARGET is. A fixed lift pushed pale targets
     past 1.0, so blush, mint and lilac ballet flats all clipped to the same white. Light
     targets therefore get a gentler top end, which keeps their chroma, while dark targets
     keep the lift that stops them staying black. */
  const L = (Math.max(...ch) + Math.min(...ch)) / 2;
  const ramp = (c) => `${round(c * (0.10 + 0.20 * L), 3)} `
    + `${round(clamp(c * (1.25 - 0.40 * L) + 0.10 * (1 - L)), 3)}`;
  return `<filter id="${id}" color-interpolation-filters="sRGB">`
    + `<feColorMatrix type="saturate" values="0"/><feComponentTransfer>`
    + `<feFuncR type="table" tableValues="${ramp(ch[0])}"/>`
    + `<feFuncG type="table" tableValues="${ramp(ch[1])}"/>`
    + `<feFuncB type="table" tableValues="${ramp(ch[2])}"/>`
    + `</feComponentTransfer></filter>`;
}

/** the recolour itself, reusable for any baked asset that has a known base colour */
export function filterFor(base, hex) {
  const b = hexToHsl(base);
  const t = hexToHsl(hex);

  const baseNeutral = b.s < 0.18;
  const targetNeutral = t.s < 0.14;

  // a grey photo has no hue to rotate into a saturated colour
  if (baseNeutral && !targetNeutral) return null;

  const parts = [];

  if (!baseNeutral && !targetNeutral) {
    let d = (((t.h - b.h) % 360) + 360) % 360;
    if (d > 180) d -= 360;
    if (Math.abs(d) > 0.5) parts.push(`hue-rotate(${round(d)}deg)`);
    const sat = clamp(t.s / Math.max(b.s, 0.05), 0.35, 2.2);
    if (Math.abs(sat - 1) > 0.05) parts.push(`saturate(${round(sat, 2)})`);
  } else if (targetNeutral && !baseNeutral) {
    // drain the colour out for charcoal / ivory / camel colourways
    parts.push(`saturate(${round(clamp(t.s / Math.max(b.s, 0.05), 0.04, 0.6), 2)})`);
  }

  const bright = clamp(t.l / Math.max(b.l, 0.05), 0.5, 1.7);
  if (Math.abs(bright - 1) > 0.05) parts.push(`brightness(${round(bright, 2)})`);

  return parts.length ? parts.join(' ') : 'none';
}

/** every dress shape has a baked photo, and every colourway now has a route to it */
export const hasPhoto = (item) => !!(item && item.slot === 'dress' && GARMENT_BASE[item.shape]);

/** the <image> element for a photographic garment, sized to the rig box */
export function garmentImage(item, box = { x: 0, y: 0, w: 300, h: 620 }) {
  return tintedImage(photoSrc(item.shape), box, GARMENT_BASE[item.shape], item.colour);
}
