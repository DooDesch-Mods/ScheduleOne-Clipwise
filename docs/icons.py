"""Draw the page's icons: Lucide SVGs as white PNGs, plus the pen's rule. The page tints them with `color`.

    python docs/icons.py --lucide ../Workspace/tools/icongen/node_modules/lucide-static/icons

Needs Chrome and Pillow. Writes into Assets/clipwise.
"""
import argparse
import math
import os
import re
import subprocess
import tempfile

from PIL import Image, ImageDraw

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.normpath(os.path.join(HERE, "..", "Assets", "clipwise"))
CHROME = r"C:\Program Files\Google\Chrome\Application\chrome.exe"
CELL = 72

# file name -> (Lucide name, filled)
ICONS = {
    "back": ("arrow-left", False),
    "find": ("search", False),
    "star": ("star", True),
    "star-line": ("star", False),
    "sort": ("arrow-down-narrow-wide", False),
    "tiles": ("layout-grid", False),
    "rows": ("list", False),
    "cross": ("x", False),
    "buds": ("sprout", False),
    "time": ("clock", False),
    "value": ("dollar-sign", False),
    "buy": ("shopping-cart", False),
    "type": ("leaf", False),
}


def icons(folder):
    cells = []
    for name, filled in ICONS.values():
        with open(os.path.join(folder, name + ".svg"), encoding="utf-8") as f:
            svg = f.read()
        svg = svg.replace('width="24"', 'width="%d"' % CELL).replace('height="24"', 'height="%d"' % CELL)
        svg = re.sub(r'stroke-width="[^"]+"', 'stroke-width="2.5"', svg)
        if filled:
            svg = svg.replace('fill="none"', 'fill="currentColor"')
        cells.append(svg)
    html = ('<body style="margin:0;color:#fff;background:transparent;display:flex">' + "".join(cells) + "</body>")
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as tmp:
        page = os.path.join(tmp, "sheet.html")
        shot = os.path.join(tmp, "sheet.png")
        with open(page, "w", encoding="utf-8") as f:
            f.write(html)
        subprocess.run([CHROME, "--headless=new", "--user-data-dir=" + os.path.join(tmp, "profile"),
                        "--default-background-color=00000000", "--hide-scrollbars", "--force-device-scale-factor=1",
                        "--window-size=%d,%d" % (CELL * len(ICONS), CELL), "--screenshot=" + shot,
                        "file:///" + page.replace("\\", "/")], check=True, capture_output=True)
        sheet = Image.open(shot).convert("RGBA")
    for i, name in enumerate(ICONS):
        alpha = sheet.crop((i * CELL, 0, (i + 1) * CELL, CELL)).getchannel("A")
        if not alpha.getbbox():
            raise SystemExit("FAIL " + name + " came out empty")
        icon = Image.new("RGBA", (CELL, CELL), (255, 255, 255, 0))
        icon.putalpha(alpha)
        icon.save(os.path.join(OUT, name + ".png"))


def rule():
    """A line drawn by hand: it wanders by two pixels and thins out at both ends."""
    w, h, up = 740, 20, 4
    big = Image.new("L", (w * up, h * up), 0)
    pen = ImageDraw.Draw(big)
    for x in range(w * up):
        t = x / (w * up)
        y = h * up / 2 + up * (2.2 * math.sin(t * 9.0 + 0.6) + 1.1 * math.sin(t * 23.0))
        r = up * (2.6 + 0.5 * math.sin(t * 15.0)) * min(1.0, 0.45 + 14 * min(t, 1 - t))
        pen.ellipse((x - r, y - r, x + r, y + r), fill=255)
    line = Image.new("RGBA", (w, h), (255, 255, 255, 0))
    line.putalpha(big.resize((w, h), Image.LANCZOS))
    line.save(os.path.join(OUT, "rule.png"))


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--lucide", required=True)
    icons(ap.parse_args().lucide)
    rule()
    print("PASS " + str(len(ICONS) + 1) + " pictures in " + OUT)
