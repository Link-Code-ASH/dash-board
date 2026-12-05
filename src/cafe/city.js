import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { seeded } from "./textures.js";
import { figure } from "./figures.js";

// The street around the cafe: pavements, two roads meeting at a crossing with lights, buildings behind and to the
// sides, trees and lamps, cars that stop at the lights and people walking by. The side facing the camera is kept
// open (buildings there step aside, like the cafe's own walls), so the shop is never hidden.
// Sizes are to the figures' scale (a figure is about 1 m tall): a lane is 2.5 m, a floor of a building 2.4 m.

const SW = 3; // pavement width: shop-side lane for guests, two lanes for passers-by, street furniture by the kerb
const ROAD = 5; // two lanes
const FAR = 44; // how far the city goes
const FLOOR_H = 2.4;

const std = (color, roughness = 0.7, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const mats = new Map();
const mat = (key, make) => { if (!mats.has(key)) mats.set(key, make()); return mats.get(key); };
function shadowed(mesh, cast = true, receive = true) { mesh.castShadow = cast; mesh.receiveShadow = receive; return mesh; }
function rbox(w, h, d, r, material, segments = 2) {
  return shadowed(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, Math.min(r, w / 2, h / 2, d / 2)), material));
}
function box(w, h, d, material) { return shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material)); }
function cyl(rt, rb, h, material, seg = 16) { return shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material)); }
function at(object, x, y, z, ry = 0) { object.position.set(x, y, z); object.rotation.y = ry; return object; }
function group(...children) { const g = new THREE.Group(); children.forEach((c) => c && g.add(c)); return g; }

