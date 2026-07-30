"""Bake a generated garment into a rig-aligned RGBA asset.

    python bake.py gown dev/comfy/out/crimsonDress.png

Qwen-Image-Edit holds the silhouette well but not perfectly — the gown came back
~58px high and 2% narrow. So rather than trusting the raw output:

  1. match the garment's bounding box to the SVG silhouette's bounding box
  2. take alpha from the SVG path itself, so the outline is exactly the rig's
  3. erode that alpha a couple of px, because the garment's own anti-aliased
     edge pixels are near-white and would otherwise read as a white fringe
  4. flood any remaining white holes inside the mask from neighbouring fabric

Output covers the full 720x1456 canvas, so the game can place it with
<image x=0 y=0 width=300 height=620 preserveAspectRatio="xMidYMid meet"/> and it
lands exactly where the flat <path> used to be.
"""
import sys
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
WHITE = 236          # >= this on all channels counts as background, not fabric
ERODE = 5            # MinFilter kernel; 5 shaves ~2px off the alpha edge
CORE_ERODE = 41      # MinFilter kernel isolating deep interior, for sampling real fabric
RIM_FRACTION = 0.5   # closer to white than half the fabric's own distance => rim
BG_THRESH = 249      # all channels at/above this AND border-connected => background
SHADOW_LUM = 222     # soft contact shadows are lighter than this...
SHADOW_SAT = 0.10    # ...and near-grey; both required, and must connect to the border
SHADOW_MARGIN = 60   # how far above the rig hem the shadow strip starts

# Where the cartoon model's body actually is, in canvas pixels, measured with grid.py.
# Garments are generated against the old vector rig, so they get remapped onto these.
# Measured on the current model with grid.py. ANKLE was 1400 while her soles are at
# canvas 1328 — the mapping was stretching every dress 72px past her feet, which is
# why they hung low. CHEST is lifted slightly from 550 so a strapless neckline covers
# the top edge of the base leotard instead of leaving it showing.
MODEL_CHEST, MODEL_ANKLE, MODEL_CX = 532, 1290, 358
RIG_CHEST, RIG_ANKLE = 332, 1300

# cartoon-shader cleanup
WHITE_FABRIC_DIST = 90   # interior nearer to white than this => the garment IS pale; skip
OUTLINE_FRACTION = 0.45  # closer to white than this share of the fabric's distance => outline
RIM_BAND = 25            # MinFilter kernel: outline seeds are sought within ~12px of the edge
STRAY_FRACTION = 0.10    # components smaller than this share of the largest are dropped
GAP_WHITE = 70           # distance-to-white below which a region counts as background white
GAP_ASPECT = 4.0         # height/width at or above this looks like a gap, not a garment part
GAP_CENTRED = 0.12       # and its centre must be within this share of the width of centre
OUTLINE_GROW = 6         # px the outline cut may grow inward; bounded so it cannot
                         # tunnel through to interior white like a suit's shirt


def bbox(mask):
    ys, xs = np.where(mask)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def scanline_fill(passable):
    """Mark every `passable` pixel reachable from the image border.

    Row-run flood fill: enqueue whole horizontal runs instead of single pixels, so a
    1M-pixel frame resolves in a fraction of a second. Used to separate background
    white from white *inside* the garment — a suit's shirt or an ivory bridal skirt
    must not be punched out just for being pale.
    """
    h, w = passable.shape
    seen = np.zeros((h, w), bool)
    stack = [(0, y) for y in range(h)] + [(w - 1, y) for y in range(h)] \
        + [(x, 0) for x in range(w)] + [(x, h - 1) for x in range(w)]
    while stack:
        x, y = stack.pop()
        if not passable[y, x] or seen[y, x]:
            continue
        row = passable[y]
        lo = x
        while lo > 0 and row[lo - 1] and not seen[y, lo - 1]:
            lo -= 1
        hi = x
        while hi < w - 1 and row[hi + 1] and not seen[y, hi + 1]:
            hi += 1
        seen[y, lo:hi + 1] = True
        for ny in (y - 1, y + 1):
            if 0 <= ny < h:
                nrow = passable[ny] & ~seen[ny]
                xs = np.flatnonzero(nrow[lo:hi + 1])
                stack.extend((int(lo + i), ny) for i in xs)
    return seen


