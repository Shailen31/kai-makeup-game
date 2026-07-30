/* ============ game shell: state, screens, input ============ */
import { $, $$, load, save, rand } from './util.js';
import { SKINS } from './parts.js';
import { ITEMS, CATS, SLOTS, itemById, itemsInSlot, starterOwned, starterLook } from './catalog.js';
import { renderDoll, renderThumb, sceneFor } from './doll.js';
import { THEMES, themeById } from './themes.js';
import { scoreOutfit, liveHint, LABELS, BAR_COLOUR } from './scoring.js';

/* Bumped whenever assets or render code change, and shown on the home screen, so a
   stale cached module can be spotted instead of mistaken for a fix that did not work. */
export const BUILD = 'b8 · fit pass';
console.log(`Kairo's Make up Extravaganza — build ${BUILD}`);

/* ---------------------------------------------- state */
const blankOutfit = () => ({ hair: null, dress: null, shoes: null, lips: null, eyes: null, blush: null, acc: [] });

const DEFAULTS = {
  coins: 350,
  rounds: 0,
  best: 0,
  skin: 0,
  owned: starterOwned(),
  outfit: starterLook(),
  themeId: THEMES[0].id,
  queue: [],
};

let S = load(DEFAULTS);
/* a save from an older catalogue can hold dead ids — drop them */
S.owned = S.owned.filter(itemById);
for (const slot of Object.keys(SLOTS)) {
  if (SLOTS[slot].multi) S.outfit[slot] = (S.outfit[slot] || []).filter(itemById);
  else if (S.outfit[slot] && !itemById(S.outfit[slot])) S.outfit[slot] = null;
}

const persist = () => save(S);
/* the model's skin comes from its own artwork now; this only tints the little leg
   stub drawn behind the vector shoe thumbnails */
const skin = () => SKINS[S.skin % SKINS.length];
const level = () => 1 + Math.floor(S.rounds / 3);
let ui = { cat: 'dress', slot: 'dress', pendingBuy: null, practice: false, lastScore: null };

/* Free Styling is a sandbox: everything is unlocked there and nothing is charged,
   so the whole wardrobe can be tried without grinding contests for coins. */
const owns = (id) => ui.practice || S.owned.includes(id);


/* ---------------------------------------------- screens */
function show(id) {
  $$('.screen').forEach((s) => s.classList.remove('is-active'));
  $(`#screen-${id}`).classList.add('is-active');
  if (id === 'home') paintHome();
  if (id === 'studio') paintStudio();
}

let toastT;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastT);
  toastT = setTimeout(() => t.classList.remove('show'), 1900);
}

/* ---------------------------------------------- home */
function paintHome() {
  $('#home-doll').innerHTML = renderDoll(S.outfit, skin());
  $('#home-coins').textContent = S.coins;
  $('#home-level').textContent = level();
  $('#home-owned').textContent = S.owned.length;
  $('#home-best').textContent = S.best ? `${S.best}/100` : '—';
  $('#home-rounds').textContent = S.rounds;
  $('#home-build').textContent = BUILD;
}

/* ---------------------------------------------- theme intro */
function nextTheme() {
  if (!S.queue.length) {
    S.queue = THEMES.map((t) => t.id).sort(() => Math.random() - 0.5);
  }
  S.themeId = S.queue.shift();
  persist();
  return themeById(S.themeId);
}

function paintTheme() {
  const t = themeById(S.themeId);
  $('#theme-round').textContent = S.rounds + 1;
  $('#theme-emoji').textContent = t.emoji;
  $('#theme-name').textContent = t.name;
  $('#theme-desc').textContent = t.desc;
  $('#theme-brief').innerHTML = t.brief.map((b) => `<li>${b}</li>`).join('');
  const sc = scoreOutfit(S.outfit, t);
  $('#theme-judges').innerHTML = sc.judges
    .map((j) => `<div class="tj"><b>${j.face}</b><i>${j.name}</i>${j.title}</div>`).join('');
}

/* ---------------------------------------------- studio */
function paintStudio() {
  const t = themeById(S.themeId);
  $('#studio-theme-emoji').textContent = t.emoji;
  $('#studio-theme-name').textContent = ui.practice ? 'Free Styling' : t.name;
  $('#stage-bg').style.background = sceneFor(t);
  $('#studio-coins').textContent = S.coins;
  paintDoll();
  paintCats();
  paintSubs();
  paintTray();
  paintDots();
  paintHint();
}

function paintDoll() {
  $('#studio-doll').innerHTML = renderDoll(S.outfit, skin());
}

