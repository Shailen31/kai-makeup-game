/* ============ SVG part library ============
   One flat-vector paper doll drawn in a 300x620 space.
   Every shape is a function of its colour(s), so a handful of shapes
   plus a palette gives a large wardrobe for very little bytes.

   Landmarks (keep these fixed or layers stop lining up):
     head    ellipse cx150 cy84  rx40 ry46
     neck    x138..162  y112..142
     shoulder y148   chest x106..194
     waist   y252     hip y292  (x116..184)
     legs    x118..148 / x152..182   ankle y548
     feet    y548..586
     eyes    (133,88) (167,88)      lips (150,110)
=========================================================== */
import { shade } from './util.js';

/* ---------------------------------------------- base body */
export function body(skin) {
  const sh = shade(skin, -0.09);
  return `
  <g>
    <path d="M124 286 L118 548 h30 l8 -262z" fill="${skin}"/>
    <path d="M176 286 L182 548 h-30 l-8 -262z" fill="${skin}"/>
    <path d="M112 154 C98 192 94 250 101 318" stroke="${skin}" stroke-width="17" fill="none" stroke-linecap="round"/>
    <path d="M188 154 C202 192 206 250 199 318" stroke="${skin}" stroke-width="17" fill="none" stroke-linecap="round"/>
    <path d="M150 138 C122 138 108 150 106 174 C104 205 120 226 122 252 C123 268 118 280 116 292 L184 292
             C182 280 177 268 178 252 C180 226 196 205 194 174 C192 150 178 138 150 138Z" fill="${skin}"/>
    <path d="M137 110 h26 v32 h-26z" fill="${sh}"/>
    <ellipse cx="109" cy="90" rx="7" ry="10" fill="${skin}"/>
    <ellipse cx="191" cy="90" rx="7" ry="10" fill="${skin}"/>
    <ellipse cx="150" cy="84" rx="40" ry="46" fill="${skin}"/>
  </g>`;
}

/* ---------------------------------------------- face (under makeup) */
export function face() {
  return `
  <g>
    <path d="M121 71 q12 -7 23 -1" stroke="#6b4433" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <path d="M179 71 q-12 -7 -23 -1" stroke="#6b4433" stroke-width="3.2" fill="none" stroke-linecap="round"/>
    <ellipse cx="133" cy="88" rx="10" ry="7" fill="#fffaf6"/>
    <ellipse cx="167" cy="88" rx="10" ry="7" fill="#fffaf6"/>
    <circle cx="133" cy="88" r="4.8" fill="#4b2e1c"/>
    <circle cx="167" cy="88" r="4.8" fill="#4b2e1c"/>
    <circle cx="134.6" cy="86.2" r="1.6" fill="#fff"/>
    <circle cx="168.6" cy="86.2" r="1.6" fill="#fff"/>
    <path d="M150 95 q4 7 -2 9" stroke="rgba(150,90,70,.5)" stroke-width="2" fill="none" stroke-linecap="round"/>
  </g>`;
}

/* ---------------------------------------------- makeup */
export const LIPS = {
  natural: { view: '118 96 64 28', draw: (c) => lipShape(c, 1) },
  matte:   { view: '118 96 64 28', draw: (c) => lipShape(c, 1) },
  glossy:  { view: '118 96 64 28', draw: (c) => `${lipShape(c, 1)}
      <ellipse cx="150" cy="107" rx="6" ry="2" fill="rgba(255,255,255,.55)"/>` },
  bold:    { view: '118 96 64 28', draw: (c) => lipShape(c, 1.22) },
};
function lipShape(c, k = 1) {
  const w = 13 * k, h = 5 * k;
  return `
  <g>
    <path d="M${150 - w} 108 q${w * 0.5} -${h * 1.5} ${w * 0.9} -1 q${w * 0.1} -1 ${w * 0.2} 0
             q${w * 0.4} -${h * 0.5} ${w * 0.9} 1 q-${w * 0.6} ${h * 0.6} -${w} ${h * 0.6}
             q-${w * 0.4} 0 -${w} -${h * 0.6}Z" fill="${c}"/>
    <path d="M${150 - w} 108 q${w} ${h * 1.9} ${w * 2} 0 q-${w} ${h * 0.9} -${w * 2} 0Z" fill="${shade(c, -0.08)}"/>
  </g>`;
}

