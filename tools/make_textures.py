#!/usr/bin/env python3
"""Makes the repeating surface textures in assets/textures. Needs numpy and Pillow.

Each set has two images:
  NAME_c.webp  colour. Where the mask below is white it is multiplied by the material's own colour.
  NAME_n.webp  red and green: surface normal. blue: unused.
  NAME_o.webp  red: crevice shading. green: roughness multiplier. blue: tint mask.
Natural textures come from the ez-tree package (MIT licence); pass its public folder as the first argument.
"""
import sys, os
import numpy as np
from PIL import Image

N = 1024
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'textures')
os.makedirs(OUT, exist_ok=True)
rng = np.random.default_rng(5)
Y, X = np.mgrid[0:N, 0:N].astype(np.float32) / N          # v grows upward once flipped on save
FX = np.fft.fftfreq(N)[None, :] * N
FY = np.fft.fftfreq(N)[:, None] * N


def noise(beta=1.8, ax=1.0, ay=1.0, lo=1.0, hi=1e9):
    """Repeating noise, mean 0 and spread 1. ax, ay above 1 make it smoother that way (longer streaks)."""
    f = np.sqrt((FX * ax) ** 2 + (FY * ay) ** 2)
    amp = np.where((f >= lo) & (f <= hi), np.maximum(f, 1e-6) ** (-beta), 0)
    amp[0, 0] = 0
    z = np.fft.ifft2(np.fft.fft2(rng.standard_normal((N, N))) * amp).real
    return ((z - z.mean()) / z.std()).astype(np.float32)


def blur(a, r):
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-2 * (np.pi * r / N) ** 2 * (FX ** 2 + FY ** 2))).real.astype(np.float32)


def step(lo, hi, v):
    t = np.clip((v - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


def sample(a, x, y):
    """Bilinear lookup with wrap-around."""
    x, y = (x % 1) * N, (y % 1) * N
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    fx, fy = x - i, y - j
    i0, j0, i1, j1 = i % N, j % N, (i + 1) % N, (j + 1) % N
    return (a[j0, i0] * (1 - fx) + a[j0, i1] * fx) * (1 - fy) + (a[j1, i0] * (1 - fx) + a[j1, i1] * fx) * fy


def save(name, color, height, tile, rough=1.0, mask=1.0, ao_radius=6, ao=1.0):
    """height in metres; tile is how many metres the image covers."""
    if color.ndim == 2:
        color = np.repeat(color[..., None], 3, 2)
    px = tile / N
    gx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) / (2 * px)
    gy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) / (2 * px)
    l = np.sqrt(gx * gx + gy * gy + 1)
    n = np.stack([-gx / l * .5 + .5, -gy / l * .5 + .5, np.full_like(gx, 1.0)], -1)
    dip = blur(height, ao_radius) - height
    shade = np.clip(1 - ao * np.clip(dip / (dip.std() * 4 + 1e-9), 0, 1) * .7, 0, 1) if height.std() > 1e-7 else np.ones((N, N))
    o = np.stack([shade, np.broadcast_to(rough, (N, N)), np.broadcast_to(mask, (N, N))], -1)
    for suffix, img, q in (('c', color, 84), ('n', n, 88), ('o', o, 80)):
        a = (np.clip(img, 0, 1) * 255 + .5).astype(np.uint8)[::-1]
        Image.fromarray(a).save(os.path.join(OUT, f'{name}_{suffix}.webp'), quality=q, method=4)
    print(name)


