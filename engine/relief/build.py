"""figure.py -> plate outputs.   python3 -m relief.build figure.py OUTDIR"""
import json
import os
import runpy
import sys
import time
import traceback

import numpy as np

from . import braille, render
from .plate import (BASE_T, CELL_P, DOT_D, DOT_H, DOT_P, LINE_P, Plate)

LETTER_W, LETTER_H = 279.4, 215.9
INK = "#a3a3a3"   # light grey: readable for sighted helpers, too light to swell on capsule paper


def _wrap_cells(text, max_cells):
    lines, cur = [], ""
    for w in text.split():
        cand = (cur + " " + w).strip()
        if cur and len(braille.encode(cand)) > max_cells:
            lines.append(cur)
            cur = w
        else:
            cur = cand
    if cur:
        lines.append(cur)
    return lines


def _draw_braille(ax, text, x0, ymid):
    from matplotlib.patches import Circle
    cells = braille.encode(text)
    for k, cell in enumerate(cells):
        for d in braille.dots_of(cell):
            col, row = (0, d - 1) if d <= 3 else (1, d - 4)
            ax.add_patch(Circle((x0 + DOT_D / 2 + k * CELL_P + col * DOT_P, ymid + DOT_P - row * DOT_P),
                                DOT_D / 2, color="black", lw=0))
    return len(cells)