export const EYES = {
  none:    { view: '112 68 76 34', draw: () => '' },
  soft:    { view: '112 68 76 34', draw: (c) => shadow(c, 0.35, 6) },
  smoky:   { view: '112 68 76 34', draw: (c) => shadow(c, 0.62, 9) + liner(2.6) },
  winged:  { view: '112 68 76 34', draw: (c) => shadow(c, 0.42, 7) + liner(2.4) + wing() },
  glitter: { view: '112 68 76 34', draw: (c) => shadow(c, 0.5, 8) + sparkle() },
};
const shadow = (c, o, r) => `
  <g opacity="${o}">
    <ellipse cx="133" cy="80" rx="12" ry="${r}" fill="${c}"/>
    <ellipse cx="167" cy="80" rx="12" ry="${r}" fill="${c}"/>
  </g>`;
const liner = (w) => `
  <path d="M123 84 q10 -6 20 -1" stroke="#2b1a17" stroke-width="${w}" fill="none" stroke-linecap="round"/>
  <path d="M177 84 q-10 -6 -20 -1" stroke="#2b1a17" stroke-width="${w}" fill="none" stroke-linecap="round"/>`;
const wing = () => `
  <path d="M141 84 l8 -4" stroke="#2b1a17" stroke-width="2.4" stroke-linecap="round"/>
  <path d="M159 84 l-8 -4" stroke="#2b1a17" stroke-width="2.4" stroke-linecap="round"/>`;
const sparkle = () => `
  <g fill="#fff" opacity=".85">
    <circle cx="128" cy="79" r="1.3"/><circle cx="137" cy="77" r="1"/>
    <circle cx="163" cy="77" r="1"/><circle cx="172" cy="79" r="1.3"/>
  </g>`;

export const BLUSH = {
  none:  { view: '104 88 92 26', draw: () => '' },
  peach: { view: '104 88 92 26', draw: (c) => cheeks(c, 0.35) },
  rosy:  { view: '104 88 92 26', draw: (c) => cheeks(c, 0.5) },
  drama: { view: '104 88 92 26', draw: (c) => cheeks(c, 0.7) + `
    <path d="M120 74 q12 -4 20 2" stroke="${c}" stroke-width="2" fill="none" opacity=".5"/>` },
};
const cheeks = (c, o) => `
  <g opacity="${o}">
    <ellipse cx="120" cy="100" rx="11" ry="7.5" fill="${c}"/>
    <ellipse cx="180" cy="100" rx="11" ry="7.5" fill="${c}"/>
  </g>`;

/* ---------------------------------------------- hair (back + front layers) */
/* Three layers per style: back (behind the body), front (fringe over the
   forehead) and an optional over (strands falling in front of the chest,
   drawn after the outfit). Silhouettes deliberately break the x110..190 head
   box so each style is tellable apart head-on. */
