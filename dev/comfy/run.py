"""Queue a garment through ComfyUI and bake the result into a rig-aligned asset.

    python run.py check                 # auth + node availability only
    python run.py gown                  # one shape
    python run.py gown cocktail suit    # several
    python run.py all                   # every shape in PROMPTS

Reads COMFY_URL and COMFY_API_KEY from ../../.env (gitignored). Values are never
printed or passed on a command line. Stdlib only — no new dependencies.
"""
import json, mimetypes, os, sys, time, urllib.error, urllib.parse, urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
WORKFLOW = HERE / '05-garment-qwen.api.json'
OUT = HERE / 'out'

# node ids in 05-garment-qwen.api.json
N_IMAGE, N_POS, N_NEG, N_SAVE, N_SAMPLER = '78', '433:111', '433:110', '469', '433:3'


def load_env():
    env = {}
    f = ROOT / '.env'
    if not f.exists():
        sys.exit('.env not found — copy .env.example and fill it in')
    for line in f.read_text(encoding='utf-8-sig').splitlines():
        line = line.strip().lstrip('export ').strip()
        if not line or line.startswith('#') or '=' not in line:
            continue
        k, v = line.split('=', 1)
        env[k.strip()] = v.strip().strip('"').strip("'")
    url = env.get('COMFY_URL', '').rstrip('/')
    key = env.get('COMFY_API_KEY', '')
    if not url:
        sys.exit('COMFY_URL missing from .env')
    return url, key


class Comfy:
    """Minimal ComfyUI client. The auth scheme isn't documented for this instance,
    so probe once and remember which header the server actually accepts."""

    def __init__(self, url, key):
        self.url, self.key = url, key
        self.scheme = None

    def _headers(self, scheme):
        if not self.key or scheme == 'none':
            return {}
        return {'Authorization': f'Bearer {self.key}'} if scheme == 'bearer' else {'X-API-KEY': self.key}

    def _open(self, req, scheme):
        for k, v in self._headers(scheme).items():
            req.add_header(k, v)
        return urllib.request.urlopen(req, timeout=180)

    def request(self, path, data=None, headers=None, raw=False, attempt=0):
        # Never probe the auth scheme with a body-carrying request: the wrong header gets
        # redirected to Okta, and a large multipart POST following that redirect dies with
        # "EOF occurred in violation of protocol" rather than a clean 401. Settle the
        # scheme on a cheap GET first.
        if self.scheme is None and data is not None:
            self.request('/system_stats')

        schemes = [self.scheme] if self.scheme else ['bearer', 'x-api-key', 'none']
        last = None
        for s in schemes:
            req = urllib.request.Request(f'{self.url}{path}', data=data)
            for k, v in (headers or {}).items():
                req.add_header(k, v)
            try:
                with self._open(req, s) as r:
                    body = r.read()
                    # An unauthenticated request is redirected to Okta SSO, which answers
                    # HTTP 200 with an HTML login page. So status alone proves nothing —
                    # the response has to actually be what we asked for.
                    ct = r.headers.get('content-type', '')
                    host_changed = urllib.parse.urlsplit(r.url).netloc != urllib.parse.urlsplit(self.url).netloc
                    if host_changed or (not raw and 'json' not in ct):
                        last = f'{path}: redirected to SSO / non-JSON ({ct.split(";")[0]})'
                        continue
                    self.scheme = s
                    return body if raw else json.loads(body or b'{}')
            except urllib.error.HTTPError as e:
                last = f'HTTP {e.code} on {path}'
                if e.code not in (401, 403):
                    raise SystemExit(f'{last}: {e.read()[:300].decode(errors="replace")}')
            except urllib.error.URLError as e:
                # the proxy occasionally drops TLS mid-upload; retry a couple of times
                # before giving up rather than losing a whole batch to one hiccup
                last = f'cannot reach {self.url}: {e.reason}'
                if attempt < 2:
                    time.sleep(2 + attempt * 3)
                    return self.request(path, data, headers, raw, attempt + 1)
                raise SystemExit(last)
        raise SystemExit(f'{last} — no accepted auth header (tried Bearer, X-API-KEY, none)')

    def upload(self, path: Path):
        b = '----kairo'
        ctype = mimetypes.guess_type(path.name)[0] or 'image/png'
        body = (
            f'--{b}\r\nContent-Disposition: form-data; name="image"; filename="{path.name}"\r\n'
            f'Content-Type: {ctype}\r\n\r\n'.encode() + path.read_bytes() +
            f'\r\n--{b}\r\nContent-Disposition: form-data; name="overwrite"\r\n\r\ntrue\r\n--{b}--\r\n'.encode()
        )
        r = self.request('/upload/image', body, {'Content-Type': f'multipart/form-data; boundary={b}'})
        return r.get('name', path.name)

    def queue(self, graph):
        r = self.request('/prompt', json.dumps({'prompt': graph}).encode(),
                         {'Content-Type': 'application/json'})
        if 'prompt_id' not in r:
            raise SystemExit(f'queue rejected: {json.dumps(r)[:600]}')
        return r['prompt_id']

    def wait(self, pid, timeout=900):
        t0 = time.time()
        while time.time() - t0 < timeout:
            h = self.request(f'/history/{pid}')
            if pid in h:
                entry = h[pid]
                status = entry.get('status', {})
                if status.get('status_str') == 'error' or not status.get('completed', True):
                    msgs = status.get('messages', [])
                    raise SystemExit(f'generation failed: {json.dumps(msgs)[:800]}')
                imgs = [i for o in entry.get('outputs', {}).values() for i in o.get('images', [])]
                if imgs:
                    return imgs
            time.sleep(2)
        raise SystemExit(f'timed out after {timeout}s waiting on {pid}')

    def fetch(self, img):
        q = urllib.parse.urlencode({'filename': img['filename'],
                                    'subfolder': img.get('subfolder', ''),
                                    'type': img.get('type', 'output')})
        return self.request(f'/view?{q}', raw=True)


