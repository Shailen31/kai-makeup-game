"""Emit the ComfyUI workflows for Kairo's Make up Extravaganza in both formats.

Hand-writing LiteGraph JSON is error prone (slot indices, link tables, widget
arity), so the graphs are declared here and both the .ui.json (drag onto the
canvas) and .api.json (POST /prompt) forms are generated from one source.

    python build.py

Core nodes only. Targets flux1-dev-fp8.safetensors, the all-in-one checkpoint
that bundles UNet + CLIP-L + T5 + VAE, so CheckpointLoaderSimple still works
and no extra loader nodes are needed.
"""
import json
from pathlib import Path

HERE = Path(__file__).parent

# widget order as the canvas stores it. '__ui__' entries exist only in the UI
# form (KSampler keeps control_after_generate beside the seed).
WIDGETS = {
    'CheckpointLoaderSimple': ['ckpt_name'],
    'CLIPTextEncode': ['text'],
    'EmptyLatentImage': ['width', 'height', 'batch_size'],
    'EmptySD3LatentImage': ['width', 'height', 'batch_size'],
    'FluxGuidance': ['guidance'],
    'KSampler': ['seed', '__ui__', 'steps', 'cfg', 'sampler_name', 'scheduler', 'denoise'],
    'VAEDecode': [],
    'VAEEncode': [],
    'SaveImage': ['filename_prefix'],
    'LoadImage': ['image', 'upload'],
    'ControlNetLoader': ['control_net_name'],
    'ControlNetApplyAdvanced': ['strength', 'start_percent', 'end_percent'],
}

# (name, type) for each output slot, in order
OUTPUTS = {
    'CheckpointLoaderSimple': [('MODEL', 'MODEL'), ('CLIP', 'CLIP'), ('VAE', 'VAE')],
    'CLIPTextEncode': [('CONDITIONING', 'CONDITIONING')],
    'EmptyLatentImage': [('LATENT', 'LATENT')],
    'EmptySD3LatentImage': [('LATENT', 'LATENT')],
    'FluxGuidance': [('CONDITIONING', 'CONDITIONING')],
    'KSampler': [('LATENT', 'LATENT')],
    'VAEDecode': [('IMAGE', 'IMAGE')],
    'VAEEncode': [('LATENT', 'LATENT')],
    'SaveImage': [],
    'LoadImage': [('IMAGE', 'IMAGE'), ('MASK', 'MASK')],
    'ControlNetLoader': [('CONTROL_NET', 'CONTROL_NET')],
    'ControlNetApplyAdvanced': [('positive', 'CONDITIONING'), ('negative', 'CONDITIONING')],
}

# (name, type) for each input slot, in order
INPUTS = {
    'CLIPTextEncode': [('clip', 'CLIP')],
    'FluxGuidance': [('conditioning', 'CONDITIONING')],
    'KSampler': [('model', 'MODEL'), ('positive', 'CONDITIONING'),
                 ('negative', 'CONDITIONING'), ('latent_image', 'LATENT')],
    'VAEDecode': [('samples', 'LATENT'), ('vae', 'VAE')],
    'VAEEncode': [('pixels', 'IMAGE'), ('vae', 'VAE')],
    'SaveImage': [('images', 'IMAGE')],
    'ControlNetApplyAdvanced': [('positive', 'CONDITIONING'), ('negative', 'CONDITIONING'),
                                ('control_net', 'CONTROL_NET'), ('image', 'IMAGE'),
                                ('vae', 'VAE')],
}

SIZES = {
    'CheckpointLoaderSimple': [360, 98], 'CLIPTextEncode': [420, 190],
    'EmptyLatentImage': [300, 106], 'EmptySD3LatentImage': [300, 106],
    'FluxGuidance': [260, 58], 'KSampler': [320, 262], 'VAEDecode': [210, 46],
    'VAEEncode': [220, 46], 'SaveImage': [400, 450], 'LoadImage': [340, 320],
    'ControlNetLoader': [400, 58], 'ControlNetApplyAdvanced': [320, 190],
}


