from relief import Plate

DATA = [("apple", 7), ("pear", 4), ("fig", 9), ("plum", 5)]


def build(p: Plate):
    p.meta(title="Fruit sold (kg)", kind="chart", source="example worksheet fig 2")
    p.axes(x=(0, 4), y=(0, 10), box=(40, 30, 230, 160), ticks=(0, 2), tick_labels={"y": [2, 4, 6, 8, 10]})
    for i, (name, v) in enumerate(DATA):
        l, _ = p.mm(i + 0.25, 0)
        r, top = p.mm(i + 0.75, v)
        p.area(p.rect(l, 30, r, top), texture="solid", name=f"bar {name}")
        p.label(name, at=((l + r) / 2, 21), anchor="center")
    p.label("kg", at=(37, 170), anchor="right")
    p.expect(features=1)   # bars stand on the x axis: axes + 4 bars are one connected object
