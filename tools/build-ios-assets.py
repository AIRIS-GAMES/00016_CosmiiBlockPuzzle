from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "Asset" / "red.png"
ICON = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "AppIcon.appiconset" / "AppIcon-512@2x.png"
SPLASH_DIR = ROOT / "ios" / "App" / "App" / "Assets.xcassets" / "Splash.imageset"


def rounded_rect_mask(size: int, radius: int) -> Image.Image:
    mask = Image.new("L", (size, size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, size, size), radius=radius, fill=255)
    return mask


def paste_center(base: Image.Image, img: Image.Image, y_offset: int = 0) -> None:
    x = (base.width - img.width) // 2
    y = (base.height - img.height) // 2 + y_offset
    base.alpha_composite(img, (x, y))


def make_background(size: int) -> Image.Image:
    bg = Image.new("RGBA", (size, size), "#f4eadc")
    draw = ImageDraw.Draw(bg, "RGBA")
    draw.ellipse((size * 0.08, size * 0.1, size * 0.34, size * 0.36), fill=(255, 250, 242, 155))
    draw.ellipse((size * 0.64, size * 0.66, size * 0.94, size * 0.96), fill=(235, 197, 144, 105))
    draw.ellipse((size * 0.62, size * 0.08, size * 0.9, size * 0.36), fill=(255, 183, 94, 115))
    draw.rounded_rectangle(
        (size * 0.08, size * 0.08, size * 0.92, size * 0.92),
        radius=int(size * 0.17),
        outline=(214, 139, 54, 190),
        width=max(6, size // 42),
    )
    return bg


def make_icon() -> None:
    src = Image.open(SRC).convert("RGBA")
    base = make_background(1024)
    tile = src.resize((720, 720), Image.Resampling.LANCZOS)
    shadow = Image.new("RGBA", base.size, (0, 0, 0, 0))
    shadow_tile = Image.new("RGBA", tile.size, (124, 77, 39, 92))
    shadow_tile.putalpha(tile.getchannel("A"))
    paste_center(shadow, shadow_tile, 28)
    shadow = shadow.filter(ImageFilter.GaussianBlur(20))
    base.alpha_composite(shadow)
    paste_center(base, tile, -10)
    base.putalpha(rounded_rect_mask(1024, 220))
    ICON.parent.mkdir(parents=True, exist_ok=True)
    base.save(ICON)


def make_splash() -> None:
    src = Image.open(SRC).convert("RGBA").resize((820, 820), Image.Resampling.LANCZOS)
    for filename in ("splash-2732x2732.png", "splash-2732x2732-1.png", "splash-2732x2732-2.png"):
        base = make_background(2732)
        glow = Image.new("RGBA", base.size, (0, 0, 0, 0))
        draw = ImageDraw.Draw(glow, "RGBA")
        draw.ellipse((820, 760, 1912, 1852), fill=(255, 171, 80, 90))
        glow = glow.filter(ImageFilter.GaussianBlur(44))
        base.alpha_composite(glow)
        paste_center(base, src, -24)
        base.save(SPLASH_DIR / filename)


make_icon()
make_splash()
print("iOS app icon and splash assets generated")
