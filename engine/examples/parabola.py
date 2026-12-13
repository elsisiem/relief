from relief import Plate


def build(p: Plate):
    p.meta(title="Parabola y = x^2 - 4", kind="graph", source="example worksheet fig 1",
           keypoints={"vertex": (0, -4), "x-intercept left": (-2, 0), "x-intercept right": (2, 0),
                      "y-intercept": (0, -4)})
    p.axes(x=(-4, 4), y=(-5, 12), box=(20, 20, 230, 160), ticks=1, tick_labels={"y": [4, 8], "x": [-4, 4]})
    p.curve(lambda x: x * x - 4, x=(-4, 4), name="parabola")
    for xy, nm in (((0, -4), "vertex"), ((-2, 0), "left intercept"), ((2, 0), "right intercept")):
        p.point(xy, r=1.8, data=True, name=nm)
    p.label("x", at=(238, 61.2))   # right end of the x axis
    p.label("y", at=(130, 166))    # top of the y axis
    p.expect(features=1)           # axes + curve + markers all touch: one raised object
