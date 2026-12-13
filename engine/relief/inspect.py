"""Six independent checks on a built plate, plus learned rules (engine/rules/L<n>.py, compiled from teacher send-backs).   python3 -m relief.inspect OUTDIR [--original original.png]

Reads only the build outputs (heightmap.npy, features.npy, plate.stl, braille.json, build.json).
Braille read-back never uses the writer's dot positions: dots are found as blobs in the final heightmap.
"""
import argparse
import json
import math
import os
import sys
import time
import traceback

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage
from scipy.spatial import cKDTree

from . import braille, render

SEP_MM = 3.2          # 1/8 in: minimum gap between distinct tactile features (BANA tactile guidelines)
TOUCH_MM = 0.3        # closer than this = touching (intentional join)
FINGER_THRESH = 0.2   # mm of blurred relief a fingertip registers as "something there"
PINK = (255, 40, 150)
GREEN = (20, 170, 90)
CYAN = (0, 170, 220)
RULE_DOTS = "ADA 703.3.3: base 1.5-1.6 mm, height 0.6-0.9 mm, dot pitch 2.3-2.5 mm, cell pitch 6.1-7.6 mm"


def _font(size):
    try:
        return ImageFont.load_default(size=size)
    except TypeError:
        return ImageFont.load_default()


class Ctx:
    def __init__(self, out):
        self.out = out
        self.h = np.load(os.path.join(out, "heightmap.npy"))
        self.fm = np.load(os.path.join(out, "features.npy"))
        with open(os.path.join(out, "build.json")) as f:
            self.b = json.load(f)
        with open(os.path.join(out, "braille.json")) as f:
            self.bj = json.load(f)
        self.res, self.W, self.H = self.b["res_mm"], self.b["W"], self.b["H"]
        self.feats = {f["id"]: f for f in self.b["features"]}
        self._grey = None

    def to_mm(self, r, c):
        return ((c + 0.5) * self.res, self.H - (r + 0.5) * self.res)

    def to_px(self, x, y):
        return (x / self.res, (self.H - y) / self.res)

    def grey(self, src=None):
        if src is None and self._grey is not None:
            return self._grey.copy()
        rgb = render.shade(self.h if src is None else src, self.res, shadows=False)
        g = rgb.mean(-1)
        g = (200 + (g - g.mean()) * 0.5).clip(0, 255).astype(np.uint8)
        im = Image.fromarray(np.stack([g, g, g], -1))
        if src is None:
            self._grey = im
        return im.copy()


# ---------------------------------------------------------------- 1+2 Braille
def find_dots(ctx):
    h = ctx.h
    lab, n = ndimage.label(h > 0.03, structure=np.ones((3, 3)))
    if n == 0:
        return []
    idx = np.arange(1, n + 1)
    area = ndimage.sum(np.ones_like(h), lab, idx)
    peak = ndimage.maximum(h, lab, idx)
    vol = ndimage.sum(h, lab, idx) * ctx.res ** 2
    com = ndimage.center_of_mass(h, lab, idx)
    sls = ndimage.find_objects(lab)
    dots = []
    px = ctx.res
    for k in range(n):
        if not (0.5 <= peak[k] <= 1.0) or area[k] * px * px > 4.0:
            continue
        sl = sls[k]
        ext = max(sl[0].stop - sl[0].start, sl[1].stop - sl[1].start) * px
        if ext > 2.4:
            continue
        H = float(peak[k])
        R2 = (6 * vol[k] / (math.pi * H) - H * H) / 3   # spherical cap: V = pi H (3R^2 + H^2) / 6
        if R2 <= 0:
            continue
        d = 2 * math.sqrt(R2)
        if not (1.2 <= d <= 2.0):
            continue
        x, y = ctx.to_mm(*com[k])
        dots.append({"x": x, "y": y, "d": d, "h": H})
    return dots


def cluster_dots(dots):
    if not dots:
        return []
    P = np.array([[d["x"], d["y"]] for d in dots])
    parent = list(range(len(P)))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a
    for a, b in cKDTree(P).query_pairs(6.6):
        dx, dy = abs(P[a, 0] - P[b, 0]), abs(P[a, 1] - P[b, 1])
        if dx <= 4.3 and dy <= 4.9:   # same or adjacent cell (dot 4 -> next cell's dot 3: 4.0 x 4.8 mm)
            parent[find(a)] = find(b)
    groups = {}
    for i in range(len(P)):
        groups.setdefault(find(i), []).append(i)
    cl = [sorted(g, key=lambda i: P[i, 0]) for g in groups.values()]
    # join words of one Braille line. A space cell leaves a 10.4 mm dot gap, 12.8 mm after a word ending in a
    # left-column-only cell (a, b, k, l) and +2.4 more when the next word starts right-column-only (capital sign, '=').
    # Gaps > 10.8 mm join only when B sits on A's cell grid exactly one empty cell on, so separate labels stay apart.
    def one_space_after(A, B):
        cells, _, pos = decode_cluster(A, 2.4, 6.4)
        if not pos:
            return False
        k0, c0, _, x, _ = pos[0]
        x0 = x - c0 * 2.4 - k0 * 6.4
        bx = B[:, 0].min()
        for c in (0, 1):
            k = round((bx - x0 - c * 2.4) / 6.4)
            # expected gap for one space cell: 10.4 mm, +2.4 if A's last cell has no right column, +2.4 if B starts
            # in its right column (capital/indicator cells, '=')
            want = 10.4 + 2.4 * (not cells[-1] & 0b111000) + 2.4 * c
            if abs(bx - x0 - c * 2.4 - k * 6.4) < 0.8 and k == len(cells) + 1 and abs(bx - A[:, 0].max() - want) < 0.3:
                if c == 0:
                    return True
                # B starting in a right column is ambiguous with a separate label that just happens to sit one
                # column off A's grid (e.g. "fish" / "bird" under neighbouring bars). Join only if B reads as
                # valid Braille shifted onto A's grid and not on its own left-aligned grid.
                top = max(A[:, 1].max(), B[:, 1].max())
                bad = lambda o: braille.decode(_cells_at(B, o, top)).count("?")
                if bad(bx - 2.4) < bad(bx):
                    return True
        return False
    merged = True
    while merged:
        merged = False
        for i in range(len(cl)):
            for j in range(len(cl)):
                if i == j:
                    continue
                A, B = P[cl[i]], P[cl[j]]
                # same Braille line: all dots of A and B fit one 3-row cell grid (cells may lack a top/bottom row)
                ys = np.concatenate([A[:, 1], B[:, 1]])
                fr = (ys.max() - ys) / 2.4
                same_row = np.ptp(ys) <= 5.2 and bool((np.abs(fr - fr.round()) < 0.25).all())
                gap = B[:, 0].min() - A[:, 0].max()
                if same_row and 0 < gap <= 16.0 and \
                        (gap <= 10.8 or one_space_after(A, B)):
                    cl[i] = cl[i] + cl[j]
                    del cl[j]
                    merged = True
                    break
            if merged:
                break
    return [{"idx": c, "pts": P[c]} for c in cl]


