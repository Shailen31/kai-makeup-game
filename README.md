# Kairo's Make up Extravaganza

Mobile-browser dress-up + makeup game. Vanilla JS, inline SVG, no build step, no
dependencies, no network calls, single player only.

Modelled on the *Fashion Show / Fashion Battle* family of Play Store games: a
themed brief per round, a wardrobe of hair / outfits / shoes / accessories /
makeup, then a three-judge panel that scores the look.

## Run it

ES modules need `http://` (a `file://` page is blocked by CORS), so serve the folder:

```powershell
.\serve.ps1            # port 8080, prints a LAN URL for your phone
```

Then open `http://localhost:8080` on this machine, or the printed
`http://<your-ip>:8080` on a phone on the same Wi-Fi. Add to home screen for a
full-screen, chrome-less run.

## Layout

```
index.html              4 screens: home, brief, studio, result
assets/css/style.css    mobile-first, safe-area aware, dark theme
assets/js/
  util.js               dom helpers, HSL maths, localStorage save
  parts.js              SVG shape library (the paper doll + every garment)
  catalog.js            shapes x colourways -> ~260 tagged items
  themes.js             9 contest briefs + the 3 judges
  doll.js               layers worn items into one SVG; tray thumbnails
  scoring.js            the rating system
  game.js               state, screens, input wiring
```

Everything is drawn from a fixed 300x620 SVG coordinate space. The landmarks are
listed at the top of `parts.js` — a new garment only needs to respect those and
it will line up with every hairstyle, shoe and accessory.

## How an item is defined

```js
{ shape: 'cocktail', name: 'Cocktail Dress', formality: 4, free: 0,
  styles: { glam: .8, formal: .6, retro: .3, casual: -.4, sporty: -.9 },
  ways: [...W.jewels, ...W.darks] }
```

`shape` points at an SVG function in `parts.js`, `ways` are colourways. Each
`shape x colourway` becomes one item, so a handful of shapes yields a large
wardrobe cheaply. Makeup adds `intensity` (0 bare .. 5 full drama).

## The rating system

Four pillars, each 0..1, weighted into a 0..100 score:

| Pillar | Weight | What it measures |
| --- | --- | --- |
| Theme match | 40% | style tags vs the brief, formality vs the expected level, colour family the brief asks for |
| Colour harmony | 24% | pairwise hue relationships between garment/hair colours, plus a penalty for too many competing hue families |
| Makeup match | 22% | makeup shades vs the outfit colour, and makeup intensity vs what the brief expects |
| Styling cohesion | 14% | formality spread across the pieces, and whether one style family dominates |

Hue pairs are scored by distance: 0-15 deg monochrome (0.98), 15-40 analogous
(0.90), 40-70 the discord zone (0.45), 70-105 wide split (0.62), 105-140 triadic
(0.74), 140-180 complementary (0.92). Low-saturation colours count as neutral
and never clash.

Missing a required slot (hair, outfit, shoes, lips) costs 12 points each; wearing
no accessories costs 3.

The three judges re-weight the same four pillars — Vera cares about the brief,
Kiko about colour, Mo about makeup — so their scores differ while staying
explainable. The result screen shows every pillar score plus the specific
critique, which is the one thing the reference games never do.

Tuning lives in two places: `PILLAR_W` / `SLOT_WEIGHT` in `scoring.js`, and the
per-brief `weights` / `formality` / `makeup` / `palette` in `themes.js`.

## Save data

One `localStorage` key, `kairo.makeup.save.v1`: coins, rounds played, best score,
owned item ids, current look, skin tone. Items dropped from the catalogue are
pruned on load. `KAIRO.reset()` in the console wipes progress.

## Not included, on purpose

No multiplayer, no accounts, no analytics, no ads, no external requests.