class Graph:
    def __init__(self):
        self.nodes, self.links = [], []

    def add(self, nid, ntype, widgets=None, pos=(0, 0), title=None):
        self.nodes.append({
            'id': nid, 'type': ntype, 'pos': list(pos), 'size': SIZES[ntype],
            'flags': {}, 'order': len(self.nodes), 'mode': 0,
            'inputs': [{'name': n, 'type': t, 'link': None} for n, t in INPUTS.get(ntype, [])],
            'outputs': [{'name': n, 'type': t, 'links': [], 'slot_index': i}
                        for i, (n, t) in enumerate(OUTPUTS[ntype])],
            'properties': {'Node name for S&R': ntype},
            'widgets_values': list(widgets or []),
            **({'title': title} if title else {}),
        })
        return nid

    def node(self, nid):
        return next(n for n in self.nodes if n['id'] == nid)

    def link(self, src, src_slot, dst, dst_input):
        s, d = self.node(src), self.node(dst)
        di = next(i for i, x in enumerate(d['inputs']) if x['name'] == dst_input)
        lid = len(self.links) + 1
        typ = s['outputs'][src_slot]['type']
        assert d['inputs'][di]['type'] == typ, f'{typ} -> {d["inputs"][di]["type"]}'
        s['outputs'][src_slot]['links'].append(lid)
        d['inputs'][di]['link'] = lid
        self.links.append([lid, src, src_slot, dst, di, typ])

    def ui(self):
        for n in self.nodes:                      # drop empty link arrays like the canvas does
            for o in n['outputs']:
                if not o['links']:
                    o['links'] = None
        return {'last_node_id': max(n['id'] for n in self.nodes),
                'last_link_id': len(self.links), 'nodes': self.nodes,
                'links': self.links, 'groups': [], 'config': {}, 'extra': {}, 'version': 0.4}

    def api(self, comment):
        src = {}
        for lid, on, os_, tn, ts, _ in self.links:
            src[(tn, self.node(tn)['inputs'][ts]['name'])] = [str(on), os_]
        out = {'_comment': comment}
        for n in self.nodes:
            ins = {name: val for name, val in zip(WIDGETS[n['type']], n['widgets_values'])
                   if name != '__ui__'}
            for i in n['inputs']:
                if (n['id'], i['name']) in src:
                    ins[i['name']] = src[(n['id'], i['name'])]
            out[str(n['id'])] = {'class_type': n['type'], 'inputs': ins}
        return out


CKPT = 'flux1-dev-fp8.safetensors'
NEG_NOTE = 'negative — inert at cfg 1.0'
# flux-dev is guidance distilled: cfg must be 1.0 and the negative prompt does
# nothing. Strength lives in FluxGuidance instead.
KS = lambda seed, steps=20, denoise=1.0: [seed, 'fixed', steps, 1.0, 'euler', 'simple', denoise]


def txt2img(seed, w, h, prefix, positive, guidance, pos_title):
    g = Graph()
    g.add(1, 'CheckpointLoaderSimple', [CKPT], (40, 200))
    g.add(2, 'CLIPTextEncode', [positive], (440, 40), pos_title)
    g.add(3, 'CLIPTextEncode', [''], (440, 280), NEG_NOTE)
    g.add(8, 'FluxGuidance', [guidance], (440, 470), 'guidance (replaces CFG)')
    g.add(4, 'EmptySD3LatentImage', [w, h, 1], (440, 570), '16-channel latent — flux needs this')
    g.add(5, 'KSampler', KS(seed), (930, 200))
    g.add(6, 'VAEDecode', [], (1300, 200))
    g.add(7, 'SaveImage', [prefix], (1300, 300))
    g.link(1, 0, 5, 'model')
    g.link(1, 1, 2, 'clip')
    g.link(1, 1, 3, 'clip')
    g.link(2, 0, 8, 'conditioning')
    g.link(8, 0, 5, 'positive')
    g.link(3, 0, 5, 'negative')
    g.link(4, 0, 5, 'latent_image')
    g.link(1, 2, 6, 'vae')
    g.link(5, 0, 6, 'samples')
    g.link(6, 0, 7, 'images')
    return g


