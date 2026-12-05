"""Asset/cosmii/ のキャラ画像から、ゲームが使うタイル画像を Asset/ へ生成する。

   python tools/build-cosmii-tiles.py   # Asset/*.png を作る
   python tools/build-assets.py         # Asset/opt/ の 256px 版を作る

キャラごとに 4 枚作る。
  chara-<color>.png    キャラ単体（カードなし。タイトル画面用）
  <color>.png          通常（キャラ色の角丸カード）
  rainbow-<color>.png  揃うとき（虹色のカード＋キラキラ）
  gray-<color>.png     ゲームオーバー／置けない（灰色カード＋白黒キャラ）
rainbow.png / gray.png は色が分からない場面の予備（pink を使う）。
"""
from __future__ import annotations

import colorsys
import math
import os

from PIL import Image, ImageChops, ImageDraw, ImageEnhance, ImageFilter, ImageOps

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_DIR = os.path.join(ROOT, "Asset", "cosmii")
DST_DIR = os.path.join(ROOT, "Asset")

SIZE = 1024
INSET = 36          # カードの外側の余白
RADIUS = 200        # カードの角丸
BORDER = 30         # カードの枠の太さ
CHAR_BOX = 760      # キャラを収める正方形
OUTLINE = 0         # キャラの周りの白フチの太さ。0 でフチなし（元の絵のまま）
CHAR_DY = 18        # キャラを少し下げる（耳や飾りの分）

# 色キー → (カード上側, カード下側, 枠)
PALETTE: dict[str, tuple[tuple[int, int, int], tuple[int, int, int], tuple[int, int, int]]] = {
    "pink":    ((255, 226, 240), (255, 196, 224), (240, 110, 170)),
    "blue":    ((222, 242, 255), (182, 224, 255), (52, 150, 230)),
    "green":   ((240, 252, 214), (214, 240, 160), (120, 178, 40)),
    "red":     ((255, 214, 210), (255, 160, 160), (214, 30, 48)),
    "purpule": ((246, 226, 255), (228, 190, 252), (162, 84, 220)),
}


def remove_specks(im: Image.Image) -> Image.Image:
    """本体から離れた小さな点（背景抜きの取り残し）を消す"""
    try:
        import numpy as np
        from scipy import ndimage
    except ImportError:
        return im
    arr = np.array(im)
    mask = arr[:, :, 3] > 24
    labels, n = ndimage.label(mask)
    if n <= 1:
        return im
    sizes = ndimage.sum(mask, labels, range(1, n + 1))
    keep_min = sizes.max() * 0.002  # 本体の 0.2% 未満は捨てる
    drop = np.isin(labels, [i + 1 for i, sz in enumerate(sizes) if sz < keep_min])
    # 薄い縁も含めて消すため少し膨らませる
    drop = ndimage.binary_dilation(drop, iterations=2) & ~np.isin(labels, [i + 1 for i, sz in enumerate(sizes) if sz >= keep_min])
    arr[drop, 3] = 0
    return Image.fromarray(arr)


def load_character(color: str) -> Image.Image:
    im = remove_specks(Image.open(os.path.join(SRC_DIR, f"{color}.png")).convert("RGBA"))
    alpha = im.split()[3].point(lambda v: 255 if v > 24 else 0)
    bbox = alpha.getbbox()
    if bbox:
        im = im.crop(bbox)
    scale = CHAR_BOX / max(im.width, im.height)
    return im.resize((round(im.width * scale), round(im.height * scale)), Image.Resampling.LANCZOS)


def card_mask() -> Image.Image:
    mask = Image.new("L", (SIZE, SIZE), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (INSET, INSET, SIZE - INSET, SIZE - INSET), radius=RADIUS, fill=255
    )
    return mask


def inner_mask() -> Image.Image:
    mask = Image.new("L", (SIZE, SIZE), 0)
    i = INSET + BORDER
    ImageDraw.Draw(mask).rounded_rectangle(
        (i, i, SIZE - i, SIZE - i), radius=RADIUS - BORDER, fill=255
    )
    return mask


def vertical_gradient(top, bottom) -> Image.Image:
    grad = Image.new("RGBA", (1, SIZE))
    for y in range(SIZE):
        t = y / (SIZE - 1)
        grad.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(top, bottom)) + (255,))
    return grad.resize((SIZE, SIZE))


def rainbow_gradient(sat: float, val: float, offset: float = 0.0) -> Image.Image:
    """左上→右下へ色相が回る虹色"""
    small = 128
    im = Image.new("RGBA", (small, small))
    for y in range(small):
        for x in range(small):
            h = ((x + y) / (2 * small) + offset) % 1.0
            r, g, b = colorsys.hsv_to_rgb(h, sat, val)
            im.putpixel((x, y), (round(r * 255), round(g * 255), round(b * 255), 255))
    return im.resize((SIZE, SIZE), Image.Resampling.BICUBIC)


