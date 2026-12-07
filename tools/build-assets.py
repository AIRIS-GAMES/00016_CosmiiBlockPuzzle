"""Asset/ の元画像から、ゲームが読む 256px 版を Asset/opt/ へ生成する。
   python tools/build-assets.py
"""
import glob
import os

from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = os.path.join(ROOT, "Asset")
DST = os.path.join(SRC, "opt")

os.makedirs(DST, exist_ok=True)
for p in sorted(glob.glob(os.path.join(SRC, "*.[pP][nN][gG]"))):
    if os.path.isdir(p):
        continue
    name = os.path.splitext(os.path.basename(p))[0].lower()
    im = Image.open(p).convert("RGBA")
    im.thumbnail((256, 256), Image.LANCZOS)
    out = os.path.join(DST, name + ".png")
    im.save(out, "PNG", optimize=True)
    print(f"{os.path.basename(p)} -> opt/{name}.png  ({os.path.getsize(out) // 1024} KB)")

# タイトルで下から大きくのぞくジトメ用の高解像度版（画面幅より大きく出すため）
BIG = {"chara-blue": ("peek-blue", 640)}
for src_name, (dst_name, size) in BIG.items():
    p = os.path.join(SRC, src_name + ".png")
    if not os.path.exists(p):
        continue
    im = Image.open(p).convert("RGBA")
    im.thumbnail((size, size), Image.LANCZOS)
    out = os.path.join(DST, dst_name + ".png")
    im.save(out, "PNG", optimize=True)
    print(f"{src_name}.png -> opt/{dst_name}.png  ({os.path.getsize(out) // 1024} KB)")
