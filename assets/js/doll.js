/* ============ paper-doll compositor ============
   Builds one SVG string from the worn item ids. Layer order matters:
   hair-back → body → face → makeup → shoes → outfit → hair-over → hair-front → extras
   Shoes sit under the outfit on purpose, so a floor-length gown hides boots
   instead of letting them punch through the skirt.
================================================================= */
import { body, face, SCENES } from './parts.js';
import { itemById } from './catalog.js';
import { hasPhoto, garmentImage } from './garments.js';

const VIEW = '0 0 300 620';
const PHOTO_THUMB_VIEW = '6 128 288 434';

const headBlank = (skin) => `
  <ellipse cx="109" cy="90" rx="7" ry="10" fill="${skin}"/>
  <ellipse cx="191" cy="90" rx="7" ry="10" fill="${skin}"/>
  <ellipse cx="150" cy="84" rx="40" ry="46" fill="${skin}"/>`;

const legStub = (skin) => `
  <path d="M124 430 L118 548 h30 l6 -118z" fill="${skin}"/>
  <path d="M176 430 L182 548 h-30 l-6 -118z" fill="${skin}"/>`;

const get = (id) => (id ? itemById(id) : null);
const drawItem = (it) => (it ? it.art.draw(it.colour, it.colour2) : '');

/* outfits prefer a baked photo when one exists for the shape, falling back to
   the vector path when the colourway can't be reached by recolouring it */
const drawOutfit = (it) => (!it ? '' : hasPhoto(it) ? garmentImage(it) : drawItem(it));

/** full model. outfit = {hair,dress,shoes,lips,eyes,blush,acc:[]} */
export function renderDoll(outfit, skin, opts = {}) {
  const hair = get(outfit.hair);
  const accs = (outfit.acc || []).map(get).filter(Boolean);
  const lips = get(outfit.lips);

  return `<svg viewBox="${VIEW}" xmlns="http://www.w3.org/2000/svg" ${opts.attrs || ''} aria-label="model">
    ${hair ? hair.art.back(hair.colour) : ''}
    ${body(skin)}
    ${face()}
    ${drawItem(get(outfit.blush))}
    ${drawItem(get(outfit.eyes))}
    ${lips ? lips.art.draw(lips.colour) : defaultLips()}
    ${drawItem(get(outfit.shoes))}
    ${drawOutfit(get(outfit.dress))}
    ${hair && hair.art.over ? hair.art.over(hair.colour) : ''}
    ${hair ? hair.art.front(hair.colour) : ''}
    ${accs.map(drawItem).join('')}
  </svg>`;
}

/* bare mouth so the face never looks unfinished before lipstick is picked */
const defaultLips = () => `
  <path d="M139 108 q11 -6 22 0 q-11 8 -22 0Z" fill="#c98a80"/>`;

/** tray thumbnail — same art, tighter viewBox, plus just enough context to read */
export function renderThumb(item, skin) {
  /* photographic outfits drape wider than the vector path they replaced, so the
     path's tight thumbnail crop would clip the skirt — frame the whole rig box */
  const v = hasPhoto(item) ? PHOTO_THUMB_VIEW : item.art.view;
  let inner;
  if (item.slot === 'hair') {
    inner = `${item.art.back(item.colour)}${headBlank(skin)}`
      + `${item.art.over ? item.art.over(item.colour) : ''}${item.art.front(item.colour)}`;
  } else if (item.cat === 'makeup') {
    inner = `${headBlank(skin)}${face()}${item.slot === 'lips' ? '' : defaultLips()}${item.art.draw(item.colour)}`;
  } else if (item.slot === 'shoes') {
    inner = `${legStub(skin)}${item.art.draw(item.colour, item.colour2)}`;
  } else if (item.slot === 'acc') {
    inner = `${headBlank(skin)}${item.art.draw(item.colour, item.colour2)}`;
  } else if (hasPhoto(item)) {
    /* the photo spans the whole rig, so the tray's tighter viewBox crops
       straight to the garment — no separate thumbnail asset needed */
    inner = garmentImage(item);
  } else {
    inner = item.art.draw(item.colour, item.colour2);
  }
  return `<svg viewBox="${v}" xmlns="http://www.w3.org/2000/svg" preserveAspectRatio="xMidYMid meet">${inner}</svg>`;
}

export const sceneFor = (theme) => SCENES[theme?.scene] || SCENES.studio;
