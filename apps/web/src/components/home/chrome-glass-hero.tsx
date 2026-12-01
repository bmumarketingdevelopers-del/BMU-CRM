"use client";

/**
 * v55 (Hari, 30 Nov 2026): the home page hero artwork, drawn live with Three.js in our colours. Two designs:
 * - graph (default): six milky glass bars growing greener to the right on a glossy floor with soft reflections, a thin
 *   glowing green growth arrow skimming over them to a bright arrowhead, and light glass waves sweeping behind.
 * - plain: liquid chrome ribbons with one large iridescent glass sphere and three small ones.
 * Light: the page's pale icy blue, white glass, silver, a little lime. Dark: black with green and sky light.
 * - Three.js loads only on the home page, after the headline has painted. Until then, or without WebGL, the soft glow
 *   behind the artwork shows (globals.css section 31, home-hero-scene).
 * - Slow, calm movement on laptops and desktops; a still picture on phones and for people who turn motion off.
 * - Pauses when scrolled out of view or the tab is hidden, and follows the light / dark switch.
 * Decorative only: hidden from screen readers and never takes clicks.
 */
import { useEffect, useRef, useState } from "react";
import type { BufferGeometry, DirectionalLight, Material, Mesh, Object3D, Scene, Texture, WebGLRenderer } from "three";
import { readTheme, type Theme } from "@/lib/theme";

type Three = typeof import("three");
type RoundedBox = typeof import("three/addons/geometries/RoundedBoxGeometry.js").RoundedBoxGeometry;

// The 3D code downloads as soon as this file runs in the browser (while the page is still starting up), not after the
// page has finished loading, so the picture appears sooner (Hari, 1 Dec 2026). Phones never show it, so they skip it.
let threeDownload: Promise<[Three, typeof import("three/addons/geometries/RoundedBoxGeometry.js")]> | undefined;
function loadThree() {
  threeDownload ??= Promise.all([import("three"), import("three/addons/geometries/RoundedBoxGeometry.js")]);
  return threeDownload;
}
if (typeof window !== "undefined" && !window.matchMedia("(max-width: 767px)").matches) {
  loadThree().catch(() => {
    /* No network or the module failed: the soft glow stays (handled again where the scene is built). */
  });
}
type V3 = InstanceType<Three["Vector3"]>;
type Vec = [number, number, number];
/** Studio light panels around the artwork (what the glass and chrome reflect). */
type Panel = { size: [number, number]; color: string; strength: number; at: Vec };
/** A soft glow on the backdrop: where (0..1 across and down), how big, and its colour. */
type Glow = { at: [number, number]; size: number; color: string };

type Look = {
  exposure: number;
  walls: string;
  wallStrength: number;
  floor: string;
  /** The glass graph wants a brighter studio than the chrome (white glass, not grey). */
  glassStudio?: { walls: string; wallStrength: number; floor: string };
  panels: Panel[];
  backdrop: { left: string; right: string; floorLift: number; glows: Glow[] };
  chrome: { color: string; roughness: number };
  sphereTint: string;
  bars: { white: string; tint: string; rim: string; rimOpacity: number; reflection: number };
  wave: { fill: string; fillOpacity: number; edge: string; edgeOpacity: number };
  arrow: { core: string; hot: string; halo: string; haloOpacity: number; additive: boolean };
  sheen: { color: string; opacity: number };
  key: number;
  rim: { color: string; strength: number };
  fill: { color: string; strength: number };
};

