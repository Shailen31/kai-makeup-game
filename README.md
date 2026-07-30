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
  parts.js              SVG shape library — now the CONTROL INPUT for asset
                        generation and each item's thumbnail crop, not game art
  catalog.js            shapes x colourways -> ~260 tagged items
  themes.js             9 contest briefs + the 3 judges
  garments.js           photographic outfit layers + per-colourway recolour
  model.js              cartoon model, makeup tinting, accessory placement
  doll.js               composes the look; tray thumbnails
  scoring.js            the rating system
  game.js               state, screens, input wiring
assets/img/garments/    15 baked dress photos
assets/img/model/       cartoon model per hairstyle + makeup masks
assets/img/acc/         9 baked accessory cut-outs
assets/img/shoes/       6 baked shoe pairs
dev/comfy/              asset generation pipeline (build-time only)
```

Everything is placed in a fixed 300x620 coordinate space. The generated assets are
baked into that space by `dev/comfy/bake.py`, so a new asset lines up with every
hairstyle, shoe and accessory as long as it respects it.

## How an item is defined

```js
{ shape: 'cocktail', name: 'Cocktail Dress', formality: 4, free: 0,
  styles: { glam: .8, formal: .6, retro: .3, casual: -.4, sporty: -.9 },
  ways: [...W.jewels, ...W.darks] }
```

`shape` points at an SVG function in `parts.js`, `ways` are colourways. Each
`shape x colourway` becomes one item, so a handful of shapes yields a large
wardrobe cheaply. Makeup adds `intensity` (0 bare .. 5 full drama).

## Outfits are all dresses

All fifteen outfit shapes are dresses, from a pleated tennis dress up to a layered ball
gown. Trousers and two-piece sets were dropped: they came back from the generator as
flat-lays whose pieces had to be rescaled apart, and the gap between legs kept surviving
background removal as a white stripe down the middle. The shapes are parametric — a bodice
over a skirt flaring to a given hem — so a new style is a few numbers in `parts.js` rather
than a hand-drawn path.

## Photographic garments

Outfits render as photos rather than flat vector paths where an asset exists.
`assets/img/garments/<shape>.webp` holds one image per outfit shape, generated with
Qwen-Image-Edit 2509 from a flat render of that shape's own SVG path — so the photo
lines up with the rig instead of the rig bending to the photo. Full pipeline and the
prompts live in `dev/comfy/README.md`.

The catalogue has 63 outfit items because each shape ships in several colourways, but
there are only 11 images: `garments.js` recolours one photo per colourway with a CSS
filter derived from the HSL delta between the item's colour and the colour the generator
was given. `hue-rotate` cannot add chroma to a near-grey photo, so colourways that
can't be reached that way — an emerald version of the charcoal suit, say — keep the
vector path. Both paths are live simultaneously; nothing special is needed to mix them.

Accessories are baked cut-outs too, but they are not scaled into any rig box — each is
placed at coordinates measured on the model with `dev/comfy/grid.py` (ears at rig x117 and
x182, neck y203..217, hands at x100 and x190). Paired assets have their box solved rather
than guessed: the two earrings sit at 0.2 and 0.8 of their asset's width, so the box width
and aspect follow from where they must land.

Shoes are baked pairs too. Each asset is one connected piece, so placement is a single
rule: 60 units wide, centred on the model's feet, with the sole on her sole line at rig
y562 and the height taken from the asset's own aspect — boots are tall, sandals are flat.

Hair colour is tinted live. The catalogue has 7 colours per style, and generating a model
per combination would be 49 renders, so `dev/comfy/hairmask.py` isolates the hair region
once per style and the browser recolours it: `mix-blend-mode: color` takes the tint's hue
and chroma while keeping the render's own luminance, so the shading survives. That cannot
lighten, so a pale target like platinum also gets a `screen` pass scaled to how much
lighter it is than the base hair. Eyes and brows are excluded from the mask, or they would
turn pink along with the hair.

Recolouring picks one of two routes per item, and **both ends** of the recolour decide it.
Where the base and the target both have chroma to work with, `hue-rotate` shifts the hue.
Where either does not, an SVG duotone filter flattens the asset to luminance and remaps
that ramp onto the target colour: it works from either end and keeps the cel shading,
because the shading *is* the ramp.

The target matters as much as the base. Recolouring a saturated dress photo to charcoal or
ivory used to apply `saturate(0.04)`, which crushed the shading and left a flat silhouette
indistinguishable from the old vector art. The two ends also need different thresholds —
reusing the base's test on targets pulled pastels like blush and mint into duotone and made
them dusty, when `hue-rotate` reaches them perfectly well. Bases go duotone below 0.25
chroma; targets only below 0.12.

HSL saturation cannot be used for either test, since it is relative to lightness: `#f4ece0`
reports s=0.48 despite being near-white. Absolute chroma is the measure.

Nothing in the game is drawn from vector art any more.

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

**Free Styling** unlocks the entire wardrobe and charges nothing, so every item can be
tried without playing contests for coins. Contest rounds still cost coins and still lock.

One `localStorage` key, `kairo.makeup.save.v1`: coins, rounds played, best score,
owned item ids, current look, skin tone. Items dropped from the catalogue are
pruned on load. `KAIRO.reset()` in the console wipes progress.

## Not included, on purpose

No multiplayer, no accounts, no analytics, no ads, no external requests.