SUFFIX = ("Keep the exact same outline, position, scale and proportions as the input shape. "
          "Do not move, resize, rotate or reshape it. Pure flat white background, nothing else "
          "in the frame. Even studio lighting, no cast shadow on the background, sharp fabric "
          "detail, e-commerce packshot of the garment by itself.")

NEGATIVE = ("photograph of a room, furniture, stand, plinth, stool, hanger, rail, wall, floor, "
            "window, flowers, props, human body, face, hands, arms, legs, feet, skin, text, "
            "watermark, blurry, low detail")

# Every prompt states the silhouette in words as well as pixels, because the first gown
# run came back as a fitted mermaid cut against a straight-taper rig path, leaving a wedge
# down each side. Hence the explicit "fills the full width of the shape" phrasing.
# One pass per dress: the cartoon look is described here rather than applied as a second
# restyle, which halves the generations and avoids a second chance to shift geometry.
# Every prompt states the hem height, because the generator ignores length otherwise —
# a "mini dress" first came back 1.5x the rig's height.
DRESS_STYLE = (
    "Render it as a cute stylised 3D cartoon garment in the look of a modern animated family "
    "film: smooth simplified fabric, soft cel shading, clean rounded folds, gentle highlights, "
    "no photographic weave. This is an empty dress photographed by itself with nobody wearing "
    "it — no person, no doll, no mannequin, no head, no arms, no legs — on a plain flat pure "
    "white background. Keep the same outline, position and size as the input shape, and keep "
    "the hem exactly where the input's hem is. Wholesome and kid-friendly, no text."
)
PROMPTS = {
    'tennis': "Turn the flat shape into a sporty pleated tennis dress: sleeveless with a small "
              "collar, a fitted bodice and a short knife-pleated skirt ending mid-thigh. ",
    'tshirt': "Turn the flat shape into a relaxed cotton jersey t-shirt dress: soft boxy shape, "
              "short sleeves, a plain round neckline and a straight hem at mid-thigh. ",
    'skater': "Turn the flat shape into a cute skater dress: thin shoulder straps, a fitted "
              "bodice and a circle skirt that flares out wide and stops above the knee. ",
    'sundress': "Turn the flat shape into a light cotton sundress: thin shoulder straps, a "
                "gathered waist and a soft floaty skirt ending at the knee. ",
    'kaftan': "Turn the flat shape into a flowing beach kaftan: loose and airy with wide "
              "elbow-length sleeves, a soft V neck, falling straight to mid-calf. ",
    'shirt': "Turn the flat shape into a crisp shirt dress: a pointed collar, a buttoned "
             "placket down the front, a tied fabric belt at the waist, hem at the knee. ",
    'mini': "Turn the flat shape into a sleek fitted mini dress: sleeveless, a straight "
            "neckline, body-skimming through the hips, hem well above the knee. ",
    'boho': "Turn the flat shape into a bohemian tiered maxi dress: thin straps and three "
            "gathered tiers of soft crinkled cotton widening to a full hem at the ankle. ",
    'slip': "Turn the flat shape into a satin slip dress: narrow straps, a straight neckline, "
            "cut on the bias so it falls smoothly and closely to mid-calf. ",
    'sheath': "Turn the flat shape into a tailored sheath dress: sleeveless, a high straight "
              "neckline, sharply fitted through the waist and hips, hem at the knee. ",
    'sequin': "Turn the flat shape into a glittering sequinned party dress: covered in tiny "
              "sparkling sequins that catch the light, sleeveless, hem at the knee. ",
    'cocktail': "Turn the flat shape into a structured satin cocktail dress: a fitted "
                "sleeveless bodice, a defined waist seam and a full flared skirt to the knee. ",
    'gown': "Turn the flat shape into a floor-length silk evening gown: a fitted sleeveless "
            "bodice and a smooth A-line skirt widening evenly to a wide hem at the floor. ",
    'ballgown': "Turn the flat shape into a princess ball gown: a fitted strapless bodice and "
                "an enormous full skirt of layered tulle sweeping to the floor. ",
    'bridal': "Turn the flat shape into an ivory bridal gown: a fitted strapless lace bodice "
              "and a full layered tulle skirt falling to the floor. ",
}
PROMPTS = {k: v + DRESS_STYLE for k, v in PROMPTS.items()}

