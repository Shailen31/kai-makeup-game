"""Build a hair mask per model variant, so hair colour can be tinted in the browser.

The catalogue has 7 hair colours per style. Generating 7 model images per style would be
49 renders; instead the hair region is isolated once per style and recoloured live.

Hair is the dark region of the model. Eyes, brows and lashes are dark too, so a central
face band is excluded — but only the middle of it, or the hair at the temples goes with it.
"""
from pathlib import Path
from PIL import Image, ImageFilter
import numpy as np

ROOT = Path(__file__).resolve().parents[2]
STYLES = ['long', 'pony', 'bob', 'curls', 'bun', 'braids', 'pixie']
# canvas box holding eyes and brows; excluded so they are not tinted with the hair
FEATURES = (285, 275, 435, 385)
DARK_LUM = 135


def build(variant='a'):
    swatches = []
    for st in STYLES:
        src = ROOT / f'assets/img/model/{variant}-{st}.webp'
        im = Image.open(src).convert('RGBA')
        a = np.asarray(im).astype(float)
        rgb, al = a[..., :3], a[..., 3]
        lum = rgb.mean(2)
        hair = (al > 128) & (lum < DARK_LUM)
        hair[FEATURES[1]:FEATURES[3], FEATURES[0]:FEATURES[2]] = False

        med = np.median(rgb[hair], axis=0) if hair.any() else np.zeros(3)
        swatches.append((st, med, int(hair.sum())))

        m = Image.fromarray(np.where(hair, 255, 0).astype(np.uint8), 'L')
        m = m.filter(ImageFilter.MedianFilter(5)).filter(ImageFilter.GaussianBlur(1.2))
        out = ROOT / f'assets/img/model/{variant}-{st}-hair.webp'
        m.save(out, 'WEBP', quality=80, method=6)
        print(f'  {st:7} {hair.sum():7d}px  median rgb({int(med[0])},{int(med[1])},{int(med[2])})'
              f'  {out.stat().st_size // 1024}KB')
    avg = np.mean([s[1] for s in swatches], axis=0)
    print(f'  base hair colour across styles: #{int(avg[0]):02x}{int(avg[1]):02x}{int(avg[2]):02x}')


if __name__ == '__main__':
    build()
