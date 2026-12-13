# Graph of the parabola y = x^2 - 4 for x from -4 to 4. It crosses the x-axis at x = -2 and x = 2
# and has its vertex at (0, -4).
# Removed: colour, gridlines, the printed caption number and the "vertex (0, -4)" note (R1). The
# question only asks where the graph crosses the x-axis, so only the -2 and 2 tick values are labelled.
# Re-plotted from the equation with raised markers on both intercepts and the vertex (R2). The y ticks
# are every 2 units to keep 9 ticks instead of 18 (R7). The Braille title is placed top-left (R8).
# v2 fix: title Braille written without spaces around = and - so it reads as one label (answers: braille_readback)
from relief import Plate


def build(p: Plate):
    p.meta(title="graph y=x^2-4", kind="graph", source="worksheet 1 fig 1",
           keypoints={"vertex": (0, -4), "x-intercept left": (-2, 0), "x-intercept right": (2, 0)})
    p.axes(x=(-4, 4), y=(-6, 12), box=(30, 20, 220, 140), ticks=(1, 2), name="axes")
    p.curve(lambda x: x * x - 4, x=(-4, 4), width=1.4, name="parabola")
    for xy, nm in (((-2, 0), "left x-intercept"), ((2, 0), "right x-intercept"), ((0, -4), "vertex")):
        p.point(xy, r=1.8, data=True, name=nm)

    # Intercept values sit outside the parabola (|x| > 2, below the axis), where no curve passes.
    xl, y0 = p.mm(-2, 0)
    xr, _ = p.mm(2, 0)
    p.label("-2", at=(xl - 4, y0 - 9), anchor="right", key=False, name="x tick -2")
    p.label("2", at=(xr + 4, y0 - 9), anchor="left", key=False, name="x tick 2")

    p.label("x", at=(224, y0), name="x axis label")
    p.label("y", at=(p.mm(0, 0)[0], 148), anchor="center", name="y axis label")
    p.label("graph y=x^2-4", at=(12, 165), key=False, name="title")
    p.expect(features=1)
