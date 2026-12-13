# Land use on Kestrel Island: island outline with three regions (forest, farmland, town)
# and a river; a north arrow. The question asks which region is north-east of the forest
# (farmland lies east of the forest along the north coast).
# Removed: colour fills and the caption number "Figure 1." (R1). Colours replaced by textures:
# forest dots, farmland lines, town grid, island plain (R4). Region names sit in the plain
# island area with leaders, never on a texture (R5). North arrow kept because the question needs it (R1).
from relief import Plate


def build(p: Plate):
    def m(px, py):
        return (20 + (px - 72) * 0.3, 150 - (py - 85) * 0.3)

    def poly(pts):
        return [m(x, y) for x, y in pts]

    p.meta(title="land use on kestrel island", kind="map", source="worksheet 2 fig 1")

    island = poly([(72, 437), (84, 229), (187, 125), (361, 85), (558, 114), (651, 252),
                   (638, 414), (505, 501), (304, 519), (141, 507)])
    forest = poly([(84, 229), (187, 125), (361, 85), (361, 252), (211, 287)])
    farmland = poly([(361, 85), (558, 114), (651, 252), (488, 275), (361, 252)])
    town = poly([(199, 385), (327, 403), (304, 519), (141, 507)])
    river = poly([(361, 252), (372, 268), (395, 263), (420, 280), (445, 320), (465, 350),
                  (485, 352), (510, 345), (537, 356)])

    p.area(island, texture=None, name="island")
    p.area(forest, texture="dots", name="forest")
    p.area(farmland, texture="lines", name="farmland")
    p.area(town, texture="grid", name="town")
    p.line(river, width=1.2, name="river")

    p.line([(225, 120), (225, 145)], width=1.0, name="north arrow")
    p.line([(221, 140), (225, 145), (229, 140)], width=1.0, name="north arrow head")

    p.label("land use on kestrel island", at=(15, 166), name="title")
    p.label("n", at=(225, 112), anchor="center", name="north label")
    p.label("forest", at=(28, 80), leader_to=(46, 98), name="forest label")
    p.label("farmland", at=(138, 85), leader_to=(165, 97), name="farmland label")
    p.label("river", at=(140, 60), leader_to=(150, 71.6), name="river label")
    p.label("town", at=(104, 40), leader_to=(92, 40), name="town label")

    # The island outline, the three regions and the river all touch, so they form one object.
    p.expect(features=2)