SEEDS = {s: 1000 + i for i, s in enumerate(PROMPTS)}


def check(c):
    stats = c.request('/system_stats')
    dev = (stats.get('devices') or [{}])[0]
    print(f'connected — auth via {c.scheme}')
    print(f'  comfy {stats.get("system", {}).get("comfyui_version", "?")} | '
          f'{dev.get("name", "?")} | vram {int(dev.get("vram_total", 0) / 2**30)}GB')
    info = c.request('/object_info')
    need = ['LoadImage', 'UNETLoader', 'CLIPLoader', 'VAELoader', 'TextEncodeQwenImageEditPlus',
            'FluxKontextImageScale', 'ModelSamplingAuraFlow', 'CFGNorm', 'LoraLoaderModelOnly',
            'ComfySwitchNode', 'PrimitiveInt', 'PrimitiveFloat', 'PrimitiveBoolean',
            'KSampler', 'VAEEncode', 'VAEDecode', 'SaveImageAdvanced']
    missing = [n for n in need if n not in info]
    print('  nodes:', 'all present' if not missing else f'MISSING {missing}')
    return not missing


def run(c, shape):
    src = HERE / 'qwen-in' / f'q_{shape}.png'
    if not src.exists():
        sys.exit(f'missing input {src} — regenerate with dev/comfy/ctl.html')
    if shape not in PROMPTS:
        sys.exit(f'no prompt for {shape}')

    graph = json.loads(WORKFLOW.read_text(encoding='utf-8'))
    graph.pop('_comment', None)
    name = c.upload(src)
    graph[N_IMAGE]['inputs']['image'] = name
    graph[N_POS]['inputs']['prompt'] = PROMPTS[shape]
    graph[N_NEG]['inputs']['prompt'] = NEGATIVE
    graph[N_SAVE]['inputs']['filename_prefix'] = f'kairo/garment_{shape}'
    graph[N_SAMPLER]['inputs']['seed'] = SEEDS[shape]

    print(f'{shape}: uploaded {name}, queueing')
    pid = c.queue(graph)
    imgs = c.wait(pid)
    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / f'{shape}_raw.png'
    dst.write_bytes(c.fetch(imgs[0]))
    print(f'{shape}: got {imgs[0]["filename"]} -> {dst.name} ({dst.stat().st_size // 1024}KB)')

    import bake
    bake.bake_natural(shape, dst)