def _cells_at(pts, x0, top, p=2.4, Pc=6.4):
    """Cells of pts on a fixed grid (cell 0 left column at x0, top row at top)."""
    cells = {}
    for x, y in pts:
        r, k, c = min((abs(x - x0 - c * p - k * Pc), k, c) for c in (0, 1)
                      for k in [int(round((x - x0 - c * p) / Pc))])
        row = int(round((top - y) / p))
        if 0 <= row <= 2 and k >= 0:
            cells[k] = cells.get(k, 0) | (1 << (row + 3 * c))
    return [cells.get(k, 0) for k in range(max(cells) + 1)] if cells else []


def decode_cluster(pts, p, Pc):
    """Assign dots to (cell, column, row) on a grid with dot pitch p, cell pitch Pc; return cells + residual."""
    top = pts[:, 1].max()
    xmin = pts[:, 0].min()
    best = None
    for x0 in (xmin, xmin - p):
        cells, res, pos = {}, 0.0, []
        for x, y in pts:
            row = int(round((top - y) / p))
            opts = []
            for c in (0, 1):
                k = int(round((x - x0 - c * p) / Pc))
                opts.append((abs(x - x0 - c * p - k * Pc), k, c))
            r, k, c = min(opts)
            res += r + abs((top - y) - row * p)
            if row > 2 or k < 0:
                res += 10
                continue
            cells[k] = cells.get(k, 0) | (1 << (row + 3 * c))
            pos.append((k, c, row, x, y))
        if best is None or res < best[1] - 1e-6:
            best = (cells, res, pos, x0)
    cells, res, pos, x0 = best
    n = max(cells) + 1 if cells else 0
    return [cells.get(k, 0) for k in range(n)], res / max(len(pts), 1), pos