def grain(along_x, scale=1.0, knots=0):
    """Timber figure: returns tone (mean about .8) and fine relief."""
    a = (14, .55) if along_x else (.55, 14)
    warp = noise(2.2, *((9, 1.2) if along_x else (1.2, 9)))
    lines = (Y if along_x else X) * 46 * scale + warp * 1.1
    if knots:
        for _ in range(knots):
            kx, ky = rng.random(2)
            dx, dy = (X - kx + .5) % 1 - .5, (Y - ky + .5) % 1 - .5
            d = np.sqrt((dx / (3 if along_x else 1)) ** 2 + (dy / (1 if along_x else 3)) ** 2)
            lines += 2.6 * np.exp(-(d / .012) ** 2)
    ring = .5 + .5 * np.sin(lines * 2 * np.pi)
    pores = noise(.5, *a, lo=8)
    tone = .84 - .13 * ring ** 3 - .035 * pores + .05 * warp / 2
    return tone.astype(np.float32), (-ring * .00012 - np.clip(pores, 0, 3) * .00006).astype(np.float32)


def shift_rows(tone, rows, axis_y=True):
    """Gives each board its own piece of timber and its own shade."""
    i = np.floor((Y if axis_y else X) * rows).astype(int)
    ox, oy, k = rng.random(rows)[i], rng.random(rows)[i], (.86 + .2 * rng.random(rows))[i]
    return i, ox, oy, k


def wood_boards():
    tone, relief = grain(False, 1.2, 10)
    i, ox, oy, k = shift_rows(tone, 16, False)
    u = X * 16 % 1
    gap = step(0, .035, np.minimum(u, 1 - u))
    t = sample(tone, X + ox, Y + oy) * k
    save('boards', t * (.3 + .7 * gap), sample(relief, X + ox, Y + oy) - .006 * (1 - gap), 2.4, .92 + .12 * (1 - t), ao=1.2)


def lapboard():
    tone, relief = grain(True, .8)
    i, ox, oy, k = shift_rows(tone, 16)
    v = Y * 16 % 1
    t = .9 + (sample(tone, X + ox, Y + oy) - .8) * .22
    lip = step(0, .05, v)
    save('lapboard', t * (.45 + .55 * lip) * (.985 + .02 * k), .012 * (1 - v) * lip + sample(relief, X + ox, Y + oy) * .5, 2.4, 1.0, ao=1.2)


def floorboards():
    tone, relief = grain(True, 1.0, 6)
    i, ox, oy, _ = shift_rows(tone, 16)
    j0 = rng.random(16)[i]
    seg = ((X + j0) * 1.0 % 1 > .56).astype(int)
    pick = i * 2 + seg
    k = (.82 + .26 * rng.random(32))[pick]
    ox, oy = rng.random(32)[pick], rng.random(32)[pick]
    v, u = Y * 16 % 1, (X + j0) % 1
    end = np.minimum(np.abs(u - .56), np.minimum(u, 1 - u)) * 16
    gap = step(0, .018, np.minimum(v, 1 - v)) * step(0, .014, end)
    t = sample(tone, X + ox, Y + oy) * k
    save('floorboards', t * (.35 + .65 * gap), sample(relief, X + ox, Y + oy) * .6 - .002 * (1 - gap), 2.4, .88 + .3 * (.85 - t), ao=.6)


def herringbone():
    tone, relief = grain(True, 1.3)
    c = 20
    i, j = np.floor(X * c).astype(int), np.floor(Y * c).astype(int)
    fx, fy = X * c - i, Y * c - j
    k = (i - j) % 10
    flat = k < 5
    pos = np.where(flat, k + fx, 9 - k + fy) / 5                     # along the block
    side = np.where(flat, fy, fx)
    bi, bj = np.where(flat, i - k, i), np.where(flat, j, j - (9 - k))
    key = ((bi % c) * 31 + (bj % c) * 7 + flat * 503) % 997
    r1, r2, r3 = rng.random(997)[key], rng.random(997)[key], rng.random(997)[key]
    t = sample(tone, np.where(flat, X, Y) + r1, np.where(flat, Y, X) + r2) * (.8 + .3 * r3)
    gap = step(0, .022, np.minimum(side, 1 - side)) * step(0, .005, np.minimum(pos, 1 - pos))
    save('herringbone', t * (.35 + .65 * gap), -.0015 * (1 - gap), 1.92, .9 + .25 * (.85 - t), ao=.6)


