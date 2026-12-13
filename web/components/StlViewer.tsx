"use client";
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const MAX_STL_BYTES = 70 * 1024 * 1024;

/** Height field from a plate image (dark = raised). Used when no STL can be loaded. */
async function geometryFromImage(src: string, mm: [number, number], invert: boolean): Promise<THREE.BufferGeometry> {
  const img = new Image();
  img.crossOrigin = "anonymous";
  await new Promise<void>((res, rej) => { img.onload = () => res(); img.onerror = () => rej(new Error("image")); img.src = src; });
  const nx = 420, ny = Math.round((nx * mm[1]) / mm[0]);
  const c = document.createElement("canvas");
  c.width = nx; c.height = ny;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, nx, ny);
  ctx.filter = "blur(0.6px)";
  ctx.drawImage(img, 0, 0, nx, ny);
  const px = ctx.getImageData(0, 0, nx, ny).data;
  const geo = new THREE.PlaneGeometry(mm[0], mm[1], nx - 1, ny - 1);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < nx * ny; i++) {
    const lum = (px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11) / 255;
    const h = invert ? 1 - lum : lum;
    pos.setZ(i, Math.max(0, Math.min(1, (h - 0.15) / 0.6)) * 0.8);
  }
  geo.computeVertexNormals();
  return geo;
}