const LOOK: Record<Theme, Look> = {
  // Light: a bright studio with a mid-grey floor (silver chrome, crisp glass highlights) on the page's pale icy blue.
  light: {
    exposure: 1.05,
    walls: "#b8c3cc",
    wallStrength: 0.8,
    floor: "#56616d",
    glassStudio: { walls: "#e2e9ef", wallStrength: 1, floor: "#c9d3db" },
    panels: [
      { size: [16, 6], color: "#ffffff", strength: 6, at: [0, 7, 1] },
      { size: [1.4, 10], color: "#bfe2ff", strength: 4.5, at: [-9, 1.5, 3] },
      { size: [1.4, 10], color: "#ffffff", strength: 4.5, at: [9, 1.5, 0] },
      { size: [6, 5], color: "#d7f0ff", strength: 2, at: [5, 2, -10] },
      { size: [8, 4], color: "#ffffff", strength: 1.2, at: [-3, 3, 11] },
      { size: [12, 0.6], color: "#a6d86a", strength: 2.2, at: [0, -2.6, 6] },
      { size: [10, 0.6], color: "#7fd1c7", strength: 1.4, at: [0, -2.8, -8] },
    ],
    backdrop: {
      left: "#eef2f2",
      right: "#d3e7f3",
      floorLift: 0.4,
      glows: [
        { at: [0.45, 0.28], size: 0.3, color: "rgba(255, 255, 255, 0.5)" },
        { at: [0.7, 0.62], size: 0.25, color: "rgba(255, 255, 255, 0.35)" },
        { at: [0.95, 0.35], size: 0.3, color: "rgba(120, 174, 200, 0.35)" },
        { at: [0.6, 0.85], size: 0.3, color: "rgba(140, 198, 63, 0.08)" },
      ],
    },
    chrome: { color: "#ffffff", roughness: 0.05 },
    sphereTint: "#dcefff",
    bars: { white: "#f7fbfd", tint: "#d3eedb", rim: "#ffffff", rimOpacity: 0.85, reflection: 0.3 },
    wave: { fill: "#ffffff", fillOpacity: 0.55, edge: "#ffffff", edgeOpacity: 0.95 },
    arrow: { core: "#8cd23c", hot: "#f6ffe6", halo: "#9be04a", haloOpacity: 0.32, additive: false },
    sheen: { color: "#ffffff", opacity: 0.75 },
    key: 1.4,
    rim: { color: "#9fd4ff", strength: 0.9 },
    fill: { color: "#a6d86a", strength: 0.5 },
  },
  // Dark: a black studio with green and sky light strips: smoked glass glowing green, a bright lime arrow, gunmetal chrome.
  dark: {
    exposure: 1,
    walls: "#040506",
    wallStrength: 1,
    floor: "#000000",
    panels: [
      { size: [16, 6], color: "#cfd8e0", strength: 1.4, at: [0, 7, 1] },
      { size: [1.4, 10], color: "#5fb4ff", strength: 4, at: [-9, 1.5, 3] },
      { size: [1.4, 10], color: "#8cc63f", strength: 4, at: [9, 1.5, 0] },
      { size: [6, 5], color: "#1f6aa6", strength: 1.5, at: [5, 2, -10] },
      { size: [8, 4], color: "#ffffff", strength: 0.25, at: [-3, 3, 11] },
      { size: [12, 0.6], color: "#8cc63f", strength: 3, at: [0, -2.6, 6] },
      { size: [10, 0.6], color: "#2f86cc", strength: 1.5, at: [0, -2.8, -8] },
    ],
    backdrop: {
      left: "#000000",
      right: "#03080a",
      floorLift: 0,
      glows: [
        { at: [0.75, 0.2], size: 0.55, color: "rgba(140, 198, 63, 0.16)" },
        { at: [0.35, 0.65], size: 0.5, color: "rgba(47, 134, 204, 0.13)" },
      ],
    },
    chrome: { color: "#b8c2cc", roughness: 0.08 },
    sphereTint: "#9fd4ff",
    bars: { white: "#c6d0d9", tint: "#8cc63f", rim: "#9fd4ff", rimOpacity: 0.35, reflection: 0.1 },
    wave: { fill: "#9fd4ff", fillOpacity: 0.14, edge: "#9fd4ff", edgeOpacity: 0.5 },
    arrow: { core: "#8cc63f", hot: "#eaffc8", halo: "#8cc63f", haloOpacity: 0.38, additive: true },
    sheen: { color: "#9fd4ff", opacity: 0.35 },
    key: 0.9,
    rim: { color: "#5fb4ff", strength: 1.4 },
    fill: { color: "#8cc63f", strength: 1.1 },
  },
};

/** Graph design: bars, the arrow's path (it skims just above each bar top), and the glass waves. */
const BARS = { baseY: -1.75, z: 0.3, xs: [-0.35, 0.45, 1.25, 2.05, 2.85, 3.65], heights: [0.7, 0.95, 1.25, 1.6, 2.0, 2.5], width: 0.58, depth: 0.5, radius: 0.13 };
const ARROW: Vec[] = [[-0.9, -1.2, 0.6], [0.45, -0.55, 0.6], [1.25, -0.25, 0.6], [2.05, 0.1, 0.6], [2.85, 0.5, 0.6], [3.65, 1.0, 0.6], [4.25, 1.5, 0.6]];
const WAVES: { points: Vec[]; width: number; twist: number }[] = [
  // The big sweep rising steeply behind the middle bars
  { points: [[-4.5, -2.6, -1.4], [-1.5, -2.0, -1.5], [0.6, -1.1, -1.7], [1.9, 0.6, -1.9], [2.8, 2.4, -2.1], [3.4, 4.0, -2.3]], width: 1.6, twist: 1.2 },
  // The sweep on the right, rising out of the picture
  { points: [[1.8, -2.2, -1.0], [3.6, -1.6, -1.2], [5.0, -0.4, -1.4], [6.2, 1.0, -1.6], [7.4, 2.4, -1.8]], width: 1.2, twist: 1.15 },
  // A thin glossy line along the floor
  { points: [[-4.5, -1.95, 1.2], [-1.0, -1.85, 1.0], [2.0, -1.8, 0.9], [5.0, -1.75, 0.8], [8.0, -1.7, 0.7]], width: 0.25, twist: 1.4 },
];

/** Plain design: liquid chrome ribbons and spheres. */
const CHROME: { points: Vec[]; width: number; thickness: number; twist: (t: number) => number }[] = [
  {
    points: [[-5.4, -1.6, -1.6], [-2.4, -1.2, -1.4], [0.4, -1.5, -1.5], [2.8, -0.3, -1.8], [4.6, 1.3, -2.0], [6.2, 2.4, -2.2]],
    width: 0.66,
    thickness: 0.1,
    twist: (t) => 0.25 + 0.55 * Math.sin(t * Math.PI * 1.6),
  },
  {
    points: [[-5.4, -2.8, 1.2], [-2.6, -2.35, 1.4], [0, -2.7, 1.2], [2.4, -2.3, 1.0], [4.6, -1.5, 0.8], [6.2, -0.6, 0.6]],
    width: 0.4,
    thickness: 0.07,
    twist: (t) => -0.3 + 0.5 * Math.sin(t * Math.PI * 2.2),
  },
];
const SPHERES: { r: number; at: Vec; main?: boolean }[] = [
  { r: 0.9, at: [2.0, 0.35, 0.4], main: true },
  { r: 0.17, at: [0.4, -0.2, 0.6] },
  { r: 0.11, at: [3.7, 1.6, 0.1] },
  { r: 0.07, at: [1.1, -0.9, 1.2] },
];

