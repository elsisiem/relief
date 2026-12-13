"""Plate DSL -> heightmap (mm) + feature-id map.

Heightmap: float32, mm above the base slab, row 0 = TOP edge of the plate (y = H), col 0 = left (x = 0),
pixel (r, c) centre at x = (c + .5) * res, y = H - (r + .5) * res.
"""
import math

import numpy as np
from matplotlib.path import Path
from scipy import ndimage

from . import braille

RES = 0.2            # mm / px
LINE_H = 1.0         # raised line height (mm)
LEADER_H = 0.9
TEX_H = 0.45         # texture element height
SOLID_H = 0.6
POINT_H = 1.2
# a point sitting on a line/curve is enlarged and raised well above the 1.0 mm line so a fingertip can tell it apart
ON_LINE_POINT_R = 2.5
ON_LINE_POINT_H = 2.0
# ADA 703.3 Braille geometry
DOT_D = 1.55         # base diameter 1.5-1.6
DOT_H = 0.75         # height 0.6-0.9
DOT_P = 2.4          # dot pitch in cell 2.3-2.5
CELL_P = 6.4         # cell pitch 6.1-7.6
LINE_P = 10.1        # line pitch 10-10.2
LABEL_HALF = DOT_P + DOT_D / 2      # half-height of a Braille line about its middle row
LEADER_GAP = 2.0
KEY_OVER = 8         # labels longer than this many cells become keys
BASE_T = 1.5         # STL base slab (mm)
TEXTURES = ("dots", "lines", "grid", "solid")


def _poly_circle(c, r, n=96):
    t = np.linspace(0, 2 * math.pi, n, endpoint=False)
    return [(c[0] + r * math.cos(a), c[1] + r * math.sin(a)) for a in t]


