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

/** true when this item should render as a photo rather than a vector path */
export const hasPhoto = (item) =>
  !!(item && item.slot === 'dress' && GARMENT_BASE[item.shape] && photoFilter(item.shape, item.colour));

/** the <image> element for a photographic garment, sized to the rig box */
export function garmentImage(item, { x = 0, y = 0, w = 300, h = 620 } = {}) {
  const f = photoFilter(item.shape, item.colour);
  const style = f && f !== 'none' ? ` style="filter:${f}"` : '';
  return `<image href="${photoSrc(item.shape)}" x="${x}" y="${y}" width="${w}" height="${h}"`
    + ` preserveAspectRatio="xMidYMid meet"${style}/>`;
}