export const HAIR = {
  long: {
    view: '86 24 128 290',
    back: (c) => `<path d="M150 28 C100 28 92 64 94 108 C96 164 84 234 88 306 C106 290 122 296 130 312
                            C124 244 118 164 120 110 L180 110 C182 164 176 244 170 312 C178 296 194 290 212 306
                            C216 234 204 164 206 108 C208 64 200 28 150 28Z" fill="${c}"/>`,
    front: (c) => `<path d="M150 32 C116 32 106 54 106 78 C120 62 134 56 150 56 C166 56 180 62 194 78
                             C194 54 184 32 150 32Z" fill="${shade(c, .05)}"/>`,
    over: (c) => `<g fill="${c}">
        <path d="M118 104 C110 156 112 216 120 266 l-24 4 C86 214 88 152 98 104Z"/>
        <path d="M182 104 C190 156 188 216 180 266 l24 4 C214 214 212 152 202 104Z"/></g>`,
  },
  bob: {
    view: '92 24 116 160',
    back: (c) => `<path d="M150 28 C102 28 94 62 96 102 C97 130 102 154 108 170
                            q42 14 84 0 C198 154 203 130 204 102 C206 62 198 28 150 28Z" fill="${c}"/>`,
    front: (c) => `<path d="M150 32 C118 32 106 52 108 78 C124 62 136 56 150 56 C166 56 180 62 192 78
                             C194 50 182 32 150 32Z" fill="${shade(c, .05)}"/>`,
  },
  curls: {
    view: '84 20 132 200',
    back: (c) => `<g fill="${c}">
        <circle cx="150" cy="44" r="34"/>
        <circle cx="104" cy="70" r="26"/><circle cx="196" cy="70" r="26"/>
        <circle cx="96" cy="116" r="25"/><circle cx="204" cy="116" r="25"/>
        <circle cx="108" cy="158" r="23"/><circle cx="192" cy="158" r="23"/>
        <circle cx="124" cy="186" r="18"/><circle cx="176" cy="186" r="18"/>
        <path d="M104 60 h92 v112 h-92z"/></g>`,
    front: (c) => `<g fill="${shade(c, .06)}">
        <circle cx="126" cy="46" r="17"/><circle cx="150" cy="38" r="18"/><circle cx="174" cy="46" r="17"/></g>`,
  },
  pony: {
    view: '96 20 148 230',
    back: (c) => `<g fill="${c}">
        <path d="M150 26 C112 26 104 58 106 92 C108 110 110 118 112 126 L188 126 C190 118 192 110 194 92
                 C196 58 188 26 150 26Z"/>
        <circle cx="196" cy="70" r="15"/>
        <path d="M198 58 C238 74 246 148 226 214 C220 234 200 236 196 218 C216 156 214 100 184 74Z"/></g>`,
    front: (c) => `<path d="M150 30 C120 30 110 48 110 72 C130 56 138 54 150 54 C164 54 178 58 190 72
                             C190 46 180 30 150 30Z" fill="${shade(c, .05)}"/>`,
  },
  bun: {
    view: '104 2 92 148',
    back: (c) => `<g fill="${c}">
        <circle cx="150" cy="22" r="24"/>
        <path d="M150 30 C114 30 108 58 110 92 C111 112 113 126 116 138 L184 138 C187 126 189 112 190 92
                 C192 58 186 30 150 30Z"/>
        <ellipse cx="150" cy="44" rx="30" ry="8" fill="${shade(c, -0.1)}"/></g>`,
    front: (c) => `<path d="M150 34 C124 34 114 52 114 74 C130 58 140 56 150 56 C162 56 174 60 186 74
                             C186 50 176 34 150 34Z" fill="${shade(c, .05)}"/>`,
  },
  braids: {
    view: '84 24 132 300',
    back: (c) => `<g fill="${c}">
        <path d="M150 28 C112 28 104 58 106 94 C107 112 109 122 112 132 L188 132 C191 122 193 112 194 94
                 C196 58 188 28 150 28Z"/>
        <path d="M108 112 q-14 46 -6 106 q4 22 16 20 q10 -2 4 -22 q-8 -50 4 -100Z"/>
        <path d="M192 112 q14 46 6 106 q-4 22 -16 20 q-10 -2 -4 -22 q8 -50 -4 -100Z"/>
        <g opacity=".28" fill="#000">
          <ellipse cx="104" cy="150" rx="9" ry="3.5"/><ellipse cx="104" cy="182" rx="9" ry="3.5"/>
          <ellipse cx="108" cy="212" rx="8" ry="3.5"/>
          <ellipse cx="196" cy="150" rx="9" ry="3.5"/><ellipse cx="196" cy="182" rx="9" ry="3.5"/>
          <ellipse cx="192" cy="212" rx="8" ry="3.5"/></g></g>`,
    front: (c) => `<path d="M150 32 C120 32 110 52 110 76 q40 -24 80 0 C190 52 180 32 150 32Z" fill="${shade(c, .05)}"/>`,
  },
  pixie: {
    view: '100 22 100 108',
    back: (c) => `<path d="M150 26 C114 26 106 54 108 86 C109 98 111 106 114 114 l-8 12 l14 -6
                            q30 8 60 0 l14 6 l-8 -12 C189 106 191 98 192 86 C194 54 186 26 150 26Z" fill="${c}"/>`,
    front: (c) => `<path d="M150 28 C118 28 108 48 110 76 C124 58 134 64 150 54 C162 46 178 54 190 74
                             C192 46 180 28 150 28Z" fill="${shade(c, .07)}"/>`,
  },
};