export default function StlViewer({ stlUrl, imageUrl, title, mm }: { stlUrl?: string; imageUrl?: string; title: string; mm?: [number, number] }) {
  const mmW = mm?.[0] ?? 250, mmH = mm?.[1] ?? 180;
  const host = useRef<HTMLDivElement>(null);
  const [msg, setMsg] = useState("Loading the 3D plate…");
  const [source, setSource] = useState<"stl" | "image" | null>(null);
  const [light, setLight] = useState(225);
  const [exag, setExag] = useState(3);
  const api = useRef<{ setLight(a: number): void; setExag(z: number): void; reset(): void; nudge(dx: number, dy: number): void } | null>(null);

  useEffect(() => {
    const el = host.current;
    if (!el) return;
    let dead = false;
    let raf = 0;
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setMsg("3D is not available in this browser. The plate and fingertip views show the same plate.");
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.cssText = "width:100%;height:100%;display:block;touch-action:none";
    renderer.domElement.setAttribute("aria-hidden", "true");

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(32, 1, 1, 4000);
    camera.up.set(0, 0, 1);
    const home = new THREE.Vector3(-30, -255, 270);
    camera.position.copy(home);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.minDistance = 60;
    controls.maxDistance = 900;
    controls.maxPolarAngle = Math.PI * 0.49;
    scene.add(new THREE.HemisphereLight(0xfff6e6, 0x6b5f4d, 1.15));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.4);
    scene.add(key);
    const placeLight = (deg: number) => {
      const a = (deg * Math.PI) / 180;
      key.position.set(Math.cos(a) * 300, -Math.sin(a) * 300, 95); // low, raking
    };
    placeLight(225);

    const material = new THREE.MeshStandardMaterial({ color: 0xf4ecdb, roughness: 0.78, metalness: 0.0, flatShading: false });
    const group = new THREE.Group();
    scene.add(group);
    let mesh: THREE.Mesh | null = null;

    let dirty = true;
    const invalidate = () => { dirty = true; };
    controls.addEventListener("change", invalidate);
    const tick = () => {
      raf = requestAnimationFrame(tick);
      controls.update();
      if (dirty) { dirty = false; renderer.render(scene, camera); }
    };
    const resize = () => {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      const fit = w / h < 1.2 ? 1.25 : 1;
      camera.position.copy(home).multiplyScalar(fit);
      camera.updateProjectionMatrix();
      invalidate();
    };
    const ro = new ResizeObserver(resize);
    ro.observe(el);
    resize();
    tick();

    const place = (geo: THREE.BufferGeometry) => {
      geo.computeBoundingBox();
      const bb = geo.boundingBox!;
      const c = bb.getCenter(new THREE.Vector3());
      geo.translate(-c.x, -c.y, -bb.min.z);
      mesh = new THREE.Mesh(geo, material);
      group.add(mesh);
      group.scale.set(1, 1, 3);
      invalidate();
    };

    api.current = {
      setLight: (a) => { placeLight(a); invalidate(); },
      setExag: (z) => { group.scale.set(1, 1, z); invalidate(); },
      reset: () => { camera.position.copy(home); controls.target.set(0, 0, 0); controls.update(); invalidate(); },
      nudge: (dx, dy) => {
        const off = camera.position.clone().sub(controls.target);
        const sph = new THREE.Spherical().setFromVector3(new THREE.Vector3(off.x, off.z, -off.y));
        sph.theta += dx; sph.phi = Math.max(0.15, Math.min(Math.PI * 0.49, sph.phi + dy));
        const v = new THREE.Vector3().setFromSpherical(sph);
        camera.position.copy(controls.target).add(new THREE.Vector3(v.x, -v.z, v.y));
        controls.update(); invalidate();
      },
    };

    (async () => {
      let geo: THREE.BufferGeometry | null = null;
      if (stlUrl && !stlUrl.startsWith("/fixtures/")) {
        try {
          const r = await fetch(stlUrl);
          const len = Number(r.headers.get("content-length") ?? 0);
          if (!r.ok) throw new Error(String(r.status));
          if (len > MAX_STL_BYTES) throw new Error("too large");
          const buf = await r.arrayBuffer();
          geo = new STLLoader().parse(buf);
          if (!geo.attributes.normal) geo.computeVertexNormals();
          material.flatShading = true;
          material.needsUpdate = true;
          if (!dead) setSource("stl");
        } catch {
          geo = null;
        }
      }
      if (!geo && imageUrl) {
        try {
          geo = await geometryFromImage(imageUrl, [mmW, mmH], true);
          if (!dead) setSource("image");
        } catch {
          geo = null;
        }
      }
      if (dead) { geo?.dispose(); return; }
      if (!geo) { setMsg("The 3D plate could not be loaded. Use the STL download to open it in a slicer."); return; }
      place(geo);
      setMsg("");
    })();

    return () => {
      dead = true;
      cancelAnimationFrame(raf);
      ro.disconnect();
      controls.dispose();
      mesh?.geometry.dispose();
      material.dispose();
      renderer.dispose();
      renderer.domElement.remove();
      api.current = null;
    };
  }, [stlUrl, imageUrl, mmW, mmH]);

  const onKey = (e: React.KeyboardEvent) => {
    const step = 0.12;
    const map: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (map[e.key]) { e.preventDefault(); api.current?.nudge(...map[e.key]); }
    if (e.key === "Home") { e.preventDefault(); api.current?.reset(); }
  };

  return (
    <>
      <div
        ref={host}
        className="fill fade"
        role="application"
        tabIndex={0}
        onKeyDown={onKey}
        aria-label={`3D view of the plate “${title}” under raking light. Arrow keys orbit, Home resets the view.`}
        style={{ background: "radial-gradient(120% 90% at 30% 10%, #57503f, #1f1b15 70%)", cursor: "grab" }}
      />
      {msg ? <p className="viewer-hint" role="status" style={{ top: 10, bottom: "auto" }}>{msg}</p> : null}
      {!msg ? <p className="viewer-hint" style={{ top: 10, bottom: "auto" }}>{source === "stl" ? "This is the print file itself: plate.stl" : "Relief rebuilt from the plate image"}</p> : null}
      {!msg ? (
        <div style={{ position: "absolute", left: 10, right: 10, bottom: 10, zIndex: 2, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", color: "#fbf7ee", fontSize: "0.78rem" }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", background: "rgba(20,16,10,.62)", padding: "6px 12px", borderRadius: 999 }}>
            Light
            <input type="range" min={0} max={360} step={5} value={light} aria-label="Raking light direction, degrees" onChange={(e) => { const a = Number(e.target.value); setLight(a); api.current?.setLight(a); }} style={{ width: 96 }} />
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", background: "rgba(20,16,10,.62)", padding: "6px 12px", borderRadius: 999 }}>
            Height ×{exag}
            <input type="range" min={1} max={6} step={1} value={exag} aria-label="Height exaggeration for viewing" onChange={(e) => { const z = Number(e.target.value); setExag(z); api.current?.setExag(z); }} style={{ width: 70 }} />
          </label>
          <button type="button" onClick={() => api.current?.reset()} style={{ background: "rgba(20,16,10,.62)", color: "inherit", border: 0, padding: "8px 12px", borderRadius: 999, cursor: "pointer", minHeight: 32 }}>Reset view</button>

        </div>
      ) : null}
    </>
  );
}
