# ComfyUI asset pipeline — node + model checklist

Goal: generate realistic assets for *Kairo's Make up Extravaganza* **without installing
any custom nodes**. Every graph here uses core ComfyUI classes only.

Target model: **`flux1-dev-fp8.safetensors`** — the all-in-one fp8 checkpoint that bundles
the UNet, CLIP-L, T5 and VAE, so `CheckpointLoaderSimple` still loads it and no separate
UNet/DualCLIP loader nodes are needed.

Do not regenerate the JSON by hand — edit `build.py` and run `python build.py`. It emits
both formats of every graph from one declaration, which is what keeps slot indices, link
tables and widget arity correct.

## Node checklist (all core)

| class_type | Used by | Notes |
| --- | --- | --- |
| `CheckpointLoaderSimple` | all | works because fp8 is the all-in-one build |
| `CLIPTextEncode` | all | |
| `FluxGuidance` | all | **flux-specific**; verify it exists on your build |
| `EmptySD3LatentImage` | all except 3a | flux needs a 16-channel latent, so this replaces `EmptyLatentImage` |
| `KSampler` | all | |
| `VAEDecode` | all | |
| `SaveImage` | all | |
| `LoadImage` | 3a, 3b | |
| `VAEEncode` | 3a | img2img path |
| `ControlNetLoader` | 3b | |
| `ControlNetApplyAdvanced` | 3b | |

Nothing from Manager. No rembg, no seamless-tile, no preprocessor packs — see
*Deliberate omissions* below for why.

## What flux changes vs SDXL

flux-dev is guidance distilled, so the SDXL habits are actively wrong here:

| | SDXL | flux1-dev-fp8 |
| --- | --- | --- |
| CFG | 6–7 | **1.0** — anything else scorches the image |
| Negative prompt | works | **inert**; kept wired and empty because `KSampler` requires the input |
| Prompt strength | CFG | `FluxGuidance` — 2.0 textures, 2.8 scenes/garments, 3.5 portraits |
| Empty latent | `EmptyLatentImage` (4ch) | `EmptySD3LatentImage` (16ch) |
| Sampler | `dpmpp_2m` + `karras` | `euler` + `simple` |
| Steps | 30 | 20–24 |
| Prompt style | comma-separated tags | flowing natural language — flux reads a T5 sentence, so all prompts were rewritten as prose |

Verify `FluxGuidance` and `EmptySD3LatentImage` exist before anything else — both are core
but newer than the rest:

```powershell
$info = Invoke-RestMethod "$comfy/object_info"
@('FluxGuidance','EmptySD3LatentImage','VAEEncode') |
  ForEach-Object { "{0,-22} {1}" -f $_, [bool]$info.$_ }
```

If either is missing your ComfyUI predates flux support — update it rather than installing
anything.

## Verify against your instance

`/object_info` lists every node class your install actually exposes:

```powershell
$comfy = "http://YOUR-COMFY-HOST:8188"
$info  = Invoke-RestMethod "$comfy/object_info"
@( 'CheckpointLoaderSimple','CLIPTextEncode','EmptyLatentImage','KSampler',
   'VAEDecode','SaveImage','LoadImage','ControlNetLoader','ControlNetApplyAdvanced'
) | ForEach-Object { "{0,-26} {1}" -f $_, [bool]$info.$_ }
```

Input names drift between ComfyUI versions. Confirm the two that matter:

```powershell
(Invoke-RestMethod "$comfy/object_info/ControlNetApplyAdvanced").ControlNetApplyAdvanced.input | ConvertTo-Json -Depth 5
(Invoke-RestMethod "$comfy/object_info/KSampler").KSampler.input.required.sampler_name
```

If `ControlNetApplyAdvanced` shows an extra required `vae` input on your build, say so and
the graph gains one line (`"vae": ["1", 2]`). Available checkpoints and controlnets:

```powershell
(Invoke-RestMethod "$comfy/object_info/CheckpointLoaderSimple").CheckpointLoaderSimple.input.required.ckpt_name[0]
(Invoke-RestMethod "$comfy/object_info/ControlNetLoader").ControlNetLoader.input.required.control_net_name[0]
```

Those two lists tell me exactly what to put in `ckpt_name` / `control_net_name`.

## Model files

