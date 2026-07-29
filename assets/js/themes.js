/* ============ contest briefs ============
   weights: how much a style tag helps (+) or hurts (-) for this brief
   formality / makeup: the target level 1..5 the judges expect
   palette: colour families the brief rewards / punishes
================================================ */

export const THEMES = [
  {
    id: 'beach', name: 'Beach Party', emoji: '🌴', scene: 'beach',
    desc: 'Sun, sand and salt spray. Keep it light and easy.',
    brief: ['Beachy', 'Relaxed', 'Warm colours'],
    weights: { beach: 1, casual: .7, boho: .5, sporty: .3, cute: .3, glam: -.3, formal: -.9, bridal: -1 },
    formality: 2, makeup: 2,
    palette: { like: ['warm', 'bright', 'pastel'], avoid: ['dark', 'black'] },
  },
  {
    id: 'carpet', name: 'Red Carpet Glam', emoji: '🌟', scene: 'carpet',
    desc: 'Flashbulbs and floor-length drama. Go big.',
    brief: ['Glamorous', 'Floor-length', 'Statement jewels'],
    weights: { glam: 1, formal: .9, retro: .3, edgy: .2, casual: -.9, sporty: -1, beach: -.9 },
    formality: 5, makeup: 4,
    palette: { like: ['dark', 'jewel', 'black', 'bright'], avoid: ['pastel'] },
  },
  {
    id: 'club', name: 'Nightclub Neon', emoji: '🪩', scene: 'club',
    desc: 'Strobe lights and bass. Loud makeup wins here.',
    brief: ['Edgy', 'Neon', 'Bold makeup'],
    weights: { edgy: .9, glam: .8, retro: .5, formal: .1, casual: -.4, bridal: -1, sporty: -.5 },
    formality: 3, makeup: 5,
    palette: { like: ['neon', 'bright', 'cool', 'black'], avoid: ['pastel'] },
  },
  {
    id: 'street', name: 'Streetwear Sass', emoji: '🛼', scene: 'street',
    desc: 'Concrete catwalk. Attitude over polish.',
    brief: ['Streetwear', 'Layered', 'Sneakers'],
    weights: { edgy: .9, casual: .8, sporty: .5, retro: .3, formal: -.8, bridal: -1, glam: -.3, beach: -.4, cute: -.3 },
    formality: 2, makeup: 3,
    palette: { like: ['neutral', 'bright', 'black', 'cool'], avoid: [] },
  },
  {
    id: 'bridal', name: 'Bridal Dream', emoji: '💍', scene: 'chapel',
    desc: 'Soft, romantic, timeless. Nothing jarring.',
    brief: ['Bridal', 'Soft palette', 'Elegant'],
    weights: { bridal: 1, formal: .8, glam: .6, minimal: .4, cute: .2, edgy: -.9, sporty: -1, beach: -.7 },
    formality: 5, makeup: 3,
    palette: { like: ['white', 'pastel'], avoid: ['neon', 'black', 'dark', 'jewel'] },
  },
  {
    id: 'garden', name: 'Boho Garden', emoji: '🌸', scene: 'garden',
    desc: 'Flowing layers in the flower beds.',
    brief: ['Boho', 'Flowy', 'Pastels'],
    weights: { boho: 1, cute: .6, casual: .5, minimal: .2, formal: -.4, edgy: -.6, sporty: -.5 },
    formality: 3, makeup: 2,
    palette: { like: ['pastel', 'warm', 'bright'], avoid: ['black', 'neon'] },
  },
  {
    id: 'sport', name: 'Sporty Spice', emoji: '🏃‍♀️', scene: 'gym',
    desc: 'Athleisure shoot. Function first.',
    brief: ['Sporty', 'Practical', 'Fresh face'],
    weights: { sporty: 1, casual: .7, edgy: .3, formal: -.9, glam: -.7, bridal: -1, beach: -.3, boho: -.4, cute: -.3 },
    formality: 1, makeup: 1,
    palette: { like: ['neon', 'bright', 'cool', 'neutral'], avoid: [] },
  },
  {
    id: 'office', name: 'Boardroom Chic', emoji: '💼', scene: 'studio',
    desc: 'Sharp tailoring, quiet colours, zero fuss.',
    brief: ['Tailored', 'Minimal', 'Muted'],
    weights: { formal: .9, minimal: .9, glam: .3, retro: .2, casual: -.2, sporty: -.8, beach: -.9 },
    formality: 4, makeup: 2,
    palette: { like: ['neutral', 'dark', 'cool', 'black'], avoid: ['neon'] },
  },
  {
    id: 'disco', name: 'Retro Disco', emoji: '🕺', scene: 'club',
    desc: '70s revival. Shine, flare and platform soles.',
    brief: ['Retro', 'Shiny', 'Platforms'],
    weights: { retro: 1, glam: .7, edgy: .4, boho: .3, formal: -.1, sporty: -.6, bridal: -.9 },
    formality: 3, makeup: 4,
    palette: { like: ['warm', 'bright', 'neon'], avoid: ['pastel'] },
  },
];

export const themeById = (id) => THEMES.find((t) => t.id === id) || THEMES[0];

/* ---------------- judges ----------------
   Each judge weights the four score pillars differently, so three
   scores from one outfit differ but stay explainable.
   pillars: theme, colour, makeup, cohesion
---------------------------------------- */
export const JUDGES = [
  {
    id: 'vera', name: 'Vera', face: '👩‍🦰', title: 'Editor-in-chief',
    weights: { theme: .55, colour: .15, makeup: .12, cohesion: .18 },
    lines: {
      theme: ['Read the brief, darling.', 'On brief. Exactly on brief.'],
      colour: ['The palette is fighting itself.', 'Beautiful colour story.'],
      makeup: ['The face does not match the clothes.', 'Face and outfit speak as one.'],
      cohesion: ['Half black-tie, half brunch.', 'Every piece agrees. Lovely.'],
    },
  },
  {
    id: 'kiko', name: 'Kiko', face: '🧑‍🎤', title: 'Colour stylist',
    weights: { theme: .18, colour: .5, makeup: .2, cohesion: .12 },
    lines: {
      theme: ['Pretty, wrong runway.', 'Nailed the mood.'],
      colour: ['Those hues clash badly.', 'That palette sings.'],
      makeup: ['Makeup shades feel random.', 'Makeup tones lift the outfit.'],
      cohesion: ['Mixed signals in the styling.', 'Clean, consistent styling.'],
    },
  },
  {
    id: 'mo', name: 'Mo', face: '🧑‍🦱', title: 'Makeup director',
    weights: { theme: .2, colour: .17, makeup: .48, cohesion: .15 },
    lines: {
      theme: ['Face is fine, brief is not.', 'Perfect fit for the theme.'],
      colour: ['Colour choices distract.', 'Tones balance nicely.'],
      makeup: ['That face is over/under done.', 'Flawless makeup call.'],
      cohesion: ['Styling levels are all over.', 'Held together beautifully.'],
    },
  },
];
