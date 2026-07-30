/* ============ wardrobe catalogue ============
   Shapes live in parts.js; this file gives each shape its colourways
   and the tags the rating system reads:
     styles     : how strongly the piece reads as a style tag (0..1)
     formality  : 1 (beachwear) .. 5 (black tie)
     intensity  : makeup only — 0 (bare) .. 5 (full drama)
=============================================================== */
import { HAIR, DRESS, SHOES, ACC, LIPS, EYES, BLUSH } from './parts.js';
import { hexToHsl, isNeutral } from './util.js';

/* ---------- colourway sets reused across shapes ---------- */
const W = {
  brights: [
    { n: 'Coral', c: '#ff6f7d', c2: '#ffd0d6' },
    { n: 'Sunbeam', c: '#ffc341', c2: '#fff0c2' },
    { n: 'Lagoon', c: '#2ec5c0', c2: '#bff0ee' },
  ],
  jewels: [
    { n: 'Ruby', c: '#c0163c', c2: '#7a0a25' },
    { n: 'Emerald', c: '#0f7a52', c2: '#0a5138' },
    { n: 'Sapphire', c: '#1f3f9c', c2: '#132a6b' },
  ],
  neons: [
    { n: 'Neon Pink', c: '#ff2e9a', c2: '#12021a' },
    { n: 'Acid Lime', c: '#b6ff2e', c2: '#1a2402' },
    { n: 'Electric Blue', c: '#2ea8ff', c2: '#03192b' },
  ],
  pastels: [
    { n: 'Blush', c: '#ffc9d8', c2: '#fff0f5' },
    { n: 'Mint', c: '#bdf0d8', c2: '#eafff5' },
    { n: 'Lilac', c: '#d8c6ff', c2: '#f4eeff' },
  ],
  neutrals: [
    { n: 'Charcoal', c: '#33333c', c2: '#1c1c22' },
    { n: 'Camel', c: '#c69a6b', c2: '#8f6b45' },
    { n: 'Ivory', c: '#f4ece0', c2: '#ddd0bc' },
  ],
  darks: [
    { n: 'Midnight', c: '#161528', c2: '#0a0916' },
    { n: 'Wine', c: '#5b1230', c2: '#33081b' },
    { n: 'Forest', c: '#173b2b', c2: '#0d2419' },
  ],
  whites: [
    { n: 'Pearl', c: '#fbf6ef', c2: '#ffffff' },
    { n: 'Champagne', c: '#f3e3c8', c2: '#fffaf0' },
  ],
  metals: [
    { n: 'Gold', c: '#e8b13a', c2: '#a97a17' },
    { n: 'Silver', c: '#cfd6de', c2: '#8e99a5' },
    { n: 'Rose Gold', c: '#e0a08c', c2: '#b0705d' },
  ],
};

/* ---------- outfits: all dresses ----------
   Trousers and two-piece sets are gone. They generated as flat-lays that had to
   be rescaled apart, and the gap between legs kept surviving background removal
   as a white stripe. Fifteen dress styles give more variety than the old mix did
   and every brief still has several honest answers. */
