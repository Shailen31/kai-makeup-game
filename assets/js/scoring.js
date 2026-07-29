/* ============ the rating system ============
   Four pillars, each 0..1, then weighted into a 0..100 score:

     theme     40%  does the look answer the brief (style tags, formality
                    level, colour family the brief asks for)
     colour    24%  do the garment/hair colours harmonise with each other
     makeup    22%  do lips/eyes/blush agree with the outfit's colours and
                    sit at the intensity the brief expects
     cohesion  14%  internal consistency — no black-tie shoes on beachwear

   Missing required pieces subtract flat penalties.
   Judges re-weight the same four pillars, so scores differ but stay
   explainable — the result screen shows every number.
=============================================================== */
import { itemById, SLOTS } from './catalog.js';
import { JUDGES } from './themes.js';
import { hexToHsl, isNeutral, hueDist, clamp, round } from './util.js';

const PILLAR_W = { theme: .40, colour: .24, makeup: .22, cohesion: .14 };

/* how much each slot counts toward "does this read as the theme" */
const SLOT_WEIGHT = { dress: 3, hair: 1.5, shoes: 1.5, lips: 1, eyes: 1, blush: .5, acc: 1 };

/* ---------------------------------------------- helpers */
function worn(outfit) {
  const list = [];
  for (const slot of Object.keys(SLOTS)) {
    if (SLOTS[slot].multi) {
      (outfit[slot] || []).forEach((id) => { const it = itemById(id); if (it) list.push(it); });
    } else {
      const it = itemById(outfit[slot]);
      if (it) list.push(it);
    }
  }
  return list;
}

/** -1..1 : how well one piece serves the brief's style tags */
function styleAffinity(item, theme) {
  let sum = 0;
  for (const [tag, strength] of Object.entries(item.styles || {})) {
    const w = theme.weights[tag];
    if (w !== undefined) sum += strength * w;
  }
  return clamp(sum, -1, 1);
}

/** 0..1 : two colours side by side */
function harmonyPair(a, b) {
  if (isNeutral(a) || isNeutral(b)) return 0.82;
  const d = hueDist(a.h, b.h);
  if (d <= 15) return 0.98;   // monochrome
  if (d <= 40) return 0.90;   // analogous
  if (d <= 70) return 0.45;   // discord zone
  if (d <= 105) return 0.62;  // wide split
  if (d <= 140) return 0.74;  // triadic
  return 0.92;                // complementary
}

const hslOf = (hex) => hexToHsl(hex);
const stdev = (xs) => {
  if (xs.length < 2) return 0;
  const m = xs.reduce((a, b) => a + b, 0) / xs.length;
  return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
};

/* ---------------------------------------------- pillar 1: theme */
function pillarTheme(items, theme) {
  let wSum = 0, aSum = 0;
  for (const it of items) {
    const w = SLOT_WEIGHT[it.slot] ?? 1;
    aSum += styleAffinity(it, theme) * w;
    wSum += w;
  }
  const style01 = wSum ? (clamp(aSum / wSum, -1, 1) + 1) / 2 : 0.3;

  const garments = items.filter((i) => i.cat !== 'makeup');
  const avgForm = garments.length
    ? garments.reduce((a, b) => a + b.formality, 0) / garments.length : 3;
  const formFit = clamp(1 - Math.abs(avgForm - theme.formality) / 3);

  let pSum = 0, pN = 0;
  for (const it of items) {
    if (it.cat === 'makeup' && it.intensity === 0) continue;
    const cls = it.classes || [];
    const good = cls.some((c) => theme.palette.like.includes(c));
    const bad = cls.some((c) => theme.palette.avoid.includes(c));
    pSum += bad ? -1 : good ? 1 : cls.includes('neutral') ? 0.35 : 0;
    pN++;
  }
  const pal01 = pN ? (clamp(pSum / pN, -1, 1) + 1) / 2 : 0.5;

  const v = clamp(0.55 * style01 + 0.2 * formFit + 0.25 * pal01);
  const tips = [];
  if (style01 < 0.55) tips.push(`Pieces don't read "${theme.brief[0].toLowerCase()}" yet`);
  if (formFit < 0.6) tips.push(avgForm > theme.formality ? 'Dressed too formally for this brief' : 'Too casual for this brief');
  if (pal01 < 0.5) tips.push(`This brief wants ${theme.palette.like.slice(0, 2).join(' or ')} colours`);
  return { v, tip: tips[0] || 'Reads exactly like the brief', parts: { style01, formFit, pal01, avgForm } };
}