/** A path with rotation-minimising frames and a twist: gives the point and the two side directions at each step. */
function sweep(T: Three, points: Vec[], twist: (t: number) => number, steps: number) {
  const curve = new T.CatmullRomCurve3(points.map(([x, y, z]) => new T.Vector3(x, y, z)), false, "centripetal");
  const frames = curve.computeFrenetFrames(steps, false);
  return (i: number, p: V3, n: V3, b: V3) => {
    const t = i / steps;
    curve.getPointAt(t, p);
    const a = twist(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    n.copy(N).multiplyScalar(Math.cos(a)).addScaledVector(B, Math.sin(a));
    b.copy(B).multiplyScalar(Math.cos(a)).addScaledVector(N, -Math.sin(a));
    return t;
  };
}

/** A ribbon as a closed band: a flat, soft-edged section (superellipse) swept along the path with a twist. */
function ribbonGeometry(T: Three, points: Vec[], width: number, thickness: number, twist: (t: number) => number, steps = 300, around = 28): BufferGeometry {
  const at = sweep(T, points, twist, steps);
  const positions: number[] = [];
  const normals: number[] = [];
  const indices: number[] = [];
  const p = new T.Vector3();
  const n = new T.Vector3();
  const b = new T.Vector3();
  const v = new T.Vector3();
  const e = 0.6;
  for (let i = 0; i <= steps; i++) {
    const t = at(i, p, n, b);
    // Soft ends: the band narrows over the first and last 8%.
    const end = Math.min(1, t / 0.08, (1 - t) / 0.08);
    const w = (width / 2) * (0.3 + 0.7 * end);
    const h = (thickness / 2) * (0.5 + 0.5 * end);
    for (let k = 0; k < around; k++) {
      const phi = (k / around) * Math.PI * 2;
      const c = Math.cos(phi);
      const s = Math.sin(phi);
      v.copy(p)
        .addScaledVector(n, w * Math.sign(c) * Math.abs(c) ** e)
        .addScaledVector(b, h * Math.sign(s) * Math.abs(s) ** e);
      positions.push(v.x, v.y, v.z);
      v.copy(n)
        .multiplyScalar((Math.sign(c) * Math.abs(c) ** (2 - e)) / w)
        .addScaledVector(b, (Math.sign(s) * Math.abs(s) ** (2 - e)) / h)
        .normalize();
      normals.push(v.x, v.y, v.z);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let k = 0; k < around; k++) {
      const a0 = i * around + k;
      const a1 = i * around + ((k + 1) % around);
      const b0 = (i + 1) * around + k;
      const b1 = (i + 1) * around + ((k + 1) % around);
      indices.push(a0, a1, b0, a1, b1, b0);
    }
  }
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("normal", new T.Float32BufferAttribute(normals, 3));
  g.setIndex(indices);
  return g;
}

/** A glass wave: a soft sheet, bright along one edge and clearing across, plus that bright edge as a fine line;
 *  both fade in and out at the ends, so no wave ever stops on a hard edge. */
function waveParts(T: Three, points: Vec[], width: number, twist: number) {
  const steps = 240;
  const at = sweep(T, points, () => twist, steps);
  const p = new T.Vector3();
  const n = new T.Vector3();
  const b = new T.Vector3();
  const edgePoints: V3[] = [];
  const positions: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const across = [1, 0.35, 0.04];
  const ends = (u: number) => Math.min(1, u / 0.18, (1 - u) / 0.18) ** 2;
  for (let i = 0; i <= steps; i++) {
    const u = at(i, p, n, b);
    const edge = p.clone().addScaledVector(n, width / 2);
    edgePoints.push(edge);
    for (let k = 0; k < 3; k++) {
      const v = p.clone().addScaledVector(n, width / 2 - (k * width) / 2);
      positions.push(v.x, v.y, v.z);
      colors.push(1, 1, 1, across[k] * ends(u));
    }
    if (i < steps) {
      for (let k = 0; k < 2; k++) {
        const a0 = i * 3 + k;
        indices.push(a0, a0 + 1, a0 + 3, a0 + 1, a0 + 4, a0 + 3);
      }
    }
  }
  const sheet = new T.BufferGeometry();
  sheet.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  sheet.setAttribute("color", new T.Float32BufferAttribute(colors, 4));
  sheet.setIndex(indices);
  const line = new T.TubeGeometry(new T.CatmullRomCurve3(edgePoints), 300, 0.007, 6, false);
  const uv = line.attributes.uv;
  const lineColors = new Float32Array(uv.count * 4);
  for (let k = 0; k < uv.count; k++) lineColors.set([1, 1, 1, ends(uv.getX(k))], k * 4);
  line.setAttribute("color", new T.BufferAttribute(lineColors, 4));
  return { sheet, edges: [line] };
}

/** The studio the artwork reflects (walls, a floor and light panels), baked once per theme. */
function studio(T: Three, renderer: WebGLRenderer, look: Look, bright: boolean): Texture {
  const base = bright && look.glassStudio ? look.glassStudio : look;
  const room = new T.Scene();
  const disposables: { dispose: () => void }[] = [];
  const add = (geo: BufferGeometry, mat: Material, place?: (m: Mesh) => void) => {
    const mesh = new T.Mesh(geo, mat);
    place?.(mesh);
    room.add(mesh);
    disposables.push(geo, mat);
  };
  add(new T.BoxGeometry(24, 14, 24), new T.MeshBasicMaterial({ color: new T.Color(base.walls).multiplyScalar(base.wallStrength), side: T.BackSide }));
  add(new T.PlaneGeometry(40, 40), new T.MeshBasicMaterial({ color: base.floor, side: T.DoubleSide }), (m) => {
    m.rotation.x = -Math.PI / 2;
    m.position.y = -3.5;
  });
  for (const p of look.panels) {
    add(new T.PlaneGeometry(p.size[0], p.size[1]), new T.MeshBasicMaterial({ color: new T.Color(p.color).multiplyScalar(p.strength), side: T.DoubleSide }), (m) => {
      m.position.set(...p.at);
      m.lookAt(0, 0, 0);
    });
  }
  const pmrem = new T.PMREMGenerator(renderer);
  const texture = pmrem.fromScene(room, 0.035).texture;
  pmrem.dispose();
  for (const d of disposables) d.dispose();
  return texture;
}

/** A canvas picture as a texture (backdrop, floor sheen, the arrowhead's glow). */
function paint(T: Three, w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): Texture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) draw(g);
  const texture = new T.CanvasTexture(c);
  texture.colorSpace = T.SRGBColorSpace;
  return texture;
}

