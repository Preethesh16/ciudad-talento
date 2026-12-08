"""Draw the Bengaluru pixel city over a georeferenced OpenStreetMap extract."""

import json
import math
import random
import sys
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps


WIDTH = 2200
ROADS = {
    "tertiary": (2, "#fff1d3", "#bda783"),
    "secondary": (3, "#faead0", "#bb9b71"),
    "primary": (4, "#f8d891", "#b08658"),
    "trunk": (5, "#ffd187", "#ab8057"),
    "motorway": (6, "#ffce83", "#aa7c4f"),
}


def geography(source, lake_source):
    data = json.loads(Path(source).read_text())
    south, west, north, east = data["bounds"]

    def mercator(latitude):
        return math.asinh(math.tan(math.radians(latitude)))

    top = mercator(north)
    span = top - mercator(south)
    height = round(WIDTH * span / math.radians(east - west))

    def point(lng, lat):
        return round(WIDTH * (lng - west) / (east - west)), round(height * (top - mercator(lat)) / span)

    paths = {}
    for kind, ways in data["features"].items():
        paths[kind] = []
        for way in ways:
            line = []
            # The compact extract uses a 320 × 175 lon/lat grid.
            for x, y in zip(way[::2], way[1::2]):
                pixel = point(west + x / 320 * (east - west), north - y / 175 * (north - south))
                if not line or line[-1] != pixel:
                    line.append(pixel)
            if len(line) > 1:
                paths[kind].append(line)

    lakes = []
    for feature in json.loads(Path(lake_source).read_text())["features"]:
        geometry = feature["geometry"]
        polygons = [geometry["coordinates"]] if geometry["type"] == "Polygon" else geometry["coordinates"]
        for rings in polygons:
            lakes.append([[point(lng, lat) for lng, lat in ring] for ring in rings])
    return (WIDTH, height), paths, lakes


def stroke(brush, lines, color, width):
    for line in lines:
        brush.line(line, fill=color, width=width, joint="curve")


def polygon_mask(size, outlines):
    mask = Image.new("L", size)
    brush = ImageDraw.Draw(mask)
    for ring in outlines:
        if len(ring) >= 4 and ring[0] == ring[-1]:
            brush.polygon(ring, fill=255)
    return mask


