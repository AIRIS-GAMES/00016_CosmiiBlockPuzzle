"""iOS のアプリアイコンと起動画面（スプラッシュ）を作る。

   python tools/build-ios-assets.py   （npm run ios:assets）

・アイコン：Asset/ios/app-icon.png（1024px の元絵）を、App Store が受け付ける
  「透明度なし（RGB）・1024px」にして AppIcon.appiconset/AppIcon-1024.png へ書き出す。
  App Store はアルファチャンネル付きのアイコンをはじくので、ここで必ず外す。
・スプラッシュ：空色のグラデーション＋雲＋5体の Cosmii。
  起動画面は scaleAspectFill（はみ出しを切る）なので、絵は中央の縦長の範囲に収める。
"""
import json
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
ICON_SRC = ROOT / "Asset" / "ios" / "app-icon.png"
ICON_DIR = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "AppIcon.appiconset"
ICON_NAME = "AppIcon-1024.png"
SPLASH_DIR = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "Splash.imageset"
SPLASH_NAMES = ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png")
CHARA = ["blue", "green", "red", "pink", "purpule"]  # 並び順（真ん中が red）

SKY_TOP = (108, 203, 239)
SKY_BOTTOM = (210, 244, 252)


def write_json(path: Path, data: dict) -> None:
    path.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


def make_icon() -> None:
    src = Image.open(ICON_SRC)
    if src.size != (1024, 1024):
        src = src.resize((1024, 1024), Image.Resampling.LANCZOS)
    # 透明な部分があれば白で埋めてからアルファチャンネルを外す
    rgba = src.convert("RGBA")
    flat = Image.new("RGB", rgba.size, (255, 255, 255))
    flat.paste(rgba, mask=rgba.getchannel("A"))
    ICON_DIR.mkdir(parents=True, exist_ok=True)
    for old in ICON_DIR.glob("*.png"):
        if old.name != ICON_NAME:
            old.unlink()
    flat.save(ICON_DIR / ICON_NAME, optimize=True)
    write_json(ICON_DIR / "Contents.json", {
        "images": [{"filename": ICON_NAME, "idiom": "universal", "platform": "ios", "size": "1024x1024"}],
        "info": {"author": "xcode", "version": 1},
    })


def sky(size: int) -> Image.Image:
    grad = Image.new("RGB", (1, size))
    for y in range(size):
        t = y / (size - 1)
        grad.putpixel((0, y), tuple(round(a + (b - a) * t) for a, b in zip(SKY_TOP, SKY_BOTTOM)))
    return grad.resize((size, size)).convert("RGBA")


def cloud(draw: ImageDraw.ImageDraw, cx: float, cy: float, s: float) -> None:
    for dx, dy, r in ((-1.0, 0.15, 0.55), (-0.35, -0.25, 0.75), (0.45, -0.1, 0.62), (1.05, 0.2, 0.45)):
        draw.ellipse((cx + (dx - r) * s, cy + (dy - r) * s, cx + (dx + r) * s, cy + (dy + r) * s), fill=(255, 255, 255, 235))
    draw.rounded_rectangle((cx - 1.5 * s, cy, cx + 1.5 * s, cy + 0.6 * s), radius=int(0.3 * s), fill=(255, 255, 255, 235))


def make_splash() -> None:
    size = 2732
    base = sky(size)
    layer = Image.new("RGBA", base.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(layer, "RGBA")
    cloud(d, 900, 700, 150)
    cloud(d, 1900, 960, 110)
    cloud(d, 1250, 1950, 210)
    # 下の雲の床
    for i in range(9):
        x = i * size / 8
        d.ellipse((x - 260, 2300, x + 260, 2820), fill=(255, 255, 255, 245))
    d.rectangle((0, 2560, size, size), fill=(255, 255, 255, 245))
    base.alpha_composite(layer.filter(ImageFilter.GaussianBlur(2)))

    # 5体の Cosmii（中央 1100px ほどに収める）
    charas = []
    for name in CHARA:
        im = Image.open(ROOT / "Asset" / f"chara-{name}.png").convert("RGBA")
        w = 300 if name == "red" else 240
        charas.append(im.resize((w, w), Image.Resampling.LANCZOS))
    total = sum(c.width for c in charas) - 4 * 50
    x = (size - total) // 2
    floor = 1500
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    for c in charas:
        sh = Image.new("RGBA", c.size, (40, 110, 160, 70))
        sh.putalpha(c.getchannel("A").point(lambda v: v * 70 // 255))
        shadow.alpha_composite(sh, (x + 8, floor - c.height + 18))
        x += c.width - 50
    base.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(10)))
    x = (size - total) // 2
    for c in charas:
        base.alpha_composite(c, (x, floor - c.height))
        x += c.width - 50

    out = base.convert("RGB")
    for name in SPLASH_NAMES:
        out.save(SPLASH_DIR / name, optimize=True)
    write_json(SPLASH_DIR / "Contents.json", {
        "images": [
            {"filename": SPLASH_NAMES[0], "idiom": "universal", "scale": "1x"},
            {"filename": SPLASH_NAMES[1], "idiom": "universal", "scale": "2x"},
            {"filename": SPLASH_NAMES[2], "idiom": "universal", "scale": "3x"},
        ],
        "info": {"author": "xcode", "version": 1},
    })


make_icon()
make_splash()
print("iOS app icon and splash assets generated")
