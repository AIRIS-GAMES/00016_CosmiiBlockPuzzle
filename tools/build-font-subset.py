"""ゲーム内の文字だけを含む丸ゴシック（M PLUS Rounded 1c）を作る。

   npm pack @fontsource/m-plus-rounded-1c && tar xzf fontsource-m-plus-rounded-1c-*.tgz
   python tools/build-font-subset.py path/to/package

index.html と src/*.ts に出てくる文字 + ASCII + ひらがな・カタカナ全部を含める。
プレイヤー名など、それ以外の文字は端末のフォント（ヒラギノ丸ゴ等）で表示される。
フォントは SIL Open Font License 1.1（fonts/OFL.txt）。
"""
from __future__ import annotations

import glob
import os
import re
import sys

from fontTools import subset
from fontTools.merge import Merger
from fontTools.ttLib import TTFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "fonts")
WEIGHTS = ("800", "900")


def wanted_chars() -> set[int]:
    chars: set[int] = set(range(0x20, 0x7F))
    chars |= set(range(0x3040, 0x30FF + 1))  # ひらがな・カタカナ
    chars |= {ord(c) for c in "ー〜・、。「」『』！？（）／：＋−×★☆♪♡…％～→←↑↓◎○●▶◀"}
    files = [os.path.join(ROOT, "index.html")] + glob.glob(os.path.join(ROOT, "src", "*.ts"))
    for path in files:
        with open(path, encoding="utf-8") as f:
            text = f.read()
        if path.endswith(".ts"):
            # コメントは除き、文字列リテラルの中だけを拾う
            text = re.sub(r"/\*.*?\*/", "", text, flags=re.S)
            text = re.sub(r"(?m)//.*$", "", text)
            literals = re.findall(r"'([^'\n]*)'|`([^`]*)`|\"([^\"\n]*)\"", text)
            text = "".join("".join(t) for t in literals)
        chars |= {ord(c) for c in text if ord(c) >= 0x20}
    return chars


def build(pkg: str, weight: str, chars: set[int]) -> None:
    parts: list[str] = []
    tmp = os.path.join(OUT, f".tmp-{weight}")
    os.makedirs(tmp, exist_ok=True)
    for path in sorted(glob.glob(os.path.join(pkg, "files", f"m-plus-rounded-1c-*-{weight}-normal.woff2"))):
        font = TTFont(path)
        have = set(font.getBestCmap() or {})
        need = have & chars
        if not need:
            continue
        opts = subset.Options()
        opts.flavor = None
        opts.layout_features = ["*"]
        opts.name_IDs = ["*"]
        opts.notdef_outline = True
        sub = subset.Subsetter(opts)
        sub.populate(unicodes=need)
        sub.subset(font)
        out = os.path.join(tmp, os.path.basename(path).replace(".woff2", ".ttf"))
        font.flavor = None
        font.save(out)
        parts.append(out)
    merged = Merger().merge(parts)
    merged.flavor = "woff2"
    dst = os.path.join(OUT, f"cosmii-rounded-{weight}.woff2")
    merged.save(dst)
    for p in parts:
        os.remove(p)
    os.rmdir(tmp)
    print(f"-> fonts/{os.path.basename(dst)} ({os.path.getsize(dst) // 1024} KB, {len(parts)} parts)")


def main() -> None:
    if len(sys.argv) < 2:
        sys.exit("usage: python tools/build-font-subset.py path/to/@fontsource/m-plus-rounded-1c")
    os.makedirs(OUT, exist_ok=True)
    chars = wanted_chars()
    print(f"{len(chars)} chars")
    for w in WEIGHTS:
        build(sys.argv[1], w, chars)


if __name__ == "__main__":
    main()