function paintCats() {
  $('#cat-bar').innerHTML = CATS.map((c) =>
    `<button class="cat ${c.id === ui.cat ? 'on' : ''}" data-cat="${c.id}"><i>${c.icon}</i>${c.label}</button>`).join('');
}

function paintSubs() {
  const cat = CATS.find((c) => c.id === ui.cat);
  const bar = $('#sub-bar');
  if (cat.slots.length < 2) { bar.innerHTML = ''; return; }
  bar.innerHTML = cat.slots.map((s) =>
    `<button class="sub ${s === ui.slot ? 'on' : ''}" data-slot="${s}">${SLOTS[s].icon} ${SLOTS[s].label}</button>`).join('');
}

function isEquipped(item) {
  const cur = S.outfit[item.slot];
  return SLOTS[item.slot].multi ? (cur || []).includes(item.id) : cur === item.id;
}

function paintTray() {
  const list = itemsInSlot(ui.slot).slice().sort((a, b) => (owns(b.id) - owns(a.id)) || (a.cost - b.cost));
  const clearBtn = !SLOTS[ui.slot].required
    ? `<button class="item" data-clear="1"><span class="item-none">🚫</span><span class="item-name">None</span></button>`
    : '';
  $('#item-tray').innerHTML = clearBtn + list.map((it) => {
    const locked = !owns(it.id);
    return `<button class="item ${isEquipped(it) ? 'on' : ''} ${locked ? 'locked' : ''}" data-item="${it.id}">
      ${renderThumb(it, skin())}
      <span class="swatch" style="background:${it.colour}"></span>
      <span class="item-name">${it.name.split(' · ')[1] || it.short}</span>
      ${locked ? `<span class="item-lock">🔒<b>${it.cost}</b></span>` : ''}
    </button>`;
  }).join('');
}

function paintDots() {
  $('#slot-dots').innerHTML = Object.entries(SLOTS).map(([slot, m]) => {
    const filled = m.multi ? (S.outfit[slot] || []).length : !!S.outfit[slot];
    return `<span class="dot ${filled ? 'filled' : ''}" title="${m.label}">${m.icon}</span>`;
  }).join('');
}

let hintT;
function paintHint() {
  const el = $('#live-hint');
  el.textContent = liveHint(S.outfit, themeById(S.themeId));
  el.classList.add('show');
  clearTimeout(hintT);
  hintT = setTimeout(() => el.classList.remove('show'), 3200);
}

/* ---------------------------------------------- equip / buy */
function tapItem(id) {
  const it = itemById(id);
  if (!it) return;

  if (!owns(id)) {
    if (ui.pendingBuy !== id) {
      ui.pendingBuy = id;
      toast(it.cost <= S.coins ? `${it.name} — tap again to buy for ${it.cost} 🪙`
                               : `Need ${it.cost - S.coins} more 🪙 for ${it.name}`);
      return;
    }
    if (S.coins < it.cost) { toast(`Not enough coins`); return; }
    S.coins -= it.cost;
    S.owned.push(id);
    ui.pendingBuy = null;
    toast(`Unlocked ${it.name}!`);
    $('#studio-coins').textContent = S.coins;
  }

  const slot = it.slot;
  if (SLOTS[slot].multi) {
    const cur = S.outfit[slot] || [];
    if (cur.includes(id)) S.outfit[slot] = cur.filter((x) => x !== id);
    else if (cur.length >= (SLOTS[slot].max || 3)) { toast(`Max ${SLOTS[slot].max} extras`); return; }
    else S.outfit[slot] = [...cur, id];
  } else {
    S.outfit[slot] = S.outfit[slot] === id ? null : id;
  }
  persist();
  paintDoll(); paintTray(); paintDots(); paintHint();
}

function clearSlot() {
  S.outfit[ui.slot] = SLOTS[ui.slot].multi ? [] : null;
  persist();
  paintDoll(); paintTray(); paintDots(); paintHint();
}

function randomLook() {
  const pick = (slot) => {
    const pool = itemsInSlot(slot).filter((i) => owns(i.id));
    return pool.length ? rand(pool).id : null;
  };
  S.outfit = blankOutfit();
  for (const slot of ['hair', 'dress', 'shoes', 'lips', 'eyes', 'blush']) S.outfit[slot] = pick(slot);
  const accPool = itemsInSlot('acc').filter((i) => owns(i.id));
  S.outfit.acc = accPool.sort(() => Math.random() - 0.5).slice(0, 1 + Math.floor(Math.random() * 2)).map((i) => i.id);
  persist();
  paintDoll(); paintTray(); paintDots(); paintHint();
}

