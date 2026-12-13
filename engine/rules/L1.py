"""L1: every bar in a bar chart has its own texture, so neighbouring bars can be told apart by touch."""
import re

import numpy as np

RULE_ID = "L1"
NOTE = "Give each bar a different texture (dots, lines, grid) so students can tell neighbouring bars apart by touch."

BAR_NAME = re.compile(r"\b(bar|bars|column|columns)\b", re.I)
# The DSL has four fills; an outline-only bar (texture None) is a fifth distinct surface.
SURFACES = 5


def _surface(f):
    return f.get("texture") or "outline"


def _bars(plate):
    return [f for f in plate.features if f.get("kind") == "area" and BAR_NAME.search(str(f.get("name") or ""))]


def _left_to_right(plate, bars):
    try:
        fm = plate.features_map
        cols = np.arange(fm.shape[1])
        keyed = []
        for i, f in enumerate(bars):
            colmask = (fm == f["id"]).any(axis=0)
            x = float(cols[colmask].mean()) if colmask.any() else float("inf")
            keyed.append((x, i, f))
        keyed.sort(key=lambda t: (t[0], t[1]))
        return [f for _, _, f in keyed]
    except Exception:
        return list(bars)


def _short(f):
    return re.sub(r"^\s*(bar|column)s?\s+", "", str(f.get("name") or f"#{f.get('id')}"), flags=re.I)


def check(plate):
    bars = _bars(plate)
    if len(bars) < 2:
        return ("NA", f"{len(bars)} bar area(s) on this plate", "rule applies only to plates with two or more bars")

    ordered = _left_to_right(plate, bars)
    surf = [_surface(f) for f in ordered]
    listing = ", ".join(f"{_short(f)}={s}" for f, s in zip(ordered, surf))

    groups = {}
    for f, s in zip(ordered, surf):
        groups.setdefault(s, []).append(_short(f))
    shared = {s: names for s, names in groups.items() if len(names) > 1}

    neighbours = [(_short(a), _short(b), sa) for a, b, sa, sb in zip(ordered, ordered[1:], surf, surf[1:]) if sa == sb]

    if len(bars) <= SURFACES:
        if not shared:
            return ("PASS", f"{len(bars)} bars, {len(groups)} different textures ({listing})", "")
        measured = "; ".join(f"bars {'/'.join(n)} share texture {s}" for s, n in sorted(shared.items()))
        unused = [t for t in ("dots", "lines", "grid", "solid", "outline") if t not in groups]
        return ("FAIL", f"{len(bars)} bars, only {len(groups)} different texture(s): {measured}",
                f"give each bar its own texture ({listing}); still unused: {', '.join(unused)} "
                f"(outline = texture=None)")

    # More bars than distinct surfaces exist: the most that can be asked is that neighbours differ.
    if not neighbours:
        return ("PASS", f"{len(bars)} bars (more than {SURFACES} textures exist); no two neighbouring bars share a "
                        f"texture ({listing})", "")
    measured = "; ".join(f"neighbouring bars {a}/{b} share texture {s}" for a, b, s in neighbours)
    return ("FAIL", f"{len(bars)} bars: {measured}",
            f"alternate textures so that side-by-side bars differ ({listing})")