MODEL_WORKFLOW = HERE / '01-backdrop.api.json'   # plain flux txt2img graph
# node ids in that graph
M_POS, M_NEG, M_LAT, M_SAMP, M_SAVE, M_GUID = '2', '3', '4', '5', '7', '8'

# The doll is the weak link now: photoreal fabric sitting on a flat vector body with slab
# legs and a cartoon face. These generate a photographic base model in the rig's pose so
# the existing garment layers drop straight onto it. Rendered larger than the garment
# canvas because at 720px wide the face only gets ~180px of height.
MODEL_BASE = (
    "Full body studio photograph of a cute young woman standing straight and facing the "
    "camera directly, feet together, arms relaxed and held slightly away from her sides. "
    "She wears a plain seamless nude coloured strapless bandeau top with absolutely no shoulder straps, and a matching modest "
    "mid-thigh short, the kind a dance student wears under costumes. Nothing crosses her "
    "shoulders or collarbones, which are bare. Friendly open expression "
    "with a gentle closed-mouth smile, clear skin, barely-there natural makeup. Bare feet. "
    "Isolated on a pure flat white background with no shadow on the background, even soft "
    "studio lighting. Her entire body is visible from the top of her head down to her feet, "
    "nothing cropped. Sharp focus on the face, fashion lookbook reference photograph. "
)
MODEL_VARIANTS = {
    'a': MODEL_BASE + "Long straight dark brown hair falling behind her shoulders.",
    'b': MODEL_BASE + "Long wavy auburn hair falling behind her shoulders, light freckles.",
    'c': MODEL_BASE + "Sleek black shoulder-length bob, softly rounded youthful face.",
}
MODEL_NEG = ("cropped head, cropped feet, out of frame, sitting, turned away, back view, "
             "three quarter view, multiple people, extra limbs, deformed hands, text, "
             "watermark, room, furniture, floor, wall, harsh shadow, lingerie, revealing")


# The model's hair is baked into the photo, so the hair slot needs one model image per
# style. Editing only the hair keeps the face — and therefore the makeup masks — shared
# across all of them. Style names match the catalogue shapes in catalog.js.
HAIR_SUFFIX = (" Change only her hair. Her face, expression, eyes, skin tone, body, pose, "
               "clothing and the plain flat white background all stay exactly the same, and she "
               "still faces the camera with her whole body in frame from head to feet.")
HAIR_PROMPTS = {
    'long': "Give her long straight dark brown hair falling behind her shoulders, parted in the "
            "middle." + HAIR_SUFFIX,
    'pony': "Change her hair into a high ponytail: pulled back tightly and smoothly from her "
            "face, gathered at the crown, with the tail hanging behind her. No loose hair over "
            "her shoulders or chest." + HAIR_SUFFIX,
    'bob': "Change her hair into a sleek chin-length bob with a blunt straight edge, tucked "
           "behind her ears. Nothing falls below her jaw." + HAIR_SUFFIX,
    'curls': "Change her hair into voluminous springy curls, shoulder length and full at the "
             "sides." + HAIR_SUFFIX,
    'bun': "Change her hair into a neat high bun on top of her head, scraped back smoothly with "
           "no loose strands and nothing hanging past her neck." + HAIR_SUFFIX,
    # Braids down the front get hidden by the garment layer, which draws over the model.
    # Everything must stay behind the shoulder line for the same reason.
    'braids': "Change her hair into two long dark braids with a centre parting, both hanging "
              "down her back behind her shoulders. Nothing crosses her chest." + HAIR_SUFFIX,
    'pixie': "Change her hair into a very short dark pixie crop, cropped close at the sides and "
             "nape with a short textured fringe. Nothing reaches her shoulders." + HAIR_SUFFIX,
}


