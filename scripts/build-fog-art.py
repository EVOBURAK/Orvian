"""Keşif anının sis dokusu: python scripts/build-fog-art.py

Yeni bir yer keşfedilince fotoğrafın üstünü kaplayan sis, birbirine binen yumuşak öbeklerden oluşur
(src/components/discovery/FogVeil.tsx). Buradan iki öbek çıkar: beyaz, kenarları eriyen, içi bulut dokulu.
"""
import os
import numpy as np
from PIL import Image

OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'assets', 'experience')
SIZE = 224

def noise(rng, size):
    """Katmanlı yumuşak gürültü (0-1)."""
    total, weight = np.zeros((size, size)), 0
    for cells, strength in ((3, 1.0), (6, 0.55), (12, 0.3), (24, 0.14)):
        grid = Image.fromarray((rng.random((cells + 1, cells + 1)) * 255).astype('uint8'))
        total += np.asarray(grid.resize((size, size), Image.BICUBIC), dtype=float) / 255 * strength
        weight += strength
    total /= weight
    return (total - total.min()) / (total.max() - total.min())

y, x = np.mgrid[0:SIZE, 0:SIZE] / (SIZE - 1) * 2 - 1
for index, seed in enumerate((7, 23), 1):
    rng = np.random.default_rng(seed)
    cloud = noise(rng, SIZE)
    # Kenar düz bir daire değil: gürültü yarıçapı kemirir.
    edge = np.clip((1 - np.hypot(x, y) - (noise(rng, SIZE) - 0.35) * 0.3) / 0.55, 0, 1)
    edge = np.where(np.hypot(x, y) > 0.985, 0, edge * edge * (3 - 2 * edge))
    alpha = np.clip(edge * (0.92 + cloud * 0.08), 0, 1)
    shade = 216 + cloud * 39
    image = np.dstack([shade - 5, shade - 1, np.clip(shade + 2, 0, 255), alpha * 255]).clip(0, 255).astype('uint8')
    Image.fromarray(image, 'RGBA').save(os.path.join(OUT, f'fog-{index}.webp'), 'WEBP', quality=86, method=6)
    print(f'fog-{index}.webp', os.path.getsize(os.path.join(OUT, f'fog-{index}.webp')) // 1024, 'KB')
