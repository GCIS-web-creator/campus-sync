#!/usr/bin/env python3
"""Builds lib/planet-city-sites.ts from the planet surface maps.

Run after the prepare-*.mjs scripts have written the textures into public/:
    python3 scripts/generate-planet-city-sites.py [--preview preview.png]
Needs Pillow, numpy and scipy.
"""
import os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

W, H = 512, 256

# Surface colours where nothing can be built: seas, lakes, lava, methane, chasms.
WET = {
    1: '0d3566 2b6283 408079 114377 0b3e70', 2: '092a58 072755 103d6f 2f7e94 155188 0c3161 052e5d',
    4: '36587a 698daa 42698c 234e7b', 5: '5f210f 7c2f17', 6: '3f918e 0a4053 0a3e4c 1b6761 104f4a',
    11: '266372 40251e', 12: '04070c 12181f', 13: '0d0603 46220b', 14: '2b464d 264047 4d6668', 16: '3d5e66',
    19: 'ee8a42', 20: '551706 885413', 21: '094853 0d515d 318e8a 55b9aa 267073 084f5a', 23: '1f5566 2a7080',
    24: '38928d 7fa4a3 6bb5ac', 26: '0c1231 0f1a41 0a1332 1d2751', 27: '3d7186 a9cbe0', 28: '0b4a52 1d747a 073339 65bdaa',
    30: '3e5f58 2e4c46 385851', 31: '246879 3f9899 10323d', 33: '072f5e 4aa9ad 237ba2 0a3d6c bdefde 6ec6b0',
    37: '213d53', 38: '17574c 1f6a58', 39: '333542', 40: '232318', 41: '153b51', 44: '30476a 213150 4d6c87',
    46: '1f1d64 25286a', 47: '2c81d0 55a3e0', 48: '2a120a', 49: '083770 298581 6cc0b0 122d5d', 50: '084861 105f71 084e65 358974',
}
GIANT = {7, 8, 17, 22, 29, 35, 36}
COLD = {4, 13, 14, 25, 32, 39, 43, 47}
HOT = {3, 5, 18, 19, 20, 21, 41, 45, 48}
SMALL_ISLANDS = {2, 28, 33}


def surface(number):
    name = 'planet-%03d' % number
    for path in ('public/planet-world/planet-catalog-v50/planets/%s/surface.webp' % name,
                 'public/planet-assets/planets/%s/surface.webp' % name,
                 'public/planet-assets/planets/%s/surface.jpg' % name):
        if os.path.exists(path):
            return Image.open(path).convert('RGB').resize((W, H), Image.BILINEAR)
    raise SystemExit('missing surface for ' + name)


def rgb(text):
    return [int(text[i:i + 2], 16) for i in (0, 2, 4)]


def wet_mask(number, image):
    if number not in WET:
        return np.zeros((H, W), bool)
    wet = [rgb(c) for c in WET[number].split()]
    # The dry reference colours are the main map colours that are not listed as wet.
    quantized = image.crop((0, 28, W, 228)).quantize(10, method=Image.Quantize.MEDIANCUT)
    palette = np.array(quantized.getpalette()[:30], float).reshape(-1, 3)
    dry = [c for c in palette if min(np.linalg.norm(c - np.array(w)) for w in wet) > 22]
    colours = np.array(wet + [list(c) for c in dry], float)
    pixels = np.asarray(image, float)
    nearest = np.argmin(((pixels[:, :, None, :] - colours[None, None, :, :]) ** 2).sum(-1), axis=2)
    mask = nearest < len(wet)
    # Single stray pixels are texture grain, not lakes.
    return ndimage.median_filter(mask.astype(np.uint8), size=3, mode='wrap').astype(bool)


def sphere(lat, lon):
    la, lo = np.radians(lat), np.radians(lon)
    return np.array([np.cos(la) * np.cos(lo), np.sin(la), np.cos(la) * np.sin(lo)])


