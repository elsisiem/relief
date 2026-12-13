# Bar chart: number of students in Class 7B choosing each favourite pet
# (dog 12, cat 9, fish 5, bird 3, rabbit 2); the question compares dog and cat.
# Removed: colour fill, gridlines, printed caption number and the x-axis title (R1);
# the title goes on the key page (R8).
# R7: y axis runs 0-12 with a tick at every student (12 ticks) so 9 and 12 can both be
# counted; even values labelled. Bars are solid on the baseline with wide gaps (R4, R7).
from relief import Plate

DATA = [("dog", 12), ("cat", 9), ("fish", 5), ("bird", 3), ("rabbit", 2)]

LEFT, BOTTOM, RIGHT, TOP = 45, 30, 240, 160


def build(p: Plate):
    p.meta(title="favourite pets in class 7b", kind="chart", source="worksheet 1 fig 2")
    p.axes(x=(0, 5), y=(0, 12), box=(LEFT, BOTTOM, RIGHT, TOP), ticks=(0, 1),
           tick_labels={"y": [2, 4, 6, 8, 10, 12]}, name="axes")
    for i, (pet, v) in enumerate(DATA):
        l, _ = p.mm(i + 0.2, 0)
        r, top = p.mm(i + 0.8, v)
        p.area(p.rect(l, BOTTOM, r, top), texture="solid", name=f"bar {pet}")
        p.label(pet, at=((l + r) / 2, 21), anchor="center", name=f"label {pet}")
    p.label("students", at=(LEFT, 170), anchor="left", name="y axis title")
    # bars stand on the x axis, so axes and all five bars form one connected object
    p.expect(features=1)