def garment_img2img():
    """Phase 3a — no extra downloads. The flat SVG render is encoded straight to
    latent and re-imagined at partial denoise, so the silhouette survives."""
    g = Graph()
    g.add(1, 'CheckpointLoaderSimple', [CKPT], (40, 200))
    g.add(4, 'LoadImage', ['kairo_ctl_gown_flat.png', 'image'], (40, 360),
          'flat SVG render, 704x1408 — from dev/comfy/ctl/')
    g.add(2, 'CLIPTextEncode', [GARMENT_PROMPT], (440, 40), 'positive — garment')
    g.add(3, 'CLIPTextEncode', [''], (440, 280), NEG_NOTE)
    g.add(8, 'FluxGuidance', [2.8], (440, 470), 'guidance (replaces CFG)')
    g.add(11, 'VAEEncode', [], (440, 570), 'img2img — silhouette comes from here')
    g.add(5, 'KSampler', KS(301, steps=24, denoise=0.72), (930, 200))
    g.add(6, 'VAEDecode', [], (1300, 200))
    g.add(7, 'SaveImage', ['kairo/garment_gown'], (1300, 300))
    g.link(1, 0, 5, 'model')
    g.link(1, 1, 2, 'clip')
    g.link(1, 1, 3, 'clip')
    g.link(2, 0, 8, 'conditioning')
    g.link(8, 0, 5, 'positive')
    g.link(3, 0, 5, 'negative')
    g.link(4, 0, 11, 'pixels')
    g.link(1, 2, 11, 'vae')
    g.link(11, 0, 5, 'latent_image')
    g.link(1, 2, 6, 'vae')
    g.link(5, 0, 6, 'samples')
    g.link(6, 0, 7, 'images')
    return g


def garment_controlnet():
    """Phase 3b — only if 3a drifts. Needs a FLUX ControlNet model file (not a
    node install). Flux union controlnets require the vae input wired."""
    g = Graph()
    g.add(1, 'CheckpointLoaderSimple', [CKPT], (40, 200))
    g.add(4, 'LoadImage', ['kairo_ctl_gown_mask.png', 'image'], (40, 360),
          'white-on-black silhouette — from dev/comfy/ctl/')
    g.add(2, 'CLIPTextEncode', [GARMENT_PROMPT], (440, 40), 'positive — garment')
    g.add(3, 'CLIPTextEncode', [''], (440, 280), NEG_NOTE)
    g.add(9, 'FluxGuidance', [2.8], (440, 470), 'guidance (replaces CFG)')
    g.add(10, 'ControlNetLoader', ['FLUX.1-dev-ControlNet-Union-Pro.safetensors'], (440, 570))
    # full strength across the whole schedule: at 0.85/0.85 the last 15% of sampling
    # ran unconstrained, which is exactly when large shapes settle and the hem flared
    g.add(6, 'ControlNetApplyAdvanced', [1.0, 0.0, 1.0], (930, 60))
    g.add(11, 'EmptySD3LatentImage', [704, 1408, 1], (930, 300),
          '16-channel latent — flux needs this')
    g.add(5, 'KSampler', KS(301, steps=24), (1300, 60))
    g.add(7, 'VAEDecode', [], (1680, 60))
    g.add(8, 'SaveImage', ['kairo/garment_gown'], (1680, 160))
    g.link(1, 0, 5, 'model')
    g.link(1, 1, 2, 'clip')
    g.link(1, 1, 3, 'clip')
    g.link(2, 0, 9, 'conditioning')
    g.link(9, 0, 6, 'positive')
    g.link(3, 0, 6, 'negative')
    g.link(10, 0, 6, 'control_net')
    g.link(4, 0, 6, 'image')
    g.link(1, 2, 6, 'vae')
    g.link(6, 0, 5, 'positive')
    g.link(6, 1, 5, 'negative')
    g.link(11, 0, 5, 'latent_image')
    g.link(1, 2, 7, 'vae')
    g.link(5, 0, 7, 'samples')
    g.link(7, 0, 8, 'images')
    return g