/* ---------------------------------------------- pillar 2: colour harmony */
function pillarColour(items) {
  const cols = [];
  for (const it of items) {
    if (it.cat === 'makeup') continue;
    cols.push(hslOf(it.colour));
    if (it.colour2 && it.slot === 'dress') cols.push(hslOf(it.colour2));
  }
  if (cols.length < 2) return { v: 0.45, tip: 'Add more pieces to build a palette' };

  let sum = 0, n = 0, worstPair = 1;
  for (let i = 0; i < cols.length; i++) {
    for (let j = i + 1; j < cols.length; j++) {
      const h = harmonyPair(cols[i], cols[j]);
      sum += h; n++;
      worstPair = Math.min(worstPair, h);
    }
  }
  const pairAvg = sum / n;

  /* too many competing hue families reads as noise */
  const families = new Set(cols.filter((c) => !isNeutral(c)).map((c) => Math.round(c.h / 45)));
  const busy01 = families.size <= 2 ? 1 : families.size === 3 ? 0.7 : 0.35;

  const v = clamp(0.8 * pairAvg + 0.2 * busy01);
  let tip = 'Colours sit together beautifully';
  if (busy01 < 0.7) tip = 'Too many colour families at once';
  else if (worstPair < 0.5 && v < 0.85) tip = 'Two colours in there are clashing';
  else if (v < 0.75) tip = 'Palette is safe but a bit muddled';
  else if (worstPair < 0.5) tip = 'Mostly harmonious, one piece is off';
  return { v, tip, parts: { pairAvg, families: families.size } };
}

/* ---------------------------------------------- pillar 3: makeup ↔ outfit */
function pillarMakeup(items, theme) {
  const mk = items.filter((i) => i.cat === 'makeup');
  const dress = items.find((i) => i.slot === 'dress');
  if (!mk.length) return { v: 0.15, tip: 'No makeup at all — the judges notice' };

  /* a) do makeup shades relate to the outfit */
  let hSum = 0, hN = 0;
  if (dress) {
    const d = hslOf(dress.colour);
    for (const m of mk) {
      if (m.intensity === 0) continue;
      hSum += harmonyPair(hslOf(m.colour), d); hN++;
    }
  }
  const lips = mk.find((m) => m.slot === 'lips');
  const blush = mk.find((m) => m.slot === 'blush');
  if (lips && blush && blush.intensity > 0) {
    hSum += harmonyPair(hslOf(lips.colour), hslOf(blush.colour)); hN++;
  }
  const harm01 = hN ? hSum / hN : 0.6;

  /* b) is the face at the intensity the brief expects */
  const avgInt = mk.reduce((a, b) => a + (b.intensity ?? 0), 0) / mk.length;
  const intFit = clamp(1 - Math.abs(avgInt - theme.makeup) / 2.6);

  /* c) do the makeup choices carry the theme's style tags */
  const styleAvg = mk.reduce((a, m) => a + styleAffinity(m, theme), 0) / mk.length;
  const style01 = (clamp(styleAvg, -1, 1) + 1) / 2;

  const v = clamp(0.4 * harm01 + 0.35 * intFit + 0.25 * style01);
  let tip = 'Makeup and outfit are in step';
  if (intFit < 0.6) tip = avgInt > theme.makeup ? 'Makeup is louder than the brief needs' : 'Makeup is too bare for this brief';
  else if (harm01 < 0.6) tip = 'Makeup shades fight the outfit colour';
  else if (style01 < 0.5) tip = 'Makeup style is off-theme';
  return { v, tip, parts: { harm01, intFit, avgInt } };
}

/* ---------------------------------------------- pillar 4: internal cohesion */
function pillarCohesion(items) {
  const garments = items.filter((i) => i.cat !== 'makeup');
  if (garments.length < 2) return { v: 0.4, tip: 'Not enough pieces to judge styling' };

  const spread = stdev(garments.map((g) => g.formality));
  const spread01 = clamp(1 - spread / 1.7);

  /* one dominant style family scores better than a bag of everything */
  const tally = {};
  for (const g of garments) {
    for (const [tag, s] of Object.entries(g.styles || {})) {
      if (s > 0) tally[tag] = (tally[tag] || 0) + s;
    }
  }
  const vals = Object.values(tally).sort((a, b) => b - a);
  const total = vals.reduce((a, b) => a + b, 0);
  const focus01 = total ? clamp((vals[0] + (vals[1] || 0) * 0.5) / total * 1.15) : 0.4;

  const v = clamp(0.55 * spread01 + 0.45 * focus01);
  let tip = 'Every piece agrees with the others';
  if (spread01 < 0.6) tip = 'Formality is mismatched across the look';
  else if (focus01 < 0.55) tip = 'Too many styles mixed in one look';
  return { v, tip, parts: { spread, focus01 } };
}