/* ---------------------------------------------- result */
function judge() {
  const t = themeById(S.themeId);
  const sc = scoreOutfit(S.outfit, t);
  ui.lastScore = sc;

  if (!ui.practice) {
    S.rounds += 1;
    S.best = Math.max(S.best, sc.total);
    S.coins += sc.coins;
    persist();
  }
  paintResult(sc, t);
  show('result');
}

function paintResult(sc, t) {
  $('#result-doll').innerHTML = renderDoll(S.outfit, skin());
  $('#result-score').textContent = sc.total;
  $('#result-verdict').textContent = sc.verdict;
  $('#result-stars').innerHTML = starMarkup(sc.stars);

  $('#result-breakdown').innerHTML = Object.entries(sc.pillars).map(([k, p]) => `
    <div class="bd-row">
      <span class="bd-label">${LABELS[k]} <small>${Math.round(sc.weights[k] * 100)}%</small></span>
      <span class="bd-bar"><span class="bd-fill" style="--w:${Math.round(p.v * 100)}%;background:${BAR_COLOUR[k]}"></span></span>
      <span class="bd-val">${Math.round(p.v * 100)}</span>
      <span class="bd-tip">${p.tip}</span>
    </div>`).join('') + (sc.penalty ? `<div class="bd-tip" style="color:var(--bad)">−${sc.penalty} penalty${sc.missing.length ? `: missing ${sc.missing.join(', ')}` : ' (no extras worn)'}</div>` : '');

  $('#result-judges').innerHTML = sc.judges.map((j) => `
    <div class="jc">
      <div class="jc-face">${j.face}</div>
      <div class="jc-name">${j.name}</div>
      <div class="jc-score">${j.score}</div>
      <div class="jc-say">“${j.say}”</div>
    </div>`).join('');

  $('#result-reward').innerHTML = ui.practice
    ? `Practice run — no coins. <b>${t.name}</b> brief.`
    : `Earned <b>+${sc.coins} 🪙</b> · balance ${S.coins} 🪙${sc.win ? ' · brief passed ✓' : ''}`;
}

function starMarkup(stars) {
  let out = '';
  for (let i = 1; i <= 5; i++) out += stars >= i ? '★' : stars >= i - 0.5 ? '⯪' : '☆';
  return out;
}

/* ---------------------------------------------- wiring */
$('#btn-play').onclick = () => { ui.practice = false; nextTheme(); paintTheme(); show('theme'); };
$('#btn-freeplay').onclick = () => { ui.practice = true; nextTheme(); show('studio'); };
$('#btn-to-studio').onclick = () => show('studio');
$('#btn-studio-back').onclick = () => show('home');
$('#btn-judge').onclick = judge;
$('#btn-undress').onclick = () => { S.outfit = blankOutfit(); persist(); paintDoll(); paintTray(); paintDots(); paintHint(); };
$('#btn-random').onclick = randomLook;
$('#btn-retry').onclick = () => show('studio');
$('#btn-home').onclick = () => show('home');
$('#btn-next').onclick = () => {
  if (ui.practice) { show('studio'); return; }
  nextTheme(); paintTheme(); show('theme');
};

$('#cat-bar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-cat]');
  if (!b) return;
  ui.cat = b.dataset.cat;
  ui.slot = CATS.find((c) => c.id === ui.cat).slots[0];
  ui.pendingBuy = null;
  paintCats(); paintSubs(); paintTray();
});

$('#sub-bar').addEventListener('click', (e) => {
  const b = e.target.closest('[data-slot]');
  if (!b) return;
  ui.slot = b.dataset.slot;
  ui.pendingBuy = null;
  paintSubs(); paintTray();
});

$('#item-tray').addEventListener('click', (e) => {
  const b = e.target.closest('[data-item],[data-clear]');
  if (!b) return;
  if (b.dataset.clear) { clearSlot(); return; }
  tapItem(b.dataset.item);
});

/* stop iOS double-tap zoom inside the tray */
document.addEventListener('gesturestart', (e) => e.preventDefault());

/* ---------------------------------------------- boot
   #studio / #brief / #result jump straight to a screen — handy for
   eyeballing layout on a device without replaying the flow. */
const entry = (location.hash || '').slice(1);
if (entry === 'studio') { nextTheme(); show('studio'); }
else if (entry === 'brief') { nextTheme(); paintTheme(); show('theme'); }
else if (entry === 'free') { ui.practice = true; nextTheme(); show('studio'); }
else if (entry === 'result') { ui.practice = true; nextTheme(); randomLook(); judge(); }
else show('home');

window.KAIRO = {
  get state() { return S; },
  ITEMS, scoreOutfit,
  reset() { S = { ...DEFAULTS, owned: starterOwned(), outfit: starterLook(), queue: [] }; persist(); show('home'); },
};
