"""Draw RythMe's app icon and its 20 colours (PNG + ICO) into assets/app-icons.

The mark: an M of three dark capsules, of which only the edges glow, like the rim of an eclipse.
Small sizes are not scaled down but drawn again with a thicker edge, so that the M stays clear in the taskbar.

Run: python build/make_icons.py
"""
import random
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path
from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "assets" / "app-icons"
WHITE = (255, 255, 255)
ICO_SIZES = [16, 20, 24, 32, 40, 48, 64, 128, 256]


def mix(a, b, t):
    return tuple(round(a[i] + (b[i] - a[i]) * t) for i in range(3))


def lit(c):
    """An edge that catches the light at the top and dims towards the bottom."""
    return [(0, mix(c, WHITE, .8), 1), (.22, mix(c, WHITE, .28), 1), (.62, c, 1), (1, c, .55)]


def flat(c):
    return [(0, c, 1), (1, c, 1)]


# name: background top and bottom, the edges of the left, middle and right capsule, strength of the glow
VARIANTS = {
    "default": ((27, 23, 40), (8, 8, 13),
                [(0, (255, 240, 216), 1), (.22, (255, 157, 107), 1), (.62, (255, 79, 139), 1), (1, (255, 79, 139), .55)],
                [(0, WHITE, 1), (.24, (211, 184, 255), 1), (.7, (122, 91, 255), 1), (1, (106, 77, 255), .5)],
                [(0, (232, 251, 255), 1), (.22, (125, 227, 255), 1), (.62, (63, 123, 255), 1), (1, (63, 123, 255), .55)], .8),
    "malam": ((40, 44, 90), (10, 10, 30), lit((140, 160, 255)), lit((222, 228, 255)), lit((110, 135, 240)), .6),
    "kaca": ((246, 249, 255), (198, 210, 238), flat((92, 112, 190)), flat((122, 84, 198)), flat((66, 128, 214)), 0),
    "emas": ((255, 222, 134), (198, 140, 40), flat((96, 54, 6)), flat((66, 34, 0)), flat((96, 54, 6)), 0),
    "hutan": ((24, 74, 46), (7, 26, 17), lit((120, 230, 140)), lit((214, 250, 160)), lit((60, 200, 150)), .7),
    "samudra": ((16, 60, 130), (5, 18, 56), lit((80, 214, 255)), lit((206, 242, 255)), lit((74, 134, 255)), .7),
    "senja": ((120, 44, 110), (34, 12, 54), lit((255, 156, 70)), lit((255, 212, 136)), lit((255, 90, 140)), .7),
    "permen": ((255, 178, 214), (176, 146, 255), flat(WHITE), flat(WHITE), flat(WHITE), 0),
    "neon": ((14, 14, 20), (10, 10, 15), flat((60, 255, 200)), flat((236, 80, 255)), flat((60, 170, 255)), 1),
    "gema": ((36, 31, 35), (12, 11, 14), lit((255, 150, 90)), lit((255, 200, 150)), lit((255, 90, 120)), .7),
    "bintang": ((22, 26, 66), (14, 8, 34), lit((255, 222, 124)), lit((255, 242, 196)), lit((255, 184, 80)), .6),
    "aurora": ((12, 64, 70), (28, 14, 66), lit((70, 240, 180)), lit((150, 226, 255)), lit((160, 104, 255)), .8),
    "mawar": ((150, 24, 66), (52, 6, 28), lit((255, 130, 160)), lit((255, 216, 226)), lit((255, 90, 130)), .6),
    "langit": ((150, 208, 255), (84, 134, 250), flat(WHITE), flat(WHITE), flat(WHITE), 0),
    "kopi": ((92, 60, 38), (34, 20, 12), lit((240, 190, 130)), lit((255, 230, 198)), lit((210, 146, 90)), .5),
    "lavender": ((206, 188, 255), (146, 118, 226), flat(WHITE), flat(WHITE), flat(WHITE), 0),
    "mint": ((186, 255, 228), (84, 212, 172), flat((16, 92, 80)), flat((8, 60, 66)), flat((16, 92, 80)), 0),
    "bara": ((92, 16, 8), (24, 4, 4), lit((255, 120, 40)), lit((255, 216, 116)), lit((255, 64, 40)), .8),
    "mono": ((250, 250, 250), (220, 220, 222), flat((26, 26, 28)), flat((26, 26, 28)), flat((26, 26, 28)), 0),
    "pelangi": ((26, 24, 34), (9, 9, 13), [(0, (255, 96, 110), 1), (1, (255, 206, 84), 1)],
                [(0, (110, 236, 140), 1), (1, (72, 210, 236), 1)], [(0, (92, 150, 255), 1), (1, (206, 104, 255), 1)], .6),
}


def weight(size):
    """(edge, size of the M, empty margin) for an icon of `size` pixels; the edge in 480ths of the tile."""
    if size >= 128: return 13, 1, .031
    if size >= 48: return 20, 1.06, .02
    if size >= 32: return 27, 1.12, .01
    return 34, 1.2, 0