def compose_card(fill: Image.Image, border: Image.Image) -> Image.Image:
    card = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    card.paste(border, (0, 0), card_mask())
    card.paste(fill, (0, 0), inner_mask())
    # 上半分にうっすら光沢
    gloss = Image.new("L", (SIZE, SIZE), 0)
    i = INSET + BORDER + 24
    ImageDraw.Draw(gloss).rounded_rectangle(
        (i, i, SIZE - i, SIZE // 2 - 20), radius=RADIUS - BORDER - 24, fill=70
    )
    gloss = gloss.filter(ImageFilter.GaussianBlur(28))
    gloss = ImageChops.multiply(gloss, inner_mask())
    white = Image.new("RGBA", (SIZE, SIZE), (255, 255, 255, 255))
    card.paste(white, (0, 0), gloss)
    return card


def glitch_strips(char: Image.Image, pos: tuple[int, int]) -> Image.Image:
    """キャラの右側に、シアン/マゼンタのずれ（バグ表現）を数本だけ入れる"""
    layer = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    sil = Image.new("L", (SIZE, SIZE), 0)
    sil.paste(char.split()[3], pos)
    strips = Image.new("L", (SIZE, SIZE), 0)
    d = ImageDraw.Draw(strips)
    x0 = SIZE // 2 + 120
    for y, h in ((330, 22), (470, 14), (610, 26)):
        d.rectangle((x0, y, SIZE, y + h), fill=255)
    for dx, rgb in ((14, (34, 227, 255)), (-14, (255, 63, 164))):
        m = ImageChops.multiply(ImageChops.offset(sil, dx, 0), strips)
        layer.paste(Image.new("RGBA", (SIZE, SIZE), rgb + (255,)), (0, 0), m.point(lambda v: v * 0.85))
    return layer


def shadow_for(char: Image.Image, pos: tuple[int, int], opacity: int) -> Image.Image:
    sh = Image.new("L", (SIZE, SIZE), 0)
    sh.paste(char.split()[3], (pos[0] + 8, pos[1] + 16))
    sh = sh.filter(ImageFilter.GaussianBlur(14)).point(lambda v: v * opacity // 255)
    layer = Image.new("RGBA", (SIZE, SIZE), (20, 20, 50, 0))
    layer.putalpha(sh)
    return layer


def sparkle(draw: ImageDraw.ImageDraw, cx: float, cy: float, r: float) -> None:
    pts = []
    for k in range(8):
        ang = math.pi / 4 * k - math.pi / 2
        rr = r if k % 2 == 0 else r * 0.28
        pts.append((cx + rr * math.cos(ang), cy + rr * math.sin(ang)))
    draw.polygon(pts, fill=(255, 255, 255, 240))


def white_outline(char: Image.Image, pos: tuple[int, int], rgb=(255, 255, 255)) -> Image.Image:
    """キャラの形を少し太らせた白い影（シール風のフチ）"""
    sil = Image.new("L", (SIZE, SIZE), 0)
    sil.paste(char.split()[3].point(lambda v: 255 if v > 40 else 0), pos)
    sil = sil.filter(ImageFilter.MaxFilter(OUTLINE * 2 + 1)).filter(ImageFilter.GaussianBlur(1.5))
    layer = Image.new("RGBA", (SIZE, SIZE), rgb + (0,))
    layer.putalpha(sil)
    return layer


def place_character(base: Image.Image, char: Image.Image, glitch: bool = False, shadow: int = 70,
                    outline=(255, 255, 255)) -> None:
    pos = ((SIZE - char.width) // 2, (SIZE - char.height) // 2 + CHAR_DY)
    if OUTLINE > 0:
        outer = white_outline(char, pos, outline)
        base.alpha_composite(shadow_for(outer, (0, 0), shadow))
        base.alpha_composite(outer)
    else:
        base.alpha_composite(shadow_for(char, pos, shadow))
    if glitch:
        base.alpha_composite(glitch_strips(char, pos))
    base.alpha_composite(char, pos)


def make_normal(color: str, char: Image.Image) -> Image.Image:
    top, bottom, edge = PALETTE[color]
    base = compose_card(vertical_gradient(top, bottom), Image.new("RGBA", (SIZE, SIZE), edge + (255,)))
    place_character(base, char)
    return base


def make_rainbow(char: Image.Image) -> Image.Image:
    base = compose_card(rainbow_gradient(0.38, 1.0), rainbow_gradient(0.85, 0.98, 0.15))
    place_character(base, char)
    d = ImageDraw.Draw(base)
    for cx, cy, r in ((150, 170, 46), (880, 210, 34), (860, 840, 44), (170, 830, 30), (520, 120, 24)):
        sparkle(d, cx, cy, r)
    return base


def make_gray(char: Image.Image) -> Image.Image:
    base = compose_card(
        vertical_gradient((150, 150, 156), (112, 112, 120)),
        Image.new("RGBA", (SIZE, SIZE), (78, 78, 86, 255)),
    )
    alpha = char.split()[3]
    g = ImageOps.grayscale(char.convert("RGB"))
    g = ImageEnhance.Contrast(g.convert("RGB")).enhance(0.75)
    g = ImageEnhance.Brightness(g).enhance(0.88).convert("RGBA")
    g.putalpha(alpha)
    place_character(base, g, shadow=50, outline=(214, 214, 220))
    return base


def make_chara(char: Image.Image) -> Image.Image:
    """カードなしのキャラ単体（タイトル画面などで使う）。正方形の中央に置く"""
    side = 640
    scale = side / max(char.width, char.height)
    c = char.resize((round(char.width * scale), round(char.height * scale)), Image.Resampling.LANCZOS)
    out = Image.new("RGBA", (side, side), (0, 0, 0, 0))
    out.alpha_composite(c, ((side - c.width) // 2, (side - c.height) // 2))
    return out


def save(im: Image.Image, name: str) -> None:
    out = os.path.join(DST_DIR, f"{name}.png")
    im.save(out, "PNG", optimize=True)
    print(f"-> Asset/{name}.png")


def main() -> None:
    for color in PALETTE:
        char = load_character(color)
        save(make_chara(char), f"chara-{color}")
        save(make_normal(color, char), color)
        save(make_rainbow(char), f"rainbow-{color}")
        save(make_gray(char), f"gray-{color}")
    fallback = load_character("pink")
    save(make_rainbow(fallback), "rainbow")
    save(make_gray(fallback), "gray")


if __name__ == "__main__":
    main()