const OUTFITS = [
  { shape: 'tennis', name: 'Tennis Dress', formality: 1, free: 1,
    styles: { sporty: 1, cute: .5, casual: .5, formal: -.8, bridal: -1 },
    ways: [...W.brights, ...W.neons] },

  { shape: 'tshirt', name: 'T-Shirt Dress', formality: 1, free: 1,
    styles: { casual: .9, edgy: .5, sporty: .4, minimal: .3, formal: -.8, bridal: -1 },
    ways: [...W.neutrals, ...W.darks, W.neons[1]] },

  { shape: 'skater', name: 'Skater Dress', formality: 2, free: 1,
    styles: { cute: .9, casual: .6, retro: .4, sporty: .3, formal: -.4 },
    ways: [...W.pastels, ...W.brights] },

  { shape: 'sundress', name: 'Sundress', formality: 2, free: 1,
    styles: { beach: .8, casual: .8, cute: .6, boho: .4, formal: -.5 },
    ways: [...W.pastels, ...W.brights] },

  { shape: 'kaftan', name: 'Beach Kaftan', formality: 2, free: 0,
    styles: { beach: 1, boho: .7, casual: .5, formal: -.6, sporty: -.4 },
    ways: [...W.brights, ...W.pastels] },

  { shape: 'shirt', name: 'Shirt Dress', formality: 3, free: 0,
    styles: { minimal: .8, casual: .6, formal: .4, edgy: .2 },
    ways: [...W.neutrals, ...W.darks] },

  { shape: 'mini', name: 'Mini Dress', formality: 3, free: 0,
    styles: { edgy: .8, glam: .5, retro: .3, formal: -.3, bridal: -.9 },
    ways: [...W.neons, ...W.jewels, W.darks[0]] },

  { shape: 'boho', name: 'Tiered Maxi', formality: 3, free: 0,
    styles: { boho: 1, casual: .5, cute: .4, formal: -.4, sporty: -.5 },
    ways: [...W.pastels, W.brights[1], W.neutrals[1]] },

  { shape: 'slip', name: 'Slip Dress', formality: 4, free: 0,
    styles: { minimal: .8, glam: .6, edgy: .4, retro: .2, sporty: -.7 },
    ways: [...W.jewels, ...W.metals, W.darks[0]] },

  { shape: 'sheath', name: 'Sheath Dress', formality: 4, free: 0,
    styles: { formal: 1, minimal: .9, glam: .3, casual: -.3, beach: -.8 },
    ways: [...W.neutrals, ...W.darks] },

  { shape: 'sequin', name: 'Sequin Dress', formality: 4, free: 0,
    styles: { retro: 1, glam: .8, edgy: .4, minimal: -.4, bridal: -.6 },
    ways: [...W.metals, ...W.neons] },

  { shape: 'cocktail', name: 'Cocktail Dress', formality: 4, free: 0,
    styles: { glam: .8, formal: .6, retro: .3, casual: -.4, sporty: -.9 },
    ways: [...W.jewels, ...W.darks, W.metals[0]] },

  { shape: 'gown', name: 'Evening Gown', formality: 5, free: 0,
    styles: { glam: 1, formal: 1, bridal: .3, casual: -.9, sporty: -1 },
    ways: [...W.jewels, ...W.darks, ...W.metals] },

  { shape: 'ballgown', name: 'Ball Gown', formality: 5, free: 0,
    styles: { glam: 1, formal: .9, cute: .4, retro: .3, casual: -1, sporty: -1 },
    ways: [...W.pastels, ...W.jewels] },

  { shape: 'bridal', name: 'Bridal Gown', formality: 5, free: 0,
    styles: { bridal: 1, formal: .7, glam: .5, minimal: .2, edgy: -.9, sporty: -1 },
    ways: [...W.whites, W.pastels[0]] },
];

/* ---------- hair ---------- */
const HAIRCOLS = [
  { n: 'Jet', c: '#1d1a22' }, { n: 'Chestnut', c: '#5a3320' }, { n: 'Honey', c: '#c08a3e' },
  { n: 'Platinum', c: '#e8ddc6' }, { n: 'Cherry', c: '#a01f3c' }, { n: 'Ocean', c: '#2f6f9e' },
  { n: 'Candy', c: '#e75fb0' },
];
const HAIRS = [
  { shape: 'long', name: 'Long Waves', formality: 3, free: 1, styles: { glam: .4, boho: .3, cute: .2 } },
  { shape: 'pony', name: 'Ponytail', formality: 2, free: 1, styles: { sporty: .7, casual: .5 } },
  { shape: 'bob', name: 'Sleek Bob', formality: 4, free: 1, styles: { minimal: .6, retro: .4, formal: .4 } },
  { shape: 'curls', name: 'Big Curls', formality: 4, free: 0, styles: { glam: .5, retro: .5, boho: .2 } },
  { shape: 'bun', name: 'Updo Bun', formality: 5, free: 0, styles: { formal: .7, bridal: .5, minimal: .4 } },
  { shape: 'braids', name: 'Braids', formality: 3, free: 0, styles: { boho: .7, casual: .4, cute: .3 } },
  { shape: 'pixie', name: 'Pixie Cut', formality: 3, free: 0, styles: { edgy: .7, minimal: .5, sporty: .2 } },
];