def terrain(size, paths, rng):
    width, height = size
    city = Image.new("L", size)
    road_brush = ImageDraw.Draw(city)
    for kind, (lanes, _, _) in ROADS.items():
        stroke(road_brush, paths.get(kind, []), 255, lanes + 22)
    city = city.filter(ImageFilter.GaussianBlur(7))
    blocks = Image.new("L", (width // 35, height // 35))
    blocks.putdata([rng.randrange(42, 115) for _ in range(blocks.width * blocks.height)])
    blocks = blocks.resize(size, Image.Resampling.BILINEAR)
    land = Image.blend(blocks, city, .62)
    art = ImageOps.colorize(land, "#8fa76e", "#e7d2ae", mid="#b5bd83", midpoint=99)
    brush = ImageDraw.Draw(art)
    for _ in range(width * height // 26):
        x, y = rng.randrange(width), rng.randrange(height)
        delta = rng.choice((-12, -7, 6, 13))
        tint = tuple(channel + delta for channel in art.getpixel((x, y)))
        brush.line((x, y, x + rng.randrange(1, 5), y), fill=tint)
    return art, city


def greens_and_water(art, paths, lakes, rng):
    size = art.size
    greens = polygon_mask(size, [ring for name in ("park", "wood", "grassland") for ring in paths.get(name, [])])
    park_core = greens.filter(ImageFilter.MinFilter(5))
    art.paste("#687e4d", mask=greens)
    art.paste("#8fab65", mask=park_core)

    water = polygon_mask(size, paths.get("water", []))
    edges = ImageDraw.Draw(water)
    # The named lake relations supply complete rings. Keep holes in their correct positions.
    for exterior, *holes in lakes:
        edges.polygon(exterior, fill=255)
        for hole in holes:
            edges.polygon(hole, fill=0)
    inner = water.filter(ImageFilter.MinFilter(3))
    shallows = inner.filter(ImageFilter.MinFilter(7))
    deep = shallows.filter(ImageFilter.MinFilter(9))
    art.paste("#717e57", mask=water.filter(ImageFilter.MaxFilter(5)))
    art.paste("#77a7a0", mask=water)
    art.paste("#508e9c", mask=inner)
    art.paste("#427e96", mask=shallows)
    art.paste("#3c738f", mask=deep)

    brush = ImageDraw.Draw(art)
    for _ in range(size[0] * size[1] // 10):
        x, y = rng.randrange(3, size[0] - 14), rng.randrange(2, size[1] - 3)
        if water.getpixel((x, y)):
            length = rng.choice((2, 3, 6, 9, 12))
            if all(inner.getpixel((x + dx, y)) for dx in range(length)):
                brush.line((x, y, x + length - 1, y), fill=rng.choice(("#5b9ca6", "#76aeb4", "#4b879d")))
        elif park_core.getpixel((x, y)):
            grass = rng.choice(("#779853", "#9bb875", "#abc086"))
            brush.line((x, y, x + 2, y), fill=grass)
    return greens, water


def streets(art, paths, excluded):
    brush = ImageDraw.Draw(art)
    blocked = ImageDraw.Draw(excluded)
    for kind, (width, _, rim) in ROADS.items():
        ways = paths.get(kind, [])
        stroke(brush, [[(x + 1, y + 2) for x, y in way] for way in ways], rim, width + 4)
        stroke(blocked, ways, 255, width + 5)
    for kind, (width, fill, rim) in ROADS.items():
        ways = paths.get(kind, [])
        stroke(brush, ways, rim, width + 2)
        stroke(brush, ways, fill, width)
        if width >= 4:
            stroke(brush, ways, "#ffecb5", 1)

    rail = paths.get("subway", [])
    stroke(brush, [[(x + 2, y + 2) for x, y in way] for way in rail], "#74617c", 5)
    stroke(brush, rail, "#686080", 4)
    stroke(brush, rail, "#d5bfd6", 2)
    stroke(brush, rail, "#b993c0", 1)
    stroke(blocked, rail, 255, 7)


def sprite_palette(source, widths, tree_widths):
    sheet = Image.open(source).convert("RGBA")
    cell = sheet.width // 6

    def extract(index):
        sprite = sheet.crop((index * cell, 0, (index + 1) * cell, sheet.height))
        return sprite.crop(sprite.getbbox())

    def scale(sprite, width):
        height = max(1, round(width * sprite.height / sprite.width))
        return sprite.resize((width, height), Image.Resampling.NEAREST)

    buildings = {kind: extract(kind) for kind in (0, 1, 2, 3, 5)}
    buildings = {(kind, width): scale(sprite, width)
                 for kind, sprite in buildings.items() for width in widths}
    tree = extract(4)
    sunlit = ImageEnhance.Brightness(tree).enhance(1.25)
    trees = {(shade, width): scale(sprite, width)
             for shade, sprite in enumerate((tree, sunlit)) for width in tree_widths}
    return buildings, trees


def scenery(art, city, greens, water, excluded, sprites, rng):
    width, height = art.size
    widths = (7, 9, 12, 15, 18, 22)
    tree_widths = (7, 9, 11, 13, 16, 19)
    buildings, trees = sprite_palette(sprites, widths, tree_widths)
    land_use, parks, wet, obstacle = (image.load() for image in (city, greens, water, excluded))
    building_sites, tree_sites = [], []
    yard = ImageDraw.Draw(excluded)
    for row, y0 in enumerate(range(18, height - 12, 8)):
        for x0 in range(14 + row % 2 * 5, width - 15, 10):
            x, y = x0 + rng.randint(-4, 4), y0 + rng.randint(-3, 3)
            neighbourhood = max(0, 1 - math.hypot((x / width - .49) * 1.85, (y / height - .50) * 1.45))
            if obstacle[x, y] or rng.random() > .13 + land_use[x, y] / 510 + neighbourhood * .23:
                continue
            w = rng.choices(widths, (15, 22, 34, 22, 6, 1))[0]
            kind = rng.choices((0, 1, 2, 3, 5), (31, 17, 10, 29, 13))[0]
            sprite = buildings[kind, w]
            left, top = x - w // 2, y + 1 - sprite.height
            if top < 0 or left + w >= width:
                continue
            if any(obstacle[u, v] for u in range(left, left + w + 1, 2)
                   for v in range(top, y + 3, 2)):
                continue
            building_sites.append((y, x, sprite))
            yard.rectangle((left, y - 5, left + w, y + 3), fill=255)

    for row, y0 in enumerate(range(15, height - 10, 7)):
        for x0 in range(12 + row % 2 * 4, width - 12, 9):
            x, y = x0 + rng.randint(-3, 3), y0 + rng.randint(-3, 3)
            if wet[x, y] or (obstacle[x, y] and not parks[x, y]):
                continue
            grove = .10 + .38 * (.5 + .5 * math.sin(x / 41 + y / 112) * math.cos(y / 51))
            park = bool(parks[x, y])
            if rng.random() > (.86 if park else grove * (1 - land_use[x, y] / 430)):
                continue
            widths = tree_widths[2:] if park else tree_widths[:4]
            tree = trees[rng.randrange(2), rng.choice(widths)]
            left = x - tree.width // 2
            top = y - tree.height
            if top < 0 or any(wet[u, v] for u in range(left, left + tree.width, 3)
                              for v in range(top, y + 1, 3)):
                continue
            tree_sites.append((y, x, tree))

    brush = ImageDraw.Draw(art)
    for y, x, sprite in building_sites:
        left = x - sprite.width // 2
        brush.rectangle((left - 1, y - 5, left + sprite.width + 1, y + 2), fill="#a99875")
        brush.rectangle((left - 1, y - 5, left + sprite.width, y + 1), fill="#d1bf99")
        brush.line((x, y, x, y + 3), fill="#ecdbb1")
    props = sorted(building_sites + tree_sites, key=lambda site: site[0])
    for y, x, sprite in props:
        left = x - sprite.width // 2
        brush.ellipse((left + 1, y - 3, left + sprite.width + 2, y + 2), fill="#637451")
        art.paste(sprite, (left, y + 1 - sprite.height), sprite)


def render(source, lake_source, sprite_source, destination):
    size, paths, lakes = geography(source, lake_source)
    rng = random.Random(19331)
    art, city = terrain(size, paths, rng)
    greens, water = greens_and_water(art, paths, lakes, rng)
    excluded = ImageChops.lighter(greens, water)
    streets(art, paths, excluded)
    scenery(art, city, greens, water, excluded, sprite_source, rng)
    art.save(destination, format="WEBP", quality=90, method=6)
    print(destination, art.size)


if __name__ == "__main__":
    render(*sys.argv[1:])
