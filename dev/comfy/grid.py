"""Overlay a coordinate grid on a baked model, for measuring face features by eye.

    python grid.py a-pony 250 150 480 420      # x0 y0 x1 y1 in canvas pixels
    python grid.py a-pony                      # whole head, best guess

Feature detection on the cartoon face proved unreliable — the stylised hair breaks the
silhouette landmarks that located the neck, which collapsed the face box onto the forehead.
There is exactly one model, so the makeup geometry in masks.py is measured off this grid
and hard-coded. Re-run this if the model is ever regenerated.
"""
import sys
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[2]


def grid(variant, box=None, step=20, zoom=3):
    im = Image.open(ROOT / f'assets/img/model/{variant}.webp').convert('RGBA')
    flat = Image.new('RGBA', im.size, (255, 255, 255, 255))
    flat.alpha_composite(im)
    im = flat.convert('RGB')

    if box is None:
        box = (int(im.width * 0.34), int(im.height * 0.09),
               int(im.width * 0.67), int(im.height * 0.31))
    crop = im.crop(box).resize(((box[2] - box[0]) * zoom, (box[3] - box[1]) * zoom), Image.LANCZOS)
    d = ImageDraw.Draw(crop)
    for x in range(box[0] - box[0] % step, box[2] + 1, step):
        px = (x - box[0]) * zoom
        d.line([(px, 0), (px, crop.height)], fill=(255, 0, 0))
        d.text((px + 2, 2), str(x), fill=(255, 0, 0))
    for y in range(box[1] - box[1] % step, box[3] + 1, step):
        py = (y - box[1]) * zoom
        d.line([(0, py), (crop.width, py)], fill=(0, 110, 255))
        d.text((2, py + 2), str(y), fill=(0, 110, 255))

    out = Path(__file__).parent / 'out' / f'grid-{variant}.png'
    crop.save(out)
    print(f'{out} ({crop.size[0]}x{crop.size[1]}, showing {box}, step {step})')


if __name__ == '__main__':
    v = sys.argv[1] if len(sys.argv) > 1 else 'a-pony'
    b = tuple(int(x) for x in sys.argv[2:6]) if len(sys.argv) >= 6 else None
    grid(v, b)