# flux reads flowing natural language, not comma-separated tag soup
SCENE_PROMPT = (
    "A photograph of an empty tropical beach at golden hour. Turquoise water meets pale sand, "
    "palm fronds frame the left and right edges, and warm low sunlight rakes across the scene. "
    "The centre of the frame is deliberately open and uncluttered. Tall vertical composition, "
    "shot on a 35mm lens, soft natural light, no people anywhere in the picture."
)
JUDGE_PROMPT = (
    "A studio headshot of the editor-in-chief of a fashion magazine. She has a sharp bob haircut "
    "and bold red lipstick, wears a black turtleneck, and looks straight at the camera with a "
    "confident, neutral expression. Head and shoulders centred against a plain dark grey seamless "
    "backdrop, lit with a soft key light and a subtle rim light. Editorial photography, 85mm lens."
)
FABRIC_PROMPT = (
    "A flat top-down macro photograph of crimson silk satin fabric filling the entire frame. "
    "The weave is even and continuous with a soft sheen, lit uniformly with no shadows, no folds "
    "and no visible edges or hems. A fabric swatch, photographed square on."
)
# flux ignores negatives, so nothing unwanted may be NAMED here — an earlier version
# said "on an invisible mannequin" and flux dutifully drew a visible one, plus a plinth,
# a stool and a wall. Describe only what should exist, and state the silhouette explicitly
# because a depth controlnet will not enforce it on its own.
GARMENT_PROMPT = (
    "A crimson silk evening gown, cut out and isolated on a pure flat white background. "
    "Narrow floor-length column silhouette, straight fitted skirt falling vertically with no "
    "flare and no train, sleeveless fitted bodice. The satin drapes cleanly with soft specular "
    "highlights. Front view, flat even studio lighting, e-commerce packshot of the garment alone, "
    "sharp fabric detail, empty white space surrounding the garment on all sides."
)

BUILDS = [
    ('01-backdrop', txt2img(101, 768, 1344, 'kairo/scene_beach', SCENE_PROMPT, 2.8, 'positive — scene'),
     'Phase 1 - runway backdrop, 768x1344. flux1-dev-fp8: cfg is 1.0 and the negative prompt is '
     'inert, so strength lives in FluxGuidance. Swap text, seed and filename_prefix per scene.'),
    ('02-portrait', txt2img(201, 1024, 1024, 'kairo/judge_vera', JUDGE_PROMPT, 3.5, 'positive — judge'),
     'Phase 1 - judge headshot, 1024x1024. Three runs: Vera, Kiko, Mo. Cropped to a circle in '
     'CSS, so keep the head centred.'),
    ('04-fabric', txt2img(401, 1024, 1024, 'kairo/fabric_silk', FABRIC_PROMPT, 2.0, 'positive — fabric'),
     'Phase 2 - fabric swatch, 1024x1024, becomes an SVG <pattern> fill. Seams are fixed offline '
     'with a mirror-blend in the build script, so no seamless-tile node is needed.'),
    ('03-garment-img2img', garment_img2img(),
     'Phase 3a - realistic garment locked to the SVG rig, no extra model downloads. The flat SVG '
     'render is VAE-encoded and re-imagined at denoise 0.72. Alpha is applied afterwards using '
     'the same SVG as a mask, so no background-removal node is needed.'),
    ('03b-garment-controlnet', garment_controlnet(),
     'Phase 3b - only if 3a drifts off the silhouette. Needs a FLUX ControlNet model file in '
     'models/controlnet (a file, not a node pack). Flux union controlnets require the vae input.'),
]

for name, graph, comment in BUILDS:
    (HERE / f'{name}.ui.json').write_text(json.dumps(graph.ui(), indent=2), encoding='utf-8')
    (HERE / f'{name}.api.json').write_text(json.dumps(graph.api(comment), indent=2), encoding='utf-8')
    print(f'{name:26} nodes={len(graph.nodes):2} links={len(graph.links):2}')