def planed():
    tone, relief = grain(False, .7, 3)
    save('planed', tone, relief, 1.2, 1.0, ao=.3)


def bond(cols, rows, tile, joint, wobble):
    """Running bond. Returns distance from the joint in metres and an id for each piece."""
    x, y = X + noise(1.7) * wobble / tile, Y + noise(1.7) * wobble / tile
    j = np.floor(y * rows).astype(int)
    xs = x * cols + .5 * (j % 2)
    i = np.floor(xs).astype(int)
    u, v = xs - i, y * rows - j
    d = np.minimum(np.minimum(u, 1 - u) * tile / cols, np.minimum(v, 1 - v) * tile / rows) - joint / 2
    return d, (i % cols) + cols * (j % rows), u, v


def brick():
    d, k, _, _ = bond(8, 24, 1.8, .011, .0011)
    n = 192
    face = step(0, .0035, d)
    tone, spot = (.74 + .3 * rng.random(n))[k], noise(1.1)
    hue = rng.random(n)[k]
    c = tone * (1 + .07 * spot + .05 * noise(2))
    dark = (rng.random(n) < .12)[k] * step(-.6, .6, noise(1.6)) * .32
    rgb = np.stack([c * (1 - dark), c * (.93 + .12 * hue) * (1 - dark * .8), c * (.9 + .16 * hue) * (1 - dark * .5)], -1)
    mortar = .60 + .05 * noise(1.0)
    rgb = rgb * face[..., None] + (mortar[..., None] * np.array([1, .96, .89])) * (1 - face[..., None])
    pits = np.clip(noise(.9) - 1.4, 0, 2)
    h = face * (.0045 + .0009 * noise(1.5) * .5 - pits * .0009 + (.0016 * rng.random(n))[k]) + noise(.8) * .00025
    save('brick', rgb, h, 1.8, 1.0, face, ao=1.0)


def stone():
    rows, tile = [.16, .24, .13, .2, .27, .17, .22, .14, .25, .2, .19, .23], 2.4
    ys = np.concatenate([[0], np.cumsum(rows)]) / sum(rows)
    x, y = X + noise(2.1) * .006, (Y + noise(2.1) * .006) % 1
    j = np.clip(np.searchsorted(ys, y, 'right') - 1, 0, len(rows) - 1)
    d, k = np.full((N, N), 9., np.float32), np.zeros((N, N), int)
    count = 0
    for r in range(len(rows)):
        w = rng.uniform(.2, .6, 8); w = np.cumsum(w[:max(4, int(np.searchsorted(np.cumsum(w), 2.4)))]); xs = np.concatenate([[0], w]) / w[-1]
        xx = (x + rng.random()) % 1
        i = np.clip(np.searchsorted(xs, xx, 'right') - 1, 0, len(xs) - 2)
        on = j == r
        e = np.minimum(np.minimum(xx - xs[i], xs[i + 1] - xx), np.minimum(y - ys[r], ys[r + 1] - y)) * tile
        d, k = np.where(on, e, d), np.where(on, count + i, k)
        count += len(xs)
    d = d - .007 + noise(1.4) * .0022
    face = step(0, .009, d)
    tone = (.6 + .42 * rng.random(count))[k]; hue = rng.normal(0, .4, count)[k]
    c = tone * (1 + .09 * noise(1.3) + .07 * noise(1.9))
    rgb = np.stack([c * (1 + .05 * hue), c, c * (1 - .07 * hue)], -1)
    mortar = (.56 + .05 * noise(.9))[..., None] * np.array([1, .95, .87])
    f = face[..., None]
    h = face * (.012 * np.sqrt(np.clip(d / .05, 0, 1)) + .0024 * noise(1.7) + (.008 * rng.random(count))[k]) + noise(1) * .0005
    save('stone', rgb * f + mortar * (1 - f), h, tile, 1.0, face, ao_radius=9)


