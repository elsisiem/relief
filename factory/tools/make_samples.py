"""Draws the sample worksheet figures (original artwork, CC0) with matplotlib.
python3 factory/tools/make_samples.py  -> factory/samples/worksheet-{1,2}/*.png + worksheet.pdf/png"""
import os, math
import numpy as np
import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt
from matplotlib.patches import Ellipse, Circle, FancyBboxPatch, Polygon, Rectangle
from matplotlib.backends.backend_pdf import PdfPages

ROOT = os.path.join(os.path.dirname(__file__), "..", "samples")
W1, W2 = os.path.join(ROOT, "worksheet-1"), os.path.join(ROOT, "worksheet-2")

def save(fig, path):
    fig.savefig(path, dpi=150, bbox_inches="tight", facecolor="white")
    plt.close(fig)

def parabola(path):
    fig, ax = plt.subplots(figsize=(5, 4))
    x = np.linspace(-4, 4, 400)
    ax.plot(x, x**2 - 4, color="#1f4e9c", lw=2.2)
    ax.axhline(0, color="black", lw=1); ax.axvline(0, color="black", lw=1)
    ax.set_xlim(-4.5, 4.5); ax.set_ylim(-6, 13)
    ax.set_xticks(range(-4, 5)); ax.set_yticks(range(-6, 13, 2))
    ax.grid(True, color="#dddddd", lw=0.6)
    for px, py in [(-2, 0), (2, 0), (0, -4)]:
        ax.plot(px, py, "o", color="#c0392b", ms=6)
    ax.annotate("vertex (0, -4)", (0, -4), (0.6, -5.4), fontsize=9)
    ax.set_title("Figure 1. Graph of y = x² − 4", fontsize=11)
    ax.set_xlabel("x"); ax.set_ylabel("y")
    save(fig, path)

def bars(path):
    fig, ax = plt.subplots(figsize=(5, 4))
    pets = ["Dog", "Cat", "Fish", "Bird", "Rabbit"]
    n = [12, 9, 5, 3, 2]
    ax.bar(pets, n, color="#2e86ab", edgecolor="black")
    ax.set_ylim(0, 14); ax.set_yticks(range(0, 15, 2))
    ax.set_ylabel("Number of students"); ax.set_xlabel("Favourite pet")
    ax.set_title("Figure 2. Favourite pets in Class 7B", fontsize=11)
    ax.yaxis.grid(True, color="#dddddd"); ax.set_axisbelow(True)
    save(fig, path)

def cell(path):
    fig, ax = plt.subplots(figsize=(6, 4.4))
    ax.set_xlim(0, 12); ax.set_ylim(0, 8.8); ax.set_aspect("equal"); ax.axis("off")
    ax.add_patch(Ellipse((5.2, 4.4), 8.4, 6.4, fc="#fde9d9", ec="#7b3f00", lw=2.5))          # membrane
    ax.add_patch(Circle((4.4, 4.6), 1.35, fc="#b39ddb", ec="#4527a0", lw=2))                  # nucleus
    ax.add_patch(Circle((4.6, 4.8), 0.38, fc="#4527a0", ec="none"))                           # nucleolus
    for (cx, cy, a) in [(7.3, 5.9, 25), (7.6, 3.0, -20)]:
        ax.add_patch(Ellipse((cx, cy), 1.4, 0.65, angle=a, fc="#ef9a9a", ec="#b71c1c", lw=1.8))  # mitochondria
    ax.add_patch(Ellipse((3.0, 2.3), 1.2, 0.8, fc="#bbdefb", ec="#1565c0", lw=1.5))          # vacuole
    labels = [("Cell membrane", (9.2, 7.6), (8.4, 6.6)), ("Nucleus", (0.2, 7.4), (3.6, 5.6)),
              ("Mitochondrion", (9.4, 1.0), (7.8, 2.8)), ("Vacuole", (0.2, 0.6), (2.6, 2.0)),
              ("Cytoplasm", (9.6, 4.6), (8.6, 4.4))]
    for t, xy, tip in labels:
        ax.annotate(t, tip, xy, fontsize=10, arrowprops=dict(arrowstyle="-", lw=1))
    ax.set_title("Figure 3. A typical animal cell", fontsize=11)
    save(fig, path)

def clipart(path):
    """Decorative header art: smiling cartoon sun over a pencil. Carries no content."""
    fig, ax = plt.subplots(figsize=(4, 3))
    ax.set_xlim(0, 8); ax.set_ylim(0, 6); ax.set_aspect("equal"); ax.axis("off")
    for k in range(12):
        a = k * math.pi / 6
        ax.plot([4 + 1.5 * math.cos(a), 4 + 2.2 * math.cos(a)], [3.8 + 1.5 * math.sin(a), 3.8 + 2.2 * math.sin(a)],
                color="#f39c12", lw=4, solid_capstyle="round")
    ax.add_patch(Circle((4, 3.8), 1.3, fc="#f9d71c", ec="#e67e22", lw=3))
    ax.add_patch(Circle((3.55, 4.1), 0.14, fc="black")); ax.add_patch(Circle((4.45, 4.1), 0.14, fc="black"))
    t = np.linspace(math.pi * 1.15, math.pi * 1.85, 30)
    ax.plot(4 + 0.7 * np.cos(t), 3.75 + 0.6 * np.sin(t), color="black", lw=2.5)
    ax.add_patch(Rectangle((1.0, 0.6), 5.2, 0.7, fc="#f4d03f", ec="#7e5109", lw=2))
    ax.add_patch(Polygon([(6.2, 0.6), (6.2, 1.3), (7.1, 0.95)], fc="#f5cba7", ec="#7e5109", lw=2))
    ax.add_patch(Rectangle((0.6, 0.6), 0.4, 0.7, fc="#f1948a", ec="#7e5109", lw=2))
    ax.text(4, 5.85, "Have a sunny day of learning!", ha="center", fontsize=10, style="italic", color="#7e5109")
    save(fig, path)