function backdrop(T: Three, look: Look): Texture {
  return paint(T, 512, 256, (g) => {
    const base = g.createLinearGradient(0, 0, 512, 0);
    base.addColorStop(0, look.backdrop.left);
    base.addColorStop(1, look.backdrop.right);
    g.fillStyle = base;
    g.fillRect(0, 0, 512, 256);
    // Lighter toward the floor, like the reference.
    const lift = g.createLinearGradient(0, 0, 0, 256);
    lift.addColorStop(0, "rgba(255, 255, 255, 0)");
    lift.addColorStop(1, `rgba(255, 255, 255, ${look.backdrop.floorLift})`);
    g.fillStyle = lift;
    g.fillRect(0, 0, 512, 256);
    for (const glow of look.backdrop.glows) {
      const [x, y, r] = [glow.at[0] * 512, glow.at[1] * 256, glow.size * 512];
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      grad.addColorStop(0, glow.color);
      // Fade to the same colour at zero strength (fading to transparent black would grey the picture).
      grad.addColorStop(1, glow.color.replace(/[\d.]+\)$/, "0)"));
      g.fillStyle = grad;
      g.fillRect(0, 0, 512, 256);
    }
  });
}

/** Colour a bar from deep to light along its height (and greener for the taller bars); reflections also fade out. */
function paintBar(T: Three, geo: BufferGeometry, h: number, i: number, look: Look, reflection: boolean) {
  const pos = geo.attributes.position;
  const size = reflection ? 4 : 3;
  const data = new Float32Array(pos.count * size);
  const white = new T.Color(look.bars.white);
  const tint = new T.Color(look.bars.tint);
  const c = new T.Color();
  for (let k = 0; k < pos.count; k++) {
    const t = (pos.getY(k) + h / 2) / h;
    // Mostly clear white glass; only a whisper of mint low down, a little more in the taller bars.
    const tinted = (0.1 + (0.3 * i) / (BARS.xs.length - 1)) * (1 - t) ** 1.5;
    c.copy(white).lerp(tint, tinted);
    data[k * size] = c.r;
    data[k * size + 1] = c.g;
    data[k * size + 2] = c.b;
    if (reflection) data[k * size + 3] = look.bars.reflection * Math.max(0, 1 - (t * h) / 0.8);
  }
  geo.setAttribute("color", new T.BufferAttribute(data, size));
}

/** Colour the arrow along its length: faint at the start, bright and nearly white at the head. */
function paintArrow(T: Three, geo: BufferGeometry, look: Look, halo: boolean) {
  const uv = geo.attributes.uv;
  const data = new Float32Array(uv.count * 4);
  const core = new T.Color(halo ? look.arrow.halo : look.arrow.core);
  const hot = new T.Color(look.arrow.hot);
  const c = new T.Color();
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  for (let k = 0; k < uv.count; k++) {
    const u = uv.getX(k);
    c.copy(core);
    // White at the start, lime through the middle, bright again at the head.
    if (!halo) c.copy(hot).lerp(core, Math.min(1, u / 0.55)).lerp(hot, u ** 6);
    data[k * 4] = c.r;
    data[k * 4 + 1] = c.g;
    data[k * 4 + 2] = c.b;
    data[k * 4 + 3] = halo ? look.arrow.haloOpacity * smooth(0.05, 0.6, u) : smooth(0, 0.3, u);
  }
  geo.setAttribute("color", new T.BufferAttribute(data, 4));
}