def check_braille(ctx):
    dots = find_dots(ctx)
    clusters = cluster_dots(dots)
    P = np.array([[d["x"], d["y"]] for d in dots]) if dots else np.zeros((0, 2))
    # dot pitch: median nearest-neighbour distance (within cells)
    if len(P) > 1:
        dd, _ = cKDTree(P).query(P, k=2)
        nn = dd[:, 1][dd[:, 1] < 3.0]
        p = float(np.median(nn)) if len(nn) else 2.4
    else:
        p = 2.4
    # cell pitch: grid search over the ADA range, minimal total residual over all multi-cell clusters
    multi = [c for c in clusters if np.ptp(c["pts"][:, 0]) > 4.0]
    Pc, best = 6.4, None
    for cand in np.arange(5.8, 8.01, 0.02):
        r = sum(decode_cluster(c["pts"], p, cand)[1] for c in multi)
        if best is None or r < best - 1e-9:
            Pc, best = float(cand), r
    for c in clusters:
        cells, resid, pos = decode_cluster(c["pts"], p, Pc)
        c.update(cells=cells, resid=resid, pos=pos, text=braille.decode(cells),
                 bbox=(c["pts"][:, 0].min(), c["pts"][:, 1].min(), c["pts"][:, 0].max(), c["pts"][:, 1].max()))
    results, used = [], set()
    for lab in ctx.bj["labels"]:
        l, b, r, t = lab["bbox_mm"]
        hit = None
        for i, c in enumerate(clusters):
            cx, cy = c["pts"][:, 0].mean(), c["pts"][:, 1].mean()
            if l - 2 <= cx <= r + 2 and b - 2 <= cy <= t + 2 and i not in used:
                hit = i
                break
        read = clusters[hit]["text"] if hit is not None else ""
        if hit is not None:
            used.add(hit)
        results.append({"label": lab["text"], "on_plate": lab["on_plate"], "read": read,
                        "match": read == lab["on_plate"], "bbox": lab["bbox_mm"], "cluster": hit})
    stray = [c["text"] for i, c in enumerate(clusters) if i not in used]
    for r in results:
        l, b, rr, t = r["bbox"]
        if l < 2 or b < 2 or rr > ctx.W - 2 or t > ctx.H - 2:
            r["match"] = False
            r["off_plate"] = True
    ok = all(r["match"] for r in results)
    # overlay
    im = ctx.grey()
    dr = ImageDraw.Draw(im)
    f = _font(15)
    for d in dots:
        x, y = ctx.to_px(d["x"], d["y"])
        dr.ellipse([x - 5, y - 5, x + 5, y + 5], outline=CYAN, width=2)
    for r in results:
        l, b, rr, t = r["bbox"]
        x0, y0 = ctx.to_px(l - 1, t + 1)
        x1, y1 = ctx.to_px(rr + 1, b - 1)
        col = GREEN if r["match"] else PINK
        dr.rectangle([x0, y0, x1, y1], outline=col, width=3)
        txt = f'read "{r["read"]}"' + ("" if r["match"] else f', expected "{r["on_plate"]}"')
        dr.text((x0, y1 + 3), txt, fill=col, font=f)
    im.save(os.path.join(ctx.out, "overlay_braille.png"))
    n_ok = sum(r["match"] for r in results)
    measured = f"{n_ok}/{len(results)} labels read back exactly from {len(dots)} dots found in the heightmap"
    bad = [r for r in results if not r["match"]]
    if bad:
        measured += "; mismatches: " + ", ".join(f'"{r["on_plate"]}" read as "{r["read"]}"' for r in bad)
    if stray:
        measured += f"; {len(stray)} unlabelled dot groups: " + ", ".join(repr(s) for s in stray[:5])
    chk = {"id": "braille_readback", "name": "Braille read-back from the mesh",
           "status": "PASS" if ok and results else ("PASS" if not results else "FAIL"), "measured": measured,
           "rule": "UEB Grade 1: dots detected in the final heightmap → cells → back-translated must equal the label",
           "image": "overlay_braille.png", "details": results}
    if not results:
        chk["measured"] = "no Braille labels on this plate"
    fb = [(f'Braille label "{r["on_plate"]}" runs off the plate (bbox {[round(v) for v in r["bbox"]]} mm, plate '
           f'{ctx.W:.0f}x{ctx.H:.0f}); move it inside with ≥5 mm margin' if r.get("off_plate") else
           f'Braille label "{r["on_plate"]}" reads back as "{r["read"]}": keep it ≥3.2 mm clear of lines/textures '
           f'and other labels') for r in bad]
    return chk, fb, dots, clusters, p, Pc


def check_dots(ctx, dots, clusters, p, Pc):
    used = [d for d in dots]
    if not used:
        return {"id": "dot_geometry", "name": "Braille dot geometry", "status": "PASS",
                "measured": "no Braille dots on plate", "rule": RULE_DOTS, "image": "overlay_braille.png"}, []
    D = np.array([d["d"] for d in used])
    Hh = np.array([d["h"] for d in used])
    # cell pitch measured directly: same row & column in adjacent cells
    cp = []
    for c in clusters:
        pos = c.get("pos", [])
        byk = {(k, col, row): x for k, col, row, x, y in pos}
        for (k, col, row), x in byk.items():
            if (k + 1, col, row) in byk:
                cp.append(byk[(k + 1, col, row)] - x)
    cpm = float(np.median(cp)) if cp else Pc
    tol = 0.05   # measurement resolution at 0.2 mm/px (volume-fit diameter)
    fails = []
    if not (1.5 - tol <= np.percentile(D, 5) and np.percentile(D, 95) <= 1.6 + tol):
        fails.append(f"dot diameter {np.percentile(D, 5):.2f}-{np.percentile(D, 95):.2f} mm")
    if not (0.6 <= Hh.min() and Hh.max() <= 0.9):
        fails.append(f"dot height {Hh.min():.2f}-{Hh.max():.2f} mm")
    if not (2.3 <= p <= 2.5):
        fails.append(f"dot pitch {p:.2f} mm")
    if not (6.1 <= cpm <= 7.6):
        fails.append(f"cell pitch {cpm:.2f} mm")
    measured = (f"{len(used)} dots: base Ø median {np.median(D):.2f} mm (5–95%: {np.percentile(D, 5):.2f}–"
                f"{np.percentile(D, 95):.2f}), height {Hh.min():.2f}–{Hh.max():.2f} mm, dot pitch {p:.2f} mm, "
                f"cell pitch {cpm:.2f} mm (n={len(cp)}); line pitch n/a (single-line labels)")
    return {"id": "dot_geometry", "name": "Braille dot geometry", "status": "FAIL" if fails else "PASS",
            "measured": measured, "rule": RULE_DOTS + " (±0.05 mm measurement tolerance at 0.2 mm/px)",
            "image": "overlay_braille.png"}, ([f"dot geometry out of range: {', '.join(fails)}"] if fails else [])