def write_pdf(path, h, p, keys):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.backends.backend_pdf import PdfPages
    title = p.info.get("title") or "Tactile plate"
    with PdfPages(path, metadata={"Title": title, "Creator": "RELIEF engine"}) as pdf:
        # page 1: the plate, 1:1
        fig = plt.figure(figsize=(LETTER_W / 25.4, LETTER_H / 25.4))
        ax = fig.add_axes([0, 0, 1, 1])
        ax.set_xlim(0, LETTER_W)
        ax.set_ylim(0, LETTER_H)
        ax.axis("off")
        ox, oy = (LETTER_W - p.W) / 2, (LETTER_H - p.H) / 2
        ax.imshow((h > 0.05).astype(np.uint8), cmap="gray_r", vmin=0, vmax=1, interpolation="nearest",
                  extent=(ox, ox + p.W, oy, oy + p.H), origin="upper")
        for cx, cy in ((ox, oy), (ox + p.W, oy), (ox, oy + p.H), (ox + p.W, oy + p.H)):
            ax.plot([cx - 4, cx + 4], [cy, cy], color=INK, lw=0.4)
            ax.plot([cx, cx], [cy - 4, cy + 4], color=INK, lw=0.4)
        ax.text(ox, LETTER_H - 9, title, color=INK, fontsize=10, va="center")
        ax.text(ox, 7, f"RELIEF · swell/capsule paper · print at 100% (1:1, {p.W:.0f}×{p.H:.0f} mm) · black = raised"
                f" · Braille: UEB Grade 1 · key on page 2 · {p.info.get('source', '')}", color=INK, fontsize=6.5,
                va="center")
        pdf.savefig(fig)
        plt.close(fig)
        # page 2: Braille title + key
        fig = plt.figure(figsize=(LETTER_W / 25.4, LETTER_H / 25.4))
        ax = fig.add_axes([0, 0, 1, 1])
        ax.set_xlim(0, LETTER_W)
        ax.set_ylim(0, LETTER_H)
        ax.axis("off")
        x0, y = 20.0, LETTER_H - 22
        max_cells = int((LETTER_W - 40) // CELL_P)
        ax.text(x0, LETTER_H - 10, f"{title} — Braille title and key", color=INK, fontsize=9, va="center")
        for line in _wrap_cells(title, max_cells):
            _draw_braille(ax, line, x0, y)
            y -= LINE_P
        y -= 6
        entries = sorted(keys.items())
        if entries:
            _draw_braille(ax, "key", x0, y)
            ax.text(x0, y - 5.5, "key", color=INK, fontsize=6)
            y -= LINE_P + 4
        for k, full in entries:
            n = _draw_braille(ax, k, x0, y)
            rest = _wrap_cells(full, max_cells - 4)
            for i, line in enumerate(rest):
                _draw_braille(ax, line, x0 + 4 * CELL_P, y - i * LINE_P)
            ax.text(x0, y - 5.5, f"{k} = {full}", color=INK, fontsize=6)
            y -= LINE_P * len(rest) + 4
        if not entries:
            ax.text(x0, y, "(no keyed labels on this plate)", color=INK, fontsize=8)
        pdf.savefig(fig)
        plt.close(fig)


def load_figure(path):
    ns = runpy.run_path(path, run_name="relief_figure")
    if "build" not in ns:
        raise SystemExit(f"{path}: no build(p) function")
    p = Plate()
    ns["build"](p)
    return p


def main(argv=None):
    argv = argv or sys.argv[1:]
    if len(argv) < 2:
        print("usage: python3 -m relief.build figure.py OUTDIR")
        return 0
    fig_path, out = argv[0], argv[1]
    os.makedirs(out, exist_ok=True)
    t0 = time.time()
    times = {}
    try:
        p = load_figure(fig_path)
        h, fm, feats = p.render()
        times["render"] = round(time.time() - t0, 2)
        np.save(os.path.join(out, "heightmap.npy"), h)
        np.save(os.path.join(out, "features.npy"), fm)
        labels = []
        for lab in p.labels:
            labels.append({"id": lab["id"], "text": lab["text"], "on_plate": lab["on_plate"], "keyed": lab["keyed"],
                           "unicode": braille.to_unicode(lab["cells"]),
                           "cells": [braille.dots_of(c) for c in lab["cells"]],
                           "bbox_mm": [round(v, 2) for v in lab["bbox"]], "at_mm": [round(v, 2) for v in lab["at"]],
                           "anchor": lab["anchor"], "leader_to": lab["leader_to"], "name": lab["name"]})
        title = p.info.get("title", "")
        bj = {"standard": "UEB Grade 1 (uncontracted); cells per ADA 703.3",
              "geometry_mm": {"dot_base_diameter": DOT_D, "dot_height": DOT_H, "dot_pitch": DOT_P,
                              "cell_pitch": CELL_P, "line_pitch": LINE_P},
              "title": {"text": title, "unicode": braille.to_unicode(braille.encode(title)) if title else ""},
              "labels": labels,
              "key": [{"key": k, "text": v, "key_unicode": braille.to_unicode(braille.encode(k)),
                       "text_unicode": braille.to_unicode(braille.encode(v))} for k, v in sorted(p.keys.items())]}
        with open(os.path.join(out, "braille.json"), "w") as f:
            json.dump(bj, f, ensure_ascii=False, indent=1)
        kp_mm = {}
        if p.ax is not None:
            kp_mm = {k: [round(c, 3) for c in p.mm(*v)] for k, v in p.info.get("keypoints", {}).items()}
        verts, faces = render.mesh_from_heightmap(h, p.res, p.W, p.H, base=BASE_T)
        render.write_stl(os.path.join(out, "plate.stl"), verts, faces)
        times["stl"] = round(time.time() - t0, 2)
        render.save_png(render.shade(h, p.res), os.path.join(out, "preview.png"))
        ft = render.fingertip(h, p.res)
        render.save_png(render.shade(ft, p.res, exag=3.5, color=(0.93, 0.86, 0.78), shadows=True),
                        os.path.join(out, "fingertip.png"))
        times["png"] = round(time.time() - t0, 2)
        write_pdf(os.path.join(out, "plate.pdf"), h, p, p.keys)
        times["pdf"] = round(time.time() - t0, 2)
        meta = {k: v for k, v in p.info.items()}
        meta["keypoints"] = {k: list(v) for k, v in meta.get("keypoints", {}).items()}
        bjs = {"ok": True, "figure": os.path.abspath(fig_path), "meta": meta, "W": p.W, "H": p.H, "res_mm": p.res,
               "frame": "heightmap row 0 = top edge (y=H); col 0 = left; values = mm above base",
               "base_mm": BASE_T, "expect": {"features": p.expected, "tol": p.tol},
               "axes": p.ax, "keypoints_mm": kp_mm,
               "features": [{k: v for k, v in f.items()} for f in feats],
               "stl": {"triangles": int(len(faces)), "bytes": os.path.getsize(os.path.join(out, "plate.stl"))},
               "timings_s": times}
        with open(os.path.join(out, "build.json"), "w") as f:
            json.dump(bjs, f, ensure_ascii=False, indent=1, default=str)
        print(f"built {out} in {time.time() - t0:.1f}s ({len(faces)} triangles)")
    except Exception as e:  # exit 0 always; error recorded
        err = "".join(traceback.format_exception(e))
        with open(os.path.join(out, "build.json"), "w") as f:
            json.dump({"ok": False, "error": str(e), "traceback": err}, f, indent=1)
        print("BUILD ERROR:", err)
    return 0


if __name__ == "__main__":
    sys.exit(main())
