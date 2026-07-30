/* ============ photographic cartoon model ============
   Replaces the vector paper doll with a generated 3D-cartoon model. Assets are
   produced by dev/comfy — see dev/comfy/README.md.

   One image per hairstyle (the hair is part of the render, so it cannot be a
   separate layer), plus three greyscale masks for the makeup slots. Makeup is
   tinted in the browser: colour from the catalogue item, opacity from its
   intensity, so the whole makeup catalogue and the scoring system are unchanged.

   The model has a much larger head than the vector rig, so accessories and
   shoes — still vector — are wrapped in group transforms that map the rig's
   head and feet onto the model's. Those two transforms are the approximate part
   of this file; everything else lands exactly.
=========================================================== */
import { itemById, SLOTS } from './catalog.js';
import { clamp, round } from './util.js';
import { filterFor } from './garments.js';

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
  shades:   { x: 122, y: 139, w: 56,  h: 22 },
  /* Paired assets need the box solved, not guessed. The two earrings sit at 0.2 and 0.8
     of their asset's width, so landing them on the ears at rig x117 and x182 needs a
     width of (182-117)/0.6 = 108 starting at 117 - 0.2*108. The box aspect must also
     match the asset's, or preserveAspectRatio="meet" shrinks it and pulls both pieces
     toward the centre — which is how the earrings ended up on her nose. */
  earrings: { x: 95,  y: 148, w: 108, h: 80 },
  choker:   { x: 134, y: 203, w: 32,  h: 14 },
  necklace: { x: 128, y: 210, w: 44,  h: 44 },
  scarf:    { x: 133, y: 200, w: 34,  h: 55 },
  /* gloves: pieces at 0.11 and 0.89, onto forearms at rig x104 and x202 */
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

export function accImage(item) {
  const p = ACC_PLACE[item.shape];
  if (!p) return '';
  const f = filterFor(ACC_BASE[item.shape], item.colour);
  const style = f && f !== 'none' ? ` style="filter:${f}"` : '';
  return `<image href="assets/img/acc/${item.shape}.webp" x="${p.x}" y="${p.y}"`
    + ` width="${p.w}" height="${p.h}" preserveAspectRatio="xMidYMid meet"${style}/>`;
}
/* Rig shoe box (x104..196, y546..586) onto the model's measured feet: rig y536..560,
   x125..177. Uniform 0.6 keeps each shoe's own proportions. Measured, not guessed —
   an earlier estimate put the soles at y602 and the shoes floated below her. */
const FEET_T = 'translate(150 536) scale(0.6) translate(-150 -546)';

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

let seq = 0;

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
    ${makeupTints(outfit, uid)}
    ${vector.shoes ? `<g transform="${FEET_T}">${vector.shoes}</g>` : ''}
    ${vector.dress || ''}
    ${(vector.accItems || []).map((it) => (hasAccPhoto(it) ? accImage(it) : '')).join('')}
  </svg>`;
}

/** slots whose art is still vector and therefore looks out of style */
export const VECTOR_SLOTS = Object.keys(SLOTS).filter((s) => s === 'shoes' || s === 'acc');