def flood_from(seeds, passable):
    """Reachable set from `seeds`, travelling only through `passable`."""
    h, w = passable.shape
    seen = np.zeros((h, w), bool)
    ys, xs = np.where(seeds & passable)
    stack = list(zip(xs.tolist(), ys.tolist()))
    while stack:
        x, y = stack.pop()
        if seen[y, x] or not passable[y, x]:
            continue
        row = passable[y]
        lo = x
        while lo > 0 and row[lo - 1] and not seen[y, lo - 1]:
            lo -= 1
        hi = x
        while hi < w - 1 and row[hi + 1] and not seen[y, hi + 1]:
            hi += 1
        seen[y, lo:hi + 1] = True
        for ny in (y - 1, y + 1):
            if 0 <= ny < h:
                nxs = np.flatnonzero(passable[ny, lo:hi + 1] & ~seen[ny, lo:hi + 1])
                stack.extend((int(lo + i), ny) for i in nxs)
    return seen


def components(mask):
    """Connected components of `mask`, largest first, as (size, mask) pairs."""
    remaining = mask.copy()
    out = []
    while remaining.any():
        ys, xs = np.where(remaining)
        seed = np.zeros_like(mask)
        seed[ys[0], xs[0]] = True
        comp = flood_from(seed, mask)
        out.append((int(comp.sum()), comp))
        remaining &= ~comp
    return sorted(out, key=lambda c: -c[0])


def clean_alpha(rgb, alpha, label=''):
    """Strip the cartoon shader's white outline, contact shadows and stray blobs.

    bake_natural only removes background that is reachable from the image border, which
    was enough for photographs. The cartoon restyle draws a light outline around each
    garment and lays a soft shadow under the hem, and both sit *inside* the silhouette,
    so they survived as opaque white — a rim around the cocktail skirt, a stripe down the
    suit trousers, a disc under the bridal gown.

    The test is relative to each garment's own fabric, as with the earlier rim fix: a
    white bridal gown is legitimately near-white all over, so measuring how far this
    garment's interior sits from white and only stripping pixels much closer to white
    than that keeps it intact while cleaning a crimson gown aggressively.
    """
    a = np.asarray(alpha).astype(int)
    opaque = a > 128
    if not opaque.any():
        return alpha

    to_white = np.sqrt(((255 - rgb) ** 2).sum(-1))
    deep = np.asarray(Image.fromarray(np.where(opaque, 255, 0).astype(np.uint8), 'L')
                      .filter(ImageFilter.MinFilter(CORE_ERODE))).astype(int) > 128
    if not deep.any():
        deep = opaque
    fabric_dist = float(np.median(to_white[deep]))

    arr = np.asarray(alpha).copy()
    if fabric_dist > WHITE_FABRIC_DIST:
        cutoff = fabric_dist * OUTLINE_FRACTION
        whiteish = opaque & (to_white < cutoff)
        # seed on the outer band, then grow inward through connected white-ish pixels, so a
        # wedge of outline is removed whole rather than leaving its inner half behind
        inner = np.asarray(Image.fromarray(np.where(opaque, 255, 0).astype(np.uint8), 'L')
                           .filter(ImageFilter.MinFilter(RIM_BAND))).astype(int) > 128
        band = opaque & ~inner
        # Growth must be BOUNDED. An unlimited flood through connected white-ish pixels
        # travelled from the trouser outline all the way into the suit's white shirt and
        # deleted it, leaving bare skin in the jacket's V. The outline is only a few px
        # thick, so grow a few px and stop.
        kill = band & whiteish
        for _ in range(OUTLINE_GROW):
            grown = np.asarray(Image.fromarray(np.where(kill, 255, 0).astype(np.uint8), 'L')
                               .filter(ImageFilter.MaxFilter(3))).astype(int) > 128
            nxt = grown & whiteish
            if nxt.sum() == kill.sum():
                break
            kill = nxt
        arr[kill] = 0
        print(f'  {label}fabric {fabric_dist:.0f} from white, cut <{cutoff:.0f}: '
              f'{int(kill.sum())}px of outline/shadow removed')
    else:
        print(f'  {label}fabric {fabric_dist:.0f} from white — pale garment, outline cut skipped')

    # The gap between trouser legs is background, but the cartoon shader closes it at the
    # hem so the border flood cannot reach it and it survives as a white stripe. It cannot
    # simply be "interior white removed": the suit's white shirt is the same colour. They
    # separate on shape and position — a leg gap is tall, narrow, low and dead centre
    # (suit h/w 6.7, jumpsuit 26), whereas the shirt is short, wide and high (h/w 2.6) and
    # sporty's white bands are highlights sitting well off the centre line.
    if fabric_dist > WHITE_FABRIC_DIST:
        gb = bbox(arr > 128)
        gcx, gmid, gw = (gb[0] + gb[2]) / 2, (gb[1] + gb[3]) / 2, gb[2] - gb[0]
        for size, comp in components((arr > 128) & (to_white < GAP_WHITE)):
            ys, xs = np.where(comp)
            h_, w_ = ys.max() - ys.min() + 1, xs.max() - xs.min() + 1
            if (h_ / max(w_, 1) >= GAP_ASPECT and (ys.min() + ys.max()) / 2 > gmid
                    and abs((xs.min() + xs.max()) / 2 - gcx) <= gw * GAP_CENTRED):
                arr[comp] = 0
                print(f'  {label}removed leg-gap stripe {size}px ({w_}x{h_})')

    # drop stray blobs: contact shadows and specks. Two-piece outfits are real, so keep
    # anything within a tenth of the biggest piece.
    comps = components(arr > 128)
    if comps:
        biggest = comps[0][0]
        for size, comp in comps[1:]:
            if size < biggest * STRAY_FRACTION:
                arr[comp] = 0
                print(f'  {label}dropped stray blob of {size}px')
    return Image.fromarray(arr)


