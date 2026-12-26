#!/usr/bin/env python3
"""Finishes what bake_flora.mjs started: packs the pictures and leaf, bark and grass textures into assets/flora.
Usage: pack_flora.py path/to/ez-tree/src"""
import io, json, struct, sys
import numpy as np
from PIL import Image, ImageFilter

SRC, OUT = sys.argv[1], 'assets/flora'

def blur(a, r):
    return np.asarray(Image.fromarray(a.clip(0, 255).astype(np.uint8)).filter(ImageFilter.BoxBlur(r)), np.float32)

for n in ('broadleaf', 'aspen', 'conifer', 'shrub'):
    a = np.asarray(Image.open(f'/tmp/{n}_far.png').convert('RGBA'), np.float32)
    alpha = a[..., 3:] / 255
    out = np.where(alpha > .5, a[..., :3], 0)
    for r in (2, 6, 20, 80):            # spread leaf colour into the see-through areas so edges do not go dark
        b = np.stack([blur((a[..., k:k + 1] * alpha)[..., 0], r) for k in range(3)], -1)
        w = blur(alpha[..., 0] * 255, r)[..., None] / 255
        out = np.where((out.sum(-1, keepdims=True) == 0) & (w > .02), b / np.maximum(w, 1e-3), out)
    Image.fromarray(np.concatenate([out.clip(0, 255), a[..., 3:]], -1).astype(np.uint8)).save(f'{OUT}/{n}_far.webp', quality=82, alpha_quality=80, exact=True)
for src, dst in (('ash', 'shrub'), ('oak', 'broadleaf'), ('aspen', 'aspen'), ('pine', 'conifer')):
    Image.open(f'{SRC}/lib/assets/leaves/{src}_color.png').convert('RGBA').resize((512, 512), Image.LANCZOS).save(f'{OUT}/leaf_{dst}.webp', quality=85, exact=True)
for s in ('oak', 'birch', 'pine'):
    for t in ('color', 'normal'):
        Image.open(f'{SRC}/lib/assets/bark/{s}_{t}_1k.jpg').resize((512, 512), Image.LANCZOS).save(f'{OUT}/bark_{s}_{t}.webp', quality=82)

b = open(f'{SRC}/app/public/grass.glb', 'rb').read()
n = struct.unpack('<I', b[12:16])[0]
j, B = json.loads(b[20:20 + n]), b[28 + n:]
def view(i):
    v = j['bufferViews'][i]; o = v.get('byteOffset', 0)
    return B[o:o + v['byteLength']]
def values(i, t, count):
    a = j['accessors'][i]
    return np.frombuffer(view(a['bufferView'])[a.get('byteOffset', 0):], t)[:count]
p = j['meshes'][0]['primitives'][0]
json.dump({'pos': [round(float(v), 3) for v in values(p['attributes']['POSITION'], np.float32, 36)],
           'uv': [round(float(v), 3) for v in values(p['attributes']['TEXCOORD_0'], np.float32, 24)],
           'index': values(p['indices'], np.uint16, 18).tolist()}, open(f'{OUT}/grass.json', 'w'))
Image.open(io.BytesIO(view(j['images'][0]['bufferView']))).save(f'{OUT}/grass.webp', quality=85, exact=True)