def slate():
    rows, cols = 12, 8
    y = Y + noise(1.8) * .0009
    j = np.floor(y * rows).astype(int); xs = X * cols + .5 * (j % 2) + noise(1.8) * .008; i = np.floor(xs).astype(int)
    u, v, k = xs - i, y * rows - j, (i % cols) + cols * (j % rows)
    n = rows * cols
    side, lip = step(.004, .016, np.minimum(u, 1 - u)), step(0, .045, v)
    t = (.66 + .42 * rng.random(n))[k] * (1 + .07 * noise(1.5, 1, 3) + .05 * noise(1.1))
    warm = rng.normal(0, .014, n)[k]
    rgb = np.stack([t * (1 + warm), t, t * (1 - warm)], -1) * (.32 + .68 * side * lip)[..., None]
    h = (.011 * (1 - v) * lip + (.004 * rng.random(n))[k] * lip) * (.5 + .5 * side) + noise(1.5, 1, 3) * .0006
    save('slate', rgb, h, 2.4, .95 + .1 * noise(1.5) * .4, ao=1.2)


def seam():
    u = X * 6 % 1
    d = np.minimum(u, 1 - u) * .4
    rib = 1 - step(.008, .014, d)
    t = .86 + .02 * noise(2, 1, 6) + .02 * noise(1, 1, 8)
    save('seam', t * (1 - .35 * step(.03, .012, d) * (1 - rib)), rib * .028 + noise(2.4, 1, 3) * .0006, 2.4, 1 + .1 * noise(1.6), ao=.6)


def tiles(name, cols, rows, tile, joint, offset, bevel, vein, contrast, grout):
    j = np.floor(Y * rows).astype(int); xs = X * cols + offset * (j % 2); i = np.floor(xs).astype(int)
    u, v, k = xs - i, Y * rows - j, (i % cols) + cols * (j % rows)
    d = np.minimum(np.minimum(u, 1 - u) * tile / cols, np.minimum(v, 1 - v) * tile / rows) - joint / 2
    face, n = step(0, .0016, d), cols * rows
    ox, oy = rng.random(n)[k], rng.random(n)[k]
    a, b = noise(1.9), noise(1.6)
    veins = np.exp(-(sample(a, X + ox, Y + oy) / .05) ** 2) * step(-.3, 1.2, sample(b, X + oy, Y + ox))
    t = (1 - contrast / 2 + contrast * rng.random(n))[k] * (.9 + .05 * sample(b, X + ox, Y + oy) * vein * 3 - vein * veins)
    f = face[..., None]
    save(name, t[..., None] * f + np.array(grout) * (1 - f), face * .0015 + bevel * step(0, .012, d) + noise(2) * .00006, tile,
         np.where(face > .5, 1 + vein * noise(1.5) * .6, 3.0), face, ao=.6)


def concrete():
    t = .84 + .055 * noise(1.9) + .03 * noise(1.2) + .012 * noise(.3)
    pores = np.clip(blur(rng.standard_normal((N, N)).astype(np.float32), 1.6) * 6 - 2.4, 0, 1.2)
    save('concrete', t * (1 - .35 * np.clip(pores, 0, 1)), -pores * .0018 + noise(1.4) * .0003, 3, 1 + .06 * noise(1.8), ao=.8)


def plaster():
    save('plaster', .93 + .012 * noise(2) + .008 * noise(1), noise(1.1, lo=10) * .00022 + noise(2) * .0005, 2.5, 1.0, ao=.25)


def rammed():
    y = Y + noise(2.3, 5, 1) * .006
    edges = np.sort(rng.random(19)); j = np.searchsorted(edges, y % 1) % 19
    t = (.8 + .18 * rng.random(19))[j] * (1 + .07 * noise(1.4, 3, 1) + .05 * noise(.7))
    hue = rng.normal(0, .018, 19)[j]
    d = np.min(np.abs((y[..., None] - edges + .5) % 1 - .5), -1)
    grit = np.clip(noise(.9) - 1.5, 0, 2)
    save('rammed', np.stack([t * (1 + hue), t, t * (1 - hue)], -1) + grit[..., None] * .08, noise(1.5) * .0012 + grit * .0014 - .003 * np.exp(-(d / .003) ** 2), 2.4)


