"""
The site's typeface.  Run with:  python3 scripts/make-font.py
(needs: pip install fonttools brotli. Only if the lettering itself changes.)

The team logo is lettered in a wide geometric sans. Of the ~1,250 sans and
display fonts on Google Fonts, Nunito Sans at its widest is the closest match
to the logo's own letters. This takes that font, keeps only the wide form (so
nothing on the site can come out narrower than the logo) and redraws the five
letters that differed most, to the logo's measurements:

  M  the middle comes all the way down to the baseline
  A  lower crossbar, a little narrower
  E L T  wider arms

In:   node_modules/@fontsource-variable/nunito-sans (SIL Open Font License)
Out:  src/assets/fonts/maelstrom-sans.woff2, weights 200 to 1000
      src/assets/fonts/OFL.txt, the licence, which has to travel with it
"""
import math
import pathlib
import shutil

from fontTools.ttLib import TTFont
from fontTools.ttLib.tables._g_l_y_f import GlyphCoordinates
from fontTools.ttLib.tables.TupleVariation import TupleVariation
from fontTools.varLib import instancer
from fontTools.varLib.iup import iup_delta

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / 'node_modules/@fontsource-variable/nunito-sans'
OUT = ROOT / 'src/assets/fonts'

font = TTFont(SRC / 'files/nunito-sans-latin-wdth-normal.woff2')
font = instancer.instantiateVariableFont(font, {'wdth': 125})
glyf, gvar, hmtx, cmap = font['glyf'], font['gvar'], font['hmtx'], font.getBestCmap()
CAP = font['OS/2'].sCapHeight


def masters(name):
    """The outline (plus the four spacing points) at the lightest, middle and heaviest weight."""
    base, ctrl = glyf._getCoordinatesAndControls(name, hmtx.metrics)
    ends = list(ctrl.endPts)
    out = {0: [tuple(p) for p in base], 0.5: [tuple(p) for p in base], 1: [tuple(p) for p in base]}
    for var in gvar.variations[name]:
        lo, peak, hi = var.axes['wght']
        deltas = iup_delta(var.coordinates, base, ends) if None in var.coordinates else var.coordinates
        for at in (0.5, 1):
            k = 1 if at == peak else max(0, (at - lo) / (peak - lo)) if at < peak else max(0, (hi - at) / (hi - peak))
            out[at] = [(x + dx * k, y + dy * k) for (x, y), (dx, dy) in zip(out[at], deltas)]
    return out


def redraw(ch, shape, wider=0):
    """Pass each weight's outline through `shape`, and write the glyph back. `wider` is added to its spacing."""
    name = cmap[ord(ch)]
    new = {at: [(round(x), round(y)) for x, y in shape([list(p) for p in pts])] for at, pts in masters(name).items()}
    glyph = glyf[name]
    glyph.coordinates = GlyphCoordinates(new[0][:-4])
    glyph.recalcBounds(glyf)
    hmtx[name] = (hmtx[name][0] + wider, glyph.xMin)
    gvar.variations[name] = [
        TupleVariation({'wght': span}, [(a - c, b - d) for (a, b), (c, d) in zip(new[at], new[0])])
        for at, span in ((0.5, (0, 0.5, 1)), (1, (0.5, 1, 1)))
    ]


def m(p):
    def leg(top, foot, inner, notch):
        # One diagonal, `top` to `foot`: same thickness as before, but its foot now stands on the baseline.
        flip = 1 if p[foot][0] > p[top][0] else -1
        run = abs(p[foot][0] - p[top][0])
        dx, dy = p[notch][0] - p[top][0], p[top][1] - p[notch][1]
        thick = abs((p[foot][0] - p[top][0]) * dy - (p[top][1] - p[foot][1]) * dx) / math.hypot(dx, dy)
        lo, hi = 0.2, 20
        for _ in range(60):
            slope = (lo + hi) / 2
            if (p[top][1] - slope * run) / math.hypot(1, slope) > thick:
                lo = slope
            else:
                hi = slope
        p[notch][1] = p[top][1] - slope * abs(p[notch][0] - p[top][0])
        p[foot][1] = 0
        at = slope * flip * (p[foot][0] - p[inner][0])
        p[inner][1] = at
        p[inner + (1 if inner == 13 else -1)][1] = at
    leg(2, 12, 13, 3)
    leg(5, 11, 10, 4)
    return p


def a(p, drop=0.082 * CAP, narrow=0.95):
    def along(i, j, y):  # x at height y on the line through points i and j
        (x1, y1), (x2, y2) = p[i], p[j]
        return x1 + (x2 - x1) * (y - y1) / (y2 - y1)
    # (point on the leg's edge, the edge's other end, the crossbar corner tucked into the leg)
    for on, end, tuck in ((5, 4, 6), (8, 9, 7), (11, 10, 12), (14, 15, 13)):
        inset = p[tuck][0] - along(on, end, p[tuck][1])
        y_on, y_tuck = p[on][1] - drop, p[tuck][1] - drop
        x_on, x_tuck = along(on, end, y_on), along(on, end, y_tuck) + inset
        p[on], p[tuck] = [x_on, y_on], [x_tuck, y_tuck]
    mid = (p[0][0] + p[3][0]) / 2
    return [[mid + (x - mid) * narrow - 18, y] for x, y in p[:-4]] + p[-4:]


def arms(points, by):
    return lambda p: [[x + (by if i in points else 0), y] for i, (x, y) in enumerate(p)]


redraw('M', m)
redraw('A', a, wider=-36)
redraw('E', arms({2, 3, 6, 7, 10, 11}, 64), wider=64)
redraw('L', arms({4, 5}, 56), wider=56)
redraw('T', lambda p: [[x + (0 if i in (2, 3) else 44 if i in (4, 5) else 22), y] if i < 8 else [x, y] for i, (x, y) in enumerate(p)], wider=44)

# A changed font has to carry its own name.
NAMES = {1: 'Maelstrom Sans', 3: 'Maelstrom Sans, modified from Nunito Sans', 4: 'Maelstrom Sans', 6: 'MaelstromSans', 16: 'Maelstrom Sans', 25: 'MaelstromSans'}
for rec in font['name'].names:
    if rec.nameID in NAMES:
        rec.string = NAMES[rec.nameID]

OUT.mkdir(parents=True, exist_ok=True)
font.flavor = 'woff2'
font.save(OUT / 'maelstrom-sans.woff2')
notice = 'Maelstrom Sans is a modified version of Nunito Sans: wide form only, with M, A, E, L and T redrawn.\n\n'
(OUT / 'OFL.txt').write_text(notice + (SRC / 'LICENSE').read_text())
print('src/assets/fonts/maelstrom-sans.woff2', (OUT / 'maelstrom-sans.woff2').stat().st_size, 'bytes')