def build(number):
    image = surface(number)
    wet = wet_mask(number, image)
    latitude = 90 - (np.arange(H) + 0.5) * 180 / H
    degrees = 180 / H
    # Distance to water in degrees of arc; the map is tiled so the date line is seamless.
    tiled = np.concatenate([wet] * 3, axis=1)
    clear = np.zeros((H, W))
    for top in range(0, H, 16):
        row = min(H - 1, top + 8)
        stretch = max(0.35, np.cos(np.radians(latitude[row])))
        distance = ndimage.distance_transform_edt(~tiled, sampling=(degrees, degrees * stretch)) if wet.any() else np.full((H, W * 3), 90.0)
        clear[top:top + 16] = distance[top:top + 16, W:2 * W]
    rng = np.random.default_rng(number * 7919)
    grain = ndimage.zoom(rng.random((17, 33)), (H / 17, W / 33), order=1)[:H, :W]
    best = 5 if number in COLD else 48 if number in HOT else 32
    climate = np.exp(-((np.abs(latitude) - best) / 28.0) ** 2)[:, None]
    coast = np.exp(-((clear - 4) / 6.0) ** 2) if wet.any() else np.zeros((H, W))
    score = 0.5 * climate + 0.22 * coast + 0.38 * grain + 0.1 * rng.random((H, W))
    margin = 0.9 if number in SMALL_ISLANDS else 1.5
    allowed = (clear >= margin) & (np.abs(latitude)[:, None] <= 60)
    score = np.where(allowed, score, -1)
    order = np.argsort(score, axis=None)[::-1]
    sites, points = [], []
    for separation in (13, 8, 5):
        limit = np.cos(np.radians(separation))
        for index in order:
            if len(sites) >= 48:
                break
            y, x = divmod(int(index), W)
            if score[y, x] < 0:
                break
            lat, lon = float(latitude[y]), (x + 0.5) * 360 / W - 180
            point = sphere(lat, lon)
            if any(float(point @ other) > limit for other in points):
                continue
            points.append(point)
            is_coast = bool(wet.any() and clear[y, x] < 7)
            sites.append((round(lat, 1), round(lon, 1), round(float(min(clear[y, x], 5)), 1), int(is_coast),
                          int(round(100 * min(1, max(0, float(score[y, x])))))))
    weight = np.cos(np.radians(latitude))[:, None] * np.ones((1, W))
    land = 0 if number in GIANT else int(round(100 * float((weight * ~wet).sum() / weight.sum())))
    return image, wet, sites, land


def main():
    preview = sys.argv[sys.argv.index('--preview') + 1] if '--preview' in sys.argv else None
    sheet = Image.new('RGB', (5 * 520, 10 * 264), 'white') if preview else None
    lines = ['// Generated by scripts/generate-planet-city-sites.py. Do not edit by hand.',
             '/** [latitude, longitude (as on the surface map), dry radius in degrees, coastal 0/1, siting score 0-100] */',
             'export type CitySite = readonly [number, number, number, number, number];',
             'export const PLANET_LAND_PERCENT: Record<string, number> = {']
    results = {number: build(number) for number in range(1, 51)}
    lines += ["  'planet-%03d': %d," % (n, r[3]) for n, r in results.items()]
    lines += ['};', 'export const PLANET_CITY_SITES: Record<string, readonly CitySite[]> = {']
    for number, (image, wet, sites, land) in results.items():
        lines.append("  'planet-%03d': [%s]," % (number, ','.join('[%s,%s,%s,%d,%d]' % site for site in sites)))
        print(number, 'sites', len(sites), 'land', land)
        if sheet:
            overlay = np.asarray(image).copy()
            overlay[wet] = (overlay[wet] * 0.35 + np.array([255, 0, 255]) * 0.65).astype(np.uint8)
            picture = Image.fromarray(overlay)
            draw = ImageDraw.Draw(picture)
            for lat, lon, *_ in sites:
                x, y = (lon + 180) / 360 * W, (90 - lat) / 180 * H
                draw.ellipse((x - 3, y - 3, x + 3, y + 3), fill=(255, 255, 0), outline=(0, 0, 0))
            draw.text((4, 4), '%03d' % number, fill=(255, 255, 255))
            sheet.paste(picture, (((number - 1) % 5) * 520, ((number - 1) // 5) * 264))
    lines.append('};')
    open('lib/planet-city-sites.ts', 'w').write('\n'.join(lines) + '\n')
    if sheet:
        sheet.save(preview)


if __name__ == '__main__':
    main()
