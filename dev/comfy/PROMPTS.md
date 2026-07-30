# Qwen-Image-Edit 2509 — garment prompt sheet

Paste these into the **positive** `TextEncodeQwenImageEditPlus` node (`433:111` in the
export). Inputs are in `dev/comfy/qwen-in/`, already rendered at 720x1456 so
`FluxKontextImageScale` has nothing to resample.

## Why these read as instructions, not descriptions

Qwen-Image-Edit is instruction-driven: it edits the image you hand it. So every prompt
below starts by naming the thing already in frame ("the flat coloured shape") and orders a
transformation, then states what must not move. That is what buys silhouette preservation —
the thing ControlNet could not hold. A flux-style scene description ("a red gown in a
studio") throws that away and lets it recompose freely.

Two rules learned from the flux round, both still apply:

1. **Never name something you don't want.** No "mannequin", no "invisible mannequin", no
   "no person". Naming a noun tends to draw it. Say only what should exist.
2. **State the silhouette in words as well as pixels.** Belt and braces — "narrow column,
   no flare" reinforces what the input already shows.

## Shared suffix

Append to every prompt below:

```
Keep the exact same outline, position, scale and proportions as the input shape. Do not
move, resize, rotate or reshape it. Pure flat white background, nothing else in the frame.
Even studio lighting, no cast shadow on the background, sharp fabric detail, e-commerce
packshot of the garment by itself.
```

## Negative prompt (`433:110`)

```
photograph of a room, furniture, stand, plinth, stool, hanger, rail, wall, floor, window,
flowers, props, human body, face, hands, arms, legs, feet, skin, text, watermark, blurry,
low detail
```

**Only effective with the Lightning LoRA switched off.** `433:443 = true` forces cfg 1.0,
where the negative prompt is inert. Iterate with the LoRA on (4 steps, fast, negative
ignored), then do finals with `433:443 = false` (20 steps, cfg 4) so the negative bites.

## Per-shape prompts

| Input | Prompt |
| --- | --- |
| `q_gown.png` | Turn the flat crimson shape into a photorealistic crimson silk evening gown. Floor-length narrow column skirt falling straight with no flare and no train, fitted sleeveless bodice, softly draped satin with gentle specular highlights along the folds. |
| `q_bridal.png` | Turn the flat ivory shape into a photorealistic ivory bridal gown. Full A-line skirt with soft layered tulle, fitted strapless bodice with delicate lace detail across the front, matte silk with a subtle sheen. |
| `q_cocktail.png` | Turn the flat emerald shape into a photorealistic emerald green cocktail dress. Knee-length flared skirt, fitted sleeveless bodice, structured satin with crisp folds and a defined waist seam. |
| `q_suit.png` | Turn the flat charcoal shape into a photorealistic charcoal grey tailored trouser suit. Single-breasted blazer with notched lapels over a crisp white shirt, straight-leg trousers with a pressed centre crease, matte wool weave. |
| `q_sundress.png` | Turn the flat pale pink shape into a photorealistic blush pink cotton sundress. Thin shoulder straps, gathered waist, light flared knee-length skirt in soft breathable cotton with natural creases. |
| `q_mini.png` | Turn the flat magenta shape into a photorealistic magenta mini dress. Short fitted A-line skirt, sleeveless bodice, smooth stretch fabric with a slight sheen and clean seams. |
| `q_boho.png` | Turn the flat golden yellow shape into a photorealistic golden yellow tiered maxi dress. Three gathered tiers in the skirt, thin shoulder straps, soft flowing crinkled cotton with visible tier seams. |
| `q_jumpsuit.png` | Turn the flat camel shape into a photorealistic camel coloured wide-leg jumpsuit. Sleeveless fitted bodice, defined waist seam, long wide straight trouser legs in a soft matte drape fabric. |
| `q_street.png` | Turn the flat charcoal shape into a photorealistic charcoal oversized hoodie worn over a short black skirt. Chunky drawstring hood, ribbed cuffs and hem, heavyweight brushed cotton jersey with relaxed folds. |
| `q_sporty.png` | Turn the flat blue shape into a photorealistic bright blue athletic set. Fitted crop sports top with flat seams above high-waisted full-length leggings, technical stretch fabric with a matte finish. |
| `q_swimsuit.png` | Turn the flat coral shape into a photorealistic coral two-piece swimsuit. Bandeau top and high-waisted bottoms, smooth stretch swim fabric with a slight sheen and clean elastic edges. |

## What to look for when judging output

1. **Silhouette drift.** Overlay the result on its input — the outline must sit where it
   was. Any spill beyond it gets clipped when masked back through the SVG path, so a flared
   hem means losing the hem.
2. **Nothing but garment.** No stand, no wall, no floor shadow, no body parts.
3. **Background truly white**, not off-white or a room. Off-white survives masking fine, a
   room does not.
4. **Detail at 300x620.** The doll renders small on a phone. Fabric detail that only reads
   at 720px wide is wasted; bold folds and clear seams matter more than thread-level texture.

## After a prompt is agreed

Give me the API key and I'll wire the build script: upload input, queue the workflow, poll
`/history`, mask the result through the same SVG path, downscale to the rig space, and swap
the flat `<path>` fill for an `<image>` reference. Colourways stay procedural via hue
rotation, so ~11 shapes still cover all 63 outfit items.