def run_hair(c, variant, style, src=None):
    src = Path(src) if src else OUT / f'model_{variant}_raw.png'
    graph = json.loads(WORKFLOW.read_text(encoding='utf-8'))
    graph.pop('_comment', None)
    graph[N_IMAGE]['inputs']['image'] = c.upload(src)
    graph[N_POS]['inputs']['prompt'] = HAIR_PROMPTS[style]
    graph[N_NEG]['inputs']['prompt'] = (
        "different face, different person, changed expression, changed body, cropped head, "
        "cropped feet, hat, headband, room, furniture, text, watermark")
    graph[N_SAMPLER]['inputs']['seed'] = 8100 + list(HAIR_PROMPTS).index(style)
    graph[N_SAVE]['inputs']['filename_prefix'] = f'kairo/hair_{style}'

    print(f'hair {style}: queueing')
    imgs = c.wait(c.queue(graph))
    dst = OUT / f'hair_{variant}_{style}_raw.png'
    dst.write_bytes(c.fetch(imgs[0]))
    print(f'hair {style}: -> {dst.name} ({dst.stat().st_size // 1024}KB)')
    return dst


# ---------------------------------------------------------------- cartoon style pass
# Photoreal assets looked good in isolation but read as uncanny on a game screen, and every
# alignment imperfection showed. Restyling everything as a soft 3D cartoon is both more
# kid-friendly and far more forgiving. Run as an edit over the existing raws so the pose,
# framing and colours survive — a fresh generation would not land in the same place.
# The first attempt said "cute stylised 3D cartoon character" and qwen read that as chibi:
# the head went from an eighth of body height to a third, which put the garments over her
# face and the makeup masks above her head. Proportions have to be pinned explicitly, and
# chibi has to be named in the negative — restyling is wanted, reshaping is not.
CARTOON_KEEP = (
    " This is a fashion figure: keep realistic adult human body proportions exactly as they "
    "are, with the head about one eighth of the total height. Do not enlarge the head, do not "
    "shorten the limbs, do not make her chibi, doll-like or child-shaped. Keep the exact same "
    "pose, framing, position in the frame, outline and colours, and keep the plain flat pure "
    "white background. Wholesome and kid-friendly. No text, no watermark, nothing added."
)
# Asking it to "redraw as a cute cartoon character" restyled AND reshaped, twice. Framing the
# job as applying a shader to fixed geometry is what finally held the proportions: the model
# has something concrete to preserve instead of a character brief to reinterpret.
CARTOON_MODEL = (
    "Apply a smooth stylised 3D animation shader to this photograph without changing its "
    "geometry at all. The silhouette, height, limb lengths, head size and pose must match the "
    "input pixel for pixel — only the rendering changes: matte simplified skin with soft cel "
    "shading, softly stylised hair in smooth shaped clumps, gently enlarged friendly eyes, "
    "plain flat white background. Adult fashion model proportions, small head relative to the "
    "body, long legs." + CARTOON_KEEP
)
CARTOON_GARMENT = (
    "Apply a smooth stylised 3D animation shader to this garment without changing its geometry "
    "at all. The outline, size and position must match the input pixel for pixel — only the "
    "rendering changes: smooth simplified fabric with soft cel shading, clean rounded folds "
    "instead of fine wrinkles, gentle highlights, no photographic weave or texture detail. "
    # The first cartoon pass invented a chibi girl wearing four of the garments. The negative
    # prompt cannot stop it — the Lightning LoRA pins cfg to 1.0, where negatives are inert —
    # so the positive has to state that the garment is empty.
    "This is an empty piece of clothing photographed by itself with nobody wearing it: there is "
    "no person, no doll, no mannequin, no head, no arms and no legs anywhere in the picture, "
    "just the garment floating on a plain flat pure white background." + CARTOON_KEEP
)

CARTOON_NEG = ("chibi, super deformed, big head, bobblehead, funko, child body, stubby limbs, "
               "shortened legs, photograph, photorealistic, skin pores, blemishes, harsh "
               "shadow, gritty, sexy, revealing, different pose, cropped, text, watermark")


def stylise(c, src, dst, prompt, seed):
    """One qwen-image-edit pass that changes only the rendering style."""
    graph = json.loads(WORKFLOW.read_text(encoding='utf-8'))
    graph.pop('_comment', None)
    graph[N_IMAGE]['inputs']['image'] = c.upload(Path(src))
    graph[N_POS]['inputs']['prompt'] = prompt
    graph[N_NEG]['inputs']['prompt'] = CARTOON_NEG
    graph[N_SAMPLER]['inputs']['seed'] = seed
    graph[N_SAVE]['inputs']['filename_prefix'] = f'kairo/cartoon_{Path(dst).stem}'
    imgs = c.wait(c.queue(graph))
    Path(dst).write_bytes(c.fetch(imgs[0]))
    print(f'  {Path(dst).name} ({Path(dst).stat().st_size // 1024}KB)')


