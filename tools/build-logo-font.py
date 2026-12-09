"""ロゴ用フォント fonts/hachimaru-logo.woff2 を作る（ロゴの文字だけを切り出す）。
   元: Hachi Maru Pop（SIL OFL 1.1, fonts/HachiMaruPop-OFL.txt）
   npm pack @fontsource/hachi-maru-pop で取れる package/files を指定する:
   python tools/build-logo-font.py <package/files のフォルダ>
   ロゴの文字（src/title.ts の LOGO_WORD / LOGO_SUB）や能力の名前（src/skills.ts）を変えたら作り直すこと。
"""
import glob, os, sys, tempfile
from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

TEXT = "Cosmiiブロックパズル" + "ばくはつひろがれいれかえへんしんももいろ！"  # ロゴ＋能力のカットインの文字
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1]
need = set(TEXT)
parts = []
tmp = tempfile.mkdtemp()
for f in sorted(glob.glob(os.path.join(src, "hachi-maru-pop-*-400-normal.woff2"))):
    cmap = TTFont(f).getBestCmap()
    got = "".join(c for c in need if ord(c) in cmap)
    if not got:
        continue
    need -= set(got)
    out = os.path.join(tmp, f"{len(parts)}.ttf")
    opts = subset.Options(); opts.flavor = None
    font = TTFont(f); sub = subset.Subsetter(opts); sub.populate(text=got); sub.subset(font)
    font.flavor = None; font.save(out); parts.append(out)
if need:
    sys.exit(f"見つからない文字: {''.join(sorted(need))}")
merged = Merger().merge(parts)
merged.flavor = "woff2"
dst = os.path.join(ROOT, "fonts", "hachimaru-logo.woff2")
merged.save(dst)
print(f"{dst} ({os.path.getsize(dst)} bytes)")