def bake_natural(shape, src, out=None):
    """Keep the garment's OWN silhouette; only drop the background.

    Forcing a photographed gown into the rig's crude taper either squashes it or
    clips the skirt. The rig path is a placement guide, not a cookie cutter — and
    it doesn't need to be one, because the generated packshot already arrives in
    the same 720x1456 frame, centred on the same axis (x360.5 vs the path's x360).
    So no rescaling: just remove the background and let the dress be dress-shaped.

    Background is found by flooding in from the border, so genuinely white parts
    *inside* the garment (a suit's shirt, bridal ivory) are never punched out.
    """
    out = out or ROOT / f'assets/img/garments/{shape}.webp'
    out.parent.mkdir(parents=True, exist_ok=True)

    img = Image.open(src).convert('RGB')
    w, h = img.size
    a = np.asarray(img).astype(int)

    # Background is not always pure white: several packshots include a soft grey contact
    # shadow under the hem, which a white-only test leaves behind as a pale disc on the
    # doll. But a looser grey test applied to the whole frame leaks *into* pale garments —
    # ivory bridal tulle reads as light grey too, and the flood punched holes through the
    # bodice. So the grey rule is confined to the strip below the hem, where contact
    # shadows live and no garment does.
    rig_mask = ROOT / f'dev/comfy/qwen-in/q_{shape}_mask.png'
    lum_a = a.mean(2)
    sat_a = np.where(a.max(2) > 0, (a.max(2) - a.min(2)) / np.maximum(a.max(2), 1), 0)
    passable = (a >= BG_THRESH).all(2)
    if rig_mask.exists():
        rig0 = np.asarray(Image.open(rig_mask).convert('L').resize(img.size, Image.LANCZOS))
        hem = bbox(rig0.astype(int) > 128)[3]
        below = np.zeros((h, w), bool)
        below[max(0, hem - SHADOW_MARGIN):] = True
        passable |= below & (lum_a >= SHADOW_LUM) & (sat_a < SHADOW_SAT)
    bg = scanline_fill(passable)

    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8), 'L')
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    alpha = clean_alpha(np.asarray(img).astype(float), alpha)

    rgba = img.convert('RGBA')
    rgba.putalpha(alpha)

    # Qwen draws the right garment but ignores length: a "mini dress" came back 1.5x the
    # rig's height and a two-piece swimsuit 2.8x, spread across the whole frame. The
    # generated garments are internally well proportioned though, so scaling each to the
    # rig silhouette's height — aspect preserved, so nothing is squashed — puts both size
    # and position back under the rig's control.
    mask_png = ROOT / f'dev/comfy/qwen-in/q_{shape}_mask.png'
    if mask_png.exists():
        rig = np.asarray(Image.open(mask_png).convert('L').resize(rgba.size, Image.LANCZOS))
        rb = bbox(rig.astype(int) > 128)
        al = np.asarray(rgba)[..., 3].astype(int)
        gbx = bbox(al > 8)
        scale = (rb[3] - rb[1]) / (gbx[3] - gbx[1])
        piece = rgba.crop(gbx)
        piece = piece.resize((max(1, round(piece.width * scale)), max(1, round(piece.height * scale))),
                             Image.LANCZOS)
        rgba = Image.new('RGBA', rgba.size, (0, 0, 0, 0))
        rgba.paste(piece, ((rb[0] + rb[2]) // 2 - piece.width // 2, rb[1]))
        print(f'  scaled x{scale:.2f} to rig height, top-anchored at y{rb[1]}')

        # The vector rig was an eight-heads-tall figure; the cartoon model has a much larger
        # head, so its chest line sits at y550 rather than y332 and its ankles at y1400
        # rather than y1300. Garments anchored to the rig therefore covered her face. Remap
        # rig space onto the model's body: one scale and one offset, measured with grid.py,
        # which preserves each garment's own neckline height relative to the others.
        k = (MODEL_ANKLE - MODEL_CHEST) / (RIG_ANKLE - RIG_CHEST)
        gb2 = bbox(np.asarray(rgba)[..., 3].astype(int) > 8)
        piece = rgba.crop(gb2)
        piece = piece.resize((max(1, round(piece.width * k)), max(1, round(piece.height * k))),
                             Image.LANCZOS)
        rgba = Image.new('RGBA', rgba.size, (0, 0, 0, 0))
        rgba.paste(piece, (round(MODEL_CX - piece.width / 2),
                           round(MODEL_CHEST + (gb2[1] - RIG_CHEST) * k)))
        print(f'  remapped to model: x{k:.3f}, top y{round(MODEL_CHEST + (gb2[1] - RIG_CHEST) * k)}')
        alpha = rgba.split()[3]
    rgba.save(out, 'WEBP', quality=88, method=6) if out.suffix == '.webp' else rgba.save(out)

    al = np.asarray(alpha).astype(int)
    ys, xs = np.where(al > 8)
    print(f'  natural silhouette: x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()} '
          f'| bg removed {bg.sum() / (w * h) * 100:.1f}% | {out.stat().st_size // 1024}KB -> {out}')


def bake(shape, src, mask_png=None, out=None):
    mask_png = mask_png or ROOT / f'dev/comfy/qwen-in/q_{shape}_mask.png'
    # webp with alpha: 16KB vs 236KB for the same pixels, and the doll never renders
    # wider than ~300px on a phone anyway
    out = out or ROOT / f'assets/img/garments/{shape}.webp'
    out.parent.mkdir(parents=True, exist_ok=True)

    img = Image.open(src).convert('RGB')
    mask = Image.open(mask_png).convert('L').resize(img.size, Image.LANCZOS)

    gar = (np.asarray(img).astype(int) < WHITE).any(2)
    msk = np.asarray(mask).astype(int) > 128
    gb, mb = bbox(gar), bbox(msk)
    print(f'  garment bbox {gb}  silhouette bbox {mb}')

    # 1. align garment bbox onto silhouette bbox
    aligned = Image.new('RGB', img.size, (255, 255, 255))
    aligned.paste(img.crop(gb).resize((mb[2] - mb[0], mb[3] - mb[1]), Image.LANCZOS), (mb[0], mb[1]))

    # 2 + 3. alpha from the rig path, eroded to kill the white fringe
    alpha = mask.filter(ImageFilter.MinFilter(ERODE))

    a = np.dstack([np.asarray(aligned).astype(np.float32), np.asarray(alpha).astype(np.float32)])
    rgb, al = a[..., :3], a[..., 3]
    # Anything with ANY alpha must carry fabric colour, or partial-alpha pixels holding
    # white composite as a halo.
    inside = al > 4

    # Hole = any pixel that must be repainted with real fabric:
    #  - flat white, where the garment didn't reach the path (its mermaid skirt is
    #    narrower than the rig's straight taper, leaving a wedge down each side)
    #  - the garment's own anti-aliased rim, which is light *and desaturated*
    #
    # Saturation is what separates rim from fabric: a satin highlight on crimson is
    # bright but still strongly red, while a rim pixel like (230,210,215) is nearly
    # grey. Testing on luminance alone would flatten the highlights; excluding the rim
    # from the fill SOURCE is also the point, since otherwise the flood spreads that
    # pale rim colour across the whole wedge — which is what it did.
    # Fixed brightness thresholds cannot work across the wardrobe: crimson rim pixels sit
    # near luminance 190, but an ivory bridal gown is legitimately that pale all over, so
    # any absolute cutoff either misses the rim or eats the garment. Instead measure how
    # far this garment's real fabric sits from white, and call anything much closer to
    # white than that a rim.
    deep = np.asarray(mask.filter(ImageFilter.MinFilter(CORE_ERODE))).astype(int) > 128
    core_px = rgb[deep & ~(rgb >= WHITE).all(2)]
    to_white = lambda v: np.sqrt(((255 - v) ** 2).sum(-1))
    fabric_dist = float(np.median(to_white(core_px))) if len(core_px) else 255.0
    cutoff = fabric_dist * RIM_FRACTION
    print(f'  fabric sits {fabric_dist:.0f} from white; treating <{cutoff:.0f} as rim')

    hole = inside & ((rgb >= WHITE).all(2) | (to_white(rgb) < cutoff))
    holes0 = int(hole.sum())

    # 4. flood holes from neighbouring fabric
    for _ in range(80):
        if not hole.any():
            break
        src_px = ~hole & inside
        acc = np.zeros_like(rgb); cnt = np.zeros(rgb.shape[:2], np.float32)
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            s = np.roll(np.roll(src_px, dy, 0), dx, 1)
            v = np.roll(np.roll(rgb, dy, 0), dx, 1)
            acc += v * s[..., None]; cnt += s
        fill = hole & (cnt > 0)
        rgb[fill] = acc[fill] / cnt[fill][..., None]
        hole &= ~fill

    baked = Image.fromarray(np.dstack([rgb, al]).clip(0, 255).astype(np.uint8), 'RGBA')
    if out.suffix == '.webp':
        baked.save(out, 'WEBP', quality=88, method=6)
    else:
        baked.save(out)
    cov = (~((np.asarray(aligned).astype(int) >= WHITE).all(2)) & (al > 128)).sum() / (al > 128).sum()
    kb = out.stat().st_size // 1024
    print(f'  holes filled {holes0} -> {int(hole.sum())} | coverage {cov*100:.1f}% | {kb}KB -> {out}')


CANVAS = (720, 1456)
to_canvas = lambda rig_y: (rig_y - 6.65) * (CANVAS[1] / 606.7)


def model_alpha(img):
    """Alpha for a studio-white full-body shot: white plus its soft grey falloff,
    border-connected only, so pale skin and light garments are never punched out."""
    a = np.asarray(img.convert('RGB')).astype(int)
    lum = a.mean(2)
    sat = np.where(a.max(2) > 0, (a.max(2) - a.min(2)) / np.maximum(a.max(2), 1), 0)
    bg = scanline_fill((a >= BG_THRESH).all(2) | ((lum >= 214) & (sat < 0.08)))
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8), 'L')
    return alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8)), bg