# ---------------------------------------------- accessories
# Small objects, generated tightly cropped in a square frame, then placed on the model at
# measured coordinates rather than scaled into the old vector rig's boxes.
ACC_STYLE = (
    " Render it as a cute stylised 3D cartoon accessory in the look of a modern animated "
    "family film: smooth simplified forms, soft cel shading, gentle highlights, no "
    "photographic texture. The object sits by itself, centred, with nobody wearing or "
    "holding it — no person, no doll, no head, no hands, no body parts anywhere — on a plain "
    "flat pure white background. Keep the same outline, position and size as the input "
    "shape. Wholesome and kid-friendly, no text."
)
ACC_PROMPTS = {
    'tiara': "Turn the flat shape into a delicate gold tiara: a slim curved band rising to a "
             "centre point, set with small sparkling gems. ",
    'hat': "Turn the flat shape into a wide-brimmed straw sun hat seen from the front: a "
           "rounded crown above a broad flat brim, with a ribbon band. ",
    'shades': "Turn the flat shape into a pair of chunky sunglasses seen from the front: two "
              "dark tinted lenses joined by a bridge, with thick frames. ",
    'earrings': "Turn the flat shapes into a matching pair of gold drop earrings: a small stud "
                "with a teardrop hanging beneath it, one on the left and one on the right, with "
                "empty space between them. ",
    'choker': "Turn the flat shape into a slim black velvet choker necklace: a short flat band "
              "with a small round charm at its centre. ",
    'necklace': "Turn the flat shape into a fine gold pendant necklace: a thin chain curving "
                "down to a single round jewelled pendant. ",
    'scarf': "Turn the flat shape into a soft silk scarf: loosely folded around an invisible "
             "neck with one end trailing down, gentle rounded folds. ",
    'gloves': "Turn the flat shapes into a matching pair of long satin opera gloves standing "
              "upright side by side, one for each arm, with empty space between them. ",
    'bag': "Turn the flat shape into a small structured handbag: a rounded body with a short "
           "top handle and a clasp. ",
}
ACC_PROMPTS = {k: v + ACC_STYLE for k, v in ACC_PROMPTS.items()}


SHOE_PROMPTS = {
    'heels': "Turn the flat shapes into a matching pair of elegant high-heeled court shoes "
             "standing side by side, pointed toes facing the viewer, slim stiletto heels. ",
    'sandals': "Turn the flat shapes into a matching pair of flat strappy summer sandals side "
               "by side, thin straps across the foot, flat soles. ",
    'flats': "Turn the flat shapes into a matching pair of soft ballet flats side by side, "
             "rounded toes, a low flat sole and a small bow. ",
    'boots': "Turn the flat shapes into a matching pair of ankle boots side by side, with a "
             "short shaft, a rounded toe and a low block heel. ",
    'platform': "Turn the flat shapes into a matching pair of retro platform shoes side by "
                "side, with a thick chunky sole and a high block heel. ",
    'sneakers': "Turn the flat shapes into a matching pair of chunky low-top trainers side by "
                "side, with laces, a rubber toe cap and a white sole. ",
}
SHOE_PROMPTS = {k: v + ACC_STYLE for k, v in SHOE_PROMPTS.items()}


def run_acc(c, shape, slot='acc'):
    tag = 'a' if slot == 'acc' else 's'
    prompts = ACC_PROMPTS if slot == 'acc' else SHOE_PROMPTS
    src = HERE / 'qwen-in' / f'{tag}_{shape}.png'
    if not src.exists():
        sys.exit(f'missing {src} — render it with dev/comfy/ctl.html?slot={slot}')
    graph = json.loads(WORKFLOW.read_text(encoding='utf-8'))
    graph.pop('_comment', None)
    graph[N_IMAGE]['inputs']['image'] = c.upload(src)
    graph[N_POS]['inputs']['prompt'] = prompts[shape]
    graph[N_NEG]['inputs']['prompt'] = NEGATIVE
    graph[N_SAMPLER]['inputs']['seed'] = 8600 + list(prompts).index(shape) + (0 if slot == 'acc' else 40)
    graph[N_SAVE]['inputs']['filename_prefix'] = f'kairo/{slot}_{shape}'
    print(f'{slot} {shape}: queueing')
    imgs = c.wait(c.queue(graph))
    dst = OUT / f'{slot}_{shape}_raw.png'
    dst.write_bytes(c.fetch(imgs[0]))
    print(f'{slot} {shape}: -> {dst.name} ({dst.stat().st_size // 1024}KB)')
    import bake
    bake.bake_acc(shape, dst, out=ROOT / f'assets/img/{slot}/{shape}.webp')