/* ---------- shoes ---------- */
const SHOELIST = [
  { shape: 'sneakers', name: 'Sneakers', formality: 1, free: 1,
    styles: { sporty: 1, casual: .8, edgy: .4, formal: -.9 }, ways: [...W.neutrals, ...W.neons] },
  { shape: 'sandals', name: 'Sandals', formality: 2, free: 1,
    styles: { beach: .9, casual: .6, boho: .4, formal: -.6 }, ways: [...W.metals, W.neutrals[1], W.brights[0]] },
  { shape: 'flats', name: 'Ballet Flats', formality: 2, free: 1,
    styles: { casual: .6, minimal: .5, cute: .3 }, ways: [...W.pastels, ...W.neutrals] },
  { shape: 'boots', name: 'Ankle Boots', formality: 3, free: 0,
    styles: { edgy: .8, casual: .4, retro: .3, beach: -.7 }, ways: [...W.darks, W.neutrals[1], W.jewels[0]] },
  { shape: 'platform', name: 'Platforms', formality: 4, free: 0,
    styles: { retro: .8, glam: .5, edgy: .5, sporty: -.5 }, ways: [...W.metals, ...W.brights] },
  { shape: 'heels', name: 'Stilettos', formality: 5, free: 0,
    styles: { glam: .8, formal: .7, sporty: -1 }, ways: [...W.jewels, ...W.darks, ...W.metals, W.whites[0]] },
];

/* ---------- accessories (multi-select, max 3) ---------- */
const ACCLIST = [
  { shape: 'shades', name: 'Sunglasses', formality: 2, free: 1,
    styles: { beach: .6, edgy: .5, casual: .4, bridal: -.8 }, ways: [W.darks[0], W.brights[0], W.metals[1]] },
  { shape: 'hat', name: 'Sun Hat', formality: 2, free: 1,
    styles: { beach: .7, boho: .6, casual: .3 }, ways: [W.neutrals[2], W.pastels[0], W.brights[1]] },
  { shape: 'choker', name: 'Choker', formality: 2, free: 1,
    styles: { edgy: .8, retro: .3, bridal: -.6 }, ways: [W.darks[0], W.neons[0], W.metals[1]] },
  { shape: 'earrings', name: 'Earrings', formality: 3, free: 1,
    styles: { glam: .5, formal: .3, retro: .2 }, ways: [...W.metals, W.jewels[0]] },
  { shape: 'bag', name: 'Handbag', formality: 3, free: 0,
    styles: { formal: .5, minimal: .4, glam: .2 }, ways: [...W.neutrals, ...W.jewels] },
  { shape: 'scarf', name: 'Silk Scarf', formality: 3, free: 0,
    styles: { boho: .7, retro: .4, casual: .2 }, ways: [...W.pastels, ...W.brights] },
  { shape: 'necklace', name: 'Necklace', formality: 4, free: 0,
    styles: { glam: .6, formal: .5, bridal: .3 }, ways: [...W.metals, ...W.jewels] },
  { shape: 'gloves', name: 'Opera Gloves', formality: 5, free: 0,
    styles: { formal: .7, retro: .6, glam: .4, sporty: -1 }, ways: [...W.whites, ...W.darks, W.jewels[0]] },
  { shape: 'tiara', name: 'Tiara', formality: 5, free: 0,
    styles: { bridal: .9, glam: .6, formal: .4, sporty: -1 }, ways: [...W.metals] },
];