/* ---------------------------------------------- dresses / outfits */
/* ---------------------------------------------- dresses
   Every outfit is a dress. Trousers and two-piece sets were dropped: the gap
   between legs kept surviving background removal as a white stripe, and the
   pieces came back from the generator as flat-lays that had to be rescaled
   apart. A single dress silhouette avoids both, and the wardrobe reads better
   on the model.

   Rather than hand-drawing fifteen paths, dresses are parametric: a bodice
   trapezoid over a skirt that flares from the waist to a given hem. These SVGs
   are the control input for generation and the fallback if a photo is missing,
   so they only need the right proportions, not detail. */
const mkDress = ({ hem, hemHalf, waist = 252, waistHalf = 30, chest = 148, chestHalf = 27,
                   straps = 0, tiers = 0, collar = 0 }) => ({
  view: `${150 - hemHalf - 8} ${chest - 22} ${(hemHalf + 8) * 2} ${hem - chest + 44}`,
  draw: (c, c2) => {
    const sh = c2 || shade(c, -0.12);
    const strapArt = straps === 1
      ? `<path d="M${150 - chestHalf + 6} ${chest} q-4 -14 -12 -16 M${150 + chestHalf - 6} ${chest} q4 -14 12 -16"
              stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round"/>`
      : straps === 2
        ? `<path d="M${150 - chestHalf + 4} ${chest} l-6 -18 h10 l4 18Z M${150 + chestHalf - 4} ${chest} l6 -18 h-10 l-4 18Z" fill="${c}"/>`
        : '';
    const tierArt = tiers
      ? `<g stroke="${sh}" stroke-width="3.5" fill="none">` + Array.from({ length: tiers }, (_, i) => {
        const t = (i + 1) / (tiers + 1);
        const y = waist + (hem - waist) * t;
        const half = waistHalf + (hemHalf - waistHalf) * t;
        return `<path d="M${150 - half} ${y} q${half} ${8} ${half * 2} 0"/>`;
      }).join('') + '</g>'
      : '';
    const collarArt = collar
      ? `<path d="M${150 - 13} ${chest - 2} l13 16 l13 -16" stroke="${sh}" stroke-width="3" fill="none"/>`
      : '';
    return `<g>
      <path d="M${150 - chestHalf} ${chest} q${chestHalf} -9 ${chestHalf * 2} 0
               L${150 + waistHalf} ${waist} h${-waistHalf * 2}Z" fill="${c}"/>
      <path d="M${150 - waistHalf} ${waist} h${waistHalf * 2}
               L${150 + hemHalf} ${hem} q${-hemHalf} ${12} ${-hemHalf * 2} 0Z" fill="${c}"/>
      <path d="M${150 - waistHalf} ${waist} h${waistHalf * 2}" stroke="${sh}" stroke-width="4"/>
      ${tierArt}${strapArt}${collarArt}
    </g>`;
  },
});

export const DRESS = {
  /* short */
  tshirt:   mkDress({ hem: 372, hemHalf: 46, waist: 300, waistHalf: 40, chestHalf: 33 }),
  tennis:   mkDress({ hem: 366, hemHalf: 62, waist: 268, waistHalf: 28, straps: 2, tiers: 1 }),
  skater:   mkDress({ hem: 380, hemHalf: 74, waist: 258, waistHalf: 27, straps: 1 }),
  mini:     mkDress({ hem: 384, hemHalf: 42, waist: 256, waistHalf: 28 }),
  /* knee */
  sundress: mkDress({ hem: 436, hemHalf: 68, waist: 250, waistHalf: 28, straps: 1 }),
  shirt:    mkDress({ hem: 440, hemHalf: 56, waist: 258, waistHalf: 33, collar: 1 }),
  sheath:   mkDress({ hem: 442, hemHalf: 40, waist: 254, waistHalf: 30 }),
  cocktail: mkDress({ hem: 434, hemHalf: 80, waist: 252, waistHalf: 27 }),
  sequin:   mkDress({ hem: 430, hemHalf: 50, waist: 254, waistHalf: 29 }),
  /* long */
  slip:     mkDress({ hem: 492, hemHalf: 46, waist: 250, waistHalf: 30, straps: 1 }),
  kaftan:   mkDress({ hem: 520, hemHalf: 86, waist: 240, waistHalf: 40, chestHalf: 34 }),
  boho:     mkDress({ hem: 528, hemHalf: 84, waist: 246, waistHalf: 28, straps: 1, tiers: 3 }),
  gown:     mkDress({ hem: 552, hemHalf: 86, waist: 252, waistHalf: 27 }),
  ballgown: mkDress({ hem: 552, hemHalf: 104, waist: 250, waistHalf: 26 }),
  bridal:   mkDress({ hem: 552, hemHalf: 100, waist: 250, waistHalf: 26, tiers: 1 }),
};