# ---------------------------------------------------------------- 3 separation
def pair_distances(ctx):
    h, fm, res = ctx.h, ctx.fm, ctx.res
    raised = h > 0.05
    sls = ndimage.find_objects(fm.astype(np.int32))
    pad = int(math.ceil((SEP_MM + 0.5) / res))
    pairs = {}
    for i, sl in enumerate(sls, start=1):
        if sl is None or i not in ctx.feats:
            continue
        r0, r1 = max(sl[0].start - pad, 0), min(sl[0].stop + pad, h.shape[0])
        c0, c1 = max(sl[1].start - pad, 0), min(sl[1].stop + pad, h.shape[1])
        F = fm[r0:r1, c0:c1]
        R = raised[r0:r1, c0:c1]
        mi = (F == i) & R
        if not mi.any():
            continue
        dist, ind = ndimage.distance_transform_edt(~mi, return_indices=True)
        dist = dist * res
        others = np.unique(F[R & (F != i) & (F != 0) & (dist < SEP_MM + 0.3)])
        for j in others:
            j = int(j)
            mj = (F == j) & R
            dj = np.where(mj, dist, np.inf)
            k = int(np.argmin(dj))
            rr, cc = divmod(k, dj.shape[1])
            key = (min(i, j), max(i, j))
            d = float(dj.flat[k])
            if 0 < d < SEP_MM:
                # joined by raised material (e.g. a point dome covering a crossing) -> touching, not a gap
                ri, ci = ind[0, rr, cc], ind[1, rr, cc]
                n = int(abs(rr - ri) + abs(cc - ci)) + 2
                if R[np.linspace(ri, rr, n).round().astype(int), np.linspace(ci, cc, n).round().astype(int)].all():
                    d = 0.0
            if key not in pairs or d < pairs[key][0]:
                pairs[key] = (d, ctx.to_mm(rr + r0, cc + c0))
    return pairs


def _is_label(f):
    return f["kind"] == "label"


def check_separation(ctx, pairs):
    viol, gaps = [], []
    for (i, j), (d, at) in pairs.items():
        fi, fj = ctx.feats[i], ctx.feats[j]
        if fi.get("parent") == j or fj.get("parent") == i:
            continue                      # a label and its own leader
        if _is_label(fi) or _is_label(fj) or d > TOUCH_MM:
            gaps.append(d)
        if _is_label(fi) or _is_label(fj):
            if d < SEP_MM:
                viol.append((fi, fj, d, at))
        elif TOUCH_MM < d < SEP_MM:
            viol.append((fi, fj, d, at))
    im = ctx.grey()
    a = np.array(im)
    rr_, cc_ = np.mgrid[0:ctx.h.shape[0], 0:ctx.h.shape[1]]
    for fi, fj, d, at in viol:
        x, y = ctx.to_px(*at)
        near = (rr_ - y) ** 2 + (cc_ - x) ** 2 <= (8 / ctx.res) ** 2
        m = near & np.isin(ctx.fm, [fi["id"], fj["id"]]) & (ctx.h > 0.05)
        a[m] = (0.25 * a[m] + 0.75 * np.array(PINK)).astype(np.uint8)
    im = Image.fromarray(a)
    dr = ImageDraw.Draw(im)
    f = _font(16)
    for fi, fj, d, at in viol:
        x, y = ctx.to_px(*at)
        r = 8 / ctx.res
        dr.ellipse([x - r, y - r, x + r, y + r], outline=PINK, width=3)
        dr.text((x + r + 4, y - 9), f"{d:.1f} mm < 3.2", fill=PINK, font=f)
    if not viol:
        dr.text((10, 10), "no features closer than 3.2 mm", fill=GREEN, font=_font(18))
    im.save(os.path.join(ctx.out, "overlay_separation.png"))
    fb = []
    for fi, fj, d, at in sorted(viol, key=lambda v: v[2]):
        what = "merge them or move apart" if not (_is_label(fi) or _is_label(fj)) else "move ≥3.2 mm apart or key/shorten"
        fb.append(f"{fi['name']} and {fj['name']} are {d:.1f} mm apart at ({at[0]:.0f}, {at[1]:.0f}) mm; "
                  f"need ≥{SEP_MM} mm ({what})")
    n_pairs = len(pairs)
    g = min(gaps, default=None)
    measured = (f"0 violations over {len(ctx.feats)} features; " +
                (f"closest separate pair {g:.1f} mm" if g is not None else "no separate features within 3.5 mm"))
    if viol:
        measured = "; ".join(fb[:4])
    return {"id": "separation", "name": "Feature separation", "status": "FAIL" if viol else "PASS",
            "measured": measured, "rule": "BANA/APH tactile guidelines: distinct features ≥ 3.2 mm (1/8 in) apart; "
            "lines may touch/cross; Braille ≥ 3.2 mm from everything but its own leader",
            "image": "overlay_separation.png"}, fb