def fabric():
    n = 96
    u, v = X * n * np.pi, Y * n * np.pi
    over = ((np.floor(X * n) + np.floor(Y * n)) % 2)
    warp, weft = np.abs(np.sin(u)), np.abs(np.sin(v))
    h = np.where(over > .5, warp * (.7 + .3 * weft), weft * (.7 + .3 * warp))
    t = .62 + .3 * h + .035 * noise(1.2) + .03 * noise(.4, 1, 6) + .03 * noise(.4, 6, 1)
    save('fabric', t, h * .0011, .5, 1.0, ao=.5)


def cells(count):
    """Repeating Voronoi cells: nearest and second-nearest distance, and cell id."""
    g = int(round(np.sqrt(count)))
    px, py = rng.random((g, g)), rng.random((g, g))
    ci, cj = np.floor(X * g).astype(int), np.floor(Y * g).astype(int)
    d1, d2, k = np.full((N, N), 9., np.float32), np.full((N, N), 9., np.float32), np.zeros((N, N), int)
    for a in (-1, 0, 1):
        for b in (-1, 0, 1):
            i, j = ci + a, cj + b
            q = np.hypot(i + px[j % g, i % g] - X * g, j + py[j % g, i % g] - Y * g)
            near = q < d1
            d2 = np.where(near, d1, np.minimum(d2, q)); k = np.where(near, (j % g) * g + i % g, k); d1 = np.where(near, q, d1)
    return d1, d2, k, g * g


def gravel():
    d1, d2, k, n = cells(3600)
    edge = d2 - d1
    dome = np.sqrt(np.clip(edge * 1.5, 0, 1))
    t = (.42 + .62 * rng.random(n))[k] * (.35 + .65 * step(0, .28, edge)) * (1 + .06 * noise(1))
    hue = rng.normal(0, .028, n)[k]
    save('gravel', np.stack([t * (1 + hue), t, t * (1 - hue)], -1), dome * .011 + (.006 * rng.random(n))[k], 2, 1.0, ao=1.2)


def rock():
    a, b = noise(1.7), noise(1.5)
    crack = np.exp(-(noise(2) / .035) ** 2) + .6 * np.exp(-(noise(1.8) / .03) ** 2)
    lichen = step(1.0, 1.9, noise(1.5))
    t = .72 + .1 * a + .06 * noise(1) - .22 * crack
    rgb = np.stack([t + .008 * b, t, t - .012 * b], -1) + lichen[..., None] * np.array([.03, .04, -.01])
    save('rock', rgb, a * .012 + b * .008 - crack * .012 + noise(1.1) * .0015, 2, 1.0, ao=1.1)


def photo(name, path, tile, lift, normal=None):
    """A photographed ground texture, evened out so it repeats without obvious patches."""
    a = np.asarray(Image.open(path).convert('RGB').resize((N, N), Image.LANCZOS), np.float32)[::-1] / 255
    flat = np.stack([a[..., c] / (blur(a[..., c], 90) + 1e-3) for c in range(3)], -1)
    mean = a.mean((0, 1))
    out = flat * mean / mean.max() * lift
    save(name, out, (out.mean(-1) - out.mean()) * .03, tile, 1.0, 1.0, ao=.8)


if __name__ == '__main__':
    for make in (wood_boards, lapboard, floorboards, herringbone, planed, brick, stone, slate, seam, concrete, plaster, rammed, fabric, gravel, rock):
        make()
    tiles('tile', 4, 4, 2.4, .005, 0, 0, .10, .09, [.62, .59, .53])
    tiles('metro', 6, 12, 1.2, .003, .5, .0016, .0, .03, [.8, .79, .76])
    if len(sys.argv) > 1:
        photo('grass', os.path.join(sys.argv[1], 'grass.jpg'), 3, .8)
        photo('soil', os.path.join(sys.argv[1], 'dirt_color.jpg'), 3, .85)