function buildScene(T: Three, RoundedBoxGeometry: RoundedBox, host: HTMLDivElement, graph: boolean, onFirstFrame: () => void): () => void {
  const renderer = new T.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  const phone = window.matchMedia("(max-width: 767px)").matches;
  const still = phone || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, phone ? 1.5 : 1.75));
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = graph ? T.NoToneMapping : T.ACESFilmicToneMapping;
  // Glass needs a second pass; at three quarters size it looks the same and costs less.
  renderer.transmissionResolutionScale = 0.75;
  const canvas = renderer.domElement;
  canvas.className = "home-hero-canvas";
  host.appendChild(canvas);

  const scene: Scene = new T.Scene();
  const camera = new T.PerspectiveCamera(30, 1, 0.1, 100);
  // The graph sits smaller and lower, so the arrowhead stays well below the menu.
  const view = graph ? { x: 1.3, y: 0.25, near: 9.8, phone: 11.2 } : { x: 0.9, y: -0.25, near: 9.6, phone: 10.5 };
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const textures: Texture[] = [];
  const keep = <M extends Material>(m: M) => (materials.push(m), m);
  const keepGeo = <G extends BufferGeometry>(g: G) => (geometries.push(g), g);
  const repaint: ((look: Look) => void)[] = [];
  const motion: ((t: number) => void)[] = [];

  // Backdrop: a big plane far behind, in the page's colours (not tone-mapped, so it matches the page).
  const backdropMat = keep(new T.MeshBasicMaterial({ toneMapped: false, depthWrite: false }));
  const backdropMesh = new T.Mesh(keepGeo(new T.PlaneGeometry(1, 1)), backdropMat);
  backdropMesh.position.set(view.x, view.y, -9);
  scene.add(backdropMesh);

  if (graph) {
    // Light glass waves sweeping behind (and one along the floor in front).
    const sheetMat = keep(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide, toneMapped: false }));
    const edgeMat = keep(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false }));
    const waves = new T.Group();
    for (const w of WAVES) {
      const parts = waveParts(T, w.points, w.width, w.twist);
      waves.add(new T.Mesh(keepGeo(parts.sheet), sheetMat));
      for (const e of parts.edges) waves.add(new T.Mesh(keepGeo(e), edgeMat));
    }
    scene.add(waves);
    repaint.push((look) => {
      sheetMat.color.set(look.wave.fill);
      sheetMat.opacity = look.wave.fillOpacity;
      edgeMat.color.set(look.wave.edge);
      edgeMat.opacity = look.wave.edgeOpacity;
    });
    motion.push((t) => {
      waves.position.y = Math.sin(t * 0.3) * 0.03;
    });

    // Six milky glass bars, greener to the right, each with a soft reflection on the glossy floor.
    const barMat = keep(new T.MeshPhysicalMaterial({ vertexColors: true, metalness: 0, roughness: 0.06, transmission: 0.9, thickness: 1, ior: 1.5, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.4 }));
    const reflectionMat = keep(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: T.DoubleSide }));
    // The bright glossy rim around each bar (a slightly bigger shell, seen only around the edges).
    const rimMat = keep(new T.MeshBasicMaterial({ side: T.BackSide, transparent: true, depthWrite: false, toneMapped: false }));
    const bars: { geo: BufferGeometry; mirror: BufferGeometry; h: number; i: number }[] = [];
    BARS.xs.forEach((x, i) => {
      const h = BARS.heights[i];
      const geo = keepGeo(new RoundedBoxGeometry(BARS.width, h, BARS.depth, 6, BARS.radius));
      const mirror = keepGeo(geo.clone());
      const bar = new T.Mesh(geo, barMat);
      bar.position.set(x, BARS.baseY + h / 2, BARS.z);
      const reflection = new T.Mesh(mirror, reflectionMat);
      reflection.scale.y = -1;
      reflection.position.set(x, BARS.baseY - h / 2, BARS.z);
      const rim = new T.Mesh(geo, rimMat);
      rim.scale.set(1 + 0.05 / BARS.width, 1 + 0.03 / h, 1 + 0.05 / BARS.depth);
      rim.position.copy(bar.position);
      scene.add(bar, rim, reflection);
      bars.push({ geo, mirror, h, i });
    });
    repaint.push((look) => {
      for (const b of bars) {
        paintBar(T, b.geo, b.h, b.i, look, false);
        paintBar(T, b.mirror, b.h, b.i, look, true);
      }
      rimMat.color.set(look.bars.rim);
      rimMat.opacity = look.bars.rimOpacity;
    });

    // A large rounded glass panel behind the bars (frame with a bright edge, very light fill).
    const frame = new T.Shape();
    const [fx0, fy0, fx1, fy1, fr] = [0.35, -1.9, 4.45, 1.45, 0.55];
    frame.moveTo(fx0, fy0);
    frame.lineTo(fx0, fy1 - fr);
    frame.quadraticCurveTo(fx0, fy1, fx0 + fr, fy1);
    frame.lineTo(fx1 - fr, fy1);
    frame.quadraticCurveTo(fx1, fy1, fx1, fy1 - fr);
    frame.lineTo(fx1, fy0);
    const frameFillMat = keep(new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.16, depthWrite: false, toneMapped: false }));
    const frameEdgeMat = keep(new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.75, depthWrite: false, toneMapped: false }));
    const frameFill = new T.Mesh(keepGeo(new T.ShapeGeometry(frame)), frameFillMat);
    frameFill.position.z = -0.6;
    const frameEdge = new T.Mesh(keepGeo(new T.TubeGeometry(new T.CatmullRomCurve3(frame.getPoints(40).map((v) => new T.Vector3(v.x, v.y, -0.6))), 200, 0.02, 8, false)), frameEdgeMat);
    const frameInner = new T.Shape();
    const ins = 0.09;
    frameInner.moveTo(fx0 + ins, fy0);
    frameInner.lineTo(fx0 + ins, fy1 - fr);
    frameInner.quadraticCurveTo(fx0 + ins, fy1 - ins, fx0 + fr, fy1 - ins);
    frameInner.lineTo(fx1 - fr, fy1 - ins);
    frameInner.quadraticCurveTo(fx1 - ins, fy1 - ins, fx1 - ins, fy1 - fr);
    frameInner.lineTo(fx1 - ins, fy0);
    const frameInnerEdge = new T.Mesh(keepGeo(new T.TubeGeometry(new T.CatmullRomCurve3(frameInner.getPoints(40).map((v) => new T.Vector3(v.x, v.y, -0.6))), 200, 0.007, 6, false)), frameEdgeMat);
    scene.add(frameInnerEdge);
    scene.add(frameFill, frameEdge);
    repaint.push((look) => {
      frameFillMat.color.set(look.wave.fill);
      frameFillMat.opacity = look.wave.fillOpacity * 0.32;
      frameEdgeMat.color.set(look.wave.edge);
      frameEdgeMat.opacity = look.wave.edgeOpacity * 0.95;
    });
    // A thick glossy glass wave curving in front of the bars' feet
    const glassWave = keep(new T.MeshPhysicalMaterial({ color: "#ffffff", metalness: 0, roughness: 0.04, transmission: 1, thickness: 0.4, ior: 1.4, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5 }));
    const glassPath: Vec[] = [[-3.6, -2.0, 1.1], [-1.0, -1.65, 1.0], [1.2, -1.85, 0.95], [3.0, -1.6, 0.9], [4.7, -0.95, 0.8], [6.2, -0.2, 0.7]];
    scene.add(new T.Mesh(keepGeo(ribbonGeometry(T, glassPath, 0.42, 0.2, (t) => 1.3 + 0.2 * Math.sin(t * Math.PI))), glassWave));
    const shineMat = keep(new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }));
    for (const [dy, r] of [[0.16, 0.014], [-0.12, 0.008]] as const) {
      const shine = new T.CatmullRomCurve3(glassPath.map(([x, y, z]) => new T.Vector3(x, y + dy, z + 0.12)));
      scene.add(new T.Mesh(keepGeo(new T.TubeGeometry(shine, 240, r, 6, false)), shineMat));
    }
    repaint.push((look) => {
      shineMat.color.set(look.wave.edge);
      shineMat.opacity = look.wave.edgeOpacity * 0.9;
    });
    // The glossy floor: a soft bright line where the bars stand.
    const sheenTex = paint(T, 256, 64, (g) => {
      const across = g.createLinearGradient(0, 0, 256, 0);
      across.addColorStop(0, "rgba(255, 255, 255, 0)");
      across.addColorStop(0.15, "rgba(255, 255, 255, 1)");
      across.addColorStop(0.85, "rgba(255, 255, 255, 1)");
      across.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = across;
      g.fillRect(0, 0, 256, 64);
      g.globalCompositeOperation = "destination-in";
      const depth = g.createLinearGradient(0, 0, 0, 64);
      depth.addColorStop(0, "rgba(0, 0, 0, 0)");
      depth.addColorStop(0.5, "rgba(0, 0, 0, 1)");
      depth.addColorStop(1, "rgba(0, 0, 0, 0)");
      g.fillStyle = depth;
      g.fillRect(0, 0, 256, 64);
    });
    textures.push(sheenTex);
    const sheenMat = keep(new T.MeshBasicMaterial({ map: sheenTex, transparent: true, depthWrite: false, toneMapped: false }));
    const sheen = new T.Mesh(keepGeo(new T.PlaneGeometry(6.4, 0.9)), sheenMat);
    sheen.rotation.x = -Math.PI / 2;
    sheen.position.set(1.65, BARS.baseY + 0.002, BARS.z);
    scene.add(sheen);
    repaint.push((look) => {
      sheenMat.color.set(look.sheen.color);
      sheenMat.opacity = look.sheen.opacity;
    });

    // The growth arrow: a thin glowing line, faint at the start and nearly white at the head, with a soft halo.
    const path = new T.CatmullRomCurve3(ARROW.map(([x, y, z]) => new T.Vector3(x, y, z)), false, "centripetal");
    const coreGeo = keepGeo(new T.TubeGeometry(path, 220, 0.012, 10, false));
    const haloGeo = keepGeo(new T.TubeGeometry(path, 220, 0.035, 10, false));
    const coreMat = keep(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    const haloMat = keep(new T.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false }));
    scene.add(new T.Mesh(coreGeo, coreMat), new T.Mesh(haloGeo, haloMat));
    // A crisp arrowhead (a flat chevron facing the viewer) with a glow behind it.
    const head = new T.Shape();
    head.moveTo(0, 0.28);
    head.lineTo(-0.17, -0.06);
    head.lineTo(0.17, -0.06);
    head.closePath();
    const headMat = keep(new T.MeshBasicMaterial({ transparent: true, depthWrite: false }));
    const arrowhead = new T.Mesh(keepGeo(new T.ShapeGeometry(head)), headMat);
    const end = path.getPointAt(1);
    const dir = path.getTangentAt(1).normalize();
    arrowhead.position.copy(end).addScaledVector(dir, 0.05);
    arrowhead.rotation.z = Math.atan2(dir.y, dir.x) - Math.PI / 2;
    const glowTex = paint(T, 128, 128, (g) => {
      const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
      grad.addColorStop(0, "rgba(255, 255, 255, 1)");
      grad.addColorStop(0.35, "rgba(255, 255, 255, 0.45)");
      grad.addColorStop(1, "rgba(255, 255, 255, 0)");
      g.fillStyle = grad;
      g.fillRect(0, 0, 128, 128);
    });
    textures.push(glowTex);
    const glowMat = keep(new T.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false }));
    const glow = new T.Sprite(glowMat);
    glow.position.copy(end);
    glow.scale.setScalar(0.6);
    scene.add(arrowhead, glow);
    // Small glowing dots along the line, like the reference
    const dotMat = keep(new T.MeshBasicMaterial({ color: "#b9ea67", toneMapped: false }));
    const dotGeo = keepGeo(new T.SphereGeometry(0.045, 16, 12));
    for (const u of [0.38, 0.58, 0.78]) {
      const dot = new T.Mesh(dotGeo, dotMat);
      dot.position.copy(path.getPointAt(u));
      scene.add(dot);
    }
    repaint.push((look) => {
      paintArrow(T, coreGeo, look, false);
      paintArrow(T, haloGeo, look, true);
      const blend = look.arrow.additive ? T.AdditiveBlending : T.NormalBlending;
      for (const m of [haloMat, glowMat]) {
        m.blending = blend;
        m.needsUpdate = true;
      }
      headMat.color.set(look.arrow.hot);
      glowMat.color.set(look.arrow.halo);
      glowMat.opacity = look.arrow.additive ? 0.9 : 0.55;
    });
    motion.push((t) => {
      glow.scale.setScalar(0.6 + Math.sin(t * 0.9) * 0.04);
    });
  } else {
    // Liquid chrome ribbons, one large iridescent glass sphere and three small ones.
    const chrome = keep(new T.MeshPhysicalMaterial({ metalness: 1, clearcoat: 0.5, clearcoatRoughness: 0.05 }));
    for (const r of CHROME) scene.add(new T.Mesh(keepGeo(ribbonGeometry(T, r.points, r.width, r.thickness, r.twist)), chrome));
    const orb = keep(new T.MeshPhysicalMaterial({ color: "#ffffff", metalness: 0, roughness: 0.02, transmission: 1, thickness: 1.4, ior: 1.46, iridescence: 1, iridescenceIOR: 1.3, iridescenceThicknessRange: [250, 600], attenuationDistance: 0.9, clearcoat: 1, clearcoatRoughness: 0.02 }));
    const sphereGeo = keepGeo(new T.SphereGeometry(1, 96, 64));
    const spheres: { mesh: Object3D; y: number; main: boolean; phase: number }[] = SPHERES.map((s, i) => {
      const mesh = new T.Mesh(sphereGeo, orb);
      mesh.scale.setScalar(s.r);
      mesh.position.set(...s.at);
      scene.add(mesh);
      return { mesh, y: s.at[1], main: !!s.main, phase: i * 1.7 };
    });
    repaint.push((look) => {
      chrome.color.set(look.chrome.color);
      chrome.roughness = look.chrome.roughness;
      orb.attenuationColor.set(look.sphereTint);
    });
    motion.push((t) => {
      for (const s of spheres) {
        s.mesh.position.y = s.y + (s.main ? Math.sin(t * 0.55) * 0.07 : Math.sin(t * 0.38 + s.phase) * 0.05);
        if (s.main) {
          s.mesh.rotation.y = t * 0.06;
          s.mesh.rotation.x = Math.sin(t * 0.25) * 0.05;
        }
      }
    });
  }

  const key: DirectionalLight = new T.DirectionalLight("#ffffff", 1);
  key.position.set(-3, 5, 6);
  const rim: DirectionalLight = new T.DirectionalLight("#ffffff", 1);
  rim.position.set(6, 2, -2);
  const fill: DirectionalLight = new T.DirectionalLight("#ffffff", 1);
  fill.position.set(-2, -4, 3);
  scene.add(key, rim, fill);

  // Light and dark: one studio and one backdrop per theme (made the first time each is needed).
  const studios: Partial<Record<Theme, Texture>> = {};
  const backdrops: Partial<Record<Theme, Texture>> = {};
  const applyLook = (theme: Theme) => {
    const look = LOOK[theme];
    studios[theme] ??= studio(T, renderer, look, graph);
    backdrops[theme] ??= backdrop(T, look);
    scene.environment = studios[theme] ?? null;
    backdropMat.map = backdrops[theme] ?? null;
    backdropMat.needsUpdate = true;
    renderer.toneMappingExposure = look.exposure;
    for (const r of repaint) r(look);
    key.intensity = look.key;
    rim.color.set(look.rim.color);
    rim.intensity = look.rim.strength;
    fill.color.set(look.fill.color);
    fill.intensity = look.fill.strength;
  };
  applyLook(readTheme());

  // Calm movement, and the studio turns slowly so light glides along the glass and chrome.
  const begin = performance.now();
  const draw = (now: number) => {
    const t = still ? 0 : (now - begin) / 1000;
    for (const m of motion) m(t);
    scene.environmentRotation.y = Math.sin(t * 0.12) * 0.4;
    renderer.render(scene, camera);
  };

  let raf = 0;
  let running = false;
  let inView = true;
  const loop = (now: number) => {
    if (!running) return;
    draw(now);
    raf = requestAnimationFrame(loop);
  };
  const sync = () => {
    const go = !still && inView && !document.hidden;
    if (go && !running) {
      running = true;
      raf = requestAnimationFrame(loop);
    } else if (!go && running) {
      running = false;
      cancelAnimationFrame(raf);
    }
  };

  const fit = () => {
    const { width, height } = host.getBoundingClientRect();
    if (width < 2 || height < 2) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // Narrow boxes (phones) step back a little so everything stays in view.
    camera.position.set(view.x, view.y, camera.aspect < 1.5 ? view.phone : view.near);
    camera.lookAt(view.x, view.y, 0);
    camera.updateProjectionMatrix();
    const depth = camera.position.z + 9;
    const viewHeight = 2 * depth * Math.tan((camera.fov * Math.PI) / 360);
    backdropMesh.scale.set(viewHeight * camera.aspect * 1.04, viewHeight * 1.04, 1);
    if (!running) draw(performance.now());
  };
  fit();
  onFirstFrame();

  const resize = new ResizeObserver(fit);
  resize.observe(host);
  const seen = new IntersectionObserver(([entry]) => {
    inView = entry.isIntersecting;
    sync();
  });
  seen.observe(host);
  document.addEventListener("visibilitychange", sync);
  const themeWatch = new MutationObserver(() => {
    applyLook(readTheme());
    if (!running) draw(performance.now());
  });
  themeWatch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  sync();

  return () => {
    running = false;
    cancelAnimationFrame(raf);
    resize.disconnect();
    seen.disconnect();
    themeWatch.disconnect();
    document.removeEventListener("visibilitychange", sync);
    for (const g of geometries) g.dispose();
    for (const m of materials) m.dispose();
    for (const tex of [...textures, ...Object.values(studios), ...Object.values(backdrops)]) tex?.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
}

