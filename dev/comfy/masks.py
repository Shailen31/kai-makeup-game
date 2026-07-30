"""Extract makeup masks for a generated base model.

    python masks.py a

The makeup slots are the core of the game, and a photoreal face cannot take the
vector lips/eyeshadow/blush the paper doll used. So instead of generating a face
per makeup combination — 28 lips x 29 eyes x 13 blush is not a thing anyone can
pre-render — the face is asked ONCE to paint its own features in pure signal
colours. Those regions are then extracted BY COLOUR rather than by diffing
against the original, which sidesteps the identity drift a re-render introduces.

The resulting masks are tinted in the browser: colour comes from the catalogue
item, opacity from its `intensity`. The whole existing makeup catalogue and the
scoring system carry over untouched.

Output: assets/img/model/<variant>-mask-{lips,eyes,blush}.webp, in the same
720x1456 canvas as the model, aligned by the same transform.
"""
import sys
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np

import bake
from run import Comfy, load_env

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
OUT = HERE / 'out'

# The face occupies a small part of a full-body frame, so it is cropped and enlarged
# before editing — mask precision at the lip line depends on it. Capped because the
# proxy in front of ComfyUI drops the TLS connection on larger uploads: a 674KB PNG
# failed twice with an SSL EOF where ~17KB garment inputs always succeeded.
FACE_MAX_SIDE = 1024

PAINT_PROMPT = (
    "Paint flat blocks of pure saturated colour onto this face, like a makeup artist's "
    "mapping diagram. Fill her lips completely with pure magenta. Fill both upper eyelids, "
    "from the lash line up to the crease, completely with pure green. Fill the round apple "
    "of each cheek with a soft patch of pure blue. Use flat opaque colour with clean edges "
    "and cover each area completely. Change nothing else at all: the skin, hair, eyes, "
    "eyebrows, nose and background stay exactly as they are."
)
PAINT_NEG = ("blended, subtle, translucent, gradient, realistic makeup, lipstick texture, "
             "changed face, different person, text, watermark")

# (name, predicate on float RGB arrays) — pick the painted region by hue, not by diff
TARGETS = {
    'lips': lambda r, g, b: (r > 110) & (b > 90) & (g < r * 0.62) & (g < b * 0.72),
    'eyes': lambda r, g, b: (g > 105) & (g > r * 1.28) & (g > b * 1.28),
    'blush': lambda r, g, b: (b > 105) & (b > r * 1.28) & (b > g * 1.18),
}