def regions(path):
    """Map-like diagram: fictional island with three land-use regions and a river."""
    fig, ax = plt.subplots(figsize=(6, 4.4))
    ax.set_xlim(0, 12); ax.set_ylim(0, 8.8); ax.set_aspect("equal"); ax.axis("off")
    island = [(1, 2), (2.2, 0.8), (5, 0.6), (8.5, 0.9), (10.8, 2.4), (11, 5.2), (9.4, 7.6), (6, 8.1), (3, 7.4), (1.2, 5.6)]
    ax.add_patch(Polygon(island, fc="#d5f5e3", ec="black", lw=2.2))
    ax.add_patch(Polygon([(1.2, 5.6), (3, 7.4), (6, 8.1), (6, 5.2), (3.4, 4.6)], fc="#7dcea0", ec="black", lw=1.2, hatch=".."))  # forest
    ax.add_patch(Polygon([(6, 8.1), (9.4, 7.6), (11, 5.2), (8.2, 4.8), (6, 5.2)], fc="#f5b041", ec="black", lw=1.2, hatch="//"))  # farmland
    ax.add_patch(Polygon([(2.2, 0.8), (5, 0.6), (5.4, 2.6), (3.2, 2.9)], fc="#aab7b8", ec="black", lw=1.2, hatch="xx"))          # town
    rx = np.linspace(6.2, 9.0, 50); ax.plot(rx, 5.0 - 1.9 * (rx - 6.2) / 2.8 + 0.35 * np.sin(3 * rx), color="#2471a3", lw=3)
    ax.plot([6.2, 6.0], [5.0, 5.2], color="#2471a3", lw=3)
    for t, xy in [("Forest", (3.6, 6.3)), ("Farmland", (8.4, 6.5)), ("Town", (3.9, 1.7)), ("River", (8.6, 3.6))]:
        ax.text(*xy, t, ha="center", fontsize=10, weight="bold")
    ax.annotate("N", (11.4, 8.4), (11.4, 7.2), ha="center", fontsize=10, arrowprops=dict(arrowstyle="->", lw=1.6))
    ax.set_title("Figure 1. Land use on Kestrel Island", fontsize=11)
    save(fig, path)

def linechart(path):
    fig, ax = plt.subplots(figsize=(5, 4))
    months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    t = [4, 6, 10, 14, 18, 22, 25, 24, 20, 15, 9, 5]
    ax.plot(range(12), t, "o-", color="#c0392b", lw=2)
    ax.set_xticks(range(12)); ax.set_xticklabels(months, fontsize=8)
    ax.set_ylim(0, 30); ax.set_yticks(range(0, 31, 5)); ax.grid(True, color="#dddddd")
    ax.set_ylabel("Average temperature (°C)")
    ax.set_title("Figure 2. Monthly temperature in Kestrel Town", fontsize=11)
    save(fig, path)

def worksheet(folder, title, items, out_base):
    """Compose a 1-page US-letter worksheet from figure PNGs + questions."""
    fig = plt.figure(figsize=(8.5, 11))
    fig.text(0.08, 0.95, title, fontsize=16, weight="bold")
    fig.text(0.08, 0.925, "Name: ____________________    Date: ____________", fontsize=10)
    n = len(items); cols = 2; rows = math.ceil(n / cols)
    for i, (png, q) in enumerate(items):
        r, c = divmod(i, cols)
        h = 0.78 / rows
        ax = fig.add_axes([0.06 + c * 0.46, 0.9 - (r + 1) * h + 0.06, 0.42, h - 0.09])
        ax.imshow(plt.imread(os.path.join(folder, png))); ax.axis("off")
        fig.text(0.07 + c * 0.46, 0.9 - (r + 1) * h + 0.035, q, fontsize=9, wrap=True)
    fig.savefig(out_base + ".png", dpi=110, facecolor="white")
    with PdfPages(out_base + ".pdf") as pdf:
        pdf.savefig(fig)
    plt.close(fig)

if __name__ == "__main__":
    parabola(os.path.join(W1, "fig1_parabola.png")); bars(os.path.join(W1, "fig2_bar_chart.png"))
    cell(os.path.join(W1, "fig3_animal_cell.png")); clipart(os.path.join(W1, "fig4_clipart_sun.png"))
    worksheet(W1, "Grade 7 Science & Maths - Worksheet 4", [
        ("fig4_clipart_sun.png", ""),
        ("fig1_parabola.png", "1. Where does the graph cross the x-axis?"),
        ("fig2_bar_chart.png", "2. How many more students chose Dog than Cat?"),
        ("fig3_animal_cell.png", "3. Name the part that controls the cell.")], os.path.join(W1, "worksheet"))
    regions(os.path.join(W2, "fig1_island_map.png")); linechart(os.path.join(W2, "fig2_line_chart.png"))
    worksheet(W2, "Grade 7 Geography - Kestrel Island", [
        ("fig1_island_map.png", "1. Which region is north-east of the forest?"),
        ("fig2_line_chart.png", "2. Which month is warmest?")], os.path.join(W2, "worksheet"))
    print("ok")