def model_landmarks(alpha):
    """Rows for head top, neck and shoulders, from the silhouette width profile."""
    al = np.asarray(alpha).astype(int) > 8
    widths = al.sum(1)
    body = np.flatnonzero(widths)
    top_y, bot_y = int(body[0]), int(body[-1])
    # Three steps, because two was not enough. Searching a single zone for the widest row
    # finds the SHOULDERS and calling the minimum after that "the neck" put the neck at 23%
    # of body height on a figure whose neck is at 14%. So: find the shoulder peak, then the
    # head peak safely above it, then the true neck as the pinch between the two.
    span = bot_y - top_y
    sh_zone = top_y + max(4, int(span * 0.35))
    shoulder_peak = top_y + int(np.argmax(widths[top_y:sh_zone]))
    head_zone = top_y + max(3, int((shoulder_peak - top_y) * 0.70))
    head_w_y = top_y + int(np.argmax(widths[top_y:head_zone]))
    neck_y = head_w_y + int(np.argmin(widths[head_w_y:max(head_w_y + 2, shoulder_peak + 1)]))
    after = np.flatnonzero(widths[neck_y:] >= max(1, widths[neck_y]) * 1.8)
    shoulder_y = neck_y + (int(after[0]) if len(after) else 10)
    cols = np.flatnonzero(al[top_y:neck_y].any(0))
    return dict(top=top_y, bottom=bot_y, neck=neck_y, shoulder=shoulder_y,
                head_x0=int(cols.min()), head_x1=int(cols.max()))


