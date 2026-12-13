# relief engine — Plate DSL (for the tracer droid)
`cd engine && python3 -m relief.build figure.py OUT` → OUT/{heightmap.npy, plate.pdf, plate.stl, preview.png, fingertip.png, braille.json, build.json, features.npy}
`python3 -m relief.inspect OUT [--original original.png]` → OUT/evidence.json + OUT/overlay_{braille,separation,fingertip,fidelity_plate}.png
(+ overlay_fidelity.png with --original). Both exit 0; read `verdict`. A crashing figure.py → verdict FAIL with the error as feedback.
Examples: `examples/{parabola,bars,cell}.py` pass; `examples/cell_bad.py` fails readback + separation + fingertip on purpose.

## figure.py
```python
from relief import Plate
def build(p: Plate):
    p.meta(title="Parabola y = x^2 - 4", kind="graph", source="worksheet p1 fig 2",
           keypoints={"vertex": (0, -4), "x-intercept L": (-2, 0), "x-intercept R": (2, 0)})
    p.axes(x=(-4, 4), y=(-5, 12), box=(20, 20, 230, 160), ticks=1, tick_labels={"y": [4, 8]})
    p.curve(lambda x: x*x - 4, x=(-4, 4), name="parabola")
    p.point((0, -4), data=True, name="vertex")
    p.label("y", at=(129, 160))
    p.expect(features=1)
```
## Units and frame
mm, origin bottom-left, plate 250 x 180 mm (`p.W`, `p.H`). Keep everything ≥ 5 mm from the edges.
`data=True` (or `p.curve`) means coordinates are graph data units mapped through `p.axes`; `p.mm(x, y)` converts data → mm.

## Calls (all accept `name=` — use it, FAIL feedback quotes names)
| call | does |
|---|---|
| `p.meta(title, kind="graph"\|"chart"\|"diagram"\|"map"\|"other", source="", keypoints=None)` | keypoints: `{name: (x, y)}` in DATA units, read off the worksheet (vertex, intercepts). Checked on the plate within 1 mm. |
| `p.axes(x=(x0,x1), y=(y0,y1), box=(left,bottom,right,top), ticks=1, tick_labels=None, name="axes")` | raised axes (at x=0 / y=0 if in range, else box edge) + 3 mm ticks every `ticks` data units (`(dx,dy)` ok, 0 = none). `tick_labels={"x":[...], "y":[...]}` puts Braille numbers below / left of those ticks. Keep tick spacing ≥ 4 mm. |
| `p.curve(f, x=(a,b), width=1.2)` | function graph in data units, clipped to the axes y-range. |
| `p.line([(x,y),...], width=1.2, closed=False, data=False)` | raised polyline (1.0 mm high). Lines that meet/cross are fine. |
| `p.area(polygon, texture="dots"\|"lines"\|"grid"\|"solid"\|None, outline=True, data=False)` | textured region with raised outline. Later areas paint over earlier ones (nest inner regions after outer). Max 5 textures per plate. |
| `p.point((x,y), r=1.5, data=False)` | raised dome marker (r ≥ 1.5 mm, never Braille-sized). A point on a line/curve/axis is auto-enlarged to r ≥ 2.5 mm and raised 2.0 mm (lines are 1.0) so it is distinct by touch. |
| `p.label(text, at=(x,y), leader_to=None, anchor="left", data=False, key=None)` | UEB Grade 1 Braille. `at` = anchor point of the Braille line at its vertical middle (`anchor` left/center/right). `leader_to=(x,y)` draws a leader that starts 2 mm off the label and must END ON the target feature. |
| `p.expect(features=N, tol=0)` | how many separate raised objects a fingertip should find (Braille and leaders excluded; touching things = one object; textures don't count, their outlines do). |
| helpers | `p.rect(l,b,r,t)`, `p.circle((cx,cy), r)`, `p.ellipse((cx,cy), rx, ry, angle=0)` return polygons (mm) for `area`/`line(closed=True)`. |

## Braille sizing (ADA 703.3: dot 1.55 mm, height 0.75 mm, dot pitch 2.4, cell pitch 6.4 mm)
- A label of n cells is `6.4*n - 2.4` mm wide and 6.4 mm tall (±3.2 mm around `at` y).
- Cells: 1 per letter; +1 before a capital (keep labels lower-case); a number = numeric sign + 1 per digit;
  `- + = ( ) /` take 2 cells each; `^` (superscript) 1; space 1.
- Characters: a-z A-Z 0-9 space , . ? ! ' : ; - ( ) / + = × * % ^ ÷ < > " & # °  (² → ^2; accents dropped).
  `p.label` returns its bbox `(l, b, r, t)` in mm — use it to check spacing while placing.
- Labels over 8 cells become an automatic 2-letter key (e.g. "mitochondrion" → "mi") with the full word on the
  Braille key page. Force with `key="mt"` or `key=False`. Size the space for the KEY, not the word.

## Rules the inspector enforces (write to pass them)
1. braille_readback: Braille is read back off the final heightmap; any dot touching a line/texture is lost → FAIL.
2. dot_geometry: you can't break it (engine sets dots) unless labels overlap.
3. separation: separate features ≥ 3.2 mm apart (touching/crossing lines are fine). Every label ≥ 3.2 mm from
   everything except its own leader. Label-to-label ≥ 3.2 mm.
4. fingertip: heightmap is blurred to 2 mm fingertip resolution; separate objects closer than ~2.5 mm melt into
   one → FAIL. Object count must equal `p.expect(features=N)` (±tol).
5. fidelity: graphs: every meta keypoint must lie within 1 mm of the drawn curve. Others: outline overlaid on the
   original for the human.
6. printable: watertight, fits 256 mm bed (automatic).

## Tips
- Simplify: tactile ≠ print. Drop decoration, shading, arrows, gridlines; ≤ 5 textures; one idea per plate.
- Reconstruct graphs from the math (`p.curve`), not pixels. Mark vertex/intercepts with `p.point(..., data=True)`.
- Put labels in open space with a short leader; never place Braille on top of a texture or line.
- Bars: `p.area(p.rect(...), texture="solid")` standing on the x axis (touching is fine), label under each bar.
- Diagrams: outer outline first (`area(..., texture=None)`), then inner regions with DIFFERENT textures, ≥ 4 mm gaps.
- Reading FAIL feedback: it names features + mm positions; move things, shorten labels, or use a key, then rebuild.
