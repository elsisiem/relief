# Figure 3: a typical animal cell, with the cell membrane, cytoplasm, nucleus, two mitochondria and a vacuole.
# The question asks which part controls the cell, so the nucleus gets its own grid texture and keeps its full Braille label (R1).
# Removed: colour fills, the unlabelled nucleolus (it would merge with the nucleus outline), and the "Figure 3." caption (R1).
# Long names are keyed (R6): cm = cell membrane, cy = cytoplasm, mi = mitochondrion.
# Textures: grid (nucleus), lines (vacuole), solid (mitochondria), so 3 in total (R4); no dots anywhere (L1). All labels sit outside the cell (R3, R5).
# v2 fix: vacuole moved inward from (87.9, 52) to (100, 55) so it clears the membrane by >10 mm and the nucleus by >4 mm (answers: separation)
# v3 fix: nucleus texture changed from dots to grid (answers: teacher send-back L1)
from relief import Plate


def build(p: Plate):
    p.meta(title="animal cell", kind="diagram", source="worksheet 1 fig 3")

    cell_c, cell_rx, cell_ry = (125, 85), 70, 53.6
    p.area(p.ellipse(cell_c, cell_rx, cell_ry), texture=None, name="cell membrane")

    nuc_c, nuc_r = (111.4, 88.2), 22.6
    p.area(p.circle(nuc_c, nuc_r), texture="grid", name="nucleus")

    p.area(p.ellipse((159.8, 109.9), 11, 5.8, angle=25), texture="solid", name="mitochondrion upper")
    p.area(p.ellipse((164.7, 61.2), 11, 5.8, angle=-25), texture="solid", name="mitochondrion lower")

    p.area(p.ellipse((100.0, 55.0), 10.1, 6.7), texture="lines", name="vacuole")

    p.label("nucleus", at=(10, 140), leader_to=(95.4, 104.2), key=False, name="label nucleus")
    p.label("vacuole", at=(10, 25), leader_to=(92.9, 50.3), key=False, name="label vacuole")
    p.label("cell membrane", at=(205, 140), leader_to=(178.6, 119.5), key="cm", name="label cell membrane")
    p.label("cytoplasm", at=(205, 85), leader_to=(180, 85), key="cy", name="label cytoplasm")
    p.label("mitochondrion", at=(205, 30), leader_to=(172.5, 57.5), key="mi", name="label mitochondrion")

    p.expect(features=5)
