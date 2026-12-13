# Map: land use on Kestrel Island. Forest (north-west), farmland (north-east, east of the forest),
# town (south-west, on the coast), a river flowing south-east from the forest/farmland corner, north arrow.
# Removed: colour fills, printed caption "Figure 1.", print labels inside regions (R1, R5).
# Regions rebuilt from the printed polygon vertices (R2), inset 5 mm from the coast and from each other so
# each one is a separate object (R3). Textures: forest solid, farmland lines, town grid; no dots (L1, R4).
# North arrow kept: the question asks for a compass direction. Labels sit in the open (untextured) island
# with leaders (R5); none exceeds 8 cells, so no keys (R6).
from relief import Plate


def build(p: Plate):
    S = 0.32

    def mm(px, py):
        return (15 + (px - 72) * S, 160 - (py - 85) * S)

    def inset(poly, d):
        n = len(poly)
        area = sum(poly[i][0] * poly[(i + 1) % n][1] - poly[(i + 1) % n][0] * poly[i][1] for i in range(n))
        sgn = 1 if area > 0 else -1
        lines = []
        for i in range(n):
            (x1, y1), (x2, y2) = poly[i], poly[(i + 1) % n]
            dx, dy = x2 - x1, y2 - y1
            L = (dx * dx + dy * dy) ** 0.5
            nx, ny = -dy / L * sgn, dx / L * sgn
            lines.append(((x1 + nx * d, y1 + ny * d), (dx, dy)))
        out = []
        for i in range(n):
            (p1, d1), (p2, d2) = lines[i - 1], lines[i]
            den = d1[0] * d2[1] - d1[1] * d2[0]
            t = ((p2[0] - p1[0]) * d2[1] - (p2[1] - p1[1]) * d2[0]) / den
            out.append((p1[0] + d1[0] * t, p1[1] + d1[1] * t))
        return out

    def mid(a, b):
        return ((a[0] + b[0]) / 2, (a[1] + b[1]) / 2)

    p.meta(title="land use on kestrel island", kind="map", source="worksheet map fig 1")

    island = [mm(*v) for v in [(84, 229), (188, 125), (362, 85), (558, 114), (651, 252),
                               (638, 414), (506, 501), (304, 519), (142, 507), (72, 437)]]
    forest = inset([mm(*v) for v in [(84, 229), (188, 125), (362, 85), (362, 252), (211, 287)]], 5)
    farm = inset([mm(*v) for v in [(362, 85), (558, 114), (651, 252), (488, 275), (362, 252)]], 5)
    town = inset([mm(*v) for v in [(200, 385), (327, 403), (304, 519), (142, 507)]], 5)
    river = [mm(*v) for v in [(372, 268), (395, 263), (412, 270), (430, 290), (450, 325),
                              (468, 348), (485, 353), (505, 346), (522, 345), (537, 356)]]

    p.area(island, texture=None, name="island coast")
    p.area(forest, texture="solid", name="forest")
    p.area(farm, texture="lines", name="farmland")
    p.area(town, texture="grid", name="town")
    p.line(river, width=1.2, name="river")

    p.line([(222, 128), (222, 150)], width=1.0, name="north arrow shaft")
    p.line([(217.5, 144.5), (222, 150), (226.5, 144.5)], width=1.0, name="north arrow head")

    # forest vertex 4 is the inset south corner; edge 4->0 is its south-west side
    p.label("forest", at=(30, 82), leader_to=mid(forest[4], forest[0]), name="forest label")
    # farm edge 2->3 is the south-east side facing the open island
    p.label("farmland", at=(144, 92), leader_to=mid(farm[2], farm[3]), name="farmland label")
    p.label("town", at=(105, 45), leader_to=mid(town[1], town[2]), name="town label")
    p.label("river", at=(150, 62), leader_to=river[8], name="river label")
    p.label("north", at=(222, 158), anchor="center", name="north label")

    p.expect(features=6)  # coast outline, forest, farmland, town, river, north arrow