/* ---------------------------------------------- shoes */
export const SHOES = {
  heels: {
    view: '104 520 96 76',
    draw: (c) => `<g fill="${c}">
      <path d="M116 546 h32 l-2 22 q-16 6 -30 0Z"/><path d="M118 568 h26 l-2 8 h-24Z"/>
      <path d="M140 574 h6 l3 12 h-8Z"/>
      <path d="M152 546 h32 l2 22 q-14 6 -30 0Z"/><path d="M156 568 h26 l2 8 h-24Z"/>
      <path d="M154 574 h6 l-3 12 h-8Z"/></g>`,
  },
  sandals: {
    view: '104 528 96 66',
    draw: (c) => `<g>
      <path d="M116 566 h30 v8 h-30Z" fill="${c}"/><path d="M154 566 h30 v8 h-30Z" fill="${c}"/>
      <g stroke="${c}" stroke-width="4" fill="none" stroke-linecap="round">
        <path d="M118 566 q14 -14 26 0"/><path d="M156 566 q14 -14 26 0"/>
        <path d="M131 552 v14"/><path d="M169 552 v14"/></g></g>`,
  },
  sneakers: {
    view: '104 520 96 74',
    draw: (c, c2) => `<g>
      <path d="M112 542 h34 v22 q0 8 -10 8 h-24 q-6 0 -6 -8Z" fill="${c}"/>
      <path d="M104 566 h44 v10 h-44 q-4 0 -4 -5 q0 -5 4 -5Z" fill="${c2 || '#ffffff'}"/>
      <path d="M188 542 h-34 v22 q0 8 10 8 h24 q6 0 6 -8Z" fill="${c}"/>
      <path d="M196 566 h-44 v10 h44 q4 0 4 -5 q0 -5 -4 -5Z" fill="${c2 || '#ffffff'}"/>
      <g stroke="${c2 || '#ffffff'}" stroke-width="2.5"><path d="M118 548 h22"/><path d="M160 548 h22"/></g></g>`,
  },
  boots: {
    view: '104 430 96 160',
    draw: (c, c2) => `<g fill="${c}">
      <path d="M116 440 h32 l-2 130 h-30Z"/><path d="M110 570 h38 v10 h-38 q-4 0 -4 -5 q0 -5 4 -5Z" fill="${c2 || shade(c, -0.2)}"/>
      <path d="M184 440 h-32 l2 130 h30Z"/><path d="M190 570 h-38 v10 h38 q4 0 4 -5 q0 -5 -4 -5Z" fill="${c2 || shade(c, -0.2)}"/></g>`,
  },
  flats: {
    view: '104 534 96 56',
    draw: (c) => `<g fill="${c}">
      <path d="M114 556 h32 v14 q-16 6 -32 0Z"/><path d="M154 556 h32 v14 q-16 6 -32 0Z"/></g>`,
  },
  platform: {
    view: '104 520 96 76',
    draw: (c, c2) => `<g>
      <path d="M114 540 h34 v26 h-34Z" fill="${c}"/><path d="M110 566 h40 v18 h-40Z" fill="${c2 || shade(c, -0.24)}"/>
      <path d="M186 540 h-34 v26 h34Z" fill="${c}"/><path d="M190 566 h-40 v18 h40Z" fill="${c2 || shade(c, -0.24)}"/></g>`,
  },
};

