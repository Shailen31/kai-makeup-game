/* ============ photographic cartoon model ============
   Replaces the vector paper doll with a generated 3D-cartoon model. Assets are
   produced by dev/comfy — see dev/comfy/README.md.

   One image per hairstyle (the hair is part of the render, so it cannot be a
   separate layer), plus three greyscale masks for the makeup slots. Makeup is
   tinted in the browser: colour from the catalogue item, opacity from its
   intensity, so the whole makeup catalogue and the scoring system are unchanged.

   Accessories are baked cut-outs placed at boxes measured on the model. Shoes are
   the last vector layer and are mapped onto the model's feet by a group transform,
   which is the one approximate part of this file.
=========================================================== */
import { itemById, SLOTS } from './catalog.js';
import { clamp, round, hexToHsl } from './util.js';
import { tintedImage } from './garments.js';

let seq = 0;

export const MODEL = 'a';
const IMG = (name) => `assets/img/model/${name}.webp`;
const HAIR_SHAPES = ['long', 'pony', 'bob', 'curls', 'bun', 'braids', 'pixie'];

/* Accessories are baked cut-outs placed at boxes measured on the model with grid.py —
   ears at rig (117,157) and (182,157), neck y203..217, chest y223..240, hands at
   (100,377) and (190,377). Each box's aspect roughly matches its asset so
   preserveAspectRatio has little work to do. Wrapping them all in one head-shaped
   group transform, as an earlier pass did, put necklaces on foreheads. */
const ACC_PLACE = {
  hat:      { x: 96,  y: 50,  w: 108, h: 56 },
  tiara:    { x: 118, y: 56,  w: 64,  h: 38 },
  /* her cartoon eyes are large, so the glasses have to be too: the lenses need to cover
     rig y139..162 and reach x117..183, where the first box was 56 wide and looked like
     reading glasses on a doll */
  shades:   { x: 117, y: 136, w: 66,  h: 26 },
  /* Earrings are placed per side from split halves. One image holding both forced a single
     box to satisfy size AND separation, and separation won — sizing them right pulled them
     off the ears, putting them on the ears made them enormous. */
  earrings: { pair: [{ x: 108, y: 152, w: 13, h: 24 }, { x: 179, y: 152, w: 13, h: 24 }] },
  choker:   { x: 134, y: 203, w: 32,  h: 14 },
  necklace: { x: 128, y: 210, w: 44,  h: 44 },
  scarf:    { x: 133, y: 200, w: 34,  h: 55 },
  gloves:   { x: 90,  y: 300, w: 126, h: 90 },
  bag:      { x: 86,  y: 366, w: 30,  h: 33 },
};

/* the colour each accessory was generated in */
const ACC_BASE = {
  tiara: '#e8b13a', hat: '#f4ece0', shades: '#161528', earrings: '#e8b13a',
  choker: '#161528', necklace: '#e8b13a', scarf: '#ff6f7d', gloves: '#fbf6ef',
  bag: '#c0163c',
};