def paint_face(c, variant):
    """Ask qwen-image-edit to paint the feature map, on an enlarged face crop."""
    raw = OUT / f'model_{variant}_raw.png'
    img = Image.open(raw).convert('RGB')
    alpha, _ = bake.model_alpha(img)
    lm = bake.model_landmarks(alpha)

    # a generous square around the head, so the edit has context to stay consistent
    pad = int((lm['neck'] - lm['top']) * 0.22)
    box = (max(0, lm['head_x0'] - pad), max(0, lm['top'] - pad),
           min(img.width, lm['head_x1'] + pad), min(img.height, lm['neck'] + pad))
    crop = img.crop(box)
    k = FACE_MAX_SIDE / max(crop.width, crop.height)
    big = crop.resize((max(16, round(crop.width * k) // 16 * 16),
                       max(16, round(crop.height * k) // 16 * 16)), Image.LANCZOS)
    face_in = OUT / f'face_{variant}_in.png'
    big.save(face_in, optimize=True)
    print(f'  face crop {box} -> {big.size}')

    graph = __import__('json').loads((HERE / '05-garment-qwen.api.json').read_text(encoding='utf-8'))
    graph.pop('_comment', None)
    graph['78']['inputs']['image'] = c.upload(face_in)
    graph['433:111']['inputs']['prompt'] = PAINT_PROMPT
    graph['433:110']['inputs']['prompt'] = PAINT_NEG
    graph['433:3']['inputs']['seed'] = 4242
    graph['469']['inputs']['filename_prefix'] = f'kairo/facemap_{variant}'

    imgs = c.wait(c.queue(graph))
    painted = OUT / f'face_{variant}_painted.png'
    painted.write_bytes(c.fetch(imgs[0]))
    print(f'  painted -> {painted.name} ({painted.stat().st_size // 1024}KB)')
    return painted, box, big.size


def extract(variant, painted, box, big_size):
    """Colour-keyed masks, mapped back to the raw frame then onto the rig canvas."""
    img = Image.open(OUT / f'model_{variant}_raw.png').convert('RGB')
    alpha, _ = bake.model_alpha(img)
    lm = bake.model_landmarks(alpha)
    fit = bake.model_fit(alpha, lm)

    p = Image.open(painted).convert('RGB')
    if p.size != big_size:
        p = p.resize(big_size, Image.LANCZOS)
    a = np.asarray(p).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]

    made = {}
    for name, pred in TARGETS.items():
        sel = pred(r, g, b)
        m = Image.fromarray(np.where(sel, 255, 0).astype(np.uint8), 'L')
        # drop speckle, close small gaps, then soften so tints don't look stencilled
        m = m.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.MaxFilter(3)) \
             .filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(2.0))

        full = Image.new('L', img.size, 0)
        full.paste(m.resize((box[2] - box[0], box[3] - box[1]), Image.LANCZOS), (box[0], box[1]))
        canvas = bake.place_on_canvas(full, *fit)

        out = ROOT / f'assets/img/model/{variant}-mask-{name}.webp'
        canvas.save(out, 'WEBP', quality=82, method=6)
        cov = np.asarray(canvas).astype(int) > 20
        ys, xs = np.where(cov)
        span = f'x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()}' if cov.any() else 'EMPTY'
        print(f'  {name:6} {int(sel.sum()):7d}px painted | canvas {span} | '
              f'{out.stat().st_size // 1024}KB')
        made[name] = cov.sum()
    return made


# Feature geometry for the cartoon model, in canvas pixels, measured off dev/comfy/grid.py.
#
# Detection was tried four ways and none survived the restyle: the stylised hair breaks the
# silhouette width profile that located the neck, so the face box collapsed onto the forehead
# and every mask landed on her brow. There is exactly ONE model and all seven hair variants
# share one transform, so measured constants are both simpler and more trustworthy than a
# detector that has been wrong four times. Re-measure with grid.py if the model changes.
CARTOON_FACE = {
    'eyes': [(316, 340), (400, 340)],   # iris centres; face centre line is x358
    'eye_w': 48, 'eye_h': 46,
    'lips': (358, 419), 'lip_w': 80, 'lip_h': 24,
    'blush': [(298, 376), (418, 376)], 'blush_w': 66, 'blush_h': 40,
}


def manual_masks(variant, face=None):
    """Build the three masks from measured canvas coordinates."""
    face = face or CARTOON_FACE
    src = ROOT / f'assets/img/model/{variant}.webp'
    im = Image.open(src).convert('RGBA')
    W, H = im.size
    yy, xx = np.mgrid[0:H, 0:W]
    ellipse = lambda cx, cy, rx, ry: np.clip(
        1.22 - np.sqrt(((xx - cx) / max(rx, 1)) ** 2 + ((yy - cy) / max(ry, 1)) ** 2), 0, 1)

    shapes = {}
    lid = np.zeros((H, W))
    for cx, cy in face['eyes']:
        lid = np.maximum(lid, ellipse(cx, cy - face['eye_h'] * 0.42,
                                      face['eye_w'] * 0.56, face['eye_h'] * 0.40))
    shapes['eyes'] = lid

    blush = np.zeros((H, W))
    for cx, cy in face['blush']:
        blush = np.maximum(blush, ellipse(cx, cy, face['blush_w'] * 0.5, face['blush_h'] * 0.5))
    shapes['blush'] = blush

    lx, ly = face['lips']
    shapes['lips'] = ellipse(lx, ly, face['lip_w'] * 0.5, face['lip_h'] * 0.62)

    for name, m in shapes.items():
        img_m = Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8), 'L')
        img_m = img_m.filter(ImageFilter.GaussianBlur(4 if name == 'blush' else 2.5))
        out = ROOT / f'assets/img/model/{variant}-mask-{name}.webp'
        img_m.save(out, 'WEBP', quality=82, method=6)
        cov = np.asarray(img_m).astype(int) > 20
        cys, cxs = np.where(cov)
        print(f'  {name:6} x{cxs.min()}-{cxs.max()} y{cys.min()}-{cys.max()} '
              f'| {out.stat().st_size // 1024}KB')

    # overlay for verification
    from PIL import ImageDraw
    flat = Image.new('RGBA', im.size, (255, 255, 255, 255))
    flat.alpha_composite(im)
    dbg = flat.convert('RGB').crop((230, 150, 500, 470))
    d = ImageDraw.Draw(dbg)
    ring = lambda cx, cy, rx, ry, col: d.ellipse(
        [cx - rx - 230, cy - ry - 150, cx + rx - 230, cy + ry - 150], outline=col, width=2)
    for cx, cy in face['eyes']:
        ring(cx, cy, face['eye_w'] / 2, face['eye_h'] / 2, (0, 200, 255))
        ring(cx, cy - face['eye_h'] * 0.42, face['eye_w'] * 0.56, face['eye_h'] * 0.40, (0, 255, 0))
    for cx, cy in face['blush']:
        ring(cx, cy, face['blush_w'] / 2, face['blush_h'] / 2, (255, 130, 0))
    ring(lx, ly, face['lip_w'] / 2, face['lip_h'] * 0.62, (255, 0, 255))
    dbg.resize((dbg.width * 2, dbg.height * 2), Image.LANCZOS).save(OUT / f'mask-debug-{variant}.png')
    print(f'  overlay -> out/mask-debug-{variant}.png')