/* ---------- makeup ---------- */
const LIPCOLS = [
  { n: 'Nude', c: '#c9736a' }, { n: 'Rose', c: '#d9455f' }, { n: 'Classic Red', c: '#c1102b' },
  { n: 'Berry', c: '#8e1b4a' }, { n: 'Coral', c: '#ff6a52' }, { n: 'Plum', c: '#5c1338' },
  { n: 'Fuchsia', c: '#e5257f' },
];
const LIPLIST = [
  { shape: 'natural', name: 'Tinted Balm', intensity: 1, formality: 2, free: 1,
    styles: { minimal: .6, casual: .5, sporty: .4, beach: .3 } },
  { shape: 'glossy', name: 'Gloss', intensity: 3, formality: 3, free: 1,
    styles: { cute: .5, retro: .4, glam: .3, casual: .2 } },
  { shape: 'matte', name: 'Matte', intensity: 3, formality: 4, free: 1,
    styles: { minimal: .5, formal: .5, glam: .3 } },
  { shape: 'bold', name: 'Bold Lip', intensity: 5, formality: 5, free: 0,
    styles: { glam: .7, edgy: .4, retro: .4, sporty: -.6 } },
];

const EYECOLS = [
  { n: 'Bare', c: '#d8b3a4' }, { n: 'Taupe', c: '#9a7b6b' }, { n: 'Bronze', c: '#b5762f' },
  { n: 'Teal', c: '#1f8b8b' }, { n: 'Violet', c: '#7a49c9' }, { n: 'Emerald', c: '#1c8a5a' },
  { n: 'Rose', c: '#d2668a' },
];
const EYELIST = [
  { shape: 'none', name: 'Bare Eyes', intensity: 0, formality: 1, free: 1,
    styles: { sporty: .6, minimal: .5, casual: .4 }, mono: true },
  { shape: 'soft', name: 'Soft Wash', intensity: 2, formality: 3, free: 1,
    styles: { minimal: .5, bridal: .4, casual: .3, boho: .3 } },
  { shape: 'winged', name: 'Winged Liner', intensity: 4, formality: 4, free: 1,
    styles: { retro: .6, glam: .4, edgy: .4 } },
  { shape: 'smoky', name: 'Smoky Eye', intensity: 5, formality: 4, free: 0,
    styles: { edgy: .7, glam: .5, sporty: -.7 } },
  { shape: 'glitter', name: 'Glitter Lid', intensity: 5, formality: 3, free: 0,
    styles: { glam: .6, retro: .5, edgy: .3, formal: -.2 } },
];

const BLUSHCOLS = [
  { n: 'Peach', c: '#ff9d7a' }, { n: 'Rose', c: '#f0728f' }, { n: 'Berry', c: '#c33a68' }, { n: 'Coral', c: '#ff7059' },
];
const BLUSHLIST = [
  { shape: 'none', name: 'No Blush', intensity: 0, formality: 2, free: 1, styles: { minimal: .5, sporty: .3 }, mono: true },
  { shape: 'peach', name: 'Soft Blush', intensity: 2, formality: 3, free: 1, styles: { cute: .5, bridal: .4, casual: .3 } },
  { shape: 'rosy', name: 'Rosy Cheeks', intensity: 3, formality: 3, free: 1, styles: { cute: .5, retro: .4, boho: .3 } },
  { shape: 'drama', name: 'Draped Blush', intensity: 5, formality: 4, free: 0, styles: { edgy: .6, glam: .5, retro: .4 } },
];

/* =============== build the item list =============== */

/** colour families a hex belongs to — the palette side of the rating */
export function colourClasses(hex) {
  const { h, s, l } = hexToHsl(hex);
  const out = [];
  if (isNeutral({ h, s, l })) out.push('neutral');
  if (l < 0.16) out.push('black');
  if (l < 0.32) out.push('dark');
  if (l > 0.88 && s < 0.2) out.push('white');
  if (s < 0.58 && l > 0.72) out.push('pastel');
  if (s > 0.72 && l >= 0.42 && l <= 0.68) out.push('neon');
  if (s > 0.55 && l >= 0.35) out.push('bright');
  if (s > 0.45 && l >= 0.2 && l <= 0.45) out.push('jewel');
  if (s > 0.2 && (h < 62 || h > 322)) out.push('warm');
  if (s > 0.2 && h >= 150 && h <= 285) out.push('cool');
  return out;
}