# ---------------------------------------------------------------- 4 fingertip
def check_fingertip(ctx, pairs):
    feats = ctx.feats
    design = [i for i, f in feats.items() if f["kind"] not in ("label", "leader")]
    parent = {i: i for i in design}

    def find(a):
        while parent[a] != a:
            a = parent[a]
        return a
    for (i, j), (d, _) in pairs.items():
        if i in parent and j in parent and d <= TOUCH_MM:
            parent[find(i)] = find(j)
    group = {i: find(i) for i in design}
    skip = np.isin(ctx.fm, [i for i, f in feats.items() if f["kind"] in ("label", "leader")])
    skip = ndimage.binary_dilation(skip, iterations=2)
    h2 = np.where(skip, 0, ctx.h).astype(np.float32)
    ft = render.fingertip(h2, ctx.res)
    lab, n = ndimage.label(ft > FINGER_THRESH, structure=np.ones((3, 3)))
    gmap = np.zeros(ctx.fm.shape, np.int32)
    for i, g in group.items():
        gmap[(ctx.fm == i) & (ctx.h > 0.05)] = g
    comps, merges = [], []
    min_px = 2.0 / ctx.res ** 2
    for k, sl in enumerate(ndimage.find_objects(lab), start=1):
        m = lab[sl] == k
        if m.sum() < min_px:
            continue
        gs, cnt = np.unique(gmap[sl][m], return_counts=True)
        gs = [int(g) for g, c in zip(gs, cnt) if g and c >= 5]
        if not gs:
            continue
        comps.append((k, gs))
        if len(gs) > 1:
            names = [feats[g]["name"] for g in gs]
            for g in gs:   # name a real member of each group
                pass
            # find closest member pair across groups
            members = {g: [i for i, gg in group.items() if gg == g] for g in gs}
            best = None
            for (i, j), (d, at) in pairs.items():
                if i in group and j in group and group[i] != group[j] and group[i] in gs and group[j] in gs:
                    if best is None or d < best[0]:
                        best = (d, at, feats[i]["name"], feats[j]["name"])
            merges.append({"comp": k, "groups": gs, "names": names, "closest": best, "members": members})
    count = len(comps)
    exp = (ctx.b.get("expect") or {}).get("features")
    tol = (ctx.b.get("expect") or {}).get("tol") or 0
    n_groups = len(set(group.values()))
    target = exp if exp is not None else n_groups
    # overlay on the fingertip render
    im = ctx.grey(ft)
    a = np.array(im)
    palette = [(90, 150, 255), (255, 170, 60), (120, 200, 120), (190, 130, 255), (80, 200, 210), (230, 200, 70)]
    merged_ids = {m["comp"] for m in merges}
    for idx, (k, gs) in enumerate(comps):
        m = lab == k
        col = np.array(PINK if k in merged_ids else palette[idx % len(palette)])
        a[m] = (0.45 * a[m] + 0.55 * col).astype(np.uint8)
    im = Image.fromarray(a)
    dr = ImageDraw.Draw(im)
    f = _font(16)
    for idx, (k, gs) in enumerate(comps):
        pts = np.argwhere(lab == k)
        rr, cc = pts[np.argmin(pts[:, 0] * 10000 + pts[:, 1])]          # top-most pixel of the object
        mg = [m for m in merges if m["comp"] == k]
        if mg and mg[0]["closest"]:
            cc, rr = ctx.to_px(*mg[0]["closest"][1])
            dr.ellipse([cc - 40, rr - 40, cc + 40, rr + 40], outline=PINK, width=4)
            cc, rr = cc + 44, rr - 10
        txt = f"#{idx + 1}" + (" MERGED: " + " + ".join(mg[0]["names"]) if mg else "")
        dr.text((cc + 6, rr - 22), txt, fill=PINK if mg else (30, 30, 30), font=f)
    dr.text((10, 10), f"fingertip view (Gaussian FWHM 2 mm): {count} objects felt, expected {target}",
            fill=(30, 30, 30), font=_font(18))
    im.save(os.path.join(ctx.out, "overlay_fingertip.png"))
    fb = []
    for mg in merges:
        if mg["closest"]:
            d, at, a1, a2 = mg["closest"]
            fb.append(f"{a1} and {a2} melt into one blob under a fingertip (gap {d:.1f} mm at ({at[0]:.0f}, "
                      f"{at[1]:.0f}) mm); separate them by ≥3.2 mm, or make them touch if they are one object")
        else:
            fb.append(f"{' + '.join(mg['names'])} melt into one blob under a fingertip; separate them")
    ok_count = abs(count - target) <= tol
    if not ok_count and not merges:
        fb.append(f"fingertip finds {count} separate objects but p.expect(features={target}); fix the figure or "
                  f"the expectation (touching parts count as one; textures don't count)")
    status = "PASS" if (ok_count and not merges) else "FAIL"
    measured = f"{count} objects felt (expected {target}±{tol}); {len(merges)} merge(s)"
    if merges:
        measured += ": " + "; ".join(" + ".join(m["names"]) for m in merges)
    return {"id": "fingertip", "name": "Fingertip resolution", "status": status, "measured": measured,
            "rule": "heightmap low-passed to fingertip resolution (Gaussian FWHM 2 mm); countable objects must match the "
            "spec and no two separate features may merge", "image": "overlay_fingertip.png"}, fb