| Phase | File | Location | Notes |
| --- | --- | --- | --- |
| all | `flux1-dev-fp8.safetensors` | `models/checkpoints/` | Already have it. All-in-one build, so no separate T5/CLIP/VAE files. |
| 3b only | FLUX ControlNet | `models/controlnet/` | Single-file `.safetensors`. Must be a **flux** controlnet — SDXL controlnets do not work with flux. Flux union controlnets also require the `vae` input, which graph 3b already wires. |

Phases 1, 2 and 3a need **no download at all**.

## Workflows

Two copies of each graph. **`.ui.json` is the one you drag onto the canvas.**

| File | Phase | Output | Extra download |
| --- | --- | --- | --- |
| `01-backdrop.ui.json` | 1 | 9 runway backdrops, 768x1344, replaces the CSS gradients in `SCENES` (`assets/js/parts.js`) | none |
| `02-portrait.ui.json` | 1 | 3 judge headshots, 1024x1024, replaces the emoji faces | none |
| `04-fabric.ui.json` | 2 | fabric swatches, 1024x1024, become SVG `<pattern>` fills | none |
| `03-garment-img2img.ui.json` | 3a | realistic garment locked to the rig via img2img at denoise 0.72 | **none** |
| `03b-garment-controlnet.ui.json` | 3b | same, but silhouette held by ControlNet — only if 3a drifts | FLUX ControlNet model file |
| `*.api.json` | — | same graphs in `POST /prompt` format, for the build script |  |

Phase 3 now has two routes. **Start with 3a** — it needs nothing beyond the checkpoint you
already have. Escalate to 3b only if the generated garment wanders off the silhouette.

- **`.ui.json`** — LiteGraph workflow format: `nodes` / `links` / `version`. Drag onto the
  canvas or use *Workflow → Open*. Graph integrity (link ids, slot indices, type matching,
  widget arity) is validated.
- **`.api.json`** — the flat `{node_id: {class_type, inputs}}` object that goes in
  `POST /prompt` as `{"prompt": <object>}`. Strip the `_comment` key first. The canvas
  rejects this format; that is expected, not a broken file.

Same graph either way — edit in the UI, then export via *Workflow → Export (API)* to
regenerate the `.api.json` if you change anything.

## How Phase 3 keeps alignment

The whole doll lives in a fixed 300x620 SVG space (landmarks documented at the top of
`assets/js/parts.js`). Diffusion cannot hold that alignment on its own, so the SVG drives
the generation instead of the reverse:

1. Build script renders one garment's SVG path as white-on-black line art, scaled and
   padded to 704x1408 (the closest SDXL bucket to the 300x620 aspect).
2. Uploads it with `POST /upload/image`, then runs `03-garment-controlnet.api.json`.
3. Result is composited through the *same* SVG path used as an alpha mask, then scaled
   back to the 300x620 space and referenced from an `<image>` element in place of the flat
   `<path>` fill.

Geometry therefore comes from the rig, never from the model — so a generated gown still
lines up with every hairstyle, shoe and accessory. Only ~40 shapes need generating, not
262 items: colourways stay procedural via hue rotation, exactly like the current
`colour` / `colour2` system.

## Deliberate omissions

- **No background-removal node.** The SVG path is already a pixel-exact mask, so alpha is
  applied offline. A rembg node would be strictly worse *and* an install.
- **No seamless-tile node.** Phase 2 fabric textures get their seams fixed offline with a
  mirror-blend in the build script.
- **No ControlNet preprocessor pack.** The control image is rendered line art from the
  SVG, so there is nothing to preprocess.
- **No upscaler.** Backdrops are downscaled to fit a phone screen, never up.

## Pipeline / secrets

Generation is a **build-time** step. The game itself stays a static, offline, zero-network
bundle — generated files get committed under `assets/img/` as ordinary assets. The ComfyUI
URL and API key live in a gitignored `.env` read only by the build script, and never reach
the browser bundle.

## Open questions

1. Do `FluxGuidance` and `EmptySD3LatentImage` exist on your build?
2. Is the checkpoint listed as exactly `flux1-dev-fp8.safetensors` under `ckpt_name`?
3. Is your instance behind auth, and if so which header (`Authorization: Bearer ...`, or
   something else)?
4. Any queue/VRAM limits worth knowing — Phase 3 is ~40 generations, and fp8 flux is
   slower per image than SDXL.
