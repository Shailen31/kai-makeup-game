/* ============ doll compositor ============
   Builds one SVG string from the worn item ids, using the generated cartoon
   assets: a model image per hairstyle, makeup masks tinted per item, a baked
   dress, and baked accessory cut-outs placed at measured coordinates.

   The vector paper doll is gone. Its body, face, hair and makeup art were dead
   once the model landed, and its clothing was worse than dead — a flat SVG dress
   or a flat SVG necklace appearing beside generated ones reads as a bug. The
   shape library in parts.js survives because it is the CONTROL INPUT for asset
   generation (dev/comfy/ctl.html) and still supplies each item's thumbnail crop.

   Shoes are the one vector layer left, mapped onto the model's feet in model.js.
================================================================= */
import { SCENES } from './parts.js';
import { itemById } from './catalog.js';
import { hasPhoto, garmentImage } from './garments.js';
import { renderModel, hairImage, accImage, hasAccPhoto, accBox,
         shoeImage, hasShoePhoto, shoeBox } from './model.js';

/* Dresses are remapped onto the model's body, so they sit lower and wider than the
   rig box the old thumbnail crop assumed. */
const PHOTO_THUMB_VIEW = '8 215 284 390';
/* rig-space crops of the model: whole head, and just the made-up part of the face */
const MODEL_HEAD_VIEW = '96 58 108 152';
const MODEL_FACE_VIEW = '112 122 76 76';

const get = (id) => (id ? itemById(id) : null);
const drawItem = (it) => (it ? it.art.draw(it.colour, it.colour2) : '');

/** full look. outfit = {hair,dress,shoes,lips,eyes,blush,acc:[]} */
export function renderDoll(outfit, skin, opts = {}) {
  const dress = get(outfit.dress);
  return renderModel(outfit, {
    shoes: hasShoePhoto(get(outfit.shoes)) ? shoeImage(get(outfit.shoes)) : '',
    dress: hasPhoto(dress) ? garmentImage(dress) : '',
    accItems: (outfit.acc || []).map(get).filter(Boolean),
  }, opts);
}

/** tray thumbnail — every category previews the asset the game actually shows */
export function renderThumb(item, skin) {
  const svg = (view, inner) => `<svg viewBox="${view}" xmlns="http://www.w3.org/2000/svg"`
    + ` preserveAspectRatio="xMidYMid meet">${inner}</svg>`;

  if (item.slot === 'hair') {
    /* rendered through renderModel so the colour tint is applied — otherwise all seven
       colourways of a style show the same brown thumbnail */
    return svg(MODEL_HEAD_VIEW,
      renderModel({ hair: item.id }, {}).replace(/^<svg[^>]*>|<\/svg>$/g, ''));
  }
  if (item.cat === 'makeup') {
    /* the model's own face with just this item applied, so the swatch shows its real effect */
    return svg(MODEL_FACE_VIEW,
      renderModel({ [item.slot]: item.id }, {}).replace(/^<svg[^>]*>|<\/svg>$/g, ''));
  }
  if (item.slot === 'dress' && hasPhoto(item)) {
    return svg(PHOTO_THUMB_VIEW, garmentImage(item));
  }
  if (item.slot === 'acc' && hasAccPhoto(item)) {
    /* crop to the accessory's own placement box, with a little air around it */
    const b = accBox(item.shape);
    const pad = Math.max(b.w, b.h) * 0.18;
    return svg(`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`, accImage(item));
  }
  if (item.slot === 'shoes' && hasShoePhoto(item)) {
    const b = shoeBox(item.shape);
    const pad = b.w * 0.12;
    return svg(`${b.x - pad} ${b.y - pad} ${b.w + pad * 2} ${b.h + pad * 2}`, shoeImage(item));
  }
  return svg(item.art.view, drawItem(item));
}

export const sceneFor = (theme) => SCENES[theme?.scene] || SCENES.studio;