export const hasAccPhoto = (item) => !!(item && ACC_PLACE[item.shape]);
export function accBox(shape) {
  const p = ACC_PLACE[shape];
  if (!p.pair) return p;
  const x0 = Math.min(...p.pair.map((b) => b.x));
  const x1 = Math.max(...p.pair.map((b) => b.x + b.w));
  const y0 = Math.min(...p.pair.map((b) => b.y));
  const y1 = Math.max(...p.pair.map((b) => b.y + b.h));
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

export function accImage(item) {
  const p = ACC_PLACE[item.shape];
  if (!p) return '';
  const base = ACC_BASE[item.shape];
  if (p.pair) {
    return p.pair.map((box, i) => tintedImage(
      `assets/img/acc/${item.shape}_${i ? 'r' : 'l'}.webp`, box, base, item.colour)).join('');
  }
  return tintedImage(`assets/img/acc/${item.shape}.webp`, p, base, item.colour);
}
/* Shoes are baked pairs now, not vector. Each asset is one connected piece, so placement
   is a single rule: 60 units wide centred on the model's feet (measured at rig x125..177)
   with the sole sitting on her sole line at rig y562. Height follows each asset's own
   aspect so nothing is squashed — boots are tall, sandals are flat. */
const SHOE_W = 60, SHOE_SOLE = 562;
const SHOE_ASPECT = {
  heels: 1.62, sandals: 2.77, flats: 1.87, boots: 1.02, platform: 1.54, sneakers: 1.96,
};
export const hasShoePhoto = (item) => !!(item && SHOE_ASPECT[item.shape]);
export function shoeBox(shape) {
  const h = SHOE_W / SHOE_ASPECT[shape];
  return { x: 150 - SHOE_W / 2, y: SHOE_SOLE - h, w: SHOE_W, h };
}
const SHOE_BASE = {
  heels: '#c0163c', sandals: '#e8b13a', flats: '#ffc9d8',
  boots: '#161528', platform: '#e8b13a', sneakers: '#33333c',
};
export function shoeImage(item) {
  return tintedImage(`assets/img/shoes/${item.shape}.webp`, shoeBox(item.shape),
                     SHOE_BASE[item.shape], item.colour);
}

/* Hair colour. The catalogue has 7 colours per style; generating 7 models per style would
   be 49 renders, so the hair region is masked once per style (dev/comfy/hairmask.py) and
   tinted live. "color" blending takes the hue and chroma of the tint while keeping the
   render's own luminance, which preserves the shading — but it cannot lighten, so a pale
   target like platinum gets an extra screen pass proportional to how much lighter it is
   than the base hair. */
const HAIR_BASE_L = 0.19;   // measured median hair luminance, #3d2b26
const hairMask = (style) => IMG(`${MODEL}-${style}-hair`);

/* makeup intensity (0..5) -> tint opacity, per slot */
const OPACITY = {
  lips: (i) => clamp(0.30 + i * 0.13, 0, 0.95),
  eyes: (i) => clamp(i * 0.115, 0, 0.6),
  blush: (i) => clamp(i * 0.10, 0, 0.5),
};

const get = (id) => (id ? itemById(id) : null);

export function hairImage(outfit) {
  const hair = get(outfit.hair);
  const shape = hair && HAIR_SHAPES.includes(hair.shape) ? hair.shape : 'long';
  return IMG(`${MODEL}-${shape}`);
}

/** the three mask <mask> defs, keyed per render so ids never collide */
function hairTint(outfit, uid) {
  const hair = get(outfit.hair);
  if (!hair) return '';
  const style = HAIR_SHAPES.includes(hair.shape) ? hair.shape : 'long';
  const { l } = hexToHsl(hair.colour);
  const lift = clamp((l - HAIR_BASE_L) * 1.15, 0, 0.85);
  const mask = `<mask id="hm-${uid}" maskUnits="userSpaceOnUse" x="0" y="0" width="300"`
    + ` height="620"><image href="${hairMask(style)}" x="0" y="0" width="300" height="620"`
    + ` preserveAspectRatio="xMidYMid meet"/></mask>`;
  const rect = (fill, blend, o) => `<rect x="0" y="0" width="300" height="620" fill="${fill}"`
    + ` opacity="${round(o, 2)}" mask="url(#hm-${uid})" style="mix-blend-mode:${blend}"/>`;
  return `<defs>${mask}</defs>${rect(hair.colour, 'color', 1)}`
    + (lift > 0.02 ? rect(hair.colour, 'screen', lift) : '');
}

function maskDefs(uid) {
  return ['lips', 'eyes', 'blush'].map((n) =>
    `<mask id="mk-${n}-${uid}" maskUnits="userSpaceOnUse" x="0" y="0" width="300" height="620">`
    + `<image href="${IMG(`${MODEL}-mask-${n}`)}" x="0" y="0" width="300" height="620"`
    + ` preserveAspectRatio="xMidYMid meet"/></mask>`).join('');
}

/** one multiply-blended tint per worn makeup item */
function makeupTints(outfit, uid) {
  return ['eyes', 'blush', 'lips'].map((slot) => {
    const it = get(outfit[slot]);
    if (!it || !it.intensity) return '';
    const o = OPACITY[slot](it.intensity);
    if (o <= 0.01) return '';
    return `<rect x="0" y="0" width="300" height="620" fill="${it.colour}"`
      + ` opacity="${round(o, 2)}" mask="url(#mk-${slot}-${uid})"`
      + ` style="mix-blend-mode:multiply"/>`;
  }).join('');
}

/**
 * Full model render. `vector` supplies the still-vector layers so this module
 * doesn't need to import the SVG part library: {shoes, dress, accs}.
 */
export function renderModel(outfit, vector, opts = {}) {
  const uid = ++seq;
  return `<svg viewBox="0 0 300 620" xmlns="http://www.w3.org/2000/svg" ${opts.attrs || ''} aria-label="model">
    <defs>${maskDefs(uid)}</defs>
    <image href="${hairImage(outfit)}" x="0" y="0" width="300" height="620"
           preserveAspectRatio="xMidYMid meet"/>
    ${hairTint(outfit, uid)}
    ${makeupTints(outfit, uid)}
    ${vector.shoes || ''}
    ${vector.dress || ''}
    ${(vector.accItems || []).map((it) => (hasAccPhoto(it) ? accImage(it) : '')).join('')}
  </svg>`;
}

/** the only slot still drawn from vector art */
export const VECTOR_SLOTS = Object.keys(SLOTS).filter((s) => s === 'shoes');
