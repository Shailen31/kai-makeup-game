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

export const MODEL = 'a';
const IMG = (name) => `assets/img/model/${name}.webp`;
const HAIR_SHAPES = ['long', 'pony', 'bob', 'curls', 'bun', 'braids', 'pixie'];

/** rig head box (cy84, top38, chin130) mapped onto the model's (top69, chin202) */
const HEAD_T = 'translate(150 69) scale(1.446) translate(-150 -38)';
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
    ${vector.accs ? `<g transform="${HEAD_T}">${vector.accs}</g>` : ''}
  </svg>`;
}

/** slots whose art is still vector and therefore looks out of style */
export const VECTOR_SLOTS = Object.keys(SLOTS).filter((s) => s === 'shoes' || s === 'acc');