/* ---------------------------------------------- accessories */
export const ACC = {
  necklace: {
    view: '116 140 68 46',
    draw: (c) => `<g>
      <path d="M130 146 q20 26 40 0" stroke="${c}" stroke-width="3" fill="none"/>
      <circle cx="150" cy="168" r="6" fill="${c}"/>
      <circle cx="150" cy="168" r="2.4" fill="#fff" opacity=".7"/></g>`,
  },
  choker: {
    view: '128 128 44 26',
    draw: (c) => `<g><path d="M136 138 h28 v7 h-28Z" fill="${c}"/>
      <circle cx="150" cy="147" r="3.4" fill="${c}"/></g>`,
  },
  earrings: {
    view: '96 92 108 40',
    draw: (c) => `<g fill="${c}">
      <circle cx="109" cy="102" r="4"/><path d="M107 104 h4 l-2 16Z"/>
      <circle cx="191" cy="102" r="4"/><path d="M189 104 h4 l-2 16Z"/></g>`,
  },
  tiara: {
    view: '112 16 76 40',
    draw: (c) => `<g fill="${c}">
      <path d="M124 44 q26 -22 52 0 q-26 -8 -52 0Z"/>
      <path d="M150 22 l5 12 h-10Z"/><circle cx="132" cy="34" r="3"/><circle cx="168" cy="34" r="3"/></g>`,
  },
  hat: {
    view: '84 12 132 66',
    draw: (c, c2) => `<g>
      <path d="M90 56 q60 -20 120 0 q-60 20 -120 0Z" fill="${c}"/>
      <path d="M122 54 q6 -44 28 -44 q22 0 28 44 q-28 8 -56 0Z" fill="${c}"/>
      <path d="M122 46 q28 8 56 0 v8 q-28 8 -56 0Z" fill="${c2 || shade(c, -0.22)}"/></g>`,
  },
  shades: {
    view: '108 70 84 34',
    draw: (c) => `<g>
      <path d="M116 78 h28 v16 q-14 6 -28 0Z" fill="${c}" opacity=".85"/>
      <path d="M184 78 h-28 v16 q14 6 28 0Z" fill="${c}" opacity=".85"/>
      <path d="M144 82 h12" stroke="${c}" stroke-width="3"/></g>`,
  },
  bag: {
    view: '76 292 76 84',
    draw: (c, c2) => `<g>
      <path d="M84 322 h34 v40 h-34Z" fill="${c}"/>
      <path d="M88 322 q13 -22 26 0" stroke="${c2 || shade(c, -0.24)}" stroke-width="3.5" fill="none"/>
      <path d="M84 336 h34 v6 h-34Z" fill="${c2 || shade(c, -0.24)}"/></g>`,
  },
  scarf: {
    view: '104 134 92 120',
    draw: (c, c2) => `<g>
      <path d="M126 142 q24 16 48 0 l4 16 q-28 18 -56 0Z" fill="${c}"/>
      <path d="M172 156 q16 40 8 84 h-16 q6 -46 -4 -80Z" fill="${c2 || c}"/></g>`,
  },
  gloves: {
    view: '84 230 132 106',
    draw: (c) => `<g stroke="${c}" stroke-width="18" fill="none" stroke-linecap="round">
      <path d="M97 246 C94 276 96 300 101 318"/><path d="M203 246 C206 276 204 300 199 318"/></g>`,
  },
};

/* ---------------------------------------------- scene backdrops */
export const SCENES = {
  beach:   'linear-gradient(180deg,#7fd8ff,#ffe9b8 62%,#ffd489)',
  carpet:  'linear-gradient(180deg,#3a0e2c,#7e1240 70%,#2a0a1e)',
  club:    'linear-gradient(180deg,#1a0a33,#4b1178 55%,#12061f)',
  street:  'linear-gradient(180deg,#4b5a6b,#8d9aa6 65%,#3c464f)',
  studio:  'linear-gradient(180deg,#3b2246,#6b3a63 60%,#231428)',
  garden:  'linear-gradient(180deg,#a8e6a1,#ffe6f2 60%,#e7c7d8)',
  chapel:  'linear-gradient(180deg,#e9e2ff,#fff7fb 60%,#e0d3ea)',
  gym:     'linear-gradient(180deg,#2b3a4a,#5b7a8c 60%,#22303c)',
};

/* ---------------------------------------------- helpers used by the doll */
export const SKINS = ['#f4d0b8', '#e8b795', '#c98e6b', '#9c6444', '#6f4429', '#f8dfc8'];