/** The hero artwork box: the soft glow shows at once; the 3D picture fades in over it once it has drawn. */
export function ChromeGlassHero({ graph = true }: { graph?: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const el = host.current;
    // Phones show no artwork, so they never load the 3D code.
    if (!el || window.matchMedia("(max-width: 767px)").matches) return;
    let cancelled = false;
    let teardown: (() => void) | undefined;
    loadThree()
      .then(([T, addons]) => {
        if (cancelled) return;
        teardown = buildScene(T, addons.RoundedBoxGeometry, el, graph, () => setReady(true));
      })
      .catch(() => {
        /* No WebGL here (or the module failed to load): the soft glow stays. */
      });
    return () => {
      cancelled = true;
      teardown?.();
    };
  }, [graph]);
  return (
    <div ref={host} aria-hidden className={`home-hero-scene ${ready ? "home-hero-scene-ready" : ""}`}>
      {graph && <HeroAtmosphere />}
    </div>
  );
}

/** Over the 3D picture (graph design): layered glass ribbons and large thin light arcs across the right side, so the
 *  big space feels full, airy and glossy (after Hari's design prompt). */
function HeroAtmosphere() {
  return (
    <>
      <svg className="home-hero-ribbons" viewBox="0 0 1400 760" preserveAspectRatio="xMidYMid slice" fill="none">
        <defs>
          <linearGradient id="hero-ribbon-glass" x1="140" y1="80" x2="1300" y2="680" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fff" stopOpacity=".36" />
            <stop offset=".5" stopColor="#91d9f3" stopOpacity=".18" />
            <stop offset="1" stopColor="#fff" stopOpacity=".06" />
          </linearGradient>
          <linearGradient id="hero-ribbon-edge" x1="0" y1="0" x2="1400" y2="700" gradientUnits="userSpaceOnUse">
            <stop stopColor="#fff" stopOpacity=".75" />
            <stop offset=".48" stopColor="#a9d4f5" stopOpacity=".5" />
            <stop offset="1" stopColor="#c5f0d5" stopOpacity=".65" />
          </linearGradient>
        </defs>
        <path d="M-100 470C100 290 270 400 440 420S720 520 920 410 1190 180 1500 210" stroke="url(#hero-ribbon-edge)" strokeWidth="34" opacity=".4" />
        <path d="M-80 460C120 280 280 390 460 412S710 510 920 400 1200 175 1510 205" stroke="url(#hero-ribbon-edge)" strokeWidth="3" opacity=".85" />
        <path d="M-80 550C130 370 270 490 465 500S730 600 935 490 1210 280 1510 315" stroke="url(#hero-ribbon-glass)" strokeWidth="110" opacity=".7" />
        <path d="M-80 550C130 370 270 490 465 500S730 600 935 490 1210 280 1510 315" stroke="url(#hero-ribbon-edge)" strokeWidth="2" opacity=".4" />
        <path d="M300 -80C460 160 620 180 830 60S1180 -30 1420 80" stroke="url(#hero-ribbon-edge)" strokeWidth="2" opacity=".35" />
        <path d="M680 -60C770 150 900 220 1070 200S1300 140 1480 350" stroke="url(#hero-ribbon-edge)" strokeWidth="4" opacity=".4" />
        <circle cx="430" cy="-60" r="430" stroke="#fff" strokeWidth="2" opacity=".55" />
        <circle cx="1500" cy="980" r="900" stroke="#fff" strokeWidth="2.5" opacity=".45" />
        <circle cx="1560" cy="1040" r="1010" stroke="#fff" strokeWidth="1.5" opacity=".3" />
      </svg>
    </>
  );
}