# ---------------------------------------------------------------- 5 fidelity
def check_fidelity(ctx, original):
    meta = ctx.b.get("meta", {})
    kp = ctx.b.get("keypoints_mm") or {}
    feats = ctx.feats
    fb, notes, status = [], [], "PASS"
    im = ctx.grey()
    dr = ImageDraw.Draw(im)
    f = _font(15)
    if kp:
        segs = [np.array(sg) for ff in feats.values() if ff["kind"] == "curve" for sg in ff.get("segs", [])]
        errs = []
        for name, (x, y) in kp.items():
            d = float("inf")
            for S in segs:
                A, B = S[:-1], S[1:]
                AB = B - A
                L2 = (AB ** 2).sum(1)
                t = np.clip(((x - A[:, 0]) * AB[:, 0] + (y - A[:, 1]) * AB[:, 1]) / np.maximum(L2, 1e-12), 0, 1)
                d = min(d, float(np.hypot(A[:, 0] + t * AB[:, 0] - x, A[:, 1] + t * AB[:, 1] - y).min()))
            c, r = ctx.to_px(x, y)
            raised = float(ctx.h[int(min(max(r, 0), ctx.h.shape[0] - 1)), int(min(max(c, 0), ctx.h.shape[1] - 1))])
            if raised < 0.5:
                d = max(d, 9.99)
            errs.append((name, d, x, y))
            col = GREEN if d <= 1.0 else PINK
            dr.ellipse([c - 12, r - 12, c + 12, r + 12], outline=col, width=3)
            dr.text((c + 14, r + 4), f"{name}: {d:.2f} mm", fill=col, font=f)
        bad = [e for e in errs if e[1] > 1.0]
        notes.append("keypoints on the drawn curve: " + ", ".join(f"{n} {d:.2f} mm" for n, d, _, _ in errs))
        if bad:
            status = "FAIL"
            fb += [f"keypoint {n} ({x:.1f}, {y:.1f}) mm is {d:.1f} mm off the curve; check the function/axes ranges"
                   for n, d, x, y in bad]
    if original and os.path.exists(original):
        org = Image.open(original).convert("L")
        g = np.asarray(org, dtype=np.float32)
        ink = g < min(128, g.mean() - 40)
        # structural ink only: drop text, Braille, texture specks (components smaller than 4% of the image size)
        lab_i, n_i = ndimage.label(ink, structure=np.ones((3, 3)))
        if n_i:
            big = [k for k, sl in enumerate(ndimage.find_objects(lab_i), start=1)
                   if max(sl[0].stop - sl[0].start, sl[1].stop - sl[1].start) >= 0.04 * math.hypot(*g.shape)]
            ink = np.isin(lab_i, big)
        design = np.isin(ctx.fm, [i for i, ff in feats.items() if ff["kind"] not in ("label", "leader")]) & \
            (ctx.h > 0.5)
        if ink.sum() > 50 and design.sum() > 50:
            ir, ic = np.nonzero(ink)
            dr_, dc_ = np.nonzero(design)
            ib = (np.percentile(ir, 1), np.percentile(ir, 99), np.percentile(ic, 1), np.percentile(ic, 99))
            db = (dr_.min(), dr_.max(), dc_.min(), dc_.max())
            sr = (ib[1] - ib[0]) / max(db[1] - db[0], 1)
            sc = (ib[3] - ib[2]) / max(db[3] - db[2], 1)
            # plate edges mapped onto the original
            edge = design & ~ndimage.binary_erosion(design, iterations=1)
            er, ec = np.nonzero(edge)
            tolpx = 0.015 * math.hypot(*g.shape)
            dist_ink = ndimage.distance_transform_edt(~ink)
            # register: bbox init, then coarse-to-fine search over scale/aspect/shift.
            # Cost is a TWO-WAY truncated chamfer between edges: plate outline -> original ink edges and
            # original ink edges -> plate outline (inverse-mapped). One-way chamfer onto filled ink let the
            # plate shrink inside solid regions (bars) and "match" while covering little of the original.
            iedge = ink & ~ndimage.binary_erosion(ink, iterations=1)
            dist_iedge = ndimage.distance_transform_edt(~iedge)
            dist_pedge = ndimage.distance_transform_edt(~edge)
            rng = np.random.default_rng(0)
            sub = rng.choice(len(er), size=min(2500, len(er)), replace=False)
            ier, iec = np.nonzero(iedge)
            isub = rng.choice(len(ier), size=min(2500, len(ier)), replace=False)
            ier, iec = ier[isub].astype(float), iec[isub].astype(float)
            cr0, cc0 = (db[0] + db[1]) / 2, (db[2] + db[3]) / 2
            ir0, ic0 = (ib[0] + ib[1]) / 2, (ib[2] + ib[3]) / 2
            cap = tolpx * 2

            def project(prm, rows, cols):
                s_, a_, ty, tx = prm
                rr_ = ((rows - cr0) * sr * s_ * a_ + ir0 + ty).astype(int).clip(0, g.shape[0] - 1)
                cc2 = ((cols - cc0) * sc * s_ / a_ + ic0 + tx).astype(int).clip(0, g.shape[1] - 1)
                return rr_, cc2

            def cost(prm):
                s_, a_, ty, tx = prm
                rr_, cc2 = project(prm, er[sub], ec[sub])
                fwd = np.minimum(dist_iedge[rr_, cc2], cap).mean()
                kr, kc = sr * s_ * a_, sc * s_ / a_
                pr = (ier - ir0 - ty) / kr + cr0
                pc = (iec - ic0 - tx) / kc + cc0
                inside = (pr >= 0) & (pr < dist_pedge.shape[0]) & (pc >= 0) & (pc < dist_pedge.shape[1])
                bk = np.full(len(pr), cap)
                bk[inside] = np.minimum(dist_pedge[pr[inside].astype(int), pc[inside].astype(int)] * (kr + kc) / 2,
                                        cap)
                return float(fwd + bk.mean())
            best = (cost((1, 1, 0, 0)), (1.0, 1.0, 0.0, 0.0))
            span = (0.35, 0.25, 0.2 * g.shape[0], 0.2 * g.shape[1])
            for _ in range(4):
                c0 = best[1]
                for s_ in np.linspace(c0[0] - span[0], c0[0] + span[0], 7):
                    for a_ in np.linspace(c0[1] - span[1], c0[1] + span[1], 5):
                        for ty in np.linspace(c0[2] - span[2], c0[2] + span[2], 7):
                            for tx in np.linspace(c0[3] - span[3], c0[3] + span[3], 7):
                                if s_ <= 0.2 or a_ <= 0.2:
                                    continue
                                cst = cost((s_, a_, ty, tx))
                                if cst < best[0]:
                                    best = (cst, (s_, a_, ty, tx))
                span = tuple(v / 3 for v in span)
            mr, mc = project(best[1], er, ec)
            cover = float((dist_ink[mr, mc] <= tolpx).mean())
            # reverse direction: how much of the original's ink outline the plate accounts for
            pm = np.zeros(g.shape, bool)
            pm[mr, mc] = True
            dist_plate = ndimage.distance_transform_edt(~pm)
            back = float((dist_plate[iedge] <= tolpx).mean()) if iedge.any() else 0.0
            ov = np.stack([g, g, g], -1).astype(np.uint8)
            ov = (0.55 * ov + 0.45 * 255).astype(np.uint8)
            ov[mr, mc] = CYAN
            oim = Image.fromarray(ov)
            od = ImageDraw.Draw(oim)
            od.text((8, 8), f"plate outline (cyan) on the original: {cover:.0%} within {tolpx:.0f}px of ink",
                    fill=(20, 20, 20), font=_font(max(12, g.shape[1] // 60)))
            oim.save(os.path.join(ctx.out, "overlay_fidelity.png"))
            notes.append(f"plate outline registered onto the original: {cover:.0%} of the plate lies on original ink, {back:.0%} of the original's ink outline is on the plate (±1.5% of image size; BLOCKED if <60% / <30%; text and labels in the original are expected to be missing)")
            if not kp and (cover < 0.6 or back < 0.3):
                status = "BLOCKED"
                fb.append(f"traced outline does not follow the original ({cover:.0%} of plate on ink, {back:.0%} of original covered); a person should compare overlay_fidelity.png")
            img = "overlay_fidelity.png"
        else:
            notes.append("original has too little ink to compare")
            img = "overlay_fidelity_plate.png"
    else:
        if not kp:
            notes.append("no --original supplied and no keypoints: not compared (the TVI compares at approval)")
        img = "overlay_fidelity_plate.png"
    im.save(os.path.join(ctx.out, "overlay_fidelity_plate.png"))
    return {"id": "fidelity", "name": "Fidelity to the original", "status": status, "measured": "; ".join(notes),
            "rule": "graphs: worksheet keypoints (vertex, intercepts) within 1 mm of the drawn curve at plate scale; "
            "others: traced outline overlaid on the original for a person", "image": img, "kind": meta.get("kind")}, fb


# ---------------------------------------------------------------- 6 printable
def check_printable(ctx):
    path = os.path.join(ctx.out, "plate.stl")
    tris = render.read_stl(path)
    V, inv = np.unique(tris.reshape(-1, 3), axis=0, return_inverse=True)
    F = inv.reshape(-1, 3).astype(np.int64)
    n = len(V)
    e = np.concatenate([F[:, [0, 1]], F[:, [1, 2]], F[:, [2, 0]]])
    code = e[:, 0] * n + e[:, 1]
    rev = e[:, 1] * n + e[:, 0]
    uc, cnt = np.unique(code, return_counts=True)
    dup = int((cnt > 1).sum())
    missing = int((~np.isin(rev, uc)).sum())
    watertight = dup == 0 and missing == 0
    v0, v1, v2 = tris[:, 0].astype(np.float64), tris[:, 1].astype(np.float64), tris[:, 2].astype(np.float64)
    vol = float(np.einsum("ij,ij->i", v0, np.cross(v1, v2)).sum() / 6.0)
    lo, hi = tris.reshape(-1, 3).min(0), tris.reshape(-1, 3).max(0)
    size = hi - lo
    fits = size[0] <= 256 and size[1] <= 256 and size[2] <= 256
    grams = vol / 1000 * 1.24
    minutes = vol / 7.0 / 60 * 1.15     # ~7 mm^3/s through a 0.4 mm nozzle, +15% travel
    mb = os.path.getsize(path) / 1e6
    ok = watertight and fits and vol > 0
    measured = (f"{'watertight' if watertight else f'NOT watertight ({dup} duplicate, {missing} unmatched edges)'}, "
                f"{len(tris):,} triangles, {mb:.1f} MB, {size[0]:.1f}×{size[1]:.1f}×{size[2]:.2f} mm "
                f"({'fits' if fits else 'does NOT fit'} a 256 mm bed), ≈{grams:.0f} g PLA, ≈{minutes:.0f} min print")
    return {"id": "printable", "name": "3D printable", "status": "PASS" if ok else "FAIL", "measured": measured,
            "rule": "closed 2-manifold mesh, fits 256×256 mm bed; PLA 1.24 g/cm³ solid; rough time at 7 mm³/s",
            "image": "preview.png", "grams": round(grams, 1), "minutes": round(minutes), "watertight": watertight}, \
        ([] if ok else ["STL is not printable: " + measured])


# ---------------------------------------------------------------- 7+ learned rules (compiled from teacher send-backs)
RULES_DIR = os.environ.get("RELIEF_RULES_DIR") or os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "rules")


class RulePlate:
    """What a compiled rule sees: the build outputs of one plate (read-only)."""

    def __init__(self, out):
        self.outdir = out
        with open(os.path.join(out, "build.json")) as f:
            self.build = json.load(f)
        with open(os.path.join(out, "braille.json")) as f:
            self.braille = json.load(f)
        self.W, self.H, self.res = self.build["W"], self.build["H"], self.build["res_mm"]
        self.meta = self.build.get("meta", {})
        self.features = self.build.get("features", [])
        self.labels = self.braille.get("labels", [])
        self.textures = [f.get("texture") for f in self.features if f.get("kind") == "area" and f.get("texture")]
        fp = os.path.join(out, "figure.py")
        self.figure_py = open(fp).read() if os.path.exists(fp) else ""
        self._h = self._fm = None

    @property
    def heightmap(self):
        if self._h is None:
            self._h = np.load(os.path.join(self.outdir, "heightmap.npy"))
        return self._h

    @property
    def features_map(self):
        if self._fm is None:
            self._fm = np.load(os.path.join(self.outdir, "features.npy"))
        return self._fm


def load_rule(path):
    import importlib.util
    name = "relief_rule_" + os.path.splitext(os.path.basename(path))[0]
    spec = importlib.util.spec_from_file_location(name, path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def run_rule(path, out, plate=None):
    """One compiled rule on one plate -> evidence check dict (status PASS|FAIL|BLOCKED; N/A is a PASS)."""
    rid = os.path.splitext(os.path.basename(path))[0]
    try:
        mod = load_rule(path)
        note = getattr(mod, "NOTE", "")
        res = mod.check(plate or RulePlate(out))
        status, measured, detail = (list(res) + ["", ""])[:3]
        status = str(status).upper().replace("/", "")
        applicable = status != "NA"
        if status == "NA":
            status = "PASS"
        if status not in ("PASS", "FAIL"):
            status, detail = "BLOCKED", f"rule returned status {res[0]!r}"
    except Exception as e:
        note, status, measured, detail, applicable = "", "BLOCKED", f"rule crashed: {e!r}", traceback.format_exc(limit=2), True
    return {"id": f"rule_{rid}", "name": f"learned rule {rid}", "group": "learned rules", "status": status,
            "measured": str(measured), "detail": str(detail), "applicable": applicable,
            "rule": f"teacher send-back {rid}: {note}", "image": "preview.png"}


def check_learned_rules(out, rules_dir=None):
    d = rules_dir or RULES_DIR
    if not os.path.isdir(d):
        return [], []
    checks, fb = [], []
    plate = None
    for fn in sorted(os.listdir(d), key=lambda n: (len(n), n)):
        if not (fn.startswith("L") and fn.endswith(".py")):
            continue
        if plate is None:
            plate = RulePlate(out)
        c = run_rule(os.path.join(d, fn), out, plate)
        checks.append(c)
        if c["status"] != "PASS":
            fb.append(f"LEARNED RULE {fn[:-3]} ({c['rule']}): {c['status']} - {c['measured']}. {c['detail']}")
    return checks, fb


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("outdir")
    ap.add_argument("--original")
    a = ap.parse_args(argv)
    t0 = time.time()
    checks, fb = [], []
    try:
        bpath = os.path.join(a.outdir, "build.json")
        if os.path.exists(bpath):
            with open(bpath) as f:
                bj = json.load(f)
            if not bj.get("ok", True):
                ev = {"verdict": "FAIL", "checks": [{"id": "build", "name": "figure.py runs", "status": "FAIL",
                      "measured": bj.get("error", ""), "rule": "figure.py must run with the Plate DSL", "image": ""}],
                      "summary": "FAIL: figure.py did not build: " + bj.get("error", "")[:200],
                      "feedback_for_tracer": "figure.py raised an error: " + bj.get("error", "") + "\n" +
                      bj.get("traceback", "")[-800:], "seconds": 0}
                with open(os.path.join(a.outdir, "evidence.json"), "w") as f:
                    json.dump(ev, f, ensure_ascii=False, indent=1)
                print(ev["summary"])
                return 0
        ctx = Ctx(a.outdir)
        steps = []
        c, f, dots, clusters, p, Pc = check_braille(ctx)
        checks.append(c), fb.extend(f)
        c, f = check_dots(ctx, dots, clusters, p, Pc)
        checks.append(c), fb.extend(f)
        pairs = pair_distances(ctx)
        for fn in (lambda: check_separation(ctx, pairs), lambda: check_fingertip(ctx, pairs),
                   lambda: check_fidelity(ctx, a.original), lambda: check_printable(ctx)):
            try:
                c, f = fn()
            except Exception as e:
                c, f = {"id": "error", "name": "check crashed", "status": "BLOCKED", "measured": repr(e),
                        "rule": "", "image": ""}, [traceback.format_exc(limit=2)]
            checks.append(c), fb.extend(f)
        c, f = check_learned_rules(a.outdir)
        checks.extend(c), fb.extend(f)
        del steps
    except Exception as e:
        checks.append({"id": "error", "name": "inspect crashed", "status": "BLOCKED", "measured": repr(e), "rule": "",
                       "image": ""})
        fb.append(traceback.format_exc())
    st = [c["status"] for c in checks]
    verdict = "FAIL" if "FAIL" in st else ("BLOCKED" if "BLOCKED" in st else "PASS")
    failing = [c for c in checks if c["status"] != "PASS"]
    summary = (f"PASS: all {len(checks)} checks" if verdict == "PASS" else
               f"{verdict}: " + "; ".join(f"{c['id']} — {c['measured'][:120]}" for c in failing))
    ev = {"verdict": verdict, "checks": checks, "summary": summary,
          "feedback_for_tracer": "\n".join(fb) if verdict != "PASS" else "",
          "seconds": round(time.time() - t0, 1)}
    with open(os.path.join(a.outdir, "evidence.json"), "w") as f:
        json.dump(ev, f, ensure_ascii=False, indent=1, default=lambda o: o if not isinstance(o, np.generic) else o.item())
    print(f"{verdict} ({ev['seconds']}s): {summary}")
    for c in checks:
        print(f"  {c['status']:7} {c['id']:16} {c['measured'][:150]}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