def model_fit(alpha, lm):
    """The crop/scale/paste that places a raw model on the rig canvas. Shared with the
    makeup masks so they land on exactly the same pixels as the model itself."""
    gb = bbox(np.asarray(alpha).astype(int) > 8)
    scale = (to_canvas(560) - to_canvas(148)) / max(1, lm['bottom'] - lm['shoulder'])
    box = (gb[0], lm['top'], gb[2], lm['bottom'])
    paste = (CANVAS[0] // 2 - round((box[2] - box[0]) * scale) // 2,
             round(to_canvas(148) - (lm['shoulder'] - lm['top']) * scale))
    return box, scale, paste


def place_on_canvas(im, box, scale, paste):
    piece = im.crop(box)
    piece = piece.resize((max(1, round(piece.width * scale)), max(1, round(piece.height * scale))),
                         Image.LANCZOS)
    out = Image.new(im.mode, CANVAS, (0, 0, 0, 0) if im.mode == 'RGBA' else 0)
    out.paste(piece, paste)
    return out


def bake_acc(shape, src, out=None):
    """Bake a generated accessory: drop the background, keep its own shape, crop tight.

    Unlike garments these are not scaled to any rig box — model.js places each one at
    measured coordinates on the model, so the asset just needs to be a clean cut-out
    whose bounding box IS the object.
    """
    out = out or ROOT / f'assets/img/acc/{shape}.webp'
    out.parent.mkdir(parents=True, exist_ok=True)
    img = Image.open(src).convert('RGB')
    a = np.asarray(img).astype(int)
    bg = scanline_fill((a >= BG_THRESH).all(2))
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8), 'L')
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.6))
    alpha = clean_alpha(a.astype(float), alpha, label=f'{shape} ')
    rgba = img.convert('RGBA')
    rgba.putalpha(alpha)
    gb = bbox(np.asarray(rgba)[..., 3].astype(int) > 8)
    rgba.crop(gb).save(out, 'WEBP', quality=90, method=6)
    print(f'  {shape}: cropped to {gb[2]-gb[0]}x{gb[3]-gb[1]} | {out.stat().st_size // 1024}KB')