def auto_masks(variant, src_variant=None):
    """Measure features on the BAKED canvas, so masks need no transform at all.

    Two bugs killed the first attempt. Searching for "darkest pixels" found her hair,
    because head_x0/head_x1 span the hair, not the face — so the eye centroids landed in
    the fringe. And running detection in raw-image space meant threading the crop/scale
    chain through every mask. Detecting skin first fixes the former; working on the
    already-baked canvas removes the latter.
    """
    src = ROOT / f'assets/img/model/{src_variant or variant}.webp'
    im = Image.open(src).convert('RGBA')
    a = np.asarray(im).astype(float)
    rgb, al = a[..., :3], a[..., 3]
    body = al > 128
    r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
    lum = rgb.mean(2)

    # skin, not hair: warm, mid-to-light, red > green > blue
    skin = body & (r > g + 6) & (g > b) & (lum > 78) & (lum < 246)

    # "Head = the top 26% of the body" put the face box on the chest: a standing figure is
    # roughly eight heads tall, so that fraction swallowed the neck and shoulders and every
    # feature landed one body part too low. Use the measured neck row instead.
    lm = bake.model_landmarks(Image.fromarray(al.astype(np.uint8), 'L'))
    head_rows = slice(lm['top'], lm['neck'])
    print(f"  head rows {lm['top']}-{lm['neck']} (neck at "
          f"{(lm['neck'] - lm['top']) / (lm['bottom'] - lm['top']) * 100:.0f}% of height)")
    hs = skin[head_rows]
    yy_s, xx_s = np.where(hs)
    if len(xx_s) < 200:
        raise SystemExit('no skin found in the head region')
    # trim outliers so a stray warm hair highlight cannot widen the face box
    fx0, fx1 = int(np.percentile(xx_s, 2)), int(np.percentile(xx_s, 98))
    fy0 = head_rows.start + int(np.percentile(yy_s, 1))
    fy1 = head_rows.start + int(np.percentile(yy_s, 99))
    fw, fh = fx1 - fx0, fy1 - fy0
    print(f'  face box x{fx0}-{fx1} y{fy0}-{fy1} ({fw}x{fh})')

    def region(y0, y1, x0, x1):
        m = np.zeros_like(body)
        m[fy0 + int(fh * y0):fy0 + int(fh * y1), fx0 + int(fw * x0):fx0 + int(fw * x1)] = True
        return m

    # --- eyes: canonical proportions of the measured skin box.
    #
    # Three attempts at detecting them all failed the same way. Hair frames the face, is
    # darker than any iris, and reaches the edges of the skin box, so both "darkest pixels
    # left/right of centre" and a column-darkness profile latched onto the fringe — once
    # returning eyes 78% of the face apart, once pinning both to the zone edges.
    #
    # The skin box itself is now reliable, and there is exactly ONE model to fit, so
    # canonical face proportions off that box beat any heuristic: eyes sit a little above
    # the mid-line, about a fifth of the face's width either side of centre. Verify with
    # out/mask-debug-<variant>.png and nudge these five numbers if a new model needs it.
    EYE_Y, EYE_DX, EYE_W, EYE_H = 0.41, 0.19, 0.26, 0.115
    LIP_Y, LIP_W, LIP_H = 0.665, 0.30, 0.105
    cxm = (fx0 + fx1) / 2
    eyes = [dict(cx=cxm + s * EYE_DX * fw, cy=fy0 + EYE_Y * fh,
                 w=EYE_W * fw, h=EYE_H * fh) for s in (-1, 1)]

    # --- lips: canonical too. Picking the reddest pixels of the lower face landed on the
    # chin, which is warm and shadowed and outvoted the mouth.
    lips = dict(cx=cxm, cy=fy0 + LIP_Y * fh, w=LIP_W * fw, h=LIP_H * fh)
    print(f"  eyes {[(round(e['cx']), round(e['cy'])) for e in eyes]} "
          f"lips ({round(lips['cx'])},{round(lips['cy'])}) {round(lips['w'])}x{round(lips['h'])}")

    H, W = body.shape
    yy, xx = np.mgrid[0:H, 0:W]
    ellipse = lambda cx, cy, rx, ry: np.clip(
        1.25 - np.sqrt(((xx - cx) / max(rx, 1)) ** 2 + ((yy - cy) / max(ry, 1)) ** 2), 0, 1)

    shapes = {}
    lid = np.zeros((H, W))
    for e in eyes:
        lid = np.maximum(lid, ellipse(e['cx'], e['cy'] - e['h'] * 0.55, e['w'] * 0.60, e['h'] * 0.80))
    shapes['eyes'] = lid

    blush = np.zeros((H, W))
    for e in eyes:
        outward = e['cx'] + (e['cx'] - lips['cx']) * 0.32
        cy = e['cy'] + (lips['cy'] - e['cy']) * 0.42
        blush = np.maximum(blush, ellipse(outward, cy, e['w'] * 0.52, e['w'] * 0.34))
    shapes['blush'] = blush

    shapes['lips'] = ellipse(lips['cx'], lips['cy'], lips['w'] * 0.52, lips['h'] * 0.60)

    # The skin test rejects shadowed eyelids and the lash line, so gating straight on it
    # emptied the eye mask. Dilate it into a "face area" first: still excludes hair and
    # clothing, but tolerates the darker creases within the face.
    grow = max(3, int(fw * 0.05)) | 1
    face_area = np.asarray(
        Image.fromarray(np.where(skin, 255, 0).astype(np.uint8), 'L').filter(ImageFilter.MaxFilter(grow))
    ) > 128

    for name, m in shapes.items():
        gated = m * face_area
        if gated.max() < 0.05:
            print(f'  {name}: face gate emptied the mask, using it ungated')
            gated = m
        img_m = Image.fromarray((np.clip(gated, 0, 1) * 255).astype(np.uint8), 'L')
        img_m = img_m.filter(ImageFilter.GaussianBlur(fw * 0.016))
        out = ROOT / f'assets/img/model/{variant}-mask-{name}.webp'
        img_m.save(out, 'WEBP', quality=82, method=6)
        cov = np.asarray(img_m).astype(int) > 20
        cys, cxs = np.where(cov)
        print(f'  {name:6} x{cxs.min()}-{cxs.max()} y{cys.min()}-{cys.max()} '
              f'| {out.stat().st_size // 1024}KB')

    # debug overlay: detected points and the face box, drawn on a face crop
    from PIL import ImageDraw
    dbg = im.convert('RGB').crop((fx0 - 40, fy0 - 40, fx1 + 40, fy1 + 40))
    d = ImageDraw.Draw(dbg)
    off = (fx0 - 40, fy0 - 40)
    box = lambda cx, cy, rx, ry, col: d.ellipse(
        [cx - rx - off[0], cy - ry - off[1], cx + rx - off[0], cy + ry - off[1]], outline=col, width=2)
    for e in eyes:
        box(e['cx'], e['cy'], e['w'] / 2, e['h'] / 2, (0, 200, 255))
        box(e['cx'], e['cy'] - e['h'] * 0.85, e['w'] * 0.62, e['h'] * 0.85, (0, 255, 0))
        outward = e['cx'] + (e['cx'] - lips['cx']) * 0.30
        box(outward, e['cy'] + (lips['cy'] - e['cy']) * 0.44, e['w'] * 0.72, e['w'] * 0.52, (255, 120, 0))
    box(lips['cx'], lips['cy'], lips['w'] * 0.52, lips['h'] * 0.60, (255, 0, 255))
    dbg.resize((dbg.width * 2, dbg.height * 2), Image.LANCZOS).save(OUT / f'mask-debug-{variant}.png')
    print(f'  debug overlay -> out/mask-debug-{variant}.png')


