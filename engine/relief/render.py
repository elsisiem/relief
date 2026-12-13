"""Shaded renders (raking light) and STL meshing."""
import math

import numpy as np
from PIL import Image
from scipy import ndimage
from scipy.spatial import Delaunay

FINGER_SIGMA_MM = 0.85   # Gaussian sigma; FWHM = 2.0 mm (fingertip two-point threshold)


def fingertip(h, res):
    return ndimage.gaussian_filter(h, FINGER_SIGMA_MM / res, mode="constant")


def shade(h, res, exag=2.2, az=315.0, alt=26.0, color=(0.97, 0.94, 0.87), bg=None, shadows=True):
    """Raking-light render of a heightmap -> uint8 RGB."""
    z = h.astype(np.float32) * exag
    gy, gx = np.gradient(z, res)          # rows go down (= -y)
    nx, ny, nz = -gx, gy, np.ones_like(z)
    inv = 1.0 / np.sqrt(nx * nx + ny * ny + nz * nz)
    nx, ny, nz = nx * inv, ny * inv, nz * inv
    a, e = math.radians(az), math.radians(alt)
    lx, ly, lz = math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e)
    lam = np.clip(nx * lx + ny * ly + nz * lz, 0, 1)
    hx, hy, hz = lx, ly, lz + 1.0
    hn = math.sqrt(hx * hx + hy * hy + hz * hz)
    spec = np.clip((nx * hx + ny * hy + nz * hz) / hn, 0, 1) ** 60
    if shadows:
        sh = np.zeros_like(z)
        step_r, step_c = -math.cos(a), math.sin(a)   # toward the light in (row, col)
        rise = math.tan(e) * res
        for k in range(1, 25):
            dr, dc = int(round(k * step_r)), int(round(k * step_c))
            shifted = np.roll(np.roll(z, -dr, 0), -dc, 1)
            np.maximum(sh, shifted - z - k * rise, out=sh)
        lam = lam * np.where(sh > 0, 0.45, 1.0)
    # soft ambient occlusion
    ao = np.clip(1.0 - 0.5 * np.clip(ndimage.uniform_filter(z, 11) - z, 0, None), 0.6, 1.0)
    base = lam / max(lz, 1e-3)
    lum = (0.22 + 0.70 * np.clip(base, 0, 1.6)) * ao
    col = np.stack([lum * color[0], lum * color[1], lum * color[2]], -1)
    col += 0.35 * spec[..., None]
    col[..., 2] += 0.05 * (1 - np.clip(base, 0, 1))     # cool tint in shadow
    col *= (0.9 + 0.1 * np.clip(h / 0.6, 0, 1))[..., None]      # raised plateaus read slightly brighter
    # gentle vignette, like a studio photo of the plate
    ny_, nx_ = z.shape
    yy = (np.arange(ny_) - ny_ / 2)[:, None] / ny_
    xx = (np.arange(nx_) - nx_ / 2)[None, :] / nx_
    col *= (1 - 0.18 * (xx * xx + yy * yy) * 2.2)[..., None]
    return (np.clip(col, 0, 1) * 255).astype(np.uint8)


def save_png(rgb, path, scale=1.0):
    im = Image.fromarray(rgb)
    if scale != 1.0:
        im = im.resize((int(im.width * scale), int(im.height * scale)), Image.LANCZOS)
    im.save(path, optimize=True)


# ---------------- STL ----------------
def mesh_from_heightmap(h, res, W, H, base=1.5, grid=0.4, coarse=4.8):
    """Watertight, decimated heightmap solid. Returns (vertices Nx3, faces Mx3)."""
    xs = np.arange(0, W + 1e-6, grid)
    ys = np.arange(0, H + 1e-6, grid)
    if xs[-1] < W - 1e-6:
        xs = np.append(xs, W)
    if ys[-1] < H - 1e-6:
        ys = np.append(ys, H)
    nr, nc = h.shape
    ci = np.clip(np.floor(xs / res).astype(int), 0, nc - 1)
    ri = np.clip(np.floor((H - ys) / res).astype(int), 0, nr - 1)
    # max-pool so thin features are not lost when sampling
    hm = ndimage.maximum_filter(h, size=max(int(round(grid / res)), 1))
    Z = hm[ri][:, ci]                       # (len(ys), len(xs)), row j = ys[j]
    rng = ndimage.maximum_filter(Z, 3) - ndimage.minimum_filter(Z, 3)
    keep = rng > 0.02
    step = max(int(round(coarse / grid)), 1)
    keep[::step, ::step] = True
    keep[0, :] = keep[-1, :] = keep[:, 0] = keep[:, -1] = True
    jj, ii = np.nonzero(keep)
    pts = np.c_[xs[ii], ys[jj]]
    zt = Z[jj, ii] + base
    tri = Delaunay(pts).simplices
    # orient CCW (normal +z)
    p0, p1, p2 = pts[tri[:, 0]], pts[tri[:, 1]], pts[tri[:, 2]]
    cross = (p1[:, 0] - p0[:, 0]) * (p2[:, 1] - p0[:, 1]) - (p1[:, 1] - p0[:, 1]) * (p2[:, 0] - p0[:, 0])
    tri[cross < 0] = tri[cross < 0][:, [0, 2, 1]]
    tri = tri[np.abs(cross) > 1e-12]
    n = len(pts)
    # boundary loop, CCW: bottom edge L->R, right edge B->T, top R->L, left T->B
    idx = {(round(x, 4), round(y, 4)): k for k, (x, y) in enumerate(pts)}
    loop = [(x, ys[0]) for x in xs] + [(xs[-1], y) for y in ys[1:]] + [(x, ys[-1]) for x in xs[::-1][1:]] + \
        [(xs[0], y) for y in ys[::-1][1:-1]]
    bidx = np.array([idx[(round(x, 4), round(y, 4))] for x, y in loop])
    B = len(bidx)
    verts = np.zeros((n + B + 1, 3))
    verts[:n, :2], verts[:n, 2] = pts, zt
    verts[n:n + B, :2] = pts[bidx]
    verts[n + B] = (W / 2, H / 2, 0)
    faces = [tri]
    k = np.arange(B)
    k1 = (k + 1) % B
    top_a, top_b = bidx[k], bidx[k1]
    bot_a, bot_b = n + k, n + k1
    faces.append(np.c_[top_a, bot_a, bot_b])       # outward walls (loop is CCW seen from above)
    faces.append(np.c_[top_a, bot_b, top_b])
    faces.append(np.c_[np.full(B, n + B), bot_b, bot_a])   # bottom, normal -z
    return verts.astype(np.float32), np.vstack(faces).astype(np.int64)


def write_stl(path, verts, faces):
    tris = verts[faces]
    nrm = np.cross(tris[:, 1] - tris[:, 0], tris[:, 2] - tris[:, 0])
    nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
    rec = np.zeros(len(faces), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    rec["n"], rec["v"] = nrm, tris
    with open(path, "wb") as f:
        f.write(b"RELIEF tactile plate".ljust(80, b" "))
        f.write(np.uint32(len(faces)).tobytes())
        f.write(rec.tobytes())


def read_stl(path):
    with open(path, "rb") as f:
        f.read(80)
        n = int(np.frombuffer(f.read(4), np.uint32)[0])
        rec = np.frombuffer(f.read(50 * n), dtype=[("n", "<f4", 3), ("v", "<f4", (3, 3)), ("a", "<u2")])
    return rec["v"].copy()