class Plate:
    def __init__(self, W=250.0, H=180.0, res=RES):
        self.W, self.H, self.res = float(W), float(H), float(res)
        self.nr, self.nc = int(round(self.H / res)), int(round(self.W / res))
        self.info = {"title": "", "kind": "other", "source": "", "keypoints": {}}
        self.ax = None
        self.items = []
        self.labels = []
        self.keys = {}
        self.expected = None
        self.tol = 0

    # ---------------- DSL ----------------
    def meta(self, title="", kind="other", source="", keypoints=None, **extra):
        self.info.update(title=title, kind=kind, source=source, keypoints=dict(keypoints or {}), **extra)

    def axes(self, x=(-1, 1), y=(-1, 1), box=(20, 20, 230, 160), ticks=1, tick_labels=None, name="axes"):
        self.ax = {"x": tuple(map(float, x)), "y": tuple(map(float, y)), "box": tuple(map(float, box))}
        (x0, x1), (y0, y1), (L, B, R, T) = self.ax["x"], self.ax["y"], self.ax["box"]
        ox = 0.0 if x0 <= 0 <= x1 else x0
        oy = 0.0 if y0 <= 0 <= y1 else y0
        X0, Y0 = self.mm(ox, oy)
        segs = [[(L, Y0), (R, Y0)], [(X0, B), (X0, T)]]
        dx, dy = (ticks, ticks) if not isinstance(ticks, (tuple, list)) else ticks
        tl = 1.5
        for d, lo, hi, axis in ((dx, x0, x1, "x"), (dy, y0, y1, "y")):
            if not d:
                continue
            k = math.ceil(lo / d - 1e-9)
            while k * d <= hi + 1e-9:
                v = k * d
                k += 1
                if axis == "x":
                    if abs(v - ox) < 1e-9:
                        continue
                    xm, _ = self.mm(v, oy)
                    segs.append([(xm, Y0 - tl), (xm, Y0 + tl)])
                else:
                    if abs(v - oy) < 1e-9:
                        continue
                    _, ym = self.mm(ox, v)
                    segs.append([(X0 - tl, ym), (X0 + tl, ym)])
        self.items.append({"kind": "axes", "name": name, "segs": segs, "width": 1.2})
        for v in (tick_labels or {}).get("x", []):
            xm, _ = self.mm(v, oy)
            self.label(_num(v), at=(xm, Y0 - tl - 4.2 - LABEL_HALF), anchor="center", key=False,
                       name=f"x tick {_num(v)}")
        for v in (tick_labels or {}).get("y", []):
            _, ym = self.mm(ox, v)
            self.label(_num(v), at=(X0 - tl - 4.2, ym), anchor="right", key=False, name=f"y tick {_num(v)}")

    def mm(self, x, y):
        if self.ax is None:
            raise ValueError("data coordinates need p.axes(...) first")
        (x0, x1), (y0, y1), (L, B, R, T) = self.ax["x"], self.ax["y"], self.ax["box"]
        return (L + (x - x0) / (x1 - x0) * (R - L), B + (y - y0) / (y1 - y0) * (T - B))

    def curve(self, f, x=None, width=1.2, n=800, name=None):
        if self.ax is None:
            raise ValueError("p.curve needs p.axes(...) first")
        a, b = x or self.ax["x"]
        y0, y1 = self.ax["y"]
        xs = np.linspace(a, b, n)
        ys = np.array([float(f(v)) for v in xs])
        ok = np.isfinite(ys) & (ys >= y0) & (ys <= y1)
        runs, cur = [], []
        for xi, yi, o in zip(xs, ys, ok):
            if o:
                cur.append(self.mm(xi, yi))
            elif cur:
                runs.append(cur)
                cur = []
        if cur:
            runs.append(cur)
        self.items.append({"kind": "curve", "name": name or "curve", "segs": [r for r in runs if len(r) > 1],
                           "width": width})

    def line(self, points, width=1.2, closed=False, data=False, name=None):
        pts = [self.mm(*q) if data else tuple(map(float, q)) for q in points]
        if closed:
            pts = pts + [pts[0]]
        self.items.append({"kind": "line", "name": name or f"line {len(self.items) + 1}", "segs": [pts],
                           "width": width})

    def area(self, polygon, texture="dots", outline=True, data=False, name=None):
        if texture is not None and texture not in TEXTURES:
            raise ValueError(f"texture must be one of {TEXTURES} or None")
        pts = [self.mm(*q) if data else tuple(map(float, q)) for q in polygon]
        self.items.append({"kind": "area", "name": name or f"area {len(self.items) + 1} ({texture})", "poly": pts,
                           "texture": texture, "outline": outline})

    def point(self, xy, r=1.5, data=False, name=None):
        c = self.mm(*xy) if data else tuple(map(float, xy))
        self.items.append({"kind": "point", "name": name or f"point at {c[0]:.0f},{c[1]:.0f}", "c": c,
                           "r": max(float(r), 1.5)})

    def label(self, text, at, leader_to=None, anchor="left", data=False, key=None, name=None):
        text = str(text)
        at = self.mm(*at) if data else tuple(map(float, at))
        if leader_to is not None and data:
            leader_to = self.mm(*leader_to)
        cells = braille.encode(text)
        on_plate, keyed = text, False
        if key is None and len(cells) > KEY_OVER:
            key = self._auto_key(text)
        if isinstance(key, str) and key:
            on_plate, keyed = key, True
            self.keys[key] = text
            cells = braille.encode(key)
        n = len(cells)
        width = (n - 1) * CELL_P + DOT_P + DOT_D
        x0 = at[0] - {"left": 0, "center": width / 2, "right": width}[anchor]
        dots = []
        for k, cell in enumerate(cells):
            for d in braille.dots_of(cell):
                col, row = (0, d - 1) if d <= 3 else (1, d - 4)
                dots.append((x0 + DOT_D / 2 + k * CELL_P + col * DOT_P, at[1] + DOT_P - row * DOT_P))
        bbox = (x0, at[1] - LABEL_HALF, x0 + width, at[1] + LABEL_HALF)
        lab = {"kind": "label", "name": name or f'label "{text}"', "text": text, "on_plate": on_plate,
               "keyed": keyed, "cells": cells, "dots": dots, "bbox": bbox, "at": at, "anchor": anchor,
               "leader_to": tuple(map(float, leader_to)) if leader_to is not None else None}
        self.labels.append(lab)
        return bbox

    def expect(self, features=None, tol=0):
        self.expected, self.tol = features, tol

    # helpers
    def rect(self, l, b, r, t):
        return [(l, b), (r, b), (r, t), (l, t)]

    def circle(self, c, r, n=96):
        return _poly_circle(c, r, n)

    def ellipse(self, c, rx, ry, angle=0, n=120):
        t = np.linspace(0, 2 * math.pi, n, endpoint=False)
        ca, sa = math.cos(math.radians(angle)), math.sin(math.radians(angle))
        return [(c[0] + rx * math.cos(a) * ca - ry * math.sin(a) * sa,
                 c[1] + rx * math.cos(a) * sa + ry * math.sin(a) * ca) for a in t]

    def _auto_key(self, text):
        letters = [ch for ch in text.lower() if ch.isalpha()] or ["k"]
        for second in letters[1:] + list("abcdefghijklmnopqrstuvwxyz"):
            k = letters[0] + second
            if k not in self.keys:
                return k
        return letters[0]

    # ---------------- rendering ----------------
    def _win(self, xmin, xmax, ymin, ymax):
        res = self.res
        c0 = max(int(math.floor(xmin / res)) - 1, 0)
        c1 = min(int(math.ceil(xmax / res)) + 1, self.nc)
        r0 = max(int(math.floor((self.H - ymax) / res)) - 1, 0)
        r1 = min(int(math.ceil((self.H - ymin) / res)) + 1, self.nr)
        if c1 <= c0 or r1 <= r0:
            return None
        X = (np.arange(c0, c1) + 0.5) * res
        Y = self.H - (np.arange(r0, r1) + 0.5) * res
        return (slice(r0, r1), slice(c0, c1)), X[None, :], Y[:, None]

    def _stroke(self, layer, segs, width, height):
        hw = width / 2
        for pts in segs:
            for (ax, ay), (bx, by) in zip(pts[:-1], pts[1:]):
                w = self._win(min(ax, bx) - hw - .5, max(ax, bx) + hw + .5, min(ay, by) - hw - .5,
                              max(ay, by) + hw + .5)
                if w is None:
                    continue
                sl, X, Y = w
                dx, dy = bx - ax, by - ay
                L2 = dx * dx + dy * dy
                t = np.clip(((X - ax) * dx + (Y - ay) * dy) / L2, 0, 1) if L2 > 0 else 0 * X
                d = np.hypot(X - (ax + t * dx), Y - (ay + t * dy))
                h = height * np.clip((hw + 0.1 - d) / 0.2, 0, 1)
                np.maximum(layer[sl], h, out=layer[sl])

    def _on_stroke(self, c, r):
        """True if the point centre lies on (or within its radius of) a raised line, curve or axis."""
        q = np.asarray(c, float)
        for it in self.items:
            if it["kind"] not in ("line", "curve", "axes") or not it.get("segs"):
                continue
            hw = it.get("width", 1.2) / 2
            for seg in it["segs"]:
                S = np.asarray(seg, float)
                if len(S) < 2:
                    continue
                A, B = S[:-1], S[1:]
                AB = B - A
                t = np.clip(((q - A) * AB).sum(1) / np.maximum((AB ** 2).sum(1), 1e-12), 0, 1)
                if np.hypot(*(A + t[:, None] * AB - q).T).min() <= r + hw:
                    return True
        return False

    def _dome(self, layer, c, R, Hh):
        w = self._win(c[0] - R - .3, c[0] + R + .3, c[1] - R - .3, c[1] + R + .3)
        if w is None:
            return
        sl, X, Y = w
        rho = (R * R + Hh * Hh) / (2 * Hh)
        r2 = (X - c[0]) ** 2 + (Y - c[1]) ** 2
        h = np.sqrt(np.clip(rho * rho - r2, 0, None)) - (rho - Hh)
        np.maximum(layer[sl], np.clip(h, 0, None), out=layer[sl])

    def _area(self, h, fm, fid, it):
        poly = np.array(it["poly"])
        w = self._win(poly[:, 0].min() - 4, poly[:, 0].max() + 4, poly[:, 1].min() - 4, poly[:, 1].max() + 4)
        if w is None:
            return
        sl, X, Y = w
        XX, YY = np.broadcast_arrays(X, Y)
        inside = Path(poly).contains_points(np.c_[XX.ravel(), YY.ravel()]).reshape(XX.shape)
        # halo: earlier areas' TEXTURE keeps >= 3.4 mm clear of this region (nested regions stay distinct)
        halo = ndimage.distance_transform_edt(~inside) * self.res <= (4.3 if it["outline"] else 3.6)
        hs, fs = h[sl], fm[sl]
        clear = halo & np.isin(fs, list(self._area_ids)) & (hs <= SOLID_H + 0.01)
        hs[clear] = 0
        fs[clear] = 0
        self._area_ids.add(fid)
        tex = np.zeros(XX.shape, np.float32)
        t = it["texture"]
        inset = (0.6 + 1.0) if it["outline"] else 0.6
        depth = ndimage.distance_transform_edt(inside) * self.res
        if t == "solid":
            tex[inside] = SOLID_H
        elif t in ("dots", "lines", "grid"):
            core = depth >= inset
            if t == "dots":
                p = 3.0
                py = p * math.sqrt(3) / 2
                jy = np.round(YY / py)
                off = (jy % 2) * p / 2
                cx = np.round((XX - off) / p) * p + off
                cy = jy * py
                cc = np.clip(((cx - X[0, 0]) / self.res).round().astype(int), 0, XX.shape[1] - 1)
                cr = np.clip(((Y[0, 0] - cy) / self.res).round().astype(int), 0, XX.shape[0] - 1)
                ok = core[cr, cc] & (depth[cr, cc] >= inset + 0.6)
                d = np.hypot(XX - cx, YY - cy)
                tex[ok & (d <= 0.6)] = TEX_H
            elif t == "lines":
                u = (XX + YY) / math.sqrt(2)
                tex[core & (np.abs(u - np.round(u / 2.5) * 2.5) <= 0.35)] = TEX_H
            else:
                gx = np.abs(XX - np.round(XX / 3.0) * 3.0) <= 0.35
                gy = np.abs(YY - np.round(YY / 3.0) * 3.0) <= 0.35
                tex[core & (gx | gy)] = TEX_H
        hs[inside] = tex[inside]
        fs[inside] = 0
        fs[inside & (tex > 0.05)] = fid
        if it["outline"]:
            ring = list(map(tuple, poly)) + [tuple(poly[0])]
            self._max_into(h, fm, fid, lambda L: self._stroke(L, [ring], 1.2, LINE_H), sl)

    def _max_into(self, h, fm, fid, draw, sl=None):
        layer = np.zeros_like(h)
        draw(layer)
        m = (layer > 0.05) & (layer >= h)
        fm[m] = fid
        np.maximum(h, layer, out=h)

    def render(self):
        h = np.zeros((self.nr, self.nc), np.float32)
        fm = np.zeros((self.nr, self.nc), np.uint16)
        feats = []
        self._area_ids = set()

        def add(kind, name, **kw):
            feats.append({"id": len(feats) + 1, "kind": kind, "name": name, **kw})
            return len(feats)

        order = {"area": 0, "axes": 1, "line": 2, "curve": 2, "point": 3}
        for it in sorted(self.items, key=lambda i: order[i["kind"]]):
            extra = {"segs": [[[round(a, 3), round(b, 3)] for a, b in seg] for seg in it["segs"]]} \
                if it["kind"] == "curve" else {}
            fid = add(it["kind"], it["name"], texture=it.get("texture"), **extra)
            if it["kind"] == "area":
                self._area(h, fm, fid, it)
            elif it["kind"] == "point":
                R, Hh = it["r"], POINT_H
                if self._on_stroke(it["c"], R):
                    R, Hh = max(R, ON_LINE_POINT_R), ON_LINE_POINT_H
                    feats[-1]["on_line"] = True
                self._max_into(h, fm, fid, lambda L, it=it, R=R, Hh=Hh: self._dome(L, it["c"], R, Hh))
            else:
                self._max_into(h, fm, fid, lambda L, it=it: self._stroke(L, it["segs"], it["width"],
                                                                          LINE_H))
        # leaders, then braille
        for lab in self.labels:
            lab["id"] = add("label", lab["name"], text=lab["text"], on_plate=lab["on_plate"], bbox=lab["bbox"])
        for lab in self.labels:
            if lab["leader_to"] is None:
                continue
            l, b, r, t = lab["bbox"]
            tx, ty = lab["leader_to"]
            sx, sy = min(max(tx, l), r), min(max(ty, b), t)
            dx, dy = tx - sx, ty - sy
            dist = math.hypot(dx, dy)
            if dist < LEADER_GAP + 1:
                continue
            start = (sx + dx / dist * LEADER_GAP, sy + dy / dist * LEADER_GAP)
            lid = add("leader", f'leader of {lab["name"]}', parent=lab["id"], end=(tx, ty))
            lab["leader"] = [start, (tx, ty)]
            self._max_into(h, fm, lid, lambda L, s=start: self._stroke(L, [[s, (tx, ty)]], 0.8, LEADER_H))
        for lab in self.labels:
            fid = lab["id"]
            sl_all = []
            for c in lab["dots"]:
                w = self._win(c[0] - 1, c[0] + 1, c[1] - 1, c[1] + 1)
                if w is None:
                    continue
                sl, X, Y = w
                layer = np.zeros((sl[0].stop - sl[0].start, sl[1].stop - sl[1].start), np.float32)
                R = DOT_D / 2
                rho = (R * R + DOT_H * DOT_H) / (2 * DOT_H)
                r2 = (X - c[0]) ** 2 + (Y - c[1]) ** 2
                dome = np.clip(np.sqrt(np.clip(rho * rho - r2, 0, None)) - (rho - DOT_H), 0, None)
                m = dome > 0.0
                h[sl][m] = np.maximum(h[sl][m], dome[m])
                fm[sl][m & (dome > 0.02)] = fid
                sl_all.append(sl)
        return h, fm, feats


def _num(v):
    return str(int(v)) if float(v).is_integer() else f"{v:g}"