/* ---------------------------------------------- judges */
const hash = (s) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return (h >>> 0) / 4294967295;
};

function judgeScores(pillars, outfit, penalty) {
  const seed = hash(JSON.stringify(outfit));
  return JUDGES.map((j, idx) => {
    let base = 0;
    for (const k of Object.keys(PILLAR_W)) base += j.weights[k] * pillars[k].v;
    /* ±3 points of taste, stable for a given look */
    const jitter = ((seed * (idx + 3) * 7.13) % 1 - 0.5) * 6;
    const score = clamp(Math.round(base * 100 + jitter - penalty), 0, 100);

    /* speak about the pillar this judge cares about most that is weakest */
    let worstK = 'theme', worstScore = 9;
    for (const k of Object.keys(PILLAR_W)) {
      const s = pillars[k].v / (j.weights[k] + 0.05);
      if (s < worstScore) { worstScore = s; worstK = k; }
    }
    const good = pillars[worstK].v >= 0.72;
    const say = j.lines[worstK][good ? 1 : 0];
    return { ...j, score, say, focus: worstK };
  });
}

/* ---------------------------------------------- public API */
export function scoreOutfit(outfit, theme) {
  const items = worn(outfit);

  const missing = Object.entries(SLOTS)
    .filter(([slot, m]) => m.required && !(m.multi ? (outfit[slot] || []).length : outfit[slot]))
    .map(([slot]) => SLOTS[slot].label);
  let penalty = missing.length * 12;

  const accCount = (outfit.acc || []).length;
  if (accCount === 0) penalty += 3;

  const pillars = {
    theme: pillarTheme(items, theme),
    colour: pillarColour(items),
    makeup: pillarMakeup(items, theme),
    cohesion: pillarCohesion(items),
  };

  let raw = 0;
  for (const k of Object.keys(PILLAR_W)) raw += PILLAR_W[k] * pillars[k].v;
  const total = clamp(Math.round(raw * 100 - penalty), 0, 100);

  const judges = judgeScores(pillars, outfit, penalty);
  const stars = Math.max(0.5, Math.round((total / 100) * 10) / 2);

  return {
    total, stars, pillars, judges, missing, penalty,
    verdict: verdictFor(total),
    coins: Math.round(total * 1.6) + Math.round(stars * 10),
    win: total >= 60,
    weights: PILLAR_W,
  };
}

function verdictFor(t) {
  if (t >= 92) return 'Cover of the month!';
  if (t >= 82) return 'Runway stunner';
  if (t >= 70) return 'Strong look';
  if (t >= 60) return 'Judges approve';
  if (t >= 45) return 'Needs a rethink';
  if (t >= 28) return 'Off brief';
  return 'Backstage disaster';
}

/** single best hint while the player is still dressing */
export function liveHint(outfit, theme) {
  const s = scoreOutfit(outfit, theme);
  if (s.missing.length) return `Still missing: ${s.missing.join(', ')}`;
  const order = Object.entries(s.pillars).sort((a, b) => a[1].v - b[1].v);
  const [key, worst] = order[0];
  if (worst.v > 0.78) return `Looking great — ${Math.round(s.total)}/100 so far`;
  return `${LABELS[key]}: ${worst.tip}`;
}

export const LABELS = {
  theme: 'Theme match', colour: 'Colour harmony', makeup: 'Makeup match', cohesion: 'Styling',
};
export const BAR_COLOUR = {
  theme: 'linear-gradient(90deg,#ff5fa2,#ff9ad1)',
  colour: 'linear-gradient(90deg,#5fe3c0,#9df3d8)',
  makeup: 'linear-gradient(90deg,#ffc94d,#ffe6a3)',
  cohesion: 'linear-gradient(90deg,#8f7bff,#c3b6ff)',
};
export { round };