def split_pair(shape, gap_frac=0.45):
    """Cut a paired accessory into left and right halves.

    A single image holding both earrings forces one box to satisfy both their size and
    their separation, and the separation wins: sizing them correctly pulled them off the
    ears, and putting them on the ears made them huge. Split, and each side gets its own
    small box.
    """
    src = ROOT / f'assets/img/acc/{shape}.webp'
    im = Image.open(src).convert('RGBA')
    al = np.asarray(im)[..., 3].astype(int) > 8
    cols = al.sum(0)
    mid = len(cols) // 2
    for side, box in (('l', (0, 0, mid, im.height)), ('r', (mid, 0, im.width, im.height))):
        half = im.crop(box)
        hb = bbox(np.asarray(half)[..., 3].astype(int) > 8)
        out = ROOT / f'assets/img/acc/{shape}_{side}.webp'
        half.crop(hb).save(out, 'WEBP', quality=90, method=6)
        print(f'  {shape}_{side}: {hb[2]-hb[0]}x{hb[3]-hb[1]} | {out.stat().st_size // 1024}KB')


def bake_hair_set(styles, variant='a', ref='pony', src_tpl='hair_{v}_{s}_raw.png'):
    """Bake the hairstyle variants through ONE shared transform.

    Fitting each variant on its own landmarks gave scale factors from 0.806 to 0.920 and
    head positions 143px apart, because hair changes the silhouette that the landmark
    detector reads — big curls widen the head, a bun raises it. That would move the face
    per hairstyle and break the makeup masks, which are pinned to one geometry.

    All the variants are edits of one photo and come back in the same 720x1456 frame with
    the body within a pixel or two, so the fit is measured once on the reference style
    (pulled-back hair, cleanest landmarks) and applied verbatim to all of them.
    """
    src_of = lambda st: ROOT / 'dev/comfy/out' / src_tpl.format(v=variant, s=st)
    ref_img = Image.open(src_of(ref)).convert('RGB')
    ref_alpha, _ = model_alpha(ref_img)
    lm = model_landmarks(ref_alpha)
    scale = (to_canvas(560) - to_canvas(148)) / max(1, lm['bottom'] - lm['shoulder'])
    paste_y = round(to_canvas(148) - lm['shoulder'] * scale)
    print(f"  shared fit from '{ref}': shoulder y{lm['shoulder']} feet y{lm['bottom']} "
          f"scale x{scale:.3f} paste y{paste_y}")

    for style in styles:
        raw = src_of(style)
        img = Image.open(raw).convert('RGB')
        alpha, _ = model_alpha(img)
        rgba = img.convert('RGBA')
        rgba.putalpha(alpha)

        big = rgba.resize((round(rgba.width * scale), round(rgba.height * scale)), Image.LANCZOS)
        canvas = Image.new('RGBA', CANVAS, (0, 0, 0, 0))
        canvas.paste(big, (CANVAS[0] // 2 - big.width // 2, paste_y))

        out = ROOT / f'assets/img/model/{variant}-{style}.webp'
        out.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(out, 'WEBP', quality=90, method=6)

        # report where the FACE landed, which is what the makeup masks depend on
        arr = np.asarray(canvas).astype(float)
        rgb, al = arr[..., :3], arr[..., 3]
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        lumv = rgb.mean(2)
        skin = (al > 128) & (r > g + 6) & (g > b) & (lumv > 78) & (lumv < 246)
        hl = model_landmarks(Image.fromarray(al.astype(np.uint8), 'L'))
        hs = skin[hl['top']:hl['neck']]
        ys2, xs2 = np.where(hs)
        fb = (int(np.percentile(xs2, 2)), int(np.percentile(xs2, 98))) if len(xs2) else (0, 0)
        print(f'  {style:7} face x{fb[0]}-{fb[1]} | {out.stat().st_size // 1024}KB')


def bake_model(variant, src=None, out=None):
    """Bake a generated base model into the same 720x1456 rig canvas as the garments.

    The garments are already anchored to the rig's own landmarks, so the model has to
    land on those landmarks too. A standing full-body figure on white makes that easy:
    its silhouette bbox IS head-top to feet, so scaling that span onto the rig's
    head-top and feet rows lines up the whole body without any pose estimation.
    """
    src = Path(src) if src else ROOT / f'dev/comfy/out/model_{variant}_raw.png'
    out = Path(out) if out else ROOT / f'assets/img/model/{variant}.webp'
    out.parent.mkdir(parents=True, exist_ok=True)

    img = Image.open(src).convert('RGB')
    alpha, bg = model_alpha(img)
    lm = model_landmarks(alpha)
    box, scale, paste = model_fit(alpha, lm)

    rgba = img.convert('RGBA')
    rgba.putalpha(alpha)
    canvas = place_on_canvas(rgba, box, scale, paste)
    canvas.save(out, 'WEBP', quality=90, method=6)

    ok = bbox(np.asarray(canvas)[..., 3].astype(int) > 8)
    print(f"  model {variant}: bg {bg.mean() * 100:.0f}% | neck y{lm['neck']} "
          f"shoulder y{lm['shoulder']} | scaled x{scale:.3f} | canvas y{ok[1]}-{ok[3]} "
          f"| {out.stat().st_size // 1024}KB")


if __name__ == '__main__':
    if len(sys.argv) < 3:
        sys.exit('usage: python bake.py <shape> <generated.png> [--path]')
    shape, src = sys.argv[1], sys.argv[2]
    print(f'baking {shape} from {src}')
    (bake if '--path' in sys.argv else bake_natural)(shape, src)
