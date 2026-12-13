from relief import Plate


def build(p: Plate):
    p.meta(title="Animal cell", kind="diagram", source="example worksheet fig 3")
    p.area(p.ellipse((125, 85), 80, 55), texture=None, name="membrane")
    p.area(p.circle((105, 85), 28), texture="dots", name="nucleus")
    p.area(p.circle((110, 90), 8), texture="solid", name="nucleolus")
    p.area(p.ellipse((170, 68), 20, 10, angle=20), texture="lines", name="mitochondrion")
    p.label("membrane", at=(12, 160), leader_to=(68.4, 123.9))
    p.label("nucleus", at=(150, 160), leader_to=(124.8, 104.8))
    p.label("nucleolus", at=(15, 12), leader_to=(104.5, 84.5))         # 9 cells -> key "nu"
    p.label("mitochondrion", at=(205, 12), leader_to=(176, 66))       # 13 cells -> key "mi"
    p.expect(features=4)   # membrane, nucleus, nucleolus, mitochondrion