def auto_masks_old(variant):
    """Derive masks from the ORIGINAL face by colour, with no generation at all.

    Asking the model to paint a feature diagram produced flat green slabs covering the
    eyeballs and blush down the nasolabial folds — tinting those would paint over her
    eyes. A clean studio face is easy to measure directly instead: the irises and lashes
    are the dark pixels of the upper face, and the lips are its reddest region. Everything
    else is geometry from those two, drawn as soft ellipses so tints don't look stencilled.
    """
    img = Image.open(OUT / f'model_{variant}_raw.png').convert('RGB')
    alpha, _ = bake.model_alpha(img)
    lm = bake.model_landmarks(alpha)
    fit = bake.model_fit(alpha, lm)

    fx0, fx1, fy0, fy1 = lm['head_x0'], lm['head_x1'], lm['top'], lm['neck']
    face = np.asarray(img.crop((fx0, fy0, fx1, fy1))).astype(float)
    fh, fw = face.shape[:2]
    r, g, b = face[..., 0], face[..., 1], face[..., 2]
    lum = face.mean(2)
    redness = r - (g + b) / 2

    # skin sets the reference: the face is mostly skin, so its medians define "normal"
    skin_lum = float(np.median(lum))

    # --- eyes: darkest pixels in the upper-middle band, split left/right
    band = np.zeros((fh, fw), bool)
    band[int(fh * 0.28):int(fh * 0.58), int(fw * 0.12):int(fw * 0.88)] = True
    dark = band & (lum < skin_lum * 0.55)
    mid = fw // 2
    eyes = []
    for side, sel in (('L', dark & (np.arange(fw) < mid)), ('R', dark & (np.arange(fw) >= mid))):
        ys, xs = np.where(sel)
        if len(xs) < 30:
            raise SystemExit(f'could not find the {side} eye — tune the dark threshold')
        eyes.append(dict(cx=float(xs.mean()), cy=float(ys.mean()),
                         w=float(np.percentile(xs, 92) - np.percentile(xs, 8)),
                         h=float(np.percentile(ys, 92) - np.percentile(ys, 8))))

    # --- lips: reddest region below the eyes
    lip_band = np.zeros((fh, fw), bool)
    lip_band[int(fh * 0.62):int(fh * 0.95), int(fw * 0.25):int(fw * 0.75)] = True
    lip_sel = lip_band & (redness > np.percentile(redness[lip_band], 88))
    ys, xs = np.where(lip_sel)
    lips = dict(cx=float(xs.mean()), cy=float(ys.mean()),
                w=float(np.percentile(xs, 96) - np.percentile(xs, 4)),
                h=float(np.percentile(ys, 96) - np.percentile(ys, 4)))
    print(f'  eyes {[(round(e["cx"]), round(e["cy"])) for e in eyes]} '
          f'lips ({round(lips["cx"])},{round(lips["cy"])}) w{round(lips["w"])}')

    yy, xx = np.mgrid[0:fh, 0:fw]
    ellipse = lambda cx, cy, rx, ry: np.clip(
        1.35 - np.sqrt(((xx - cx) / max(rx, 1)) ** 2 + ((yy - cy) / max(ry, 1)) ** 2), 0, 1)

    shapes = {}

    # eyeshadow: on the lid ABOVE the lash line, never over the eyeball
    lid = np.zeros((fh, fw))
    for e in eyes:
        top = e['cy'] - e['h'] * 0.55
        lid = np.maximum(lid, ellipse(e['cx'], top - e['h'] * 0.25, e['w'] * 0.72, e['h'] * 0.95))
    lid[yy > np.array([e['cy'] for e in eyes]).mean() + 2] *= 0.25
    shapes['eyes'] = lid

    # blush: high on the cheekbone, outboard of the eye centre and above the lip line
    blush = np.zeros((fh, fw))
    for e in eyes:
        out = e['cx'] + (e['cx'] - lips['cx']) * 0.34
        cy = e['cy'] + (lips['cy'] - e['cy']) * 0.46
        blush = np.maximum(blush, ellipse(out, cy, e['w'] * 0.85, e['w'] * 0.62))
    shapes['blush'] = blush

    # lips: the measured region itself, softened
    shapes['lips'] = ellipse(lips['cx'], lips['cy'], lips['w'] * 0.54, lips['h'] * 0.62)

    for name, m in shapes.items():
        small = Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8), 'L')
        small = small.filter(ImageFilter.GaussianBlur(fw * 0.012))
        full = Image.new('L', img.size, 0)
        full.paste(small, (fx0, fy0))
        canvas = bake.place_on_canvas(full, *fit)
        out = ROOT / f'assets/img/model/{variant}-mask-{name}.webp'
        canvas.save(out, 'WEBP', quality=82, method=6)
        cov = np.asarray(canvas).astype(int) > 20
        ys, xs = np.where(cov)
        print(f'  {name:6} canvas x{xs.min()}-{xs.max()} y{ys.min()}-{ys.max()} '
              f'| {out.stat().st_size // 1024}KB')


if __name__ == '__main__':
    args = sys.argv[1:]
    variant = next((a for a in args if not a.startswith('-')), 'a')
    if '--paint' in args:
        url, key = load_env()
        c = Comfy(url, key)
        print(f'painting feature map for model {variant}')
        painted, box, size = paint_face(c, variant)
        extract(variant, painted, box, size)
    else:
        src = None
        if '--from' in args:
            src = args[args.index('--from') + 1]
        print(f'measuring features on {src or variant}, writing masks for {variant}')
        auto_masks(variant, src)