function canvas(w, h) {
  const el = document.createElement("canvas");
  el.width = w; el.height = h;
  return [el, el.getContext("2d")];
}
function texture(el, { repeat = [1, 1], color = true } = {}) {
  const t = new THREE.CanvasTexture(el);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(...repeat);
  t.anisotropy = 8;
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// ---------- textures ----------

// Pavement: square concrete slabs, slightly uneven in tone. One texture = 2 × 2 m.
function paving() {
  const [el, g] = canvas(512, 512);
  const rand = seeded(71);
  const n = 4, s = 512 / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = 196 + rand() * 18 | 0;
    g.fillStyle = `rgb(${v},${v - 4},${v - 10})`;
    g.fillRect(i * s, j * s, s, s);
  }
  for (let k = 0; k < 3000; k++) { const v = 150 + rand() * 80 | 0; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(rand() * 512, rand() * 512, 1.5, 1.5); }
  g.strokeStyle = "rgba(90,84,76,.55)"; g.lineWidth = 3;
  for (let i = 0; i <= n; i++) { g.beginPath(); g.moveTo(i * s, 0); g.lineTo(i * s, 512); g.stroke(); g.beginPath(); g.moveTo(0, i * s); g.lineTo(512, i * s); g.stroke(); }
  return texture(el);
}
// Asphalt: dark grain with lighter specks. One texture = 4 × 4 m.
function asphalt() {
  const [el, g] = canvas(512, 512);
  const rand = seeded(73);
  g.fillStyle = "#4b4c4f"; g.fillRect(0, 0, 512, 512);
  for (let k = 0; k < 16000; k++) { const v = 50 + rand() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v + 3},.5)`; g.fillRect(rand() * 512, rand() * 512, 1.6, 1.6); }
  g.filter = "blur(8px)";
  for (let k = 0; k < 12; k++) { g.fillStyle = `rgba(30,30,32,${0.08 + rand() * 0.1})`; g.beginPath(); g.arc(rand() * 512, rand() * 512, 30 + rand() * 60, 0, Math.PI * 2); g.fill(); }
  return texture(el);
}

// Upper floors of a building: 4 bays × 4 floors of windows, plus a matching map of which windows glow at night.
const STYLES = {
  brick: { wall: "#9b5b45", trim: "#efe7da", glass: "#3c4a55", ledge: "#d9cbb5" },
  cream: { wall: "#e4d6bf", trim: "#55705f", glass: "#3f4c55", ledge: "#cdbd9f" },
  concrete: { wall: "#b9b4ab", trim: "#6e6a64", glass: "#46525b", ledge: "#a19b91" },
  rose: { wall: "#d8b2a0", trim: "#f4ede2", glass: "#3e4954", ledge: "#c49a86" },
  sage: { wall: "#a9b7a0", trim: "#f1ece2", glass: "#3d4a52", ledge: "#91a088" },
  glass: { wall: "#56636d", trim: "#8f9aa2", glass: "#2d3a44", ledge: "#6f7b83", curtain: true },
};
const facadeCache = new Map();
function facade(styleName, seed) {
  const key = `${styleName}-${seed}`;
  if (facadeCache.has(key)) return facadeCache.get(key);
  const st = STYLES[styleName];
  const bw = 128, fh = 192, cols = 4, rows = 4;
  const [el, g] = canvas(bw * cols, fh * rows);
  const [lel, l] = canvas(bw * cols, fh * rows);
  const rand = seeded(seed * 31 + 7);
  g.fillStyle = st.wall; g.fillRect(0, 0, el.width, el.height);
  l.fillStyle = "#000"; l.fillRect(0, 0, el.width, el.height);
  if (styleName === "brick") {
    for (let y = 0; y < el.height; y += 8) for (let x = (y / 8) % 2 ? -10 : 0; x < el.width; x += 22) {
      const v = rand() * 30 - 15;
      g.fillStyle = `rgba(${120 + v | 0},${60 + v / 2 | 0},${45 + v / 2 | 0},.35)`;
      g.fillRect(x + 1, y + 1, 20, 6);
    }
  } else {
    for (let k = 0; k < 4000; k++) { g.fillStyle = `rgba(0,0,0,${rand() * 0.05})`; g.fillRect(rand() * el.width, rand() * el.height, 2, 2); }
  }
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const x0 = c * bw, y0 = r * fh;
    if (st.curtain) {
      g.fillStyle = st.glass; g.fillRect(x0 + 4, y0 + 16, bw - 8, fh - 28);
      const grad = g.createLinearGradient(x0, y0, x0 + bw, y0 + fh);
      grad.addColorStop(0, "rgba(255,255,255,.18)"); grad.addColorStop(0.5, "rgba(255,255,255,0)"); grad.addColorStop(1, "rgba(255,255,255,.08)");
      g.fillStyle = grad; g.fillRect(x0 + 4, y0 + 16, bw - 8, fh - 28);
      g.fillStyle = st.trim; g.fillRect(x0, y0 + fh - 12, bw, 12); g.fillRect(x0 + bw / 2 - 2, y0 + 16, 4, fh - 28);
    } else {
      const ww = 70, wh = 104, wx = x0 + (bw - ww) / 2, wy = y0 + 42;
      g.fillStyle = st.trim; g.fillRect(wx - 7, wy - 7, ww + 14, wh + 14);
      g.fillStyle = st.glass; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = "rgba(255,255,255,.16)"; g.beginPath(); g.moveTo(wx, wy); g.lineTo(wx + ww * 0.6, wy); g.lineTo(wx, wy + wh * 0.7); g.fill();
      // Curtains or blinds in some windows.
      if (rand() < 0.5) { g.fillStyle = ["#e9dfcf", "#d6c3a8", "#c9d3d6"][rand() * 3 | 0]; g.fillRect(wx, wy, ww, wh * (0.2 + rand() * 0.5)); }
      g.fillStyle = st.trim; g.fillRect(wx + ww / 2 - 2, wy, 4, wh);
      g.fillStyle = st.ledge; g.fillRect(wx - 10, wy + wh + 6, ww + 20, 9);
      if (rand() < 0.25) { g.fillStyle = "#4f7a45"; for (let k = 0; k < 7; k++) { g.beginPath(); g.arc(wx + 6 + rand() * (ww - 12), wy + wh + 2, 5 + rand() * 4, 0, Math.PI * 2); g.fill(); } }
    }
    if (rand() < 0.55) {
      l.fillStyle = ["#ffd9a0", "#ffe7bf", "#f7c98a"][rand() * 3 | 0];
      if (st.curtain) l.fillRect(x0 + 4, y0 + 16, bw - 8, fh - 28); else l.fillRect(x0 + 29, y0 + 42, 70, 104);
    }
  }
  // A floor band between storeys.
  g.fillStyle = "rgba(0,0,0,.08)";
  for (let r = 0; r < rows; r++) g.fillRect(0, r * fh, el.width, 6);
  const out = { map: texture(el), lit: texture(lel) };
  facadeCache.set(key, out);
  return out;
}

// A shop on the ground floor: sign, big window with things inside, a door. Drawn for its own width.
const SHOPS = [
  { name: "BAKERY", sub: "빵집", sign: "#6b3f2a", ink: "#f6e7c8", awning: ["#c9573f", "#f3ead8"], goods: "#d79a5a" },
  { name: "FLOWERS", sub: "꽃집", sign: "#3f5d4a", ink: "#f4efe4", awning: ["#3f5d4a", "#eef0e6"], goods: "#d98aa0" },
  { name: "BOOKS", sub: "서점", sign: "#2f3b55", ink: "#efe8d8", awning: ["#2f3b55", "#e8e2d4"], goods: "#b5793f" },
  { name: "24 MART", sub: "편의점", sign: "#2d7a6b", ink: "#ffffff", awning: null, goods: "#e7c86a" },
  { name: "PHARMACY", sub: "약국", sign: "#f4f1ea", ink: "#2e7a3e", awning: null, goods: "#9cc4d8" },
  { name: "NOODLE", sub: "분식", sign: "#c7472f", ink: "#fff5e0", awning: ["#e0a13a", "#fff5e0"], goods: "#e8b25a" },
  { name: "LAUNDRY", sub: "세탁소", sign: "#5b7fa6", ink: "#ffffff", awning: ["#5b7fa6", "#f1f4f7"], goods: "#c9d6e3" },
  { name: "PHOTO", sub: "사진관", sign: "#2b2b2d", ink: "#f2d98a", awning: null, goods: "#a9a29a" },
  { name: "GELATO", sub: "젤라또", sign: "#f2c6c2", ink: "#7a3b3b", awning: ["#e79aa0", "#fff6f2"], goods: "#f3d6a8" },
  { name: "RECORDS", sub: "음반", sign: "#1f1f22", ink: "#e8c36a", awning: ["#1f1f22", "#e8c36a"], goods: "#7a5a9a" },
];
function shopfront(shop, width, wall, seed) {
  const px = 96; // pixels per metre
  const w = Math.max(64, Math.round(width * px)), h = Math.round(2.8 * px);
  const [el, g] = canvas(w, h);
  const [lel, l] = canvas(w, h);
  const rand = seeded(seed);
  g.fillStyle = wall; g.fillRect(0, 0, w, h);
  l.fillStyle = "#000"; l.fillRect(0, 0, w, h);
  // Sign board.
  g.fillStyle = shop.sign; g.fillRect(8, 10, w - 16, 44);
  g.fillStyle = shop.ink; g.font = "bold 30px Georgia, serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText(shop.name, w / 2 - 30, 33);
  g.font = "bold 20px sans-serif"; g.fillText(shop.sub, w / 2 + g.measureText(shop.name).width / 2 + 14, 34);
  l.fillStyle = "rgba(255,230,190,.55)"; l.fillRect(8, 10, w - 16, 44);
  // Window and door.
  const doorW = 0.95 * px, doorX = rand() < 0.5 ? 18 : w - 18 - doorW;
  const winX0 = doorX < w / 2 ? doorX + doorW + 14 : 18, winX1 = doorX < w / 2 ? w - 18 : doorX - 14;
  const top = 74, bottom = h - 14;
  g.fillStyle = "#2c2a28"; g.fillRect(winX0 - 6, top - 6, winX1 - winX0 + 12, bottom - top + 6);
  const glass = g.createLinearGradient(0, top, 0, bottom);
  glass.addColorStop(0, "#58646c"); glass.addColorStop(1, "#2f363c");
  g.fillStyle = glass; g.fillRect(winX0, top, winX1 - winX0, bottom - top);
  l.fillStyle = "#ffdfae"; l.fillRect(winX0, top, winX1 - winX0, bottom - top);
  // Things on display.
  for (let x = winX0 + 10; x < winX1 - 20; x += 22 + rand() * 18) {
    const hh = 18 + rand() * 40;
    g.fillStyle = shop.goods; g.globalAlpha = 0.85;
    g.beginPath(); g.ellipse(x + 8, bottom - 10 - hh / 2, 9 + rand() * 6, hh / 2, 0, 0, Math.PI * 2); g.fill();
    g.globalAlpha = 1;
  }
  g.fillStyle = "rgba(255,255,255,.18)"; g.beginPath(); g.moveTo(winX0, top); g.lineTo(winX0 + (winX1 - winX0) * 0.35, top); g.lineTo(winX0, bottom - 30); g.fill();
  g.fillStyle = "#2c2a28"; g.fillRect(doorX - 6, top - 6, doorW + 12, bottom - top + 14);
  g.fillStyle = "#4b5961"; g.fillRect(doorX, top, doorW, bottom - top + 8);
  l.fillStyle = "#e8c48e"; l.fillRect(doorX, top, doorW, bottom - top + 8);
  g.fillStyle = "#c9b48a"; g.fillRect(doorX + doorW - 16, top + 70, 5, 40);
  return { map: texture(el), lit: texture(lel) };
}

// ---------- props ----------

function tree(seed) {
  const rand = seeded(seed * 13 + 5);
  const bark = mat("bark", () => std("#5b4636", 0.9));
  const leaves = [mat("treeleaf1", () => std("#5f8a4a", 0.8)), mat("treeleaf2", () => std("#4d7a40", 0.8)), mat("treeleaf3", () => std("#6f9a55", 0.8))];
  const g = new THREE.Group();
  const h = 2.2 + rand() * 0.8;
  g.add(at(cyl(0.07, 0.1, h, bark, 8), 0, h / 2, 0));
  const blob = new THREE.IcosahedronGeometry(1, 2);
  for (let i = 0; i < 6; i++) {
    const m = shadowed(new THREE.Mesh(blob, leaves[i % 3]));
    const r = 0.55 + rand() * 0.35;
    m.scale.set(r, r * 0.85, r);
    m.position.set((rand() - 0.5) * 0.9, h + (rand() - 0.2) * 0.7, (rand() - 0.5) * 0.9);
    g.add(m);
  }
  // A square iron grate around the trunk.
  const grate = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat("grate", () => std("#3a3a3c", 0.6, 0.6)));
  grate.rotation.x = -Math.PI / 2; grate.position.y = 0.012; grate.receiveShadow = true;
  g.add(grate);
  return g;
}

function streetLamp() {
  const pole = mat("lamppole", () => std("#2f3a35", 0.45, 0.5));
  const bulb = mat("lampbulb", () => std("#fff3d6", 0.4, 0, { emissive: new THREE.Color("#ffd48a"), emissiveIntensity: 0 }));
  const g = new THREE.Group();
  g.add(at(cyl(0.05, 0.07, 3.2, pole, 10), 0, 1.6, 0));
  g.add(at(cyl(0.1, 0.12, 0.25, pole, 10), 0, 0.12, 0));
  const arm = at(cyl(0.03, 0.03, 0.7, pole, 8), 0, 3.15, 0.3);
  arm.rotation.x = Math.PI / 2;
  g.add(arm);
  g.add(at(cyl(0.06, 0.18, 0.16, pole, 12), 0, 3.08, 0.62));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.09, 12, 8), bulb), 0, 2.98, 0.62));
  return g;
}

function trafficLight() {
  const pole = mat("signalpole", () => std("#3a3d40", 0.5, 0.5));
  const housing = mat("signalbox", () => std("#232527", 0.5));
  const g = new THREE.Group();
  g.add(at(cyl(0.05, 0.06, 2.9, pole, 10), 0, 1.45, 0));
  const head = at(rbox(0.26, 0.7, 0.2, 0.04, housing), 0, 2.6, 0.08);
  g.add(head);
  const lamps = ["#ff4a3a", "#ffc23a", "#3ad17a"].map((color, i) => {
    const m = new THREE.MeshStandardMaterial({ color: "#2a2a2a", emissive: new THREE.Color(color), emissiveIntensity: 0, roughness: 0.3 });
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.07, 16), m);
    lamp.position.set(0, 2.82 - i * 0.22, 0.185);
    g.add(lamp);
    return m;
  });
  g.userData.lamps = lamps;
  return g;
}

function busStop() {
  const frame = mat("busframe", () => std("#3f4a52", 0.5, 0.6));
  const glass = mat("busglass", () => new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.05, transparent: true, opacity: 0.22 }));
  const g = new THREE.Group();
  g.add(at(rbox(2.6, 0.08, 1.0, 0.03, frame), 0, 2.2, 0));
  for (const x of [-1.25, 1.25]) g.add(at(cyl(0.04, 0.04, 2.2, frame, 8), x, 1.1, -0.4));
  g.add(at(box(2.5, 1.6, 0.03, glass), 0, 1.2, -0.42));
  g.add(at(rbox(1.8, 0.08, 0.36, 0.03, mat("benchwood", () => std("#9c6c46", 0.6))), 0, 0.45, -0.18));
  const sign = at(rbox(0.5, 0.5, 0.05, 0.05, mat("bussign", () => std("#2d7a6b", 0.5))), 1.5, 2.6, 0.3);
  g.add(sign, at(cyl(0.03, 0.03, 2.6, frame, 8), 1.5, 1.3, 0.3));
  return g;
}

function bench() {
  const wood = mat("benchwood", () => std("#9c6c46", 0.6));
  const iron = mat("iron", () => std("#2f3133", 0.5, 0.5));
  return group(at(rbox(1.4, 0.06, 0.4, 0.02, wood), 0, 0.45, 0), at(rbox(1.4, 0.3, 0.05, 0.02, wood), 0, 0.68, -0.2),
    at(box(0.06, 0.45, 0.4, iron), -0.6, 0.22, 0), at(box(0.06, 0.45, 0.4, iron), 0.6, 0.22, 0));
}

function planter(seed) {
  const rand = seeded(seed);
  const g = group(rbox(1.0, 0.45, 0.45, 0.04, mat("planter", () => std("#6b5a4a", 0.8))));
  g.children[0].position.y = 0.225;
  const colors = ["#e7a0b4", "#f2d06b", "#ffffff", "#c06a8a"];
  const leaf = mat("hedge", () => std("#4d7a40", 0.8));
  for (let i = 0; i < 9; i++) {
    const m = shadowed(new THREE.Mesh(new THREE.IcosahedronGeometry(0.13, 1), rand() < 0.4 ? mat(`flower${i % 4}`, () => std(colors[i % 4], 0.7)) : leaf));
    m.position.set(-0.38 + (i % 5) * 0.19, 0.5 + rand() * 0.08, (rand() - 0.5) * 0.2);
    g.add(m);
  }
  return g;
}

function bicycle(color) {
  const iron = mat(`bike-${color}`, () => std(color, 0.45, 0.4));
  const tire = mat("tire", () => std("#1d1d1f", 0.8));
  const g = new THREE.Group();
  for (const x of [-0.38, 0.38]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.025, 6, 24), tire); w.position.set(x, 0.24, 0); w.castShadow = true; g.add(w); }
  const bar = (x0, y0, x1, y1) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const m = cyl(0.015, 0.015, len, iron, 6);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); m.rotation.z = Math.atan2(x1 - x0, y1 - y0) * -1;
    g.add(m);
  };
  bar(-0.38, 0.24, 0, 0.24); bar(0, 0.24, 0.3, 0.55); bar(-0.38, 0.24, -0.12, 0.55); bar(-0.12, 0.55, 0.3, 0.55); bar(0, 0.24, -0.12, 0.55); bar(0.38, 0.24, 0.3, 0.6);
  g.add(at(rbox(0.16, 0.04, 0.08, 0.02, tire), -0.13, 0.6, 0));
  return g;
}

function hydrant() {
  const red = mat("hydrant", () => std("#c23b2e", 0.5));
  return group(at(cyl(0.08, 0.09, 0.45, red, 12), 0, 0.22, 0), at(new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 8), red), 0, 0.46, 0));
}

// ---------- cars ----------

const CAR_COLORS = ["#c9d2d8", "#2f3b55", "#8a2f2a", "#f1efe8", "#3f5d4a", "#1f2124", "#b7a27a", "#6f8fa6"];
function car(kind, color, seed) {
  const rand = seeded(seed);
  const paint = mat(`paint-${color}`, () => new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, metalness: 0.4, clearcoat: 1, clearcoatRoughness: 0.15 }));
  const glass = mat("carglass", () => std("#20282e", 0.1, 0.2));
  const tire = mat("tire", () => std("#1d1d1f", 0.8));
  const rim = mat("rim", () => std("#c9c9cc", 0.3, 0.9));
  const head = mat("headlight", () => std("#f6f1e2", 0.2, 0, { emissive: new THREE.Color("#fff0c8"), emissiveIntensity: 0 }));
  const tail = mat("taillight", () => std("#7a1a14", 0.3, 0, { emissive: new THREE.Color("#ff2a1a"), emissiveIntensity: 0.2 }));
  const g = new THREE.Group();
  let len = 2.7, wid = 1.15, bodyH = 0.42, cabin = [1.45, 0.4, -0.1];
  if (kind === "bus") { len = 6.2; wid = 1.35; bodyH = 1.25; cabin = null; }
  if (kind === "van") { len = 3.0; wid = 1.2; bodyH = 0.95; cabin = null; }
  g.add(at(rbox(wid, bodyH, len, 0.12, paint, 3), 0, 0.2 + bodyH / 2, 0));
  if (cabin) {
    g.add(at(rbox(wid - 0.12, cabin[1], cabin[0], 0.14, glass, 3), 0, 0.2 + bodyH + cabin[1] / 2 - 0.04, cabin[2]));
    g.add(at(rbox(wid - 0.14, 0.05, cabin[0] - 0.25, 0.03, paint), 0, 0.2 + bodyH + cabin[1] - 0.05, cabin[2]));
  } else {
    // A band of windows along the sides and a windscreen.
    g.add(at(box(wid + 0.01, bodyH * 0.38, len - 0.6, glass), 0, 0.2 + bodyH * 0.68, -0.15));
    g.add(at(box(wid - 0.1, bodyH * 0.45, 0.02, glass), 0, 0.2 + bodyH * 0.65, len / 2 + 0.005));
  }
  if (kind === "taxi") {
    g.add(at(rbox(0.5, 0.14, 0.22, 0.03, mat("taxisign", () => std("#f6f1e2", 0.4, 0, { emissive: new THREE.Color("#ffd77a"), emissiveIntensity: 0.3 }))), 0, 0.2 + bodyH + cabin[1] + 0.05, -0.1));
  }
  for (const x of [-wid / 2 + 0.25, wid / 2 - 0.25]) {
    g.add(at(box(0.22, 0.1, 0.03, head), x, 0.2 + bodyH * 0.55, len / 2 + 0.005));
    g.add(at(box(0.22, 0.08, 0.03, tail), x, 0.2 + bodyH * 0.6, -len / 2 - 0.005));
  }
  const axle = len / 2 - (kind === "bus" ? 0.9 : 0.55);
  for (const z of [-axle, axle]) for (const x of [-wid / 2 + 0.06, wid / 2 - 0.06]) {
    const w = cyl(0.21, 0.21, 0.16, tire, 16);
    w.rotation.z = Math.PI / 2; w.position.set(x, 0.21, z);
    g.add(w);
    const r = cyl(0.12, 0.12, 0.17, rim, 12);
    r.rotation.z = Math.PI / 2; r.position.set(x, 0.21, z);
    g.add(r);
  }
  g.userData.len = len;
  void rand;
  return g;
}

// ---------- the city ----------

export class City {
  // `shop`: { W, D, T, WALL_H, DOOR_Z, WALK_X, WALK_Z }
  constructor(root, shop) {
    this.shop = shop;
    const { W, D } = shop;
    this.XR = W / 2 + SW; // right kerb
    this.ZF = D / 2 + SW; // front kerb
    const XR = this.XR, ZF = this.ZF;
    this.root = new THREE.Group();
    root.add(this.root);
    this.buildings = [];
    this.lamps = [];
    this.lit = []; // materials that glow at night
    this.signals = [];
    this.wetMats = [];
    this.obstacles = []; // circles passers-by step round: { x, z, r, when? }

    this.buildGround(XR, ZF);
    this.buildShopFront();
    this.buildBlocks(XR, ZF);
    this.buildStreetLife(XR, ZF);
    this.buildCars(XR, ZF);
    this.buildWalkers(XR, ZF);
    this.buildEvents();
    this.buildWeather();
  }

  // Things that only show during a street event: a busker with a guitar, festival bunting.
  buildEvents() {
    const { W, D } = this.shop;
    const busker = figure({ kind: "dog", outfit: "scarf", cloth: "#c9573f", seed: 77 });
    // He plays in the kerb strip, facing the shop, with his open case beside him.
    const ZF = this.ZF;
    busker.position.set(-1.2, 0, ZF - 0.5);
    busker.rotation.y = Math.PI - 0.3;
    const wood = mat("guitarwood", () => std("#b0773f", 0.45));
    const dark = mat("guitarneck", () => std("#3a2618", 0.5));
    const guitar = group(
      at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.13, 16, 12), wood)), 0, 0, 0),
      at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.1, 16, 12), wood)), 0.15, 0.02, 0),
      at(cyl(0.035, 0.035, 0.012, dark, 12), 0.02, 0.0, 0.07),
    );
    guitar.children[0].scale.set(1, 1, 0.45); guitar.children[1].scale.set(1, 1, 0.45);
    const neck = at(box(0.38, 0.035, 0.025, dark), 0.4, 0.03, 0);
    guitar.add(neck);
    guitar.rotation.z = 0.35;
    guitar.position.set(-0.04, 0.5, 0.2); // in the figure's own space, standing: across the tummy
    busker.userData.rig.attach(guitar, "chest");
    const caseM = mat("guitarcase", () => std("#2b2b2d", 0.6));
    const openCase = group(at(rbox(0.75, 0.08, 0.32, 0.04, caseM), 0, 0.04, 0), at(rbox(0.7, 0.02, 0.28, 0.02, mat("caselining", () => std("#7a2f3a", 0.9))), 0, 0.08, 0));
    for (let i = 0; i < 6; i++) openCase.add(at(cyl(0.03, 0.03, 0.008, mat("coin", () => std("#d9b24a", 0.3, 0.9)), 10), -0.2 + i * 0.08, 0.095, (i % 2 - 0.5) * 0.1));
    openCase.position.set(-0.35, 0, ZF - 0.45);
    openCase.rotation.y = 0.15;
    busker.visible = false; openCase.visible = false;
    this.root.add(busker, openCase);
    this.busker = busker;
    this.buskerCase = openCase;
    this.solid(busker, 0.3, 0, () => busker.visible);
    this.solid(openCase, 0.22, 0.75, () => openCase.visible);
    // Bunting along the shop front and the right-hand pavement.
    const flags = [];
    const colors = ["#c9573f", "#e2b13a", "#3f7a5a", "#2f6fa6", "#e79aa0", "#f2ead8"];
    const line = (a, b, sag) => {
      const n = Math.round(a.distanceTo(b) / 0.42);
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const p = a.clone().lerp(b, t);
        p.y -= Math.sin(t * Math.PI) * sag;
        const g = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.15, 0, 0), new THREE.Vector3(0.15, 0, 0), new THREE.Vector3(0, -0.32, 0)]);
        g.computeVertexNormals();
        const f = new THREE.Mesh(g, mat(`flag-${i % colors.length}`, () => std(colors[i % colors.length], 0.8, 0, { side: THREE.DoubleSide })));
        f.position.copy(p);
        f.rotation.y = Math.atan2(b.x - a.x, b.z - a.z) - Math.PI / 2;
        flags.push(f);
      }
    };
    const y = 3.05;
    line(new THREE.Vector3(-W / 2 - 2, y, D / 2 + 2.2), new THREE.Vector3(1.5, y, D / 2 + 2.2), 0.35);
    line(new THREE.Vector3(1.5, y, D / 2 + 2.2), new THREE.Vector3(W / 2 + 2.2, y, D / 2 + 2.2), 0.3);
    line(new THREE.Vector3(W / 2 + 2.2, y, D / 2 + 2.2), new THREE.Vector3(W / 2 + 2.2, y, -2), 0.35);
    line(new THREE.Vector3(W / 2 + 2.2, y, -2), new THREE.Vector3(W / 2 + 2.2, y, -D / 2 - 3), 0.3);
    this.bunting = group(...flags);
    this.bunting.visible = false;
    this.root.add(this.bunting);
  }

  setEvent(id) {
    this.busker.visible = this.buskerCase.visible = id === "busking";
    this.busker.userData.rig.work = id === "busking" ? "brew" : null;
    this.bunting.visible = id === "festival";
    this.eventId = id;
  }

  // Rain streaks and snowflakes outside (never inside the shop). `rain`, `snow`: 0–1.
  buildWeather() {
    const { W, D, T } = this.shop;
    const count = 2600;
    const rand = seeded(19);
    const xs = [], zs = [];
    while (xs.length < count) {
      const x = -16 + rand() * 40, z = -16 + rand() * 40;
      if (Math.abs(x) < W / 2 + T + 0.1 && Math.abs(z) < D / 2 + T + 0.1) continue;
      xs.push(x); zs.push(z);
    }
    const rainPos = new Float32Array(count * 6);
    this.dropY = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      this.dropY[i] = rand() * 12;
      rainPos.set([xs[i], 0, zs[i], xs[i] - 0.03, 0, zs[i] - 0.03], i * 6);
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
    this.rain = new THREE.LineSegments(rainGeo, new THREE.LineBasicMaterial({ color: "#cfd8e0", transparent: true, opacity: 0.45, depthWrite: false }));
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    const snowPos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) snowPos.set([xs[i], rand() * 12, zs[i]], i * 3);
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute("position", new THREE.BufferAttribute(snowPos, 3));
    const dot = (() => {
      const [el, c] = canvas(32, 32);
      const grad = c.createRadialGradient(16, 16, 0, 16, 16, 16);
      grad.addColorStop(0, "rgba(255,255,255,1)"); grad.addColorStop(0.6, "rgba(255,255,255,.6)"); grad.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = grad; c.fillRect(0, 0, 32, 32);
      return texture(el, { color: false });
    })();
    this.snow = new THREE.Points(snowGeo, new THREE.PointsMaterial({ color: "#ffffff", size: 0.09, map: dot, transparent: true, depthWrite: false, opacity: 0.95 }));
    this.snow.frustumCulled = false;
    this.snow.visible = false;
    this.snowBase = { xs, zs };
    this.root.add(this.rain, this.snow);
    this.precip = { rain: 0, snow: 0 };
  }

  setPrecip(rain, snow) {
    this.precip = { rain, snow };
    this.rain.visible = rain > 0.02;
    this.snow.visible = snow > 0.02;
    this.rain.material.opacity = 0.45 * rain;
    this.snow.material.opacity = 0.95 * snow;
  }

  updateWeather(dt, t) {
    if (this.rain.visible) {
      const pos = this.rain.geometry.attributes.position.array;
      for (let i = 0; i < this.dropY.length; i++) {
        let y = this.dropY[i] - dt * 13;
        if (y < 0) y += 12;
        this.dropY[i] = y;
        pos[i * 6 + 1] = y; pos[i * 6 + 4] = y + 0.35;
      }
      this.rain.geometry.attributes.position.needsUpdate = true;
    }
    if (this.snow.visible) {
      const pos = this.snow.geometry.attributes.position.array;
      const { xs, zs } = this.snowBase;
      for (let i = 0; i < xs.length; i++) {
        let y = pos[i * 3 + 1] - dt * (0.7 + (i % 5) * 0.08);
        if (y < 0) y += 12;
        pos[i * 3 + 1] = y;
        pos[i * 3] = xs[i] + Math.sin(t * 0.8 + i) * 0.25;
        pos[i * 3 + 2] = zs[i] + Math.cos(t * 0.6 + i * 1.3) * 0.25;
      }
      this.snow.geometry.attributes.position.needsUpdate = true;
    }
  }

  buildGround(XR, ZF) {
    const pave = paving();
    const paveM = std("#ffffff", 0.85, 0, { map: pave });
    const kerbM = std("#c8c3ba", 0.7);
    this.wetMats.push(paveM);
    // Four blocks of pavement (a slab 12 cm thick, so the kerbs show), and the road between them.
    const blocks = [[-FAR, XR, -FAR, ZF], [XR + ROAD, FAR, -FAR, ZF], [-FAR, XR, ZF + ROAD, FAR], [XR + ROAD, FAR, ZF + ROAD, FAR]];
    for (const [x0, x1, z0, z1] of blocks) {
      const w = x1 - x0, d = z1 - z0;
      const top = paveM.clone();
      top.map = pave.clone(); top.map.needsUpdate = true; top.map.repeat.set(w / 2, d / 2);
      this.wetMats.push(top);
      const slab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, 0.12, d), [kerbM, kerbM, top, kerbM, kerbM, kerbM]), false, true);
      slab.position.set((x0 + x1) / 2, -0.062, (z0 + z1) / 2);
      this.root.add(slab);
    }
    const asphaltM = std("#ffffff", 0.9, 0, { map: asphalt() });
    asphaltM.map.repeat.set(FAR * 2 / 4, FAR * 2 / 4);
    this.wetMats.push(asphaltM);
    const road = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(FAR * 2, FAR * 2), asphaltM), false, true);
    road.rotation.x = -Math.PI / 2; road.position.y = -0.1;
    this.root.add(road);
    // Markings: double yellow centre lines, white crossings and stop lines.
    const yellow = [], white = [];
    const strip = (list, x, z, w, d) => { const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2); g.translate(x, -0.095, z); list.push(g); };
    const cx = XR + ROAD / 2, cz = ZF + ROAD / 2;
    for (const off of [-0.08, 0.08]) {
      strip(yellow, cx + off, (-FAR + ZF - 1.6) / 2, 0.07, ZF - 1.6 + FAR); strip(yellow, cx + off, (ZF + ROAD + 1.6 + FAR) / 2, 0.07, FAR - ZF - ROAD - 1.6);
      strip(yellow, (-FAR + XR - 1.6) / 2, cz + off, XR - 1.6 + FAR, 0.07); strip(yellow, (XR + ROAD + 1.6 + FAR) / 2, cz + off, FAR - XR - ROAD - 1.6, 0.07);
    }
    for (let i = 0; i < 7; i++) {
      const o = 0.35 + i * 0.7;
      strip(white, XR + o, ZF - 1.0, 0.4, 1.0); strip(white, XR + o, ZF + ROAD + 1.0, 0.4, 1.0); // across the right road
      strip(white, XR - 1.0, ZF + o, 1.0, 0.4); strip(white, XR + ROAD + 1.0, ZF + o, 1.0, 0.4); // across the front road
    }
    strip(white, cx + ROAD / 4, ZF - 1.75, ROAD / 2, 0.12); strip(white, cx - ROAD / 4, ZF + ROAD + 1.75, ROAD / 2, 0.12);
    strip(white, XR - 1.75, cz - ROAD / 4, 0.12, ROAD / 2); strip(white, XR + ROAD + 1.75, cz + ROAD / 4, 0.12, ROAD / 2);
    // Dashed lane edges.
    for (let k = -FAR; k < FAR; k += 3) {
      if (k > ZF - 3 && k < ZF + ROAD + 2) continue;
      strip(white, XR + 0.25, k, 0.06, 1.4); strip(white, XR + ROAD - 0.25, k, 0.06, 1.4);
    }
    for (let k = -FAR; k < FAR; k += 3) {
      if (k > XR - 3 && k < XR + ROAD + 2) continue;
      strip(white, k, ZF + 0.25, 1.4, 0.06); strip(white, k, ZF + ROAD - 0.25, 1.4, 0.06);
    }
    const paint = (list, color) => { const m = new THREE.Mesh(mergeGeometries(list), std(color, 0.6)); m.receiveShadow = true; this.root.add(m); };
    paint(yellow, "#e2b13a"); paint(white, "#eeeae2");
  }

  // The cafe's own front: low cut walls (like a model with the front taken off) and a real door with an awning.
  buildShopFront() {
    const { W, D, T, DOOR_Z } = this.shop;
    const CUT = 0.62;
    const outM = std("#2f4a3f", 0.55);
    const inM = std("#e8ddcf", 0.9);
    const capM = std("#cbbfae", 0.8);
    const woodM = std("#7a4d32", 0.5);
    const g = new THREE.Group();
    const wall = (x, z, w, d) => {
      g.add(at(box(w, CUT, d, outM), x, CUT / 2, z));
      g.add(at(new THREE.Mesh(new THREE.BoxGeometry(w + 0.002, 0.02, d + 0.002), capM), x, CUT + 0.01, z));
    };
    const gap0 = DOOR_Z - 0.6, gap1 = DOOR_Z + 0.6;
    // Right side, in two parts around the door.
    wall(W / 2 + T / 2, (-D / 2 - T + gap0) / 2, T, gap0 + D / 2 + T);
    wall(W / 2 + T / 2, (gap1 + D / 2 + T) / 2, T, D / 2 + T - gap1);
    // Front.
    wall(0, D / 2 + T / 2, W + 2 * T, T);
    // Inner faces in the wall colour and a wooden rail on top, so they read as the room's walls cut low.
    g.add(at(box(0.01, CUT - 0.12, gap0 + D / 2, inM), W / 2 + 0.005, CUT / 2 + 0.06, (-D / 2 + gap0) / 2));
    g.add(at(box(0.01, CUT - 0.12, D / 2 - gap1, inM), W / 2 + 0.005, CUT / 2 + 0.06, (gap1 + D / 2) / 2));
    g.add(at(box(W, CUT - 0.12, 0.01, inM), 0, CUT / 2 + 0.06, D / 2 + 0.005));
    // The doorway: posts, a lintel with the shop's sign, a glass door that swings in, and a little bell.
    const frameM = std("#24372f", 0.45, 0.2);
    const H = 2.45;
    for (const z of [gap0, gap1]) g.add(at(box(T + 0.06, H, 0.12, frameM), W / 2 + T / 2, H / 2, z));
    g.add(at(box(T + 0.06, 0.16, gap1 - gap0 + 0.12, frameM), W / 2 + T / 2, H + 0.08, DOOR_Z));
    const signTex = (() => {
      const [el, c] = canvas(512, 128);
      c.fillStyle = "#24372f"; c.fillRect(0, 0, 512, 128);
      c.fillStyle = "#e9d7a8"; c.font = "bold 64px Georgia, serif"; c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText("HUB CAFE", 256, 68);
      c.strokeStyle = "#e9d7a8"; c.lineWidth = 4; c.strokeRect(10, 10, 492, 108);
      return texture(el);
    })();
    const signM = std("#ffffff", 0.5, 0, { map: signTex, emissive: new THREE.Color("#ffffff"), emissiveMap: signTex, emissiveIntensity: 0 });
    this.lit.push({ m: signM, max: 0.6 });
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.4), signM);
    sign.position.set(W / 2 + T + 0.04, H + 0.42, DOOR_Z); sign.rotation.y = Math.PI / 2;
    g.add(sign);
    g.add(at(box(0.04, 0.48, 1.7, frameM), W / 2 + T + 0.015, H + 0.42, DOOR_Z));
    // Door leaf, hinged at the back post; it opens into the shop.
    const leaf = new THREE.Group();
    const glassM = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.04, transparent: true, opacity: 0.25, envMapIntensity: 1.5 });
    const lw = gap1 - gap0 - 0.04;
    leaf.add(at(box(0.05, 2.25, 0.08, frameM), 0, 1.13, 0.04), at(box(0.05, 2.25, 0.08, frameM), 0, 1.13, lw - 0.04));
    leaf.add(at(box(0.05, 0.1, lw, frameM), 0, 2.2, lw / 2), at(box(0.05, 0.22, lw, frameM), 0, 0.11, lw / 2));
    leaf.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.015, 1.9, lw - 0.1), glassM), 0, 1.15, lw / 2));
    leaf.add(at(box(0.03, 0.04, 0.3, mat("brass", () => std("#c9a35a", 0.3, 0.9))), 0.05, 1.05, lw - 0.15));
    leaf.add(at(box(0.03, 0.04, 0.3, mat("brass", () => std("#c9a35a", 0.3, 0.9))), -0.05, 1.05, lw - 0.15));
    const hinge = new THREE.Group();
    hinge.position.set(W / 2 + T / 2, 0, gap0 + 0.02);
    hinge.add(leaf);
    g.add(hinge);
    this.door = { hinge, open: 0, rang: false, z: DOOR_Z, x: W / 2 + T / 2 };
    const bell = at(new THREE.Mesh(new THREE.SphereGeometry(0.06, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), mat("brass", () => std("#c9a35a", 0.3, 0.9))), W / 2 - 0.08, H - 0.12, gap1 - 0.15);
    bell.rotation.x = Math.PI;
    g.add(bell);
    this.bell = bell;
    // Awning over the door and over the front, mats, a menu board and planters on the pavement.
    const stripes = (() => {
      const [el, c] = canvas(256, 64);
      for (let i = 0; i < 8; i++) { c.fillStyle = i % 2 ? "#f2ead8" : "#2f4a3f"; c.fillRect(i * 32, 0, 32, 64); }
      return texture(el);
    })();
    const awningM = std("#ffffff", 0.85, 0, { map: stripes, side: THREE.DoubleSide });
    stripes.rotation = Math.PI / 2; stripes.center.set(0.5, 0.5);
    const awning = box(0.9, 0.03, 2.0, awningM);
    awning.position.set(W / 2 + T + 0.42, H + 0.08, DOOR_Z);
    awning.rotation.z = -0.42;
    g.add(awning);
    const matM = mat("doormat", () => std("#6b5242", 0.95));
    g.add(at(rbox(0.7, 0.02, 1.0, 0.01, matM), W / 2 - 0.45, 0.01, DOOR_Z), at(rbox(0.6, 0.02, 0.9, 0.01, matM), W / 2 + T + 0.4, 0.01, DOOR_Z));
    // Menu board against the wall beside the door, planters along the walls: all out of the guests' way.
    g.add(this.solid(at(aBoard(), W / 2 + T + 0.3, 0, DOOR_Z + 1.55, -Math.PI / 2 + 0.25), 0.32));
    for (const z of [DOOR_Z - 1.6, DOOR_Z + 2.6, DOOR_Z + 3.6]) g.add(this.solid(at(planter(z * 7 + 3), W / 2 + T + 0.3, 0, z, Math.PI / 2), 0.28, 1.0));
    for (const x of [-3.6, -1.6, 1.8, 3.8]) g.add(this.solid(at(planter(x * 5 + 11), x, 0, D / 2 + T + 0.3), 0.28, 1.0));
    void woodM;
    this.root.add(g);
  }

  buildBlocks(XR, ZF) {
    const { W, D } = this.shop;
    const rand = seeded(97);
    const styles = Object.keys(STYLES);
    let shopIndex = 0;
    // A building: [x0, x1, z0, z1], floors, style; `front` is the side with the shop ("+x", "-x", "+z", "-z").
    const make = (x0, x1, z0, z1, floors, style, front) => {
      const w = x1 - x0, d = z1 - z0, h = floors * FLOOR_H + 0.4;
      const fac = facade(style, Math.floor(rand() * 4));
      const wallM = std("#ffffff", 0.85, 0, { map: fac.map.clone(), emissive: new THREE.Color("#ffffff"), emissiveMap: fac.lit.clone(), emissiveIntensity: 0 });
      for (const t of [wallM.map, wallM.emissiveMap]) { t.needsUpdate = true; t.repeat.set(Math.max(1, Math.round(Math.max(w, d) / 1.6)) / 4, (floors - 1) / 4); }
      const sideM = wallM.clone();
      sideM.map = fac.map.clone(); sideM.emissiveMap = fac.lit.clone();
      for (const t of [sideM.map, sideM.emissiveMap]) { t.needsUpdate = true; t.repeat.set(Math.max(1, Math.round(Math.min(w, d) / 1.6)) / 4, (floors - 1) / 4); }
      const roofM = mat("roof", () => std("#8e8a84", 0.9));
      const alongX = front === "+z" || front === "-z";
      const upperMats = alongX ? [sideM, sideM, roofM, roofM, wallM, wallM] : [wallM, wallM, roofM, roofM, sideM, sideM];
      const g = new THREE.Group();
      const upper = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h - 2.8, d), upperMats));
      upper.position.set(0, 2.8 + (h - 2.8) / 2, 0);
      g.add(upper);
      this.lit.push({ m: wallM, max: 0.9 }, { m: sideM, max: 0.9 });
      // Ground floor: a shop on the front, plain wall on the other sides.
      const shop = SHOPS[shopIndex++ % SHOPS.length];
      const frontLen = alongX ? w : d;
      const sf = shopfront(shop, frontLen, STYLES[style].wall, shopIndex * 17);
      const shopM = std("#ffffff", 0.7, 0, { map: sf.map, emissive: new THREE.Color("#ffffff"), emissiveMap: sf.lit, emissiveIntensity: 0 });
      this.lit.push({ m: shopM, max: 0.8 });
      const plainM = mat(`plain-${style}`, () => std(STYLES[style].wall, 0.9));
      const faces = { "+x": 0, "-x": 1, "+z": 4, "-z": 5 };
      const lowerMats = [plainM, plainM, roofM, roofM, plainM, plainM];
      lowerMats[faces[front]] = shopM;
      // The shop texture reads left-to-right when seen from outside; mirrored faces get a flipped copy.
      if (front === "-x" || front === "+z") { /* three.js box UVs already run left-to-right on these faces */ }
      const lower = shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, 2.8, d), lowerMats));
      lower.position.y = 1.4;
      g.add(lower);
      // A cornice between the shop and the flats, a parapet and some things on the roof.
      g.add(at(box(w + 0.16, 0.14, d + 0.16, mat(`ledge-${style}`, () => std(STYLES[style].ledge, 0.8))), 0, 2.85, 0));
      g.add(at(box(w + 0.1, 0.25, d + 0.1, mat(`ledge-${style}`, () => std(STYLES[style].ledge, 0.8))), 0, h + 0.12, 0));
      const roofBits = 1 + Math.floor(rand() * 3);
      for (let i = 0; i < roofBits; i++) {
        const bit = rand() < 0.5 ? box(0.8, 0.5, 0.6, mat("ac", () => std("#d9d6d0", 0.6, 0.2))) : cyl(0.45, 0.45, 0.9, mat("tank", () => std("#bfc6c9", 0.5, 0.4)), 12);
        bit.position.set((rand() - 0.5) * (w - 1.5), h + 0.3 + (bit.geometry.type === "CylinderGeometry" ? 0.2 : 0), (rand() - 0.5) * (d - 1.5));
        g.add(bit);
      }
      // Awning over the shop window.
      if (shop.awning) {
        const [el, c] = canvas(256, 64);
        for (let i = 0; i < 8; i++) { c.fillStyle = shop.awning[i % 2]; c.fillRect(i * 32, 0, 32, 64); }
        const len = Math.min(frontLen - 0.6, 4.5);
        const tex = texture(el, { repeat: [len / 1.2, 1] });
        const awM = std("#ffffff", 0.85, 0, { map: tex });
        const dir = { "+x": [1, 0], "-x": [-1, 0], "+z": [0, 1], "-z": [0, -1] }[front];
        if (dir[0]) { tex.rotation = Math.PI / 2; tex.center.set(0.5, 0.5); }
        const aw = dir[0] ? box(0.9, 0.03, len, awM) : box(len, 0.03, 0.9, awM);
        aw.position.set(dir[0] * (w / 2 + 0.42), 2.55, dir[1] * (d / 2 + 0.42));
        if (dir[0]) aw.rotation.z = -0.42 * dir[0]; else aw.rotation.x = 0.42 * dir[1];
        g.add(aw);
      }
      g.position.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      g.userData.centre = new THREE.Vector2((x0 + x1) / 2, (z0 + z1) / 2);
      g.userData.size = Math.max(w, d);
      this.root.add(g);
      this.buildings.push(g);
      return g;
    };
    const pick = () => styles[Math.floor(rand() * (styles.length - 1))];
    const back = -D / 2 - 0.2; // just behind the cafe's back wall
    // Behind the cafe: a low row first, taller ones further back.
    make(-8.2, W / 2, back - 6, back, 2, "brick", "+x");
    make(W / 2 - 4, W / 2, back - 13, back - 6.3, 4, "cream", "+x");
    make(-8.2, W / 2 - 4.3, back - 13, back - 6.3, 5, "concrete", "+z");
    make(W / 2 - 5, W / 2, back - 22, back - 13.3, 6, "rose", "+x");
    make(-12, W / 2 - 5.3, back - 24, back - 13.3, 8, "glass", "+z");
    // To the left, past a little yard: shops facing the front pavement.
    make(-15, -8.4, -6, D / 2, 3, "sage", "+z");
    make(-22, -15.2, -6, D / 2, 4, "rose", "+z");
    make(-30, -22.2, -4, D / 2, 2, "brick", "+z");
    make(-15, -8.4, -16, -6.3, 7, "concrete", "+z");
    make(-28, -15.2, -18, -6.3, 9, "glass", "+z");
    make(-40, -30.2, -6, D / 2, 5, "cream", "+z");
    // Across the right-hand road (only the far part: the near part stays open for the view).
    make(XR + ROAD + SW, XR + ROAD + SW + 7, -4, 2, 3, pick(), "-x");
    make(XR + ROAD + SW, XR + ROAD + SW + 7, -11, -4.2, 5, pick(), "-x");
    make(XR + ROAD + SW, XR + ROAD + SW + 8, -20, -11.2, 7, "glass", "-x");
    make(XR + ROAD + SW + 7.2, XR + ROAD + SW + 16, -9, 2, 10, "glass", "-x");
    // Across the front road, to the left.
    make(-9, -2, ZF + ROAD + SW, ZF + ROAD + SW + 7, 3, pick(), "-z");
    make(-17, -9.2, ZF + ROAD + SW, ZF + ROAD + SW + 7, 4, pick(), "-z");
    make(-26, -17.2, ZF + ROAD + SW, ZF + ROAD + SW + 8, 6, pick(), "-z");
    // Skyline far behind.
    for (let i = 0; i < 7; i++) {
      const x = -36 + i * 10 + rand() * 3, z = -32 - rand() * 6;
      make(x, x + 7 + rand() * 2, z - 7, z, 9 + Math.floor(rand() * 6), rand() < 0.6 ? "glass" : "concrete", "+z");
    }
    // The little yard beside the cafe's window: a tree, bins and a bike.
    this.root.add(this.solid(at(tree(3), -7.0, 0, 0.5), 0.3), this.solid(at(bicycle("#3f5d4a"), -6.4, 0, 2.6, 0.4), 0.3, 1.0));
    this.root.add(this.solid(at(group(at(rbox(0.5, 0.8, 0.5, 0.05, mat("bin", () => std("#4a6a5a", 0.6))), 0, 0.4, 0), at(rbox(0.5, 0.8, 0.5, 0.05, mat("bin2", () => std("#6a6a6a", 0.6))), 0.6, 0.4, 0)), -7.6, 0, -3.0), 0.4, 1.1));
    void W;
  }

  buildStreetLife(XR, ZF) {
    const { W, D } = this.shop;
    // Trees and lamps along both kerbs near the cafe, a bus stop, bikes, a hydrant, benches.
    // Street furniture stands in a strip along the kerb; people walk between it and the buildings.
    const kerbR = XR - 0.35, kerbF = ZF - 0.35;
    // (No trees on the kerbs right in front of the shop: they would stand between the camera and the room.)
    for (const z of [-18, -11, -6]) this.root.add(this.solid(at(tree(z + 40), kerbR, 0, z), 0.3));
    for (const x of [-26, -19, -12.5]) this.root.add(this.solid(at(tree(x + 60), x, 0, kerbF), 0.3));
    for (const z of [-14, -7.5, -1]) this.addLamp(at(streetLamp(), kerbR + 0.05, 0, z, Math.PI / 2));
    for (const x of [-22, -15.5, -8.5, -1.5]) this.addLamp(at(streetLamp(), x, 0, kerbF + 0.05, 0));
    this.addLamp(at(streetLamp(), XR - 0.25, 0, ZF - 0.25, Math.PI * 0.25));
    // Across the roads.
    const farR = XR + ROAD + 0.5, farF = ZF + ROAD + 0.5;
    for (const z of [-16, -9, -2.5]) this.root.add(this.solid(at(tree(z + 80), farR, 0, z), 0.3));
    for (const x of [-20, -13, -7]) this.root.add(this.solid(at(tree(x + 90), x, 0, farF), 0.3));
    for (const z of [-12, -5]) this.addLamp(at(streetLamp(), farR - 0.15, 0, z, -Math.PI / 2));
    for (const x of [-17, -10, -3]) this.addLamp(at(streetLamp(), x, 0, farF - 0.15, Math.PI));
    this.root.add(this.solid(at(busStop(), farR + 0.15, 0, 1.0, -Math.PI / 2), 0.5, 2.6));
    this.root.add(this.solid(at(bench(), -W / 2 - 1.6, 0, ZF - 0.45, Math.PI), 0.3, 1.4));
    this.root.add(this.solid(at(bench(), farR + 0.2, 0, -7.5, -Math.PI / 2), 0.3, 1.4));
    // Bikes parked one behind the other along the kerb.
    for (let i = 0; i < 3; i++) this.root.add(this.solid(at(bicycle(["#c9573f", "#2f3b55", "#e2b13a"][i]), XR - 0.4, 0, -2.3 - i * 1.15, Math.PI / 2), 0.25, 1.0));
    this.root.add(this.solid(at(hydrant(), XR - 0.35, 0, -6.6), 0.15));
    // The far corner: a little park with grass, trees and a bench.
    const grass = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(14, 14), std("#7f9a62", 0.95)), false, true);
    grass.rotation.x = -Math.PI / 2; grass.position.set(XR + ROAD + SW + 8, 0.005, ZF + ROAD + SW + 8);
    this.root.add(grass);
    for (let i = 0; i < 6; i++) this.root.add(at(tree(200 + i), XR + ROAD + SW + 2 + (i % 3) * 4.5, 0, ZF + ROAD + SW + 2.5 + Math.floor(i / 3) * 5));
    this.root.add(this.solid(at(bench(), XR + ROAD + SW + 4, 0, ZF + ROAD + SW + 0.6), 0.3, 1.4));
    // Traffic lights on the four corners of the crossing.
    const corners = [
      [XR - 0.35, ZF - 0.35, Math.PI, "ns"], [XR + ROAD + 0.35, ZF + ROAD + 0.35, 0, "ns"],
      [XR - 0.35, ZF + ROAD + 0.35, -Math.PI / 2, "ew"], [XR + ROAD + 0.35, ZF - 0.35, Math.PI / 2, "ew"],
    ];
    for (const [x, z, ry, axis] of corners) {
      const light = at(trafficLight(), x, 0, z, ry);
      light.userData.axis = axis;
      this.solid(light, 0.15);
      this.signals.push(light);
      this.root.add(light);
    }
    void D;
  }

  addLamp(lamp) { this.lamps.push(lamp); this.root.add(this.solid(lamp, 0.15)); }

  // Mark something passers-by must step round: circles of radius `r` along the object's own x axis (`length`).
  // `when` (optional) says whether it is there right now (the busker only stands outside during his event).
  solid(obj, r, length = 0, when = null) {
    const n = length > 2 * r ? Math.ceil((length - 2 * r) / r) + 1 : 1;
    const c = Math.cos(obj.rotation.y), s = Math.sin(obj.rotation.y);
    for (let i = 0; i < n; i++) {
      const u = n === 1 ? 0 : -length / 2 + r + (length - 2 * r) * i / (n - 1);
      this.obstacles.push({ x: obj.position.x + u * c, z: obj.position.z - u * s, r, when });
    }
    return obj;
  }

  buildCars(XR, ZF) {
    const cx = XR + ROAD / 2, cz = ZF + ROAD / 2;
    // Lanes: driving on the right. `axis` is the road, `dir` the way they go, `stop` where they wait at a red light.
    this.lanes = [
      { axis: "ns", dir: -1, fixed: cx + ROAD / 4, stop: ZF + ROAD + 1.6 }, // towards the back of the scene
      { axis: "ns", dir: 1, fixed: cx - ROAD / 4, stop: ZF - 1.6 },
      { axis: "ew", dir: 1, fixed: cz + ROAD / 4, stop: XR - 1.6 },
      { axis: "ew", dir: -1, fixed: cz - ROAD / 4, stop: XR + ROAD + 1.6 },
    ];
    this.cars = [];
    const rand = seeded(5);
    const kinds = ["sedan", "sedan", "taxi", "sedan", "van", "bus", "sedan", "taxi"];
    let n = 0;
    for (const lane of this.lanes) {
      for (let i = 0; i < 4; i++) {
        const kind = kinds[n % kinds.length];
        const color = kind === "taxi" ? "#e8913a" : kind === "bus" ? "#3f7a5a" : CAR_COLORS[Math.floor(rand() * CAR_COLORS.length)];
        const body = car(kind, color, n * 7 + 1);
        n++;
        const c = { body, lane, s: -FAR + i * (FAR * 2 / 4) + rand() * 6, v: 0, max: (kind === "bus" ? 3.6 : 4.6) + rand() * 0.8, len: body.userData.len };
        this.root.add(body);
        this.cars.push(c);
      }
    }
  }

  // People going by on the pavements (not customers: those are the cafe's own).
  buildWalkers(XR, ZF) {
    const { W, D } = this.shop;
    // Lanes between the shop-side lane (guests) and the kerb strip (furniture).
    const near = XR - 1.3, front = ZF - 1.3;
    const farR = XR + ROAD + 1.4, farF = ZF + ROAD + 1.4;
    const P = (x, z) => new THREE.Vector3(x, 0, z);
    this.routes = [
      [P(near, -FAR + 4), P(near, front), P(-FAR + 4, front)],
      [P(-FAR + 4, front + 0.4), P(near + 0.4, front + 0.4), P(near + 0.4, -FAR + 4)],
      [P(farR, -FAR + 4), P(farR, FAR - 4)],
      [P(farR + 0.5, FAR - 4), P(farR + 0.5, -FAR + 4)],
      [P(FAR - 4, farF), P(-FAR + 4, farF)],
      [P(-FAR + 4, farF + 0.5), P(FAR - 4, farF + 0.5)],
    ];
    const looks = [
      { kind: "bear", outfit: "sweater", cloth: "#5b6b7a" }, { kind: "cat", outfit: "dress", cloth: "#b9a0c9" },
      { kind: "dog", outfit: "scarf", cloth: "#c97a5a" }, { kind: "rabbit", outfit: "sweater", cloth: "#9ab08a" },
      { kind: "panda", outfit: "sweater", cloth: "#d8b46a" }, { kind: "graycat", outfit: "dress", cloth: "#7a9ab8" },
      { kind: "dog", outfit: "sweater", cloth: "#4a5a6a" }, { kind: "bear", outfit: "scarf", cloth: "#a85a5a" },
      { kind: "rabbit", outfit: "dress", cloth: "#e0a8a0" }, { kind: "cat", outfit: "scarf", cloth: "#5f7f6f" },
    ];
    this.walkers = looks.map((look, i) => {
      const fig = figure({ ...look, seed: 300 + i * 11 });
      fig.userData.walker = true;
      const umbrella = umbrellaProp(["#2f3b55", "#c9573f", "#e2b13a", "#3f5d4a", "#f2ead8"][i % 5]);
      umbrella.visible = false;
      fig.userData.rig.hold(umbrella, new THREE.Vector3(0, 0.5, 0));
      this.root.add(fig);
      const w = { fig, umbrella, path: [], speed: 0.8 + (i % 4) * 0.1, walking: false, state: "walk" };
      this.startWalk(w, Math.random());
      return w;
    });
    void W; void D;
  }

  // Put a walker on a random route; `along` (0–1) starts them part of the way.
  startWalk(w, along = 0) {
    const route = this.routes[Math.floor(Math.random() * this.routes.length)];
    const pts = route.map((p) => p.clone());
    // Start part-way along the first leg.
    const a = pts[0], b = pts[1];
    const start = a.clone().lerp(b, along * 0.9);
    w.fig.position.copy(start);
    w.path = pts.slice(1);
  }

  // How the street looks: night (0–1) lights the lamps, windows and signs; wet (0–1) makes the ground shine.
  setMood({ night = 0, wet = 0, rain = false }) {
    const bulb = mats.get("lampbulb");
    if (bulb) bulb.emissiveIntensity = night * 3;
    for (const { m, max } of this.lit) m.emissiveIntensity = night * max;
    const headlight = mats.get("headlight");
    if (headlight) headlight.emissiveIntensity = night * 2.5;
    for (const m of this.wetMats) { m.roughness = 0.88 - wet * 0.55; m.metalness = wet * 0.15; }
    this.raining = rain;
    for (const w of this.walkers || []) w.umbrella.visible = rain;
  }

  // Which way the lights show: the right-hand road and the front road take turns.
  signalPhase(t) {
    const cycle = 26, p = t % cycle;
    if (p < 11) return { ns: "go", ew: "stop" };
    if (p < 13) return { ns: "slow", ew: "stop" };
    if (p < 24) return { ns: "stop", ew: "go" };
    return { ns: "stop", ew: "slow" };
  }

  // Hide what stands between the camera and the shop.
  updateView(camera, target) {
    const cam = new THREE.Vector2(camera.position.x - target.x, camera.position.z - target.z).normalize();
    target = { x: this.focus?.x || 0, z: this.focus?.z || 0 };
    for (const b of this.buildings) {
      const rel = new THREE.Vector2(b.userData.centre.x - target.x, b.userData.centre.y - target.z);
      b.visible = rel.dot(cam) < 4 + b.userData.size * 0.2;
    }
  }

  // Which way to walk: toward the next point, bending round furniture, the busker and other people just ahead.
  // Everyone keeps to their own right of what's in front of them, so two people never mirror each other.
  steer(w, pos, ux, uz, movers) {
    let ax = ux, az = uz;
    const look = 1.5, gap = 0.28;
    const consider = (ox, oz, r) => {
      const rx = ox - pos.x, rz = oz - pos.z;
      const ahead = rx * ux + rz * uz;
      if (ahead < -0.05 || ahead > look + r) return;
      const side = rx * uz - rz * ux; // > 0: the thing is on our left
      const clear = r + gap;
      if (Math.abs(side) >= clear) return;
      const away = side > 0.02 ? -1 : 1; // pass it on our right unless it's already on our right
      const k = (1 - Math.abs(side) / clear) * (1 - Math.max(0, ahead - r) / look) * 2.4;
      ax += uz * away * k; az -= ux * away * k;
    };
    for (const o of this.obstacles) if (!o.when || o.when()) consider(o.x, o.z, o.r);
    for (const other of this.walkers) if (other !== w) consider(other.fig.position.x, other.fig.position.z, 0.2);
    for (const m of movers) if (m.fig.visible && m.fig.parent) consider(m.fig.position.x, m.fig.position.z, 0.2);
    const len = Math.hypot(ax, az) || 1;
    return [ax / len, az / len];
  }

  // True where a person can't stand: inside furniture or off the pavement onto the road.
  blocked(x, z) {
    for (const o of this.obstacles) {
      if (o.when && !o.when()) continue;
      if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + 0.15) ** 2) return true;
    }
    return false;
  }

  // Never stand inside a piece of furniture.
  pushOut(pos) {
    for (const o of this.obstacles) {
      if (o.when && !o.when()) continue;
      const dx = pos.x - o.x, dz = pos.z - o.z, d = Math.hypot(dx, dz), min = o.r + 0.18;
      if (d < min && d > 1e-4) { pos.x = o.x + dx / d * min; pos.z = o.z + dz / d * min; }
    }
  }

  // Move `pos` out of a circle of `min` round `other` (`share` of the overlap: half when both will move apart).
  apart(pos, other, min, share) {
    const dx = pos.x - other.x, dz = pos.z - other.z, d = Math.hypot(dx, dz);
    if (d >= min) return;
    if (d < 1e-4) { pos.x += min * share; return; }
    const k = (min - d) * share / d;
    pos.x += dx * k; pos.z += dz * k;
  }

  update(t, dt, movers = []) {
    this.updateWeather(dt, t);
    // Lights.
    const phase = this.signalPhase(t);
    for (const s of this.signals) {
      const state = phase[s.userData.axis];
      const [red, amber, green] = s.userData.lamps;
      red.emissiveIntensity = state === "stop" ? 2.2 : 0.05;
      amber.emissiveIntensity = state === "slow" ? 2.2 : 0.05;
      green.emissiveIntensity = state === "go" ? 2.2 : 0.05;
    }
    // Cars: keep a gap to the car ahead, stop at the line when it isn't green.
    for (const lane of this.lanes) {
      const list = this.cars.filter((c) => c.lane === lane).sort((a, b) => b.s - a.s);
      list.forEach((c, i) => {
        const ahead = list[i - 1] || null;
        const stopAt = lane.dir > 0 ? lane.stop : -lane.stop; // in the lane's own direction
        let limit = Infinity;
        if (ahead) limit = ahead.s - ahead.len / 2 - c.len / 2 - 1.2;
        else if (list.length > 1) limit = list[list.length - 1].s + FAR * 2 - list[list.length - 1].len / 2 - c.len / 2 - 1.2;
        const front = c.s + c.len / 2;
        if (phase[lane.axis] !== "go" && front < stopAt + 0.1 && stopAt - front < (phase[lane.axis] === "slow" ? 6 : 14)) {
          if (!(phase[lane.axis] === "slow" && stopAt - front < 1.2)) limit = Math.min(limit, stopAt - c.len / 2);
        }
        const room = limit - c.s;
        const want = Math.min(c.max, Math.sqrt(Math.max(0, room - 0.05) * 2 * 2.6));
        c.v += Math.max(-6 * dt, Math.min(2.2 * dt, want - c.v));
        c.v = Math.max(0, c.v);
        c.s += c.v * dt;
        if (c.s > FAR + 4) c.s -= FAR * 2 + 8;
        const pos = lane.dir * c.s;
        if (lane.axis === "ns") { c.body.position.set(lane.fixed, -0.1, pos); c.body.rotation.y = lane.dir > 0 ? 0 : Math.PI; }
        else { c.body.position.set(pos, -0.1, lane.fixed); c.body.rotation.y = lane.dir > 0 ? Math.PI / 2 : -Math.PI / 2; }
      });
    }
    // Walkers.
    for (const w of this.walkers) {
      w.walking = false;
      const target = w.path[0];
      if (!target) { this.startWalk(w, 0); continue; }
      const pos = w.fig.position;
      const dx = target.x - pos.x, dz = target.z - pos.z, d = Math.hypot(dx, dz);
      if (d < 0.1) { w.path.shift(); continue; }
      const step = Math.min(d, w.speed * dt);
      const [mx, mz] = this.steer(w, pos, dx / d, dz / d, movers);
      pos.x += mx * step; pos.z += mz * step;
      // Never through another person: if someone is closer than a body's width, step back out of them.
      for (const other of this.walkers) if (other !== w) this.apart(pos, other.fig.position, 0.36, 0.5);
      for (const m of movers) if (m.fig.visible && m.fig.parent && Math.abs(m.fig.position.y - pos.y) < 0.4) this.apart(pos, m.fig.position, 0.36, 1);
      this.pushOut(pos);
      let diff = Math.atan2(mx, mz) - w.fig.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      w.fig.rotation.y += diff * Math.min(1, dt * 8);
      w.walking = true;
    }
    // The door swings open while someone is passing through it, and the bell rings once.
    const d = this.door;
    const near = movers.some((m) => m.fig.visible && Math.abs(m.fig.position.x - d.x) < 0.95 && Math.abs(m.fig.position.z - d.z) < 0.7);
    const goal = near ? 1 : 0;
    d.open += (goal - d.open) * Math.min(1, dt * (near ? 7 : 3));
    d.hinge.rotation.y = -d.open * 1.35;
    if (near && !d.rang) { d.rang = true; d.ringAt = t; this.onBell?.(); }
    if (!near && d.open < 0.05) d.rang = false;
    if (d.ringAt !== undefined) this.bell.rotation.z = Math.sin((t - d.ringAt) * 22) * Math.max(0, 1 - (t - d.ringAt) * 1.5) * 0.35;
  }
}

function aBoard() {
  const wood = mat("aboardwood", () => std("#7a4d32", 0.6));
  const [el, c] = canvas(128, 192);
  c.fillStyle = "#2b2f2c"; c.fillRect(0, 0, 128, 192);
  c.fillStyle = "#efe9dc"; c.font = "bold 22px Georgia, serif"; c.textAlign = "center";
  c.fillText("TODAY", 64, 34);
  c.font = "16px sans-serif";
  ["라떼", "아메리카노", "케이크", "OPEN"].forEach((line, i) => c.fillText(line, 64, 70 + i * 28));
  const board = std("#ffffff", 0.9, 0, { map: texture(el) });
  const g = new THREE.Group();
  for (const s of [-1, 1]) {
    const side = group(at(box(0.5, 0.75, 0.03, wood), 0, 0, 0), at(new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.62), board), 0, 0, s * 0.017));
    side.children[1].rotation.y = s > 0 ? 0 : Math.PI;
    side.position.set(0, 0.37, s * 0.08);
    side.rotation.x = -s * 0.2;
    g.add(side);
  }
  return g;
}

function umbrellaProp(color) {
  const cloth = mat(`umbrella-${color}`, () => std(color, 0.6, 0, { side: THREE.DoubleSide }));
  const stick = mat("umbrellastick", () => std("#2b2b2d", 0.5, 0.4));
  const g = new THREE.Group();
  g.add(at(cyl(0.012, 0.012, 0.7, stick, 6), 0, 0.0, 0));
  const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.22, 10, 1, true), cloth);
  canopy.position.y = 0.38; canopy.castShadow = true;
  g.add(canopy);
  return g;
}