def vertical(size, stops):
    """A vertical gradient of (place, colour, alpha) stops."""
    w, h = size
    line = Image.new("RGBA", (1, h))
    for y in range(h):
        t = y / max(1, h - 1)
        i = next((n for n in range(1, len(stops)) if t <= stops[n][0]), len(stops) - 1)
        (t0, c0, a0), (t1, c1, a1) = stops[i - 1], stops[i]
        k = (t - t0) / (t1 - t0)
        line.putpixel((0, y), mix(c0, c1, k) + (round(255 * (a0 + (a1 - a0) * k)),))
    return line.resize((w, h))


def squircle(R, inset):
    """The tile: straight sides, and corners that bend like those of iOS (`corner-shape: squircle` in the app)."""
    m = Image.new("L", (R, R), 0)
    r, n = (R - 2 * inset) * .3, 4
    c = R / 2 - inset - r
    pts = []
    for sx, sy in ((1, 1), (-1, 1), (-1, -1), (1, -1)):
        part = [((i / 400) ** (2 / n), (1 - i / 400) ** (2 / n)) for i in range(401)]
        part = [(R / 2 + sx * (c + x * r), R / 2 + sy * (c + y * r)) for x, y in part]
        pts += part[::-1] if sx * sy > 0 else part
    ImageDraw.Draw(m).polygon(pts, fill=255)
    return m


def draw(name, size):
    top, bottom, left, middle, right, glow = VARIANTS[name]
    R = 1024 if size >= 128 else size * 16
    edge, scale, margin = weight(size)
    inset = margin * R
    k = (R - 2 * inset) / 480
    place = lambda v, mid: R / 2 + (v - mid) * scale * k

    back = vertical((R, R), [(0, top, 1), (1, bottom, 1)])
    tile = back.copy()
    if name == "bintang":
        d, rnd = ImageDraw.Draw(tile), random.Random(7)
        for _ in range(40 if size >= 128 else 0):
            x, y, r = rnd.randint(0, R), rnd.randint(0, R), rnd.choice([2, 2, 3, 4])
            d.ellipse([x - r, y - r, x + r, y + r], fill=mix(top, WHITE, rnd.uniform(.4, .9)) + (255,))
    # The middle capsule lies on top and hides the edges behind it.
    for x, w, h, stops in ((72, 142, 264, left), (266, 142, 264, right), (169, 142, 178, middle)):
        box = [round(place(x, 240)), round(place(108, 240)), round(place(x + w, 240)), round(place(108 + h, 240))]
        e = edge * scale * k
        inner = [round(box[0] + e), round(box[1] + e * (1.3 if size >= 128 else 1)), round(box[2] - e), round(box[3] - e)]
        shape, hole = Image.new("L", (R, R), 0), Image.new("L", (R, R), 0)
        ImageDraw.Draw(shape).rounded_rectangle(box, radius=(box[2] - box[0]) / 2, fill=255)
        ImageDraw.Draw(hole).rounded_rectangle(inner, radius=(inner[2] - inner[0]) / 2, fill=255)
        paint = Image.new("RGBA", (R, R), stops[-1][1] + (0,))
        paint.paste(vertical((box[2] - box[0], box[3] - box[1]), stops), (box[0], box[1]))
        paint.putalpha(ImageChops.multiply(paint.getchannel("A"), shape))
        if glow:
            soft = paint.filter(ImageFilter.GaussianBlur(20 * k))
            soft.putalpha(soft.getchannel("A").point(lambda v: round(v * glow)))
            tile.alpha_composite(soft)
        tile.paste(back, (0, 0), shape)
        tile.alpha_composite(paint)
        tile.paste(vertical((R, R), [(0, mix(top, bottom, .3), 1), (1, bottom, 1)]) if glow else back, (0, 0), hole)

    mask = squircle(R, inset)
    rim = ImageChops.subtract(mask, squircle(R, inset + 1.5 * R / 512)).point(lambda v: round(v * .16))
    tile.paste(Image.new("RGBA", (R, R), WHITE + (255,)), (0, 0), rim)
    tile.putalpha(mask)
    return tile.resize((size, size), Image.LANCZOS)


def make(name):
    big = draw(name, 512)
    big.save(OUT / f"{name}.png")
    sizes = [draw(name, s) for s in ICO_SIZES]
    sizes[-1].save(OUT / f"{name}.ico", sizes=[(s, s) for s in ICO_SIZES], append_images=sizes[:-1])
    if name == "default":
        big.save(ROOT / "build" / "icon.png")
        big.save(ROOT / "docs" / "images" / "icon.png")
        draw(name, 96).save(ROOT / "renderer" / "icon.png")   # the sidebar shows it at 30 px


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(4) as pool:
        list(pool.map(make, VARIANTS))
    print(f"{len(VARIANTS)} icons written to {OUT}")