let seq = 0;
const mk = (o) => ({ id: `${o.slot}_${o.shape}_${seq++}`, ...o });

function buildColoured(list, slot, cat, shapes, palette, priceBase) {
  const items = [];
  for (const def of list) {
    const ways = def.ways || palette;
    ways.forEach((w, i) => {
      items.push(mk({
        slot, cat, shape: def.shape, name: `${def.name} · ${w.n}`, short: def.name,
        colour: w.c, colour2: w.c2, styles: def.styles, formality: def.formality,
        intensity: def.intensity ?? null,
        classes: colourClasses(w.c),
        cost: (def.free && i < def.free) ? 0 : priceBase + def.formality * 24 + i * 12,
        art: shapes[def.shape], // { view, draw } or { view, back, front } for hair
      }));
    });
  }
  return items;
}

export const ITEMS = [
  ...buildColoured(OUTFITS, 'dress', 'dress', DRESS, null, 60),
  ...buildColoured(SHOELIST, 'shoes', 'shoes', SHOES, null, 40),
  ...buildColoured(ACCLIST, 'acc', 'acc', ACC, null, 40),
  ...buildColoured(HAIRS.map((h) => ({ ...h, ways: HAIRCOLS })), 'hair', 'hair', HAIR, null, 40),
  ...buildColoured(LIPLIST.map((d) => ({ ...d, ways: d.mono ? [LIPCOLS[0]] : LIPCOLS })), 'lips', 'makeup', LIPS, null, 26),
  ...buildColoured(EYELIST.map((d) => ({ ...d, ways: d.mono ? [EYECOLS[0]] : EYECOLS })), 'eyes', 'makeup', EYES, null, 26),
  ...buildColoured(BLUSHLIST.map((d) => ({ ...d, ways: d.mono ? [BLUSHCOLS[0]] : BLUSHCOLS })), 'blush', 'makeup', BLUSH, null, 26),
];

export const itemById = (id) => ITEMS.find((i) => i.id === id);
export const itemsInSlot = (slot) => ITEMS.filter((i) => i.slot === slot);

/** slot metadata drives the tab bar, the doll layering and the scoring gates */
export const SLOTS = {
  hair:  { label: 'Hair', icon: '💇‍♀️', cat: 'hair', required: true, multi: false },
  dress: { label: 'Outfit', icon: '👗', cat: 'dress', required: true, multi: false },
  shoes: { label: 'Shoes', icon: '👠', cat: 'shoes', required: true, multi: false },
  acc:   { label: 'Extras', icon: '💎', cat: 'acc', required: false, multi: true, max: 3 },
  lips:  { label: 'Lips', icon: '💄', cat: 'makeup', required: true, multi: false },
  eyes:  { label: 'Eyes', icon: '👁️', cat: 'makeup', required: false, multi: false },
  blush: { label: 'Blush', icon: '🌷', cat: 'makeup', required: false, multi: false },
};

export const CATS = [
  { id: 'hair', label: 'Hair', icon: '💇‍♀️', slots: ['hair'] },
  { id: 'dress', label: 'Outfits', icon: '👗', slots: ['dress'] },
  { id: 'shoes', label: 'Shoes', icon: '👠', slots: ['shoes'] },
  { id: 'makeup', label: 'Makeup', icon: '💄', slots: ['lips', 'eyes', 'blush'] },
  { id: 'acc', label: 'Extras', icon: '💎', slots: ['acc'] },
];

/** everything free is owned from the start */
export const starterOwned = () => ITEMS.filter((i) => i.cost === 0).map((i) => i.id);

/** open on a simple summer look */
export function starterLook() {
  const pick = (slot, shape) => ITEMS.find((i) => i.slot === slot && i.shape === shape && i.cost === 0)?.id ?? null;
  return {
    hair: pick('hair', 'long'),
    dress: pick('dress', 'sundress'),
    shoes: pick('shoes', 'flats'),
    lips: pick('lips', 'natural'),
    eyes: null, blush: null, acc: [],
  };
}