def run_model(c, variant):
    graph = json.loads(MODEL_WORKFLOW.read_text(encoding='utf-8'))
    graph.pop('_comment', None)
    graph[M_POS]['inputs']['prompt' if 'prompt' in graph[M_POS]['inputs'] else 'text'] = MODEL_VARIANTS[variant]
    graph[M_NEG]['inputs']['prompt' if 'prompt' in graph[M_NEG]['inputs'] else 'text'] = MODEL_NEG
    graph[M_LAT]['inputs'].update(width=832, height=1664)
    graph[M_SAMP]['inputs']['seed'] = 7000 + ord(variant)
    graph[M_SAMP]['inputs']['steps'] = 28
    graph[M_GUID]['inputs']['guidance'] = 3.2
    graph[M_SAVE]['inputs']['filename_prefix'] = f'kairo/model_{variant}'

    print(f'model {variant}: queueing 832x1664')
    imgs = c.wait(c.queue(graph))
    OUT.mkdir(parents=True, exist_ok=True)
    dst = OUT / f'model_{variant}_raw.png'
    dst.write_bytes(c.fetch(imgs[0]))
    print(f'model {variant}: -> {dst.name} ({dst.stat().st_size // 1024}KB)')
    return dst


if __name__ == '__main__':
    url, key = load_env()
    print(f'comfy at {urllib.parse.urlsplit(url).netloc}  (key {"set" if key else "absent"})')
    c = Comfy(url, key)
    args = sys.argv[1:] or ['check']
    if args == ['check']:
        check(c)
    elif args[0] == 'model':
        check(c)
        for v in (args[1:] or list(MODEL_VARIANTS)):
            run_model(c, v)
    elif args[0] == 'cartoon':
        check(c)
        import bake
        what = args[1] if len(args) > 1 else 'all'
        if what in ('all', 'hair', 'base'):
            # Restyling each hair variant separately moved each one's geometry by a different
            # amount, so the shared fit no longer held and masks drifted on two of the seven.
            # Cartoon the base ONCE, then cut the hairstyles from that single cartoon body.
            print('cartoon base:')
            stylise(c, OUT / 'model_a_raw.png', OUT / 'model_ac_raw.png', CARTOON_MODEL, 9099)
        if what in ('all', 'hair'):
            styles = list(HAIR_PROMPTS)
            for s in styles:
                print(f'cartoon hair {s}:')
                run_hair(c, 'ac', s, src=OUT / 'model_ac_raw.png')
            bake.bake_hair_set(styles, variant='a', src_tpl='hair_ac_{s}_raw.png')
        if what in ('all', 'garments'):
            for i, shape in enumerate(PROMPTS):
                print(f'cartoon garment {shape}:')
                stylise(c, OUT / f'{shape}_raw.png', OUT / f'cartoon_{shape}.png',
                        CARTOON_GARMENT, 9300 + i)
                bake.bake_natural(shape, OUT / f'cartoon_{shape}.png')
    elif args[0] == 'shoes':
        check(c)
        for shape in (args[1:] or list(SHOE_PROMPTS)):
            run_acc(c, shape, 'shoes')
    elif args[0] == 'acc':
        check(c)
        for shape in (args[1:] or list(ACC_PROMPTS)):
            run_acc(c, shape)
    elif args[0] == 'hair':
        check(c)
        import bake
        for style in (args[1:] or list(HAIR_PROMPTS)):
            raw = run_hair(c, 'a', style)
            bake.bake_model(f'a-{style}', src=raw)
    else:
        shapes = list(PROMPTS) if args == ['all'] else args
        check(c)
        for s in shapes:
            run(c, s)
