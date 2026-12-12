import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { SMAAPass } from "three/examples/jsm/postprocessing/SMAAPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { DECOR } from "./data.js";
import { LINES, say, speciesLines } from "./lines.js";
import { chalkboard, floorPattern, marble, plaster, seeded, slats, softDot, subwayTiles, wallpaper, windowView, woodPlanks } from "./textures.js";
import { figure, loadFigures } from "./figures.js";
import { City } from "./city.js";

export { loadFigures };

// A realistic miniature (tilt-shift diorama) of the cafe: a cut-away room on a wooden plinth, seen from a fixed
// isometric angle. Everything is built from code (no downloads); `setLevel` shows the pieces the player has bought.

const W = 11; // room width (x)
const D = 8.8; // room depth (z)
// The bar runs along the back, a step in from the left wall; staff work behind it on a raised wooden floor
// that is deep enough for two of them to pass: a working line at the bar, one at the back counter, a lane between.
const BAR_LEN = 5.4;
const BAR_Z = -D / 2 + 2.4;
const BAR_X = -W / 2 + 0.35 + BAR_LEN / 2; // centre of the bar
const BAR_R = BAR_X + BAR_LEN / 2; // its right end
const STAFF_Z = BAR_Z - 0.55; // standing at the bar
const BACKWORK_Z = -D / 2 + 0.87; // standing at the back counter
const LANE_Z = (STAFF_Z + BACKWORK_Z) / 2; // walking between them
const STEP_H = 0.2;
const PLATFORM = { x0: -W / 2, x1: BAR_R + 0.08, z0: -D / 2 + 0.6, z1: BAR_Z - 0.3 };
const floorY = (x, z) => (x <= PLATFORM.x1 && z <= PLATFORM.z1 + 0.05 && z >= PLATFORM.z0 - 0.3 ? STEP_H : 0);
const WALL_H = 3.1;
const T = 0.16; // wall thickness
const BAR_H = 0.8; // bar top (kept low so the staff behind it stay in view)
const BACK_H = 0.76; // back counter top
const WIN_Z = 1.5; // centre of the window in the left wall

// Upstairs: a whole second floor on top of the shop, reached by a straight stair along the right wall.
// The view shows one floor at a time (setFloor): on the ground floor the upper floor is lifted off like a dollhouse lid.
const F2 = WALL_H + 0.14; // second floor level (the slab sits on the ground-floor walls)
const WALL2_H = 2.7; // second-floor walls
const STAIR = { x0: 4.05, x1: 4.75, top: -3.7, bottom: -0.4, steps: 14 };
const STAIR_X = (STAIR.x0 + STAIR.x1) / 2;
const HOLE = { x0: STAIR.x0 - 0.05, x1: STAIR.x1 + 0.05, z0: STAIR.top, z1: STAIR.bottom }; // stairwell in the upper floor
const TREAD = (STAIR.bottom - STAIR.top) / STAIR.steps, RISE = F2 / STAIR.steps;
const stairY = (z) => Math.max(0, Math.min(STAIR.steps, Math.ceil((STAIR.bottom - z) / TREAD - 1e-6))) * RISE;
const onStair = (p) => p.x > STAIR.x0 - 0.1 && p.x < STAIR.x1 + 0.1 && p.z < STAIR.bottom + 0.02 && p.z > STAIR.top - 0.05;
// What a guest stands on: a tread of the stair, the upper floor once they have climbed up, or the ground floor.
const groundAt = (p, y) => (onStair(p) ? stairY(p.z) : y > F2 * 0.5 ? F2 : 0);
const upstairs = (fig) => fig.position.y > F2 - 0.5;
// Foot of the stair → first tread → top → landing upstairs (round the end of the stairwell railing).
const UP_PATH = [[STAIR_X, STAIR.bottom + 0.4], [STAIR_X, STAIR.bottom - 0.05], [STAIR_X, STAIR.top - 0.08], [HOLE.x0 - 0.45, STAIR.top - 0.38]]
  .map(([x, z]) => new THREE.Vector3(x, 0, z));

const mats = new Map();
function mat(key, make) {
  if (!mats.has(key)) mats.set(key, make());
  return mats.get(key);
}
const std = (color, roughness = 0.7, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function shadowed(mesh, cast = true, receive = true) {
  mesh.castShadow = cast; mesh.receiveShadow = receive;
  return mesh;
}
function rbox(w, h, d, r, material, segments = 3) {
  return shadowed(new THREE.Mesh(new RoundedBoxGeometry(w, h, d, segments, Math.min(r, w / 2, h / 2, d / 2)), material));
}
function cyl(rt, rb, h, material, seg = 32) {
  return shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), material));
}
function at(object, x, y, z, ry = 0) {
  object.position.set(x, y, z);
  object.rotation.y = ry;
  return object;
}
function group(...children) {
  const g = new THREE.Group();
  children.forEach((child) => child && g.add(child));
  return g;
}
function lathe(points, material, seg = 40, phiStart = 0, phiLength = Math.PI * 2) {
  return shadowed(new THREE.Mesh(new THREE.LatheGeometry(points.map(([x, y]) => new THREE.Vector2(x, y)), seg, phiStart, phiLength), material));
}

// ---------- props ----------

function cup(color = "#f4f1ea", scale = 1) {
  const ceramic = mat(`ceramic-${color}`, () => std(color, 0.25, 0, { envMapIntensity: 0.8 }));
  const body = lathe([[0, 0], [0.028, 0], [0.032, 0.004], [0.036, 0.05], [0.04, 0.075], [0.037, 0.075], [0.033, 0.05], [0, 0.05]], ceramic);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(0.035, 24), mat("crema", () => std("#8a5a34", 0.35)));
  coffee.rotation.x = -Math.PI / 2; coffee.position.y = 0.066;
  const handle = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.005, 8, 16, Math.PI), ceramic));
  handle.position.set(0.04, 0.04, 0); handle.rotation.z = -Math.PI / 2;
  const saucer = lathe([[0, 0], [0.06, 0], [0.065, 0.008], [0.055, 0.01], [0, 0.006]], ceramic);
  const g = group(saucer, at(group(body, coffee, handle), 0, 0.006, 0));
  g.scale.setScalar(scale);
  return g;
}

// A soft dark patch on the floor under things that stand on it, so they sit on the board instead of floating.
let contactTex = null;
function contact(rx, rz = rx, opacity = 0.32) {
  contactTex ||= softDot();
  const m = new THREE.Mesh(new THREE.PlaneGeometry(rx * 2, rz * 2),
    new THREE.MeshBasicMaterial({ color: "#2a1d14", map: contactTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.024;
  m.renderOrder = 1;
  return m;
}

function plant(seed = 1, height = 1, potColor = "#d9d3c7") {
  const rand = seeded(seed * 97 + 3);
  const pot = lathe([[0, 0], [0.16, 0], [0.2, 0.32], [0.21, 0.34], [0.19, 0.34], [0, 0.3]], mat(`pot-${potColor}`, () => std(potColor, 0.85)));
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.19, 20), mat("soil", () => std("#3b2b20", 1)));
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0.31;
  const leafMat = mat("leaf", () => std("#4f7a45", 0.55, 0, { side: THREE.DoubleSide }));
  const leafMat2 = mat("leaf2", () => std("#3d6638", 0.6, 0, { side: THREE.DoubleSide }));
  const leafGeo = new THREE.SphereGeometry(1, 10, 6);
  const leaves = new THREE.Group();
  const count = Math.round(22 * height);
  for (let i = 0; i < count; i++) {
    const leaf = shadowed(new THREE.Mesh(leafGeo, rand() < 0.5 ? leafMat : leafMat2));
    const a = rand() * Math.PI * 2, r = 0.05 + rand() * 0.22, y = 0.4 + rand() * 0.75 * height;
    leaf.scale.set(0.09 + rand() * 0.05, 0.012, 0.045);
    leaf.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    leaf.rotation.set((rand() - 0.5) * 0.9, -a, -0.5 - rand() * 0.6);
    leaves.add(leaf);
  }
  const stemMat = mat("stem", () => std("#5b4a2c", 0.9));
  for (let i = 0; i < 4; i++) {
    const s = cyl(0.008, 0.012, 0.7 * height, stemMat, 6);
    s.position.set((rand() - 0.5) * 0.12, 0.3 + 0.35 * height, (rand() - 0.5) * 0.12);
    s.rotation.set((rand() - 0.5) * 0.4, 0, (rand() - 0.5) * 0.4);
    leaves.add(s);
  }
  return group(contact(0.3), pot, soil, leaves);
}

function chair(color = "#6b4a33") {
  const wood = mat(`chairwood-${color}`, () => std(color, 0.55));
  const seat = rbox(0.42, 0.04, 0.42, 0.015, wood);
  seat.position.y = 0.45;
  const legs = [[-0.18, -0.18], [0.18, -0.18], [-0.18, 0.18], [0.18, 0.18]].map(([x, z]) => at(cyl(0.017, 0.014, 0.45, wood, 10), x, 0.225, z));
  const back = rbox(0.4, 0.22, 0.03, 0.012, wood); back.position.set(0, 0.78, -0.19);
  const posts = [-0.18, 0.18].map((x) => at(cyl(0.015, 0.015, 0.36, wood, 8), x, 0.63, -0.19));
  return group(seat, back, ...legs, ...posts);
}

function roundTable(top = "marble") {
  const topMat = top === "marble" ? mat("marbletop", () => std("#ffffff", 0.18, 0, { map: marble().map })) : mat("tablewood", () => std("#8b6242", 0.45));
  const metal = mat("blackmetal", () => std("#26262a", 0.35, 0.8));
  const t = lathe([[0, 0], [0.36, 0], [0.37, 0.01], [0.37, 0.03], [0.36, 0.04], [0, 0.04]], topMat, 48);
  t.position.y = 0.72;
  const stem = cyl(0.025, 0.025, 0.7, metal, 12); stem.position.y = 0.36;
  const foot = lathe([[0, 0], [0.22, 0], [0.22, 0.015], [0.05, 0.04], [0, 0.04]], metal, 32);
  return group(t, stem, foot);
}

function tableSet(seed, withCups = 2) {
  const rand = seeded(seed);
  const g = group(contact(0.62, 0.62, 0.26), roundTable());
  const seats = [];
  for (let i = 0; i < 2; i++) {
    // One chair on the far side so its guest faces the viewer, one on the near side.
    const a = -Math.PI * 0.75 + i * Math.PI + (rand() - 0.5) * 0.5;
    const c = chair();
    c.position.set(Math.sin(a) * 0.55, 0, Math.cos(a) * 0.55);
    c.rotation.y = a + Math.PI;
    g.add(c);
    seats.push({ x: Math.sin(a) * 0.53, z: Math.cos(a) * 0.53, ry: a + Math.PI });
  }
  for (let i = 0; i < withCups; i++) g.add(at(cup(i ? "#e9e2d6" : "#f6f3ee"), (rand() - 0.5) * 0.3, 0.76, (rand() - 0.5) * 0.3, rand() * 6));
  g.userData.seats = seats;
  return g;
}

// Drum roaster: black body, steel drum, copper hopper and a round cooling tray.
function roaster() {
  const black = mat("roasterbody", () => std("#1f2023", 0.35, 0.5));
  const steel = mat("steel", () => std("#d8d8dc", 0.22, 1));
  const copper = mat("copper", () => std("#b87545", 0.28, 1));
  const g = new THREE.Group();
  g.add(at(rbox(0.7, 0.75, 0.6, 0.04, black), 0, 0.375, 0));
  const drum = cyl(0.27, 0.27, 0.5, steel, 32);
  drum.rotation.z = Math.PI / 2; drum.position.set(0, 0.95, 0);
  g.add(drum);
  g.add(at(cyl(0.29, 0.29, 0.04, black, 32), 0.27, 0.95, 0)).children.at(-1).rotation.z = Math.PI / 2;
  g.add(at(cyl(0.14, 0.05, 0.26, copper, 24), 0, 1.33, 0));
  // Flue: up, then back into the wall (it stays under the gallery floor).
  g.add(at(cyl(0.05, 0.05, 0.36, steel, 16), -0.22, 1.45, -0.2));
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.05, 12, 8), steel), -0.22, 1.63, -0.2));
  const flue = at(cyl(0.05, 0.05, 0.45, steel, 16), -0.22, 1.63, -0.42);
  flue.rotation.x = Math.PI / 2;
  g.add(flue);
  const tray = lathe([[0, 0], [0.36, 0], [0.38, 0.1], [0.36, 0.1], [0, 0.03]], steel, 40);
  tray.position.set(0.15, 0.62, 0.55);
  g.add(tray);
  g.add(at(cyl(0.34, 0.34, 0.03, mat("beans", () => std("#3b2314", 0.6)), 32), 0.15, 0.66, 0.55));
  g.add(at(cyl(0.035, 0.035, 0.62, black, 10), 0.15, 0.31, 0.55));
  return g;
}

// Bakery rack: wooden shelves of loaves and croissants.
function breadRack() {
  const wood = mat("rackwood", () => std("#9c6c46", 0.55));
  const crust = mat("crust", () => std("#c4874a", 0.6));
  const dark = mat("crustdark", () => std("#8f5a2c", 0.6));
  const g = new THREE.Group();
  for (const x of [-0.55, 0.55]) g.add(at(rbox(0.05, 1.6, 0.4, 0.01, wood), x, 0.8, 0));
  for (let i = 0; i < 4; i++) {
    const y = 0.25 + i * 0.42;
    g.add(at(rbox(1.15, 0.03, 0.4, 0.008, wood), 0, y, 0));
    for (let k = 0; k < 4; k++) {
      const loaf = shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.14, 6, 12), (i + k) % 3 ? crust : dark));
      loaf.rotation.z = Math.PI / 2; loaf.scale.set(1, 1, 0.8);
      loaf.position.set(-0.38 + k * 0.25, y + 0.08, 0.02);
      g.add(loaf);
    }
  }
  return g;
}

// Goods island: a low table of mugs, bags and tumblers.
function goodsIsland() {
  const wood = mat("tablewood", () => std("#8b6242", 0.45));
  const g = group(at(rbox(1.0, 0.7, 0.62, 0.03, wood), 0, 0.35, 0));
  const colors = ["#2f4a3f", "#f2ede4", "#a8452f", "#2f3b55"];
  for (let i = 0; i < 4; i++) g.add(at(cup(colors[i], 1.6), -0.36 + i * 0.24, 0.7, -0.14));
  for (let i = 0; i < 3; i++) g.add(at(coffeeBag(["#c9b08a", "#3f5d4a", "#d8c7a6"][i], i + 5), -0.28 + i * 0.28, 0.7, 0.14));
  for (let i = 0; i < 2; i++) g.add(at(cyl(0.04, 0.035, 0.22, mat(`tumbler-${i}`, () => std(i ? "#d9cfc0" : "#4d6b5a", 0.3, 0.6)), 20), 0.42, 0.81, -0.12 + i * 0.22));
  return g;
}

// Burlap sacks of green beans from the farm.
function sacks() {
  const burlap = mat("burlap", () => std("#b59a6e", 0.95));
  const g = new THREE.Group();
  const spots = [[0, 0, 0], [0.5, 0, 0.1], [0.25, 0.45, 0.05]];
  for (const [x, y, z] of spots) {
    const sack = shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.25, 8, 16), burlap));
    sack.rotation.z = Math.PI / 2; sack.scale.set(1, 1.05, 0.75);
    sack.position.set(x, y + 0.2, z);
    g.add(sack);
  }
  return g;
}

// Framed photos of the other branches on the wall.
function frames(count = 3) {
  const frameM = mat("frame", () => std("#2d2b28", 0.4));
  const tones = ["#c9b79c", "#9fb3a3", "#d5b8a0", "#a9b4c6"];
  const g = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const w = 0.42, h = 0.52;
    g.add(at(rbox(0.03, h, w, 0.005, frameM), 0, (i % 2) * 0.18, i * 0.6));
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.08), mat(`photo-${i}`, () => std(tones[i % 4], 0.8)));
    photo.rotation.y = Math.PI / 2;
    photo.position.set(0.017, (i % 2) * 0.18, i * 0.6);
    g.add(photo);
  }
  return g;
}

// A world map with pins, for the overseas shops.
function worldMap() {
  const board = rbox(1.3, 0.8, 0.03, 0.01, mat("mapframe", () => std("#5a3a28", 0.5)));
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.7), mat("sea", () => std("#c9d4d2", 0.9)));
  sea.position.z = 0.017;
  const land = mat("mapland", () => std("#e4d8c2", 0.9));
  const pin = mat("pin", () => std("#b3262f", 0.4));
  const g = group(board, sea);
  const blobs = [[-0.32, 0.12, 0.2, 0.14], [-0.22, -0.15, 0.09, 0.14], [0.05, 0.1, 0.12, 0.12], [0.1, -0.1, 0.1, 0.13], [0.32, 0.1, 0.2, 0.13], [0.4, -0.2, 0.08, 0.06]];
  for (const [x, y, w, h] of blobs) {
    const m = new THREE.Mesh(new THREE.CircleGeometry(1, 24), land);
    m.scale.set(w, h, 1); m.position.set(x, y, 0.019);
    g.add(m);
  }
  for (const [x, y] of [[-0.3, 0.12], [0.08, 0.13], [0.36, 0.08], [0.32, 0.12], [-0.2, -0.12]]) g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.016, 8, 6), pin), x, y, 0.03));
  return g;
}

function pendant(drop = 1.1, lit = true) {
  const cord = cyl(0.004, 0.004, drop, mat("cord", () => std("#1d1d1f", 0.6)), 6);
  cord.position.y = -drop / 2;
  cord.castShadow = false;
  const shade = lathe([[0.02, 0], [0.03, -0.02], [0.13, -0.16], [0.135, -0.17], [0.125, -0.17], [0.02, -0.03]],
    mat("shade", () => std("#2f4a3f", 0.4, 0.3, { side: THREE.DoubleSide })), 32);
  shade.position.y = -drop;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 10), mat("bulb", () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd79a", emissiveIntensity: 6 })));
  bulb.position.y = -drop - 0.13;
  if (!lit) return group(cord, shade, bulb);
  const light = new THREE.PointLight("#ffcf8a", 1.4, 3.2, 1.6);
  light.position.y = -drop - 0.22;
  return group(cord, shade, bulb, light);
}

function espressoMachine() {
  const steel = mat("steel", () => std("#d8d8dc", 0.22, 1));
  const body = mat("machinebody", () => std("#b84a32", 0.32, 0.2));
  const black = mat("blackplastic", () => std("#1b1b1d", 0.4));
  const g = new THREE.Group();
  g.add(at(rbox(0.72, 0.36, 0.46, 0.04, body), 0, 0.2, 0));
  g.add(at(rbox(0.74, 0.04, 0.48, 0.015, steel), 0, 0.4, 0)); // cup warmer tray
  g.add(at(rbox(0.7, 0.04, 0.2, 0.01, steel), 0, 0.03, 0.27)); // drip tray
  for (const x of [-0.18, 0.18]) {
    g.add(at(cyl(0.045, 0.05, 0.08, steel, 24), x, 0.17, 0.25));
    const handle = at(cyl(0.012, 0.012, 0.18, black, 8), x, 0.12, 0.36);
    handle.rotation.x = Math.PI / 2;
    g.add(handle);
    g.add(at(cup("#f4f1ea", 0.8), x, 0.05, 0.27));
  }
  for (const x of [-0.33, 0.33]) {
    const wand = at(cyl(0.008, 0.008, 0.22, steel, 8), x, 0.24, 0.25);
    wand.rotation.x = 0.3;
    g.add(wand);
  }
  const gauge = at(cyl(0.035, 0.035, 0.02, mat("gauge", () => std("#f3efe6", 0.3))), 0, 0.3, 0.235);
  gauge.rotation.x = Math.PI / 2;
  g.add(gauge);
  for (let i = 0; i < 5; i++) g.add(at(cup("#f4f1ea", 0.75), -0.24 + i * 0.12, 0.42, -0.05));
  return g;
}

// Hand-drip corner: a wooden stand with two pour-over cones over glass servers, and a gooseneck kettle.
function dripStand() {
  const wood = mat("dripwood", () => std("#8a5a3a", 0.5));
  const steel = mat("steel", () => std("#d8d8dc", 0.22, 1));
  const ceramic = mat("ceramic", () => std("#f3efe6", 0.35));
  const glass = mat("servglass", () => new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.04, transparent: true, opacity: 0.3, envMapIntensity: 1.4 }));
  const coffee = mat("coffee", () => std("#3a2012", 0.25));
  const g = new THREE.Group();
  g.add(at(rbox(0.62, 0.03, 0.26, 0.01, wood), 0, 0.015, 0));
  for (const x of [-0.29, 0.29]) g.add(at(rbox(0.03, 0.26, 0.24, 0.008, wood), x, 0.14, 0));
  g.add(at(rbox(0.62, 0.025, 0.24, 0.008, wood), 0, 0.27, 0));
  for (const x of [-0.14, 0.14]) {
    g.add(at(cyl(0.055, 0.05, 0.12, glass, 20), x, 0.09, 0));
    g.add(at(cyl(0.045, 0.045, 0.04, coffee, 20), x, 0.05, 0));
    g.add(at(lathe([[0.012, 0], [0.03, 0], [0.075, 0.09], [0.08, 0.095], [0.072, 0.09], [0.025, 0.006]], ceramic, 24), x, 0.28, 0));
  }
  const kettle = group(
    at(cyl(0.06, 0.07, 0.12, steel, 24), 0, 0.06, 0),
    at(cyl(0.025, 0.06, 0.03, steel, 24), 0, 0.135, 0),
  );
  const spout = at(cyl(0.007, 0.01, 0.2, steel, 8), 0.1, 0.12, 0);
  spout.rotation.z = -1.0;
  kettle.add(spout);
  g.add(at(kettle, 0.44, 0, 0.02));
  return g;
}
// Paper cups and lids waiting at the hand-off end of the bar.
function cupStack() {
  const paper = mat("paper", () => std("#f2ede4", 0.6));
  const sleeve = mat("sleeve", () => std("#b98a5a", 0.7));
  const g = new THREE.Group();
  for (let i = 0; i < 2; i++) {
    const stack = group(at(cyl(0.05, 0.038, 0.26, paper, 20), 0, 0.13, 0), at(cyl(0.052, 0.048, 0.06, sleeve, 20), 0, 0.16, 0));
    g.add(at(stack, i * 0.13, 0, 0));
  }
  return g;
}
function grinder() {
  const steel = mat("steel", () => std("#d8d8dc", 0.22, 1));
  const black = mat("grinderbody", () => std("#202022", 0.35, 0.3));
  const hopper = new THREE.MeshPhysicalMaterial({ color: "#3a2416", roughness: 0.05, transmission: 0, transparent: true, opacity: 0.55 });
  const beans = mat("beans", () => std("#3b2314", 0.6));
  return group(
    at(rbox(0.18, 0.34, 0.24, 0.03, black), 0, 0.17, 0),
    at(cyl(0.08, 0.05, 0.18, hopper, 24), 0, 0.43, 0),
    at(cyl(0.07, 0.05, 0.1, beans, 24), 0, 0.39, 0),
    at(cyl(0.03, 0.03, 0.03, steel, 16), 0, 0.12, 0.13),
  );
}

function register() {
  const white = mat("regwhite", () => std("#f1efea", 0.35));
  const screen = mat("screen", () => new THREE.MeshStandardMaterial({ color: "#20262c", roughness: 0.15, emissive: "#3c5566", emissiveIntensity: 0.5 }));
  const stand = at(rbox(0.06, 0.18, 0.06, 0.02, white), 0, 0.09, 0);
  const tablet = at(rbox(0.3, 0.2, 0.02, 0.01, white), 0, 0.24, 0.02);
  tablet.rotation.x = -0.35;
  const face = at(new THREE.Mesh(new THREE.PlaneGeometry(0.27, 0.17), screen), 0, 0.245, 0.033);
  face.rotation.x = -0.35;
  return group(stand, tablet, face, at(rbox(0.2, 0.03, 0.14, 0.01, white), 0, 0.015, 0));
}

function cake(color = "#f2d7c7", seed = 1) {
  const rand = seeded(seed);
  const sponge = mat("sponge", () => std("#e6c38f", 0.8));
  const cream = mat(`cream-${color}`, () => std(color, 0.55));
  const g = group(at(cyl(0.11, 0.11, 0.05, sponge), 0, 0.025, 0), at(cyl(0.112, 0.112, 0.02, cream), 0, 0.06, 0), at(cyl(0.11, 0.11, 0.04, sponge), 0, 0.09, 0), at(cyl(0.114, 0.114, 0.025, cream), 0, 0.122, 0));
  const berry = mat("berry", () => std("#b3262f", 0.35));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rand();
    g.add(at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.016, 10, 8), berry)), Math.cos(a) * 0.08, 0.145, Math.sin(a) * 0.08));
  }
  const plate = lathe([[0, 0], [0.14, 0], [0.15, 0.008], [0, 0.006]], mat("ceramic-#f4f1ea", () => std("#f4f1ea", 0.25)));
  return group(plate, at(g, 0, 0.008, 0));
}

function showcase() {
  const wood = mat("slatwood", () => std("#ffffff", 0.6, 0, { map: slats({ base: "#7a4d32", count: 12 }).map }));
  const steel = mat("steel", () => std("#d8d8dc", 0.22, 1));
  const glass = mat("glass", () => new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.02, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide }));
  const g = new THREE.Group();
  g.add(at(rbox(1.3, 0.85, 0.62, 0.02, wood), 0, 0.425, 0));
  g.add(at(rbox(1.3, 0.03, 0.62, 0.01, steel), 0, 0.865, 0));
  const front = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.5), glass);
  front.position.set(0, 1.12, 0.31); front.rotation.x = -0.12;
  const top = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.6), glass);
  top.rotation.x = -Math.PI / 2; top.position.set(0, 1.38, 0);
  const sides = [-0.64, 0.64].map((x) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.5), glass); s.rotation.y = Math.PI / 2; s.position.set(x, 1.13, 0); return s; });
  g.add(front, top, ...sides);
  g.add(at(rbox(1.26, 0.015, 0.55, 0.005, glass), 0, 1.13, 0));
  const colors = ["#f2d7c7", "#f7f0e2", "#6b3d2a", "#e8c9d8"];
  for (let i = 0; i < 4; i++) g.add(at(cake(colors[i], i + 2), -0.45 + i * 0.3, 0.88, 0.02));
  for (let i = 0; i < 4; i++) g.add(at(cake(colors[(i + 2) % 4], i + 9), -0.45 + i * 0.3, 1.138, -0.05));
  const glow = new THREE.PointLight("#fff0d6", 0.35, 1.2, 2);
  glow.position.set(0, 1.32, 0);
  g.add(glow);
  return g;
}

function shelf(width = 1.6) {
  const wood = mat("shelfwood", () => std("#9c6c46", 0.5));
  const metal = mat("blackmetal", () => std("#26262a", 0.35, 0.8));
  const g = new THREE.Group();
  g.add(at(rbox(width, 0.04, 0.26, 0.008, wood), 0, 0, 0));
  for (const x of [-width / 2 + 0.15, width / 2 - 0.15]) {
    g.add(at(rbox(0.02, 0.14, 0.2, 0.004, metal), x, -0.08, -0.02));
  }
  return g;
}

function jar(seed) {
  const rand = seeded(seed);
  const glass = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.05, transparent: true, opacity: 0.35, envMapIntensity: 1.4 });
  const fill = mat(`jarfill-${seed % 3}`, () => std(["#3b2314", "#5a3a22", "#7a5432"][seed % 3], 0.7));
  const h = 0.2 + rand() * 0.08;
  return group(
    at(cyl(0.065, 0.065, h, glass, 20), 0, h / 2, 0),
    at(cyl(0.058, 0.058, h * 0.7, fill, 20), 0, h * 0.35 + 0.005, 0),
    at(cyl(0.068, 0.068, 0.03, mat("lidwood", () => std("#a87b52", 0.5)), 20), 0, h + 0.015, 0),
  );
}

function coffeeBag(color, seed) {
  const rand = seeded(seed);
  const paper = mat(`bag-${color}`, () => std(color, 0.85));
  const label = mat("baglabel", () => std("#f3ede2", 0.8));
  const bag = rbox(0.16, 0.24, 0.08, 0.015, paper);
  bag.position.y = 0.12;
  const fold = at(rbox(0.16, 0.03, 0.06, 0.01, paper), 0, 0.25, 0);
  const tag = at(new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.08), label), 0, 0.12, 0.041);
  const g = group(bag, fold, tag);
  g.rotation.y = (rand() - 0.5) * 0.3;
  return g;
}

// Animal figurines: one sculpted, rigged base figure with small variations (see figures.js).
function ellipsoid(rx, ry, rz, material, seg = 24) {
  const m = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), material));
  m.scale.set(rx, ry, rz);
  return m;
}
export function animal(options = {}) {
  const fig = figure(options);
  fig.userData.species = options.kind || "cat";
  if (options.extra === "rider") {
    // The delivery box rides on the back.
    const box = rbox(0.36, 0.36, 0.26, 0.04, mat("deliverybox", () => std("#d0613f", 0.55)));
    box.position.set(0, 0.52, -0.27);
    fig.userData.rig.attach(box, "chest");
  }
  return fig;
}

// ---------- customers that come and go ----------

const pick = (list) => list[Math.floor(Math.random() * list.length)];

// Little icons (from the Lucide set) shown at the start of some bubbles.
const BUBBLE_ICONS = {
  order: '<path d="M10 2v2"/><path d="M14 2v2"/><path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1"/><path d="M6 2v2"/>',
  love: '<path d="M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5"/>',
  treat: '<path d="M16 13H3"/><path d="M16 17H3"/><path d="m7.2 7.9-3.388 2.5A2 2 0 0 0 3 12.01V20a1 1 0 0 0 1 1h16a1 1 0 0 0 1-1v-8.654c0-2-2.44-6.026-6.44-8.026a1 1 0 0 0-1.082.057L10.4 5.6"/><circle cx="9" cy="7" r="2"/>',
  work: '<path d="M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z"/>',
};

// Speech bubbles drawn as HTML over the canvas, pinned above a figure's head (whole pixels, so text stays crisp).
class Bubbles {
  constructor(host) {
    this.layer = document.createElement("div");
    this.layer.className = "cf-bubbles";
    host.appendChild(this.layer);
    this.list = [];
    this.lastAt = -10;
    this.point = new THREE.Vector3();
    this.hidden = () => false; // set by the scene: figures on the floor you are not looking at
  }

  // Returns false when the room is already chatty; `force` is for replies that complete a conversation.
  // `kind`: order, staff, love, treat, work or chat; staff kinds get the apron-green style.
  say(fig, text, t, { delay = 0, force = false, kind = "chat" } = {}) {
    if (this.off || !fig?.visible || this.hidden(fig)) return false;
    if (!force && (this.list.length >= 3 || t - this.lastAt < 1.6 || this.list.some((b) => b.fig === fig))) return false;
    const el = document.createElement("div");
    const staff = kind === "staff" || kind === "treat" || kind === "work" || fig.userData.role;
    el.className = `cf-bubble is-${kind}${staff ? " is-staff" : ""}`;
    const inner = document.createElement("div");
    inner.className = "cf-bubble-in";
    if (BUBBLE_ICONS[kind]) {
      inner.insertAdjacentHTML("beforeend", `<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${BUBBLE_ICONS[kind]}</svg>`);
    }
    const label = document.createElement("span");
    label.textContent = text;
    inner.appendChild(label);
    el.appendChild(inner);
    this.layer.appendChild(el);
    this.list.push({ fig, el, start: t + delay, end: t + delay + 2.8, width: 0 });
    fig.userData.rig?.say(t + delay, 2.6);
    this.lastAt = t + delay;
    return true;
  }

  update(t, camera, w, h) {
    this.list = this.list.filter((b) => {
      const gone = t > b.end + 0.3 || !b.fig.visible || this.hidden(b.fig);
      if (gone) b.el.remove();
      return !gone;
    });
    // Place each bubble over its speaker; a later bubble that would cover an earlier one moves up above it.
    const placed = [];
    for (const b of this.list) {
      const on = t >= b.start && t <= b.end;
      b.el.classList.toggle("is-on", on);
      if (t < b.start) continue;
      b.fig.userData.head.getWorldPosition(this.point);
      this.point.y += 0.42;
      this.point.project(camera);
      if (this.point.z > 1) { b.el.classList.remove("is-on"); continue; }
      if (!b.width) { b.width = b.el.offsetWidth; b.height = b.el.offsetHeight; }
      const x = Math.round(((this.point.x + 1) / 2) * w - b.width / 2);
      let y = Math.round(((1 - this.point.y) / 2) * h - b.height);
      for (let pass = 0; pass < 3; pass++) {
        const hit = placed.find((o) => x < o.x + o.w + 4 && x + b.width + 4 > o.x && y < o.y + o.h + 6 && y + b.height + 6 > o.y);
        if (!hit) break;
        y = hit.y - b.height - 8;
      }
      placed.push({ x, y, w: b.width, h: b.height });
      b.el.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  dispose() { this.layer.remove(); }
}

const GUEST_LOOKS = [
  { kind: "panda", outfit: "scarf", cloth: "#b8574a" }, { kind: "rabbit", outfit: "dress", cloth: "#8fa5b8" },
  { kind: "dog", outfit: "sweater", cloth: "#c9a86a" }, { kind: "cat", outfit: "dress", cloth: "#c98f7a" },
  { kind: "bear", outfit: "sweater", cloth: "#7e93a6" }, { kind: "rabbit", outfit: "sweater", cloth: "#d8c49a" },
  { kind: "graycat", outfit: "scarf", cloth: "#8a9a7a" }, { kind: "dog", outfit: "dress", cloth: "#b49ac2" },
  { kind: "bear", outfit: "scarf", cloth: "#c9a86a" }, { kind: "cat", outfit: "sweater", cloth: "#5f7f6f" },
];
// The entrance is a glass door in the right-hand shop front; guests come along the pavement outside.
const DOOR_Z = 0.3;
const DOOR = new THREE.Vector3(W / 2 - 0.45, 0, DOOR_Z); // just inside
const HALL = new THREE.Vector3(3.4, 0, 0.2);
const AISLE = new THREE.Vector3(-0.9, 0, -0.65);
const QUEUE = [[0.08, 0.83], [0.25, 1.5], [0.5, 2.15], [0.95, 2.75]].map(([x, z]) => new THREE.Vector3(BAR_R - 0.35 + x, 0, BAR_Z + z));
// Places behind the bar: where to stand, which way to face, and what the hands do there.
const STATION = {
  drip: { x: BAR_X - 2.0, z: STAFF_Z, face: 0, work: "brew", brew: true },
  espresso: { x: BAR_X - 0.95, z: STAFF_Z, face: 0, work: "brew", brew: true },
  grinder: { x: BAR_X + 0.05, z: STAFF_Z, face: 0, work: "brew", brew: true },
  handoff: { x: BAR_X + 1.15, z: STAFF_Z, face: 0, work: "serve", handoff: true },
  till: { x: BAR_R - 0.35, z: STAFF_Z, face: 0, work: "till", register: true },
  cups: { x: BAR_X - 2.1, z: BACKWORK_Z, face: Math.PI, work: "reach" },
  beans: { x: BAR_X - 0.9, z: BACKWORK_Z, face: Math.PI, work: "reach" },
  syrup: { x: BAR_X + 0.3, z: BACKWORK_Z, face: Math.PI, work: "brew" },
  cake: { x: BAR_X + 1.5, z: BACKWORK_Z, face: Math.PI, work: "reach" },
};
const PICKUP = new THREE.Vector3(STATION.handoff.x, 0, BAR_Z + 0.8);
// Outside: the pavement along the shop front. Guests walk in from either end, through the door.
const OUTSIDE_DOOR = new THREE.Vector3(W / 2 + 0.7, 0, DOOR_Z);
export const WALK_X = W / 2 + 1.25; // pavement along the right-hand shop front
export const WALK_Z = D / 2 + 1.0; // pavement along the front (passers-by walk further out, furniture by the kerb)
const STREET = {
  north: [new THREE.Vector3(WALK_X, 0, -D / 2 - 6), new THREE.Vector3(WALK_X, 0, DOOR_Z)],
  south: [new THREE.Vector3(-W / 2 - 6, 0, WALK_Z + 0.15), new THREE.Vector3(WALK_X - 0.2, 0, WALK_Z), new THREE.Vector3(WALK_X, 0, DOOR_Z)],
};
const WALK_SPEED = 1.05; // metres per second

function setSitting(fig, sit) { fig.userData.rig.sit = sit; }
// A slice of cake on a small plate: what the floor staff bring to a table.
function treatPlate() {
  const plate = lathe([[0, 0], [0.065, 0], [0.07, 0.007], [0, 0.005]], mat("ceramic-#f4f1ea", () => std("#f4f1ea", 0.25)));
  const sponge = mat("sponge", () => std("#e6c38f", 0.8));
  const cream = mat("cream-#f2d7c7", () => std("#f2d7c7", 0.55));
  const slice = group(at(rbox(0.05, 0.03, 0.07, 0.006, sponge), 0, 0.022, 0), at(rbox(0.052, 0.012, 0.072, 0.005, cream), 0, 0.043, 0),
    at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.011, 10, 8), mat("berry", () => std("#b3262f", 0.35)))), 0, 0.055, 0.012));
  slice.rotation.y = 0.5;
  return group(plate, slice);
}
// Where a drink waits on the bar for its guest: the front edge of the counter by the hand-off spot.
const BAR_SLOTS = [-0.1, 0.22, -0.42, 0.54].map((dx) => ({ x: STATION.handoff.x + dx, order: null, mesh: null }));
const PICK_Z = BAR_Z + 0.64; // where a guest stands to take a drink off the bar
// Things on a table for one seat: the guest's cup and maybe a treat; they stay after the guest leaves until wiped.
function seatThing(seat, key, make, k) {
  if (!seat[key]) {
    const object = make();
    object.position.set(seat.local.x * k, 0.76, seat.local.z * k);
    object.rotation.y = Math.random() * 6;
    object.visible = false;
    seat.table.add(object);
    seat[key] = object;
  }
  return seat[key];
}
function heldCup() {
  const c = cup("#f4f1ea", 1.25);
  c.position.set(0, -0.26, 0.05);
  c.visible = false;
  return c;
}

export class CustomerFlow {
  constructor(root, seats) {
    this.root = root;
    this.seats = seats; // [{ table: Object3D, pos: Vector3, approach: Vector3, ry, taken }]
    this.pool = GUEST_LOOKS.map((look, i) => {
      const fig = animal({ ...look, seed: 101 + i * 13 });
      fig.visible = false;
      fig.userData.guest = true;
      fig.userData.walker = true;
      fig.userData.cup = fig.userData.rig.hold(heldCup());
      root.add(fig);
      return { fig, state: "idle" };
    });
    MOVERS.length = 0;
    MOVERS.push(...this.pool);
    // Drinks set down on the bar by the staff, each waiting for its own guest to pick it up.
    this.slots = BAR_SLOTS.map((slot) => {
      const mesh = cup("#f4f1ea", 1.45); // a little larger than life so it reads at this zoom, like the figures
      mesh.position.set(slot.x, BAR_H, BAR_Z + 0.22);
      mesh.rotation.y = Math.random() * 6;
      mesh.visible = false;
      root.add(mesh);
      return { ...slot, mesh, order: null };
    });
    this.orders = []; // drinks asked for at the register: { guest, taken: staff member, ready }
    this.queue = [];
    this.nextSpawn = 1.5;
    this.t = 0;
    this.talk = () => false; // set by the scene: (figure, text, options) => shown
    this.staff = () => null; // set by the scene: who is at the register
    this.staffReady = () => true; // set by the scene: someone is standing at the register
    this.level = { max: 2, serve: 4.5, sitChance: 0.6, spawn: 7 };
  }

  setLevel(counts) {
    const lines = Object.values(counts).filter((n) => n > 0).length;
    const staff = (counts.parttimer || 0) + (counts.barista || 0);
    this.level = {
      max: Math.min(this.pool.length, 2 + lines),
      serve: Math.max(1.4, 4.5 / (1 + staff * 0.04 + lines * 0.12)),
      sitChance: 0.7,
      spawn: Math.max(2.2, 7 / (1 + lines * 0.35)),
    };
    this.cake = (counts.dessert || 0) > 0;
  }

  people() { return this.pool.map((c) => c.fig); }
  // Something to say alone at a table: often about the weather, the hour, the street event or a piece of the interior.
  chatter(fig) {
    const w = this.world;
    const pools = [LINES.alone, speciesLines(fig?.userData.species)];
    if (w) {
      pools.push(LINES.weather[w.weather?.id] || [], LINES.phase[w.phase?.id] || []);
      if (w.event) pools.push(LINES.event[w.event.id] || [], LINES.event[w.event.id] || []);
    }
    for (const id of this.decor || []) if (LINES.decor[id]) pools.push(LINES.decor[id]);
    const usable = pools.filter((list) => list.length);
    return say(pick(usable));
  }

  // The staff set a finished drink on the bar (the free spot nearest the hand-off). False when the bar is full.
  placeCup(order) {
    const slot = this.slots.find((sl) => !sl.order);
    if (!slot) return false;
    slot.order = order;
    slot.mesh.visible = true;
    slot.mesh.rotation.y = Math.random() * 6;
    order.slot = slot;
    order.ready = true;
    return true;
  }
  freeSlot(slot) { if (!slot) return; slot.order = null; slot.mesh.visible = false; }

  // Cups and plates left on a table go when it is wiped (or after a while if nobody wipes).
  clearTable(table) {
    for (const seat of this.seats) if (seat.table === table && seat.taken === null) { if (seat.cup) seat.cup.visible = false; if (seat.treat) seat.treat.visible = false; seat.leftAt = null; }
  }
  serveTreat(guest) {
    if (guest?.state !== "sit" || !guest.seat) return;
    seatThing(guest.seat, "treat", () => { const g = treatPlate(); g.scale.setScalar(1.35); return g; }, 0.62).visible = true;
  }

  // A click brews a cup: the first customer in line is served at once.
  rush() {
    const first = this.queue[0];
    if (first && first.state === "queue" && first.slot === 0) first.wait = 0;
  }

  spawn() {
    const free = this.pool.find((c) => c.state === "idle");
    const max = Math.min(this.pool.length, this.level.max + ((this.world?.guests || 1) > 1.3 ? 2 : 0));
    if (!free || this.pool.filter((c) => c.state !== "idle").length >= max || this.queue.length >= QUEUE.length) return;
    const c = free;
    // They come along the pavement from one end of the street or the other.
    const way = Math.random() < 0.5 ? STREET.north : STREET.south;
    c.fig.visible = true;
    c.fig.position.copy(way[0]);
    c.fig.rotation.y = Math.atan2(way[1].x - way[0].x, way[1].z - way[0].z);
    c.fig.scale.setScalar(0.001);
    c.grow = 0;
    c.order = null;
    setSitting(c.fig, false);
    c.fig.userData.cup.visible = false;
    c.state = "enter";
    c.greeted = false;
    c.ordered = false;
    c.mused = false;
    c.served = false;
    c.waited = 0;
    c.poked = false;
    this.queue.push(c);
    c.slot = this.queue.length - 1;
    c.path = [...way.slice(1).map((p) => p.clone()), OUTSIDE_DOOR.clone(), DOOR.clone(), ...route(DOOR, [HALL, QUEUE[c.slot]])];
  }

  // Out of the door and away along the pavement.
  exitPath(from) {
    const way = Math.random() < 0.5 ? STREET.north : STREET.south;
    return [...route(from, [HALL, DOOR]), OUTSIDE_DOOR.clone(), ...way.slice(1).reverse().map((p) => p.clone()), way[0].clone()];
  }

  step(c, dt) { return walkStep(c, dt); }

  update(t, dt) {
    this.t = t;
    this.nextSpawn -= dt;
    for (const slot of this.slots) if (slot.order && (slot.order.done || !["queue", "shuffle", "pickup"].includes(slot.order.guest.state))) this.freeSlot(slot);
    for (const seat of this.seats) if (seat.leftAt != null && t - seat.leftAt > 75) this.clearTable(seat.table);
    const guests = this.world?.guests || 1;
    if (this.nextSpawn <= 0) { this.spawn(); this.nextSpawn = (this.level.spawn / guests) * (0.6 + Math.random() * 0.8); }
    for (const c of this.pool) {
      if (c.state === "idle") continue;
      c.walking = false;
      const fig = c.fig;
      // Pop in and out like a figure set down on the board.
      if (c.grow < 1 && c.state !== "exit") { c.grow = Math.min(1, c.grow + dt * 3); fig.scale.setScalar(fig.userData.size * easeOut(c.grow)); }
      if (c.state === "enter" || c.state === "shuffle") {
        if (c.state === "enter" && !c.greeted && c.grow >= 1) {
          c.greeted = true;
          if (Math.random() < 0.6 && this.talk(this.staff(), say(LINES.greet), { kind: "staff" }) && Math.random() < 0.4) this.talk(fig, this.chatter(fig), { delay: 1.6, force: true });
        }
        if (this.step(c, dt)) { c.state = "queue"; c.wait = c.slot === 0 ? this.level.serve : Infinity; c.face = Math.PI; }
      } else if (c.state === "queue") {
        // Further back in line, now and then a thought about the wait.
        if (c.slot > 0 && !c.mused && Math.random() < dt * 0.08) { c.mused = true; this.talk(fig, say(LINES.queue)); }
        if (c.slot === 0) {
          if (!Number.isFinite(c.wait)) c.wait = this.level.serve;
          if (!c.ordered) {
            c.ordered = true;
            const line = this.cake && Math.random() < 0.3 ? say(LINES.orderCake) : say(LINES.order);
            if (this.talk(fig, line, { kind: "order" }) && Math.random() < 0.7) this.talk(this.staff(), say(LINES.okay), { delay: 1.4, force: true, kind: "staff" });
          }
          // Orders are taken only while someone stands at the register (or the guest has waited long enough).
          c.waited = (c.waited || 0) + dt;
          if (this.staffReady() || c.waited > 9) c.wait -= dt;
          if (c.wait <= 0) {
            c.order = { guest: c, taken: null, ready: false };
            this.orders.push(c.order);
            this.sfx?.("till");
            this.queue.shift();
            this.queue.forEach((other, i) => {
              other.slot = i;
              if (other.state === "queue") { other.state = "shuffle"; other.path = [QUEUE[i].clone()]; }
              else if (other.state === "enter") other.path = [...other.path.slice(0, -1), QUEUE[i].clone()];
            });
            c.state = "pickup";
            // Each waiting guest gets a spot of their own along the bar.
            const used = this.pool.filter((o) => o !== c && o.state === "pickup").map((o) => o.spot);
            c.spot = [0, 1, 2, 3].find((n) => !used.includes(n)) ?? 0;
            c.path = route(fig.position, [new THREE.Vector3(PICKUP.x - c.spot * 0.6, 0, BAR_Z + 1.1)]);
            c.wait = 40; // if nobody brings the drink by then, it is handed over anyway
            c.fetching = false;
          }
        }
      } else if (c.state === "pickup") {
        const arrived = this.step(c, dt);
        const slot = c.order?.slot;
        if (slot && !c.fetching) {
          // Their drink is on the bar: step up to it.
          c.fetching = true;
          c.path = route(fig.position, [new THREE.Vector3(slot.x, 0, PICK_Z)]);
          c.wait = 0.5;
        } else if (arrived) {
          c.face = Math.PI;
          c.wait -= dt;
          if (c.fetching) fig.userData.rig.work = c.wait > 0.1 ? "serve" : null; // reach over and take it
          if (c.wait <= 0) {
            fig.userData.rig.work = null;
            this.freeSlot(slot);
            fig.userData.cup.visible = true;
            if (!c.order?.ready && Math.random() < 0.3) this.talk(fig, say(LINES.thanks), { kind: "love" });
            if (c.order) c.order.done = true;
            c.order = null;
            c.fetching = false;
            const seat = Math.random() < this.level.sitChance ? this.freeSeat() : null;
            if (seat) {
              seat.taken = c; c.seat = seat;
              c.state = "toSeat";
              c.path = seat.up
                ? [...route(fig.position, [AISLE, UP_PATH[0]]), ...UP_PATH.slice(1).map((p) => p.clone()), ...route(UP_PATH[3], [seat.approach, seat.pos], NAV.upstairs())]
                : route(fig.position, [AISLE, seat.approach, seat.pos]);
              if (seat.up) c.served = true; // the floor staff only serve downstairs
            } else {
              c.state = "leave";
              c.path = this.exitPath(fig.position);
            }
          }
        }
      } else if (c.state === "toSeat") {
        if (this.step(c, dt)) {
          c.state = "sit";
          c.face = c.seat.ry;
          setSitting(fig, true);
          fig.userData.cup.visible = false;
          // The drink goes down on the table in front of them (a fresh one; anything left there is cleared).
          if (c.seat.treat) c.seat.treat.visible = false;
          seatThing(c.seat, "cup", () => cup(Math.random() < 0.5 ? "#f6f3ee" : "#e9e2d6", 1.35), 0.42).visible = true;
          c.seat.leftAt = null;
          c.wait = (14 + Math.random() * 16) * (this.world?.stay || 1);
          c.chat = 2 + Math.random() * 5;
        }
      } else if (c.state === "sit") {
        c.wait -= dt;
        c.chat -= dt;
        if (c.chat <= 0) {
          c.chat = 7 + Math.random() * 9;
          const mate = this.pool.find((o) => o !== c && o.state === "sit" && o.seat?.table === c.seat.table);
          if (mate) {
            // A short exchange, or now and then a longer conversation spoken in turn.
            const lines = Math.random() < 0.35 ? say(LINES.convos) : Math.random() < 0.4 ? [this.chatter(fig), say(LINES.nod)] : say(LINES.pairs);
            if (this.talk(fig, lines[0])) {
              lines.slice(1).forEach((line, i) => this.talk(i % 2 ? fig : mate.fig, line, { delay: 2.2 * (i + 1), force: true }));
              c.chat = Math.max(c.chat, 2.4 * lines.length + 4);
              mate.chat = Math.max(mate.chat, 2.4 * lines.length + 4);
            }
          } else if (Math.random() < 0.55) this.talk(fig, this.chatter(fig));
        }
        if (c.wait <= 0 || !c.seat.table.visible) {
          if (Math.random() < 0.25) this.talk(fig, say(LINES.bye), { kind: "love" });
          setSitting(fig, false);
          c.seat.taken = null;
          c.seat.leftAt = this.t; // the empty cup stays until the table is wiped
          c.state = "leave";
          c.path = c.seat.up
            ? [c.seat.approach.clone(), ...route(c.seat.approach, [UP_PATH[3]], NAV.upstairs()), ...UP_PATH.slice(0, 3).reverse().map((p) => p.clone()), ...this.exitPath(UP_PATH[0])]
            : [c.seat.approach.clone(), ...this.exitPath(c.seat.approach)];
          c.left = c.seat.table;
          c.seat = null;
        }
      } else if (c.state === "leave") {
        if (this.step(c, dt)) { c.state = "exit"; c.grow = 1; }
      } else if (c.state === "exit") {
        c.grow -= dt * 3;
        fig.scale.setScalar(fig.userData.size * easeOut(Math.max(0, c.grow)));
        if (c.grow <= 0) { c.state = "idle"; fig.visible = false; fig.userData.cup.visible = false; }
      }
      // Turn smoothly toward where they are heading.
      if (c.face !== undefined) {
        let diff = c.face - fig.rotation.y;
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        fig.rotation.y += diff * Math.min(1, dt * 10);
      }
    }
  }

  freeSeat() {
    // A seat is usable only if you can stand next to it (its approach point is not inside other furniture).
    const down = NAV.obstacles(), above = NAV.upstairs();
    const reachable = (seat) => !(seat.up ? above : down).some((o) => (seat.approach.x - o.x) ** 2 + (seat.approach.z - o.z) ** 2 < (o.r - 0.05) ** 2
      && Math.hypot(seat.table.position.x - o.x, seat.table.position.z - o.z) > 0.01)
      && Math.abs(seat.approach.x) < W / 2 - 0.15 && Math.abs(seat.approach.z) < D / 2 - 0.15;
    const open = this.seats.filter((seat) => !seat.taken && seat.table.visible && reachable(seat));
    // Upstairs seats are picked a little more often: climbing up is fun to watch.
    const weighted = open.flatMap((seat) => (seat.up ? [seat, seat] : [seat]));
    return weighted.length ? weighted[Math.floor(Math.random() * weighted.length)] : null;
  }
}
const easeOut = (k) => 1 - (1 - k) ** 3;

// The delivery bear (배달 서비스): comes in from the street, picks up a box at the showcase, rides off down the street
// and stays away for a while before the next round. It never stands about by the door.
const RIDER_SPOT = new THREE.Vector3(BAR_R + 1.3, 0, BAR_Z + 0.95);
export class DeliveryRider {
  constructor(root) {
    const fig = animal({ kind: "bear", outfit: "sweater", cloth: "#3e4a5a", extra: "rider", seed: 41 });
    fig.visible = false;
    fig.userData.walker = true;
    fig.userData.rider = true;
    root.add(fig);
    this.fig = fig;
    this.state = "away";
    this.wait = 2;
    this.enabled = false;
    this.talk = () => false;
  }

  setEnabled(on) {
    if (on === this.enabled) return;
    this.enabled = on;
    this.state = "away";
    this.wait = on ? 1 + Math.random() * 3 : 0;
    this.fig.visible = false;
  }

  // An order was just delivered: if the rider is at the showcase, off it goes.
  hurry() { if (this.state === "pick") this.wait = Math.min(this.wait, 0.4); }

  update(t, dt) {
    if (!this.enabled) return;
    const fig = this.fig;
    this.walking = false;
    if (this.state === "away") {
      this.wait -= dt;
      if (this.wait > 0) return;
      const way = Math.random() < 0.5 ? STREET.north : STREET.south;
      fig.position.copy(way[0]);
      fig.rotation.y = Math.atan2(way[1].x - way[0].x, way[1].z - way[0].z);
      this.grow = 0;
      fig.scale.setScalar(0.001);
      fig.visible = true;
      this.path = [...way.slice(1).map((p) => p.clone()), OUTSIDE_DOOR.clone(), DOOR.clone(), ...route(DOOR, [HALL, RIDER_SPOT])];
      this.state = "in";
      this.greeted = false;
    }
    if (this.grow < 1 && this.state !== "exit") { this.grow = Math.min(1, this.grow + dt * 3); fig.scale.setScalar(fig.userData.size * easeOut(this.grow)); }
    if (this.state === "in") {
      if (!this.greeted && fig.position.x < W / 2 - 0.6) { this.greeted = true; if (Math.random() < 0.5) this.talk(fig, say(LINES.riderBack)); }
      if (walkStep(this, dt)) { this.state = "pick"; this.face = Math.PI; this.wait = 2.5 + Math.random() * 2; }
    } else if (this.state === "pick") {
      this.wait -= dt;
      if (this.wait <= 0) {
        if (Math.random() < 0.5) this.talk(fig, say(LINES.riderOut));
        const way = Math.random() < 0.5 ? STREET.north : STREET.south;
        this.path = [...route(fig.position, [HALL, DOOR]), OUTSIDE_DOOR.clone(), ...way.slice(1).reverse().map((p) => p.clone()), way[0].clone()];
        this.state = "out";
      }
    } else if (this.state === "out") {
      if (walkStep(this, dt)) { this.state = "exit"; this.grow = 1; }
    } else if (this.state === "exit") {
      this.grow -= dt * 3;
      fig.scale.setScalar(fig.userData.size * easeOut(Math.max(0, this.grow)));
      if (this.grow <= 0) { fig.visible = false; this.state = "away"; this.wait = 18 + Math.random() * 22; }
    }
    if (this.face !== undefined) {
      let diff = this.face - fig.rotation.y;
      diff = Math.atan2(Math.sin(diff), Math.cos(diff));
      fig.rotation.y += diff * Math.min(1, dt * 10);
    }
  }
}


// ---------- interior pieces (bought in the 인테리어 tab) ----------

// A canvas drawn once and used as a texture.
function paint(w, h, draw) {
  const el = document.createElement("canvas");
  el.width = w; el.height = h;
  draw(el.getContext("2d"), w, h);
  const texture = new THREE.CanvasTexture(el);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

function smallPot(seed, color) {
  const rand = seeded(seed);
  const pot = lathe([[0, 0], [0.06, 0], [0.075, 0.11], [0.08, 0.12], [0, 0.11]], mat(`spot-${color}`, () => std(color, 0.8)), 24);
  const leaf = mat("leaf", () => std("#4f7a45", 0.55, 0, { side: THREE.DoubleSide }));
  const g = group(pot);
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    g.add(at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, 8, 5), leaf)), Math.cos(a) * 0.04, 0.14 + rand() * 0.12, Math.sin(a) * 0.04, -a));
    g.children.at(-1).scale.set(0.05, 0.008, 0.025);
    g.children.at(-1).rotation.z = -0.6 - rand() * 0.6;
  }
  return g;
}

function sillPlants(pots = ["#d7cbb8", "#b98a6a", "#e9e3d8"]) {
  const g = group(...[-0.8, 0, 0.8].map((z, i) => at(smallPot(i + 1, pots[i]), 0, 0, z / 1.6)));
  g.scale.setScalar(1.6);
  return g;
}

function floorLamp({ metal = "#b89252", metalness = 0.9, shade = "#f1e4cc" } = {}) {
  const pole = mat(`lamppole-${metal}`, () => std(metal, metalness ? 0.3 : 0.55, metalness));
  const shadeM = lathe([[0.12, 0], [0.2, -0.3], [0.205, -0.3], [0.125, 0.005]], mat(`lampshade-${shade}`, () => std(shade, 0.9, 0, { side: THREE.DoubleSide, emissive: "#ffcf8a", emissiveIntensity: 0.35 })), 32);
  shadeM.position.y = 1.62;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), mat("bulb", () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd79a", emissiveIntensity: 6 })));
  bulb.position.y = 1.42;
  const light = new THREE.PointLight("#ffcf8a", 1.2, 3, 1.6);
  light.position.y = 1.35;
  return group(at(cyl(0.16, 0.18, 0.03, pole), 0, 0.015, 0), at(cyl(0.012, 0.012, 1.45, pole, 10), 0, 0.74, 0), shadeM, bulb, light);
}

function vase(seed, colors = ["#e9a6a0", "#f2d17a", "#f4f1ea", "#c98fb8"]) {
  const rand = seeded(seed);
  const glass = mat("vase", () => std("#e8efe9", 0.15, 0, { transparent: true, opacity: 0.75 }));
  const g = group(lathe([[0, 0], [0.035, 0], [0.04, 0.05], [0.02, 0.11], [0.022, 0.13], [0, 0.12]], glass, 20));
  for (let i = 0; i < 4; i++) {
    const a = rand() * Math.PI * 2, r = 0.015 + rand() * 0.02;
    g.add(at(cyl(0.003, 0.003, 0.12, mat("stem", () => std("#5b7a45", 0.8)), 5), Math.cos(a) * r, 0.17, Math.sin(a) * r));
    g.add(at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.025, 10, 8), mat(`petal-${colors[i]}`, () => std(colors[i], 0.7)))), Math.cos(a) * r * 1.6, 0.235 + rand() * 0.02, Math.sin(a) * r * 1.6));
  }
  return g;
}

function wallClock(rimColor = "#5a3a28") {
  const face = paint(256, 256, (g, w) => {
    g.fillStyle = "#f8f3ea"; g.beginPath(); g.arc(w / 2, w / 2, w / 2, 0, Math.PI * 2); g.fill();
    g.strokeStyle = "#3b2a1e";
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      g.lineWidth = i % 3 ? 4 : 9;
      g.beginPath(); g.moveTo(w / 2 + Math.sin(a) * 100, w / 2 - Math.cos(a) * 100); g.lineTo(w / 2 + Math.sin(a) * (i % 3 ? 112 : 118), w / 2 - Math.cos(a) * (i % 3 ? 112 : 118)); g.stroke();
    }
  });
  const shiny = rimColor === "#c9a25a";
  const rim = lathe([[0, 0], [0.3, 0], [0.31, 0.02], [0.3, 0.05], [0.27, 0.05], [0.27, 0.01], [0, 0.01]], mat(`clockrim-${rimColor}`, () => std(rimColor, shiny ? 0.3 : 0.45, shiny ? 0.85 : 0)), 48);
  rim.rotation.x = Math.PI / 2;
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.275, 48), std("#ffffff", 0.8, 0, { map: face }));
  dial.position.z = 0.012;
  const handM = mat("clockhand", () => std("#2a211d", 0.5));
  const hour = new THREE.Group(), minute = new THREE.Group();
  hour.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.13, 0.006), handM), 0, 0.055, 0));
  minute.add(at(new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.2, 0.006), handM), 0, 0.09, 0));
  hour.position.z = 0.02; minute.position.z = 0.026;
  const g = group(rim, dial, hour, minute, at(cyl(0.018, 0.018, 0.02, handM, 12), 0, 0, 0.03));
  g.children.at(-1).rotation.x = Math.PI / 2;
  g.userData.hands = { hour, minute };
  return g;
}

function recordPlayer(body = "#7a4e33") {
  const wood = mat(`recordwood-${body}`, () => std(body, 0.45));
  const vinyl = cyl(0.13, 0.13, 0.008, mat("vinyl", () => std("#141414", 0.25, 0.2)), 40);
  vinyl.position.y = 0.085;
  vinyl.add(at(cyl(0.045, 0.045, 0.002, mat("label", () => std("#c0644a", 0.6)), 24), 0, 0.005, 0));
  const arm = group(at(cyl(0.015, 0.015, 0.04, mat("steel", () => std("#d8d8dc", 0.22, 1)), 10), 0, 0.1, 0),
    at(new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.01, 0.2), mat("steel", () => std("#d8d8dc", 0.22, 1))), 0, 0.12, -0.08));
  arm.position.set(0.15, 0, 0.1); arm.rotation.y = 0.5;
  const g = group(at(rbox(0.42, 0.08, 0.34, 0.012, wood), 0, 0.04, 0), at(vinyl, -0.03, 0, 0), arm);
  g.userData.vinyl = vinyl;
  return g;
}

function bookshelf(woodColor = "#6b4a33") {
  const wood = mat(`shelfwood-${woodColor}`, () => std(woodColor, 0.55));
  const g = new THREE.Group();
  const w = 1.0, h = 1.75, d = 0.32;
  g.add(at(rbox(w, h, 0.03, 0.01, wood), 0, h / 2, -d / 2 + 0.015));
  for (const x of [-w / 2, w / 2]) g.add(at(rbox(0.04, h, d, 0.01, wood), x, h / 2, 0));
  const rand = seeded(77);
  const colors = ["#a8452f", "#3f5d4a", "#2f3b55", "#c9a25a", "#d8c7a6", "#7e93a6", "#8a6fb0"];
  for (let r = 0; r < 5; r++) {
    const y = 0.04 + r * 0.42;
    g.add(at(rbox(w, 0.035, d, 0.008, wood), 0, y, 0));
    if (r === 4) break;
    let x = -w / 2 + 0.05;
    while (x < w / 2 - 0.1) {
      const bw = 0.03 + rand() * 0.04, bh = 0.24 + rand() * 0.1;
      if (rand() < 0.12) { x += 0.08; continue; }
      const c = colors[Math.floor(rand() * colors.length)];
      g.add(at(rbox(bw, bh, 0.22, 0.004, mat(`book-${c}`, () => std(c, 0.75))), x + bw / 2, y + 0.02 + bh / 2, 0.01));
      x += bw + 0.004;
    }
  }
  return g;
}

function neonSign([word, tint, halo] = ["Coffee", "#ff8a6e", "#ffb3a0"]) {
  const glow = paint(512, 192, (g, w, h) => {
    g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
    g.font = "italic 700 120px Georgia, serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.shadowColor = halo; g.shadowBlur = 24;
    g.fillStyle = "#fff1ea"; g.fillText(word, w / 2, h / 2 + 6);
  });
  const backing = rbox(1.15, 0.46, 0.03, 0.02, mat("neonback", () => std("#2a211d", 0.6)));
  const tube = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.4),
    new THREE.MeshStandardMaterial({ color: "#000", emissive: tint, emissiveMap: glow, emissiveIntensity: 2.6, transparent: true, alphaMap: glow }));
  tube.position.z = 0.018;
  return group(backing, tube);
}

function aquarium(cabinet = "#e9e3d8") {
  const wood = mat(`cabinet-${cabinet}`, () => std(cabinet, 0.6));
  const g = new THREE.Group();
  g.add(at(rbox(1.0, 0.7, 0.45, 0.02, wood), 0, 0.35, 0));
  const water = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.36), mat("water", () => new THREE.MeshPhysicalMaterial({ color: "#9fd3d6", roughness: 0.05, transmission: 0.4, transparent: true, opacity: 0.45 })));
  water.position.y = 0.7 + 0.23;
  const sand = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.36), mat("sand", () => std("#e3d3a8", 1)));
  sand.position.y = 0.73;
  const rim = mat("tankrim", () => std("#2a211d", 0.4, 0.3));
  g.add(sand, water, at(new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.03, 0.4), rim), 0, 1.165, 0), at(new THREE.Mesh(new THREE.BoxGeometry(0.94, 0.025, 0.4), rim), 0, 0.712, 0));
  const weed = mat("weed", () => std("#4f8a45", 0.6));
  for (const x of [-0.32, -0.25, 0.3]) g.add(at(shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.015, 0.2, 4, 6), weed)), x, 0.86, -0.08));
  const fish = [];
  const colors = ["#f08a2c", "#f2c14e", "#e5533d"];
  for (let i = 0; i < 3; i++) {
    const f = group(ellipsoid(0.035, 0.022, 0.012, mat(`fish-${i}`, () => std(colors[i], 0.4)), 12));
    const tail = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.03, 6), mat(`fish-${i}`, () => std(colors[i], 0.4)));
    tail.rotation.z = Math.PI / 2; tail.position.x = -0.045;
    f.add(tail);
    f.userData = { y: 0.84 + i * 0.09, speed: 0.6 + i * 0.25, phase: i * 2.1 };
    g.add(f); fish.push(f);
  }
  g.userData.fish = fish;
  return g;
}

// A framed picture: "hills" (sunset over hills), "sea" (a sailboat) or "flower" (a vase of flowers).
function painting(scene = "hills") {
  const art = paint(320, 240, (g, w, h) => {
    if (scene === "sea") {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#cfe6f2"); sky.addColorStop(1, "#9cc9e2");
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff8e6"; g.beginPath(); g.arc(w * 0.25, h * 0.28, 22, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#4f8fb8"; g.fillRect(0, h * 0.62, w, h * 0.38);
      g.fillStyle = "#6fa9cc"; for (let i = 0; i < 6; i++) g.fillRect(20 + i * 50, h * 0.7 + (i % 2) * 18, 30, 4);
      g.fillStyle = "#fdfaf3"; g.beginPath(); g.moveTo(w * 0.62, h * 0.6); g.lineTo(w * 0.62, h * 0.25); g.lineTo(w * 0.78, h * 0.6); g.fill();
      g.fillStyle = "#b8453a"; g.fillRect(w * 0.55, h * 0.6, w * 0.27, 10);
      return;
    }
    if (scene === "night") {
      const sky = g.createLinearGradient(0, 0, 0, h); sky.addColorStop(0, "#26304f"); sky.addColorStop(1, "#4a5d84");
      g.fillStyle = sky; g.fillRect(0, 0, w, h);
      g.fillStyle = "#fff6d8"; g.beginPath(); g.arc(w * 0.74, h * 0.28, 24, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#3a4a6e"; g.beginPath(); g.arc(w * 0.78, h * 0.24, 22, 0, Math.PI * 2); g.fill();
      g.fillStyle = "#fdf3c8"; for (let i = 0; i < 26; i++) g.fillRect((i * 83) % w, (i * 37) % (h * 0.6), 3, 3);
      g.fillStyle = "#1f2a40"; g.beginPath(); g.moveTo(0, h * 0.82); g.quadraticCurveTo(w * 0.4, h * 0.62, w, h * 0.8); g.lineTo(w, h); g.lineTo(0, h); g.fill();
      g.fillStyle = "#f2d17a"; for (const [x, y] of [[0.22, 0.86], [0.3, 0.84], [0.62, 0.86]]) g.fillRect(w * x, h * y, 6, 6);
      return;
    }
    if (scene === "forest") {
      g.fillStyle = "#e9f0e0"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#c9dcb8"; g.fillRect(0, h * 0.72, w, h * 0.28);
      for (let i = 0; i < 9; i++) {
        const x = 20 + i * 36, s = 0.7 + ((i * 7) % 5) * 0.12;
        g.fillStyle = "#6b4a33"; g.fillRect(x - 3, h * 0.72 - 10, 6, 16);
        g.fillStyle = ["#4f7a45", "#5f8a5a", "#3f6f3c"][i % 3];
        g.beginPath(); g.moveTo(x, h * 0.72 - 110 * s); g.lineTo(x + 26 * s, h * 0.72 - 6); g.lineTo(x - 26 * s, h * 0.72 - 6); g.fill();
      }
      return;
    }
    if (scene === "flower") {
      g.fillStyle = "#f3e6d0"; g.fillRect(0, 0, w, h);
      g.fillStyle = "#d9c4a4"; g.fillRect(0, h * 0.78, w, h * 0.22);
      g.fillStyle = "#7fa8c0"; g.beginPath(); g.ellipse(w / 2, h * 0.68, 34, 44, 0, 0, Math.PI * 2); g.fill();
      g.strokeStyle = "#5b7a45"; g.lineWidth = 4;
      const heads = [[-50, -70, "#f2a7a2"], [0, -95, "#f2d17a"], [48, -72, "#e9798a"], [-24, -52, "#fff4ec"], [28, -50, "#c98fb8"]];
      for (const [dx, dy] of heads) { g.beginPath(); g.moveTo(w / 2, h * 0.55); g.lineTo(w / 2 + dx, h * 0.55 + dy + 10); g.stroke(); }
      for (const [dx, dy, c] of heads) { g.fillStyle = c; g.beginPath(); g.arc(w / 2 + dx, h * 0.55 + dy, 17, 0, Math.PI * 2); g.fill(); }
      return;
    }
    const sky = g.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, "#f3d9b1"); sky.addColorStop(0.55, "#e9b78f"); sky.addColorStop(1, "#c98f6a");
    g.fillStyle = sky; g.fillRect(0, 0, w, h);
    g.fillStyle = "#fff4dc"; g.beginPath(); g.arc(w * 0.7, h * 0.35, 26, 0, Math.PI * 2); g.fill();
    g.fillStyle = "#7f8f6a"; g.beginPath(); g.moveTo(0, h * 0.75); g.quadraticCurveTo(w * 0.3, h * 0.5, w * 0.6, h * 0.72); g.lineTo(w, h * 0.62); g.lineTo(w, h); g.lineTo(0, h); g.fill();
    g.fillStyle = "#5d6d4c"; g.beginPath(); g.moveTo(0, h * 0.88); g.quadraticCurveTo(w * 0.5, h * 0.7, w, h * 0.86); g.lineTo(w, h); g.lineTo(0, h); g.fill();
  });
  const gold = mat("goldframe", () => std("#c9a25a", 0.3, 0.8));
  const canvas = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 0.6), std("#ffffff", 0.85, 0, { map: art }));
  canvas.position.z = 0.022;
  return group(rbox(0.96, 0.74, 0.04, 0.015, gold), canvas);
}

function catTower({ pad: padColor = "#a8b5a0", cat = "graycat" } = {}) {
  const post = mat("sisal", () => std("#c9ad80", 0.95));
  const pad = mat(`carpet-${padColor}`, () => std(padColor, 0.95));
  const g = new THREE.Group();
  g.add(at(rbox(0.7, 0.05, 0.55, 0.02, pad), 0, 0.025, 0));
  g.add(at(cyl(0.05, 0.05, 0.75, post, 16), -0.18, 0.4, 0), at(cyl(0.05, 0.05, 1.2, post, 16), 0.2, 0.62, -0.05));
  g.add(at(rbox(0.5, 0.05, 0.42, 0.02, pad), -0.12, 0.78, 0.02));
  g.add(at(cyl(0.22, 0.24, 0.07, pad, 28), 0.18, 1.24, -0.04));
  const kitty = animal({ kind: cat, sit: true, seed: 55 });
  kitty.scale.setScalar(0.42);
  kitty.position.set(0.18, 1.12, -0.04);
  g.add(kitty);
  return g;
}

function chandelier({ metal = "#b89252", metalness = 0.9 } = {}, drop = 0.85) {
  const brass = mat(`chandelier-${metal}`, () => std(metal, 0.3, metalness));
  const g = new THREE.Group();
  g.add(at(cyl(0.006, 0.006, drop, mat("cord", () => std("#1d1d1f", 0.6)), 6), 0, -drop / 2, 0));
  const ring = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.015, 8, 40), brass));
  ring.rotation.x = Math.PI / 2; ring.position.y = -drop;
  g.add(ring, at(cyl(0.03, 0.05, 0.14, brass, 16), 0, -drop + 0.05, 0));
  const bulbM = mat("bulb", () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd79a", emissiveIntensity: 6 }));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const x = Math.cos(a) * 0.32, z = Math.sin(a) * 0.32;
    g.add(at(cyl(0.025, 0.02, 0.05, brass, 10), x, -drop + 0.03, z));
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.03, 12, 8), bulbM), x, -drop + 0.08, z));
  }
  const light = new THREE.PointLight("#ffcf8a", 2.2, 4.5, 1.6);
  light.position.y = -drop - 0.1;
  g.add(light);
  g.children.forEach((c) => { if (c.isMesh) c.castShadow = false; });
  return g;
}

function trophy(metal = "#e2b54a") {
  const gold = mat(`trophy-${metal}`, () => std(metal, 0.2, 1));
  const cupM = lathe([[0, 0], [0.07, 0], [0.07, 0.02], [0.02, 0.035], [0.015, 0.09], [0.05, 0.11], [0.08, 0.2], [0.075, 0.21], [0.045, 0.12], [0, 0.11]], gold, 32);
  const handles = [-1, 1].map((sx) => {
    const h = shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.008, 8, 16, Math.PI), gold));
    h.position.set(sx * 0.08, 0.16, 0); h.rotation.z = sx * -Math.PI / 2;
    return h;
  });
  const bean = ellipsoid(0.025, 0.018, 0.035, mat("bean", () => std("#5a3a28", 0.5)), 12);
  bean.position.y = 0.215;
  return group(cupM, ...handles, bean);
}

// ---------- more interior pieces (round 12) ----------

// A swag of bulbs on a dark cord, `len` long, sagging `sag` in the middle (built facing +z, along x).
function stringLights(len = 4, sag = 0.28, hues = ["#ffd79a", "#ffc27a", "#fff0c8"], count = 14) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const k = i / 8; return new THREE.Vector3(-len / 2 + k * len, -sag * 4 * k * (1 - k), 0.02); }));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.006, 5), mat("cord", () => std("#1d1d1f", 0.6))));
  for (let i = 1; i < count; i++) {
    const p = curve.getPoint(i / count);
    const hue = hues[i % hues.length];
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mat(`garland-${hue}`, () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: hue, emissiveIntensity: 4 })));
    bulb.scale.y = 1.3;
    g.add(at(bulb, p.x, p.y - 0.045, p.z));
  }
  return g;
}

// Little triangle flags on a string (bunting), built facing +z along x.
function bunting(len = 3, sag = 0.22, colors = ["#e0607a", "#f2c14e", "#63b37c", "#5ea9d6", "#f08a5c"]) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => { const k = i / 8; return new THREE.Vector3(-len / 2 + k * len, -sag * 4 * k * (1 - k), 0.02); }));
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.005, 5), mat("twine", () => std("#d9c7a6", 0.9))));
  const flag = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.08, 0, 0), new THREE.Vector3(0.08, 0, 0), new THREE.Vector3(0, -0.17, 0)]);
  flag.computeVertexNormals();
  const n = Math.round(len / 0.22);
  for (let i = 1; i < n; i++) {
    const p = curve.getPoint(i / n);
    const c = colors[i % colors.length];
    g.add(at(new THREE.Mesh(flag, mat(`flag-${c}`, () => std(c, 0.8, 0, { side: THREE.DoubleSide }))), p.x, p.y, p.z + 0.01));
  }
  return g;
}

// Pots hanging on cords (or in macramé nets) with trailing leaves.
function hangingPlant(seed = 1, drop = 0.7, potColor = "#e9dcc6", net = false) {
  const rand = seeded(seed * 31 + 7);
  const g = new THREE.Group();
  g.add(at(cyl(0.004, 0.004, drop, mat("cord", () => std("#1d1d1f", 0.6)), 5), 0, -drop / 2, 0));
  const pot = lathe([[0, 0], [0.11, 0], [0.13, 0.16], [0.12, 0.17], [0, 0.15]], mat(`hangpot-${potColor}`, () => std(potColor, 0.8)), 24);
  g.add(at(pot, 0, -drop - 0.17, 0));
  if (net) {
    const rope = mat("macrame", () => std("#efe3c8", 0.95));
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2;
      const strand = cyl(0.006, 0.006, 0.34, rope, 5);
      strand.position.set(Math.cos(a) * 0.07, -drop - 0.02, Math.sin(a) * 0.07);
      strand.rotation.set(Math.sin(a) * 0.35, 0, -Math.cos(a) * 0.35);
      g.add(strand);
    }
    g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.13, 0.008, 6, 24), rope), 0, -drop - 0.08, 0));
    g.children.at(-1).rotation.x = Math.PI / 2;
  }
  const leaf = new THREE.SphereGeometry(1, 8, 5);
  const leafM = mat("leaf", () => std("#4f7a45", 0.55, 0, { side: THREE.DoubleSide }));
  for (let i = 0; i < 26; i++) {
    const a = rand() * Math.PI * 2, r = 0.08 + rand() * 0.07, y = -drop - 0.02 - rand() * 0.45;
    const l = shadowed(new THREE.Mesh(leaf, leafM));
    l.scale.set(0.045, 0.01, 0.03);
    l.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    l.rotation.set(rand(), -a, rand());
    g.add(l);
  }
  return g;
}

// A plank shelf on two brackets with a row of mugs (built facing +z).
function mugShelf({ wood: woodColor = "#6b4a33", mugs = ["#e0607a", "#f6f3ee", "#5ea9d6", "#f2c14e", "#63b37c", "#e9e2d6"] } = {}) {
  const wood = mat(`shelfwood-${woodColor}`, () => std(woodColor, 0.55));
  const g = group(at(rbox(0.95, 0.035, 0.2, 0.008, wood), 0, 0, 0.1), at(rbox(0.95, 0.035, 0.2, 0.008, wood), 0, 0.36, 0.1));
  for (const x of [-0.38, 0.38]) g.add(at(rbox(0.03, 0.42, 0.03, 0.005, mat("blackmetal", () => std("#26262a", 0.35, 0.8))), x, 0.18, 0.02));
  mugs.forEach((c, i) => g.add(at(cup(c, 1.25), -0.36 + i * 0.145, 0.02, 0.1, 0.5)));
  for (let i = 0; i < 4; i++) g.add(at(cyl(0.035, 0.035, 0.12 + (i % 2) * 0.04, mat(`jar-${i}`, () => std(["#c9a25a", "#8a5a3c", "#e0d6c4", "#b9773a"][i], 0.4)), 14), -0.3 + i * 0.2, 0.46 + (i % 2) * 0.02, 0.1));
  return g;
}

// Curtains gathered at both sides of a window `width` wide, on a rod (built facing +z).
function curtains(width = 2.7, height = 1.95, [c1, c2, tie] = ["#f0e2c8", "#e6d3b1", "#a8452f"]) {
  const cloth = mat(`curtain-${c1}`, () => std(c1, 0.95));
  const cloth2 = mat(`curtain-${c2}`, () => std(c2, 0.95));
  const g = group(at(cyl(0.015, 0.015, width + 0.4, mat("brass", () => std("#b89252", 0.3, 0.9)), 10), 0, height, 0.08));
  g.children[0].rotation.z = Math.PI / 2;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const fold = cyl(0.045, 0.06, height - 0.05, i % 2 ? cloth2 : cloth, 10);
      fold.position.set(side * (width / 2 + 0.05 - i * 0.075), (height - 0.05) / 2, 0.07 + (i % 2) * 0.02);
      g.add(fold);
    }
    g.add(at(rbox(0.36, 0.05, 0.08, 0.02, mat(`tieback-${tie}`, () => std(tie, 0.7))), side * (width / 2 - 0.1), height * 0.42, 0.1));
  }
  return g;
}

// An arched wall mirror in a frame with a little shelf and a plant (built facing +z).
function archMirror({ metal = "#b89252", metalness = 0.9 } = {}) {
  const frameM = mat(`mirrorframe-${metal}`, () => std(metal, metalness ? 0.3 : 0.5, metalness));
  const glassM = mat("mirror", () => std("#dfe7ea", 0.04, 1, { envMapIntensity: 1.4 }));
  const w = 0.7, h = 0.85;
  const shape = new THREE.Shape();
  shape.moveTo(-w / 2, 0); shape.lineTo(w / 2, 0); shape.lineTo(w / 2, h); shape.absarc(0, h, w / 2, 0, Math.PI, false); shape.lineTo(-w / 2, 0);
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(shape, 24), glassM);
  glass.position.z = 0.02;
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.03, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.01, bevelSegments: 2, curveSegments: 24 }), frameM);
  const g = group(frame, glass, at(rbox(0.8, 0.03, 0.14, 0.008, mat("shelfwood", () => std("#6b4a33", 0.55))), 0, -0.08, 0.07));
  g.add(at(smallPot(5, "#e9e3d8"), -0.25, -0.065, 0.08));
  return g;
}

// A two-seat sofa with cushions, a round coffee table with a cup and a little rug (built facing +z).
function sofaCorner([c1, c2] = ["#6f8f7a", "#5e7c69"]) {
  const fabric = mat(`sofa-${c1}`, () => std(c1, 0.9));
  const fabric2 = mat(`sofa-${c2}`, () => std(c2, 0.9));
  const legs = mat("shelfwood", () => std("#6b4a33", 0.55));
  const g = new THREE.Group();
  g.add(contact(0.9, 0.5, 0.25));
  g.add(at(rbox(1.5, 0.22, 0.7, 0.06, fabric2), 0, 0.27, 0));
  for (const x of [-0.36, 0.36]) g.add(at(rbox(0.7, 0.12, 0.58, 0.05, fabric), x, 0.43, 0.04));
  g.add(at(rbox(1.5, 0.45, 0.16, 0.06, fabric2), 0, 0.6, -0.28));
  for (const x of [-0.78, 0.78]) g.add(at(rbox(0.16, 0.32, 0.7, 0.06, fabric2), x, 0.48, 0));
  for (const [x, z] of [[-0.68, -0.28], [0.68, -0.28], [-0.68, 0.28], [0.68, 0.28]]) g.add(at(cyl(0.025, 0.02, 0.16, legs, 8), x, 0.08, z));
  g.add(at(rbox(0.36, 0.3, 0.12, 0.06, mat("pillow", () => std("#f2c14e", 0.9))), -0.5, 0.62, -0.13));
  g.add(at(rbox(0.34, 0.3, 0.12, 0.06, mat("pillow2", () => std("#e7969f", 0.9))), 0.52, 0.62, -0.13));
  const table = group(at(cyl(0.3, 0.3, 0.035, legs, 28), 0, 0.42, 0), at(cyl(0.03, 0.04, 0.4, legs, 10), 0, 0.2, 0), at(cyl(0.18, 0.2, 0.025, legs, 20), 0, 0.012, 0), at(cup("#f6f3ee"), 0.08, 0.44, 0));
  g.add(at(table, 0, 0, 0.85));
  const rug = rbox(2.0, 0.012, 1.5, 0.005, mat("rugsofa", () => std("#d8c3a0", 0.95)));
  g.add(at(rug, 0, 0.006, 0.45));
  return g;
}

// An upright piano with a bench (built facing +z, keys toward the viewer).
function piano(bodyColor = "#2a1d17") {
  const glossy = bodyColor !== "#8a5a3c";
  const body = mat(`piano-${bodyColor}`, () => std(bodyColor, glossy ? 0.25 : 0.45, glossy ? 0.1 : 0));
  const g = new THREE.Group();
  g.add(contact(0.75, 0.4, 0.25));
  g.add(at(rbox(1.35, 1.15, 0.5, 0.03, body), 0, 0.575, 0));
  g.add(at(rbox(1.25, 0.06, 0.26, 0.01, body), 0, 0.72, 0.36));
  g.add(at(rbox(1.15, 0.025, 0.14, 0.004, mat("keys", () => std("#f6f1e6", 0.3))), 0, 0.765, 0.36));
  for (let i = 0; i < 16; i++) if (![2, 6, 9, 13].includes(i % 16)) g.add(at(rbox(0.035, 0.02, 0.08, 0.003, mat("blackkeys", () => std("#141414", 0.3))), -0.52 + i * 0.07, 0.786, 0.33));
  g.add(at(rbox(0.9, 0.04, 0.35, 0.02, body), 0, 0.46, 0.85));
  for (const [x, z] of [[-0.4, 0.72], [0.4, 0.72], [-0.4, 0.98], [0.4, 0.98]]) g.add(at(cyl(0.02, 0.02, 0.44, body, 8), x, 0.22, z));
  g.add(at(rbox(0.22, 0.28, 0.02, 0.005, mat("sheet", () => std("#fbf7ee", 0.9))), 0, 0.95, 0.27));
  g.add(at(cyl(0.05, 0.06, 0.12, mat("brass", () => std("#b89252", 0.3, 0.9)), 14), 0.5, 1.21, 0.05));
  return g;
}

// A decorated fir tree in a pot, with a star and warm lights.
function xmasTree({ fir: firColor = "#2f5d3f", balls = ["#e0607a", "#f2c14e", "#5ea9d6", "#ffffff"], pot = "#a8452f" } = {}) {
  const rand = seeded(1225);
  const g = new THREE.Group();
  g.add(contact(0.45));
  g.add(at(cyl(0.2, 0.17, 0.3, mat(`treepot-${pot}`, () => std(pot, 0.6)), 20), 0, 0.15, 0));
  const fir = mat(`fir-${firColor}`, () => std(firColor, 0.75));
  [[0.62, 0.55, 0.55], [0.5, 0.5, 0.95], [0.36, 0.45, 1.3], [0.22, 0.38, 1.6]].forEach(([r, h, y]) => g.add(at(shadowed(new THREE.Mesh(new THREE.ConeGeometry(r, h, 14), fir)), 0, y, 0)));
  for (let i = 0; i < 26; i++) {
    const y = 0.4 + rand() * 1.25, r = (0.62 - (y - 0.35) * 0.4) * (0.9 + rand() * 0.1), a = rand() * Math.PI * 2;
    const glow = i % 2 === 0;
    const c = balls[i % 4];
    const ball = new THREE.Mesh(new THREE.SphereGeometry(glow ? 0.025 : 0.04, 10, 8), glow
      ? mat("treelight", () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd79a", emissiveIntensity: 4 }))
      : mat(`ornament-${c}`, () => std(c, 0.25, 0.3)));
    g.add(at(ball, Math.cos(a) * r, y, Math.sin(a) * r));
  }
  const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.09), mat("star", () => new THREE.MeshStandardMaterial({ color: "#f6d26a", emissive: "#f2c14e", emissiveIntensity: 1.5, metalness: 0.6, roughness: 0.3 })));
  g.add(at(star, 0, 1.86, 0));
  for (let i = 0; i < 3; i++) {
    const c = balls[i];
    const box = rbox(0.2, 0.15, 0.2, 0.01, mat(`gift-${c}`, () => std(c, 0.6)));
    g.add(at(box, -0.3 + i * 0.3, 0.075, 0.42 - (i % 2) * 0.12, i));
  }
  return g;
}

// A small plush bear sitting down (`size` metres tall).
function teddy(color = "#b9875a", size = 0.32) {
  const fur = mat(`teddy-${color}`, () => std(color, 0.95));
  const pale = mat("teddymuzzle", () => std("#efdcc0", 0.95));
  const dark = mat("teddyeye", () => std("#1d1410", 0.3));
  const g = new THREE.Group();
  g.add(at(ellipsoid(0.17, 0.2, 0.15, fur, 16), 0, 0.2, 0));
  g.add(at(ellipsoid(0.15, 0.14, 0.14, fur, 16), 0, 0.48, 0.02));
  g.add(at(ellipsoid(0.06, 0.045, 0.05, pale, 12), 0, 0.45, 0.14));
  for (const x of [-0.11, 0.11]) {
    g.add(at(ellipsoid(0.055, 0.055, 0.03, fur, 12), x, 0.6, 0.0));
    g.add(at(ellipsoid(0.06, 0.06, 0.1, fur, 12), x * 1.1, 0.06, 0.12));
    g.add(at(ellipsoid(0.05, 0.09, 0.05, fur, 12), x * 1.6, 0.25, 0.04));
    g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.014, 8, 6), dark), x * 0.45, 0.52, 0.13));
  }
  g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.018, 8, 6), dark), 0, 0.47, 0.19));
  g.add(at(rbox(0.2, 0.04, 0.05, 0.015, mat("ribbon", () => std("#e0607a", 0.6))), 0, 0.36, 0.11));
  g.scale.setScalar(size / 0.66);
  return g;
}

// ---------- more interior pieces (round 14), each in a few styles ----------

// A gingham / plain cloth texture.
function clothTex(base, line = null, cells = 8) {
  const t = paint(128, 128, (g, w, h) => {
    g.fillStyle = base; g.fillRect(0, 0, w, h);
    if (!line) return;
    g.fillStyle = line;
    const s = w / cells;
    for (let i = 0; i < cells; i += 2) { g.globalAlpha = 0.55; g.fillRect(i * s, 0, s, h); g.fillRect(0, i * s, w, s); }
    g.globalAlpha = 1;
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// A big monstera in a pot: split leaves on long stems.
function monstera(style = "base") {
  const rand = seeded(404);
  const g = new THREE.Group();
  g.add(contact(0.34));
  if (style === "basket") {
    const weave = mat("basket", () => std("#c9a26a", 0.95, 0, { map: clothTex("#c9a26a", "#a07a44", 16) }));
    g.add(at(cyl(0.24, 0.2, 0.42, weave, 28), 0, 0.21, 0));
    g.add(at(new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.02, 8, 28), mat("basketrim", () => std("#a07a44", 0.9))), 0, 0.42, 0));
    g.children.at(-1).rotation.x = Math.PI / 2;
  } else {
    const color = { terra: "#c0704a", black: "#2e2e33", mint: "#a8d4c4" }[style] || "#f2ede4";
    g.add(lathe([[0, 0], [0.18, 0], [0.24, 0.4], [0.25, 0.42], [0.23, 0.42], [0, 0.38]], mat(`bigpot-${color}`, () => std(color, style === "terra" ? 0.85 : 0.3)), 32));
  }
  const soil = new THREE.Mesh(new THREE.CircleGeometry(0.22, 20), mat("soil", () => std("#3b2b20", 1)));
  soil.rotation.x = -Math.PI / 2; soil.position.y = 0.39;
  g.add(soil);
  // One leaf: a heart shape with slits, bent a little.
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(0.2, 0.02, 0.24, 0.24, 0, 0.36);
  shape.bezierCurveTo(-0.24, 0.24, -0.2, 0.02, 0, 0);
  for (const [y, side] of [[0.1, 1], [0.18, 1], [0.26, 1], [0.12, -1], [0.21, -1]]) {
    const hole = new THREE.Path();
    hole.moveTo(side * 0.06, y); hole.lineTo(side * 0.17, y + 0.03); hole.lineTo(side * 0.17, y + 0.045); hole.lineTo(side * 0.06, y + 0.02); hole.lineTo(side * 0.06, y);
    shape.holes.push(hole);
  }
  const leafGeo = new THREE.ShapeGeometry(shape, 10);
  const leafM = mat("monstera", () => std("#3f6f3c", 0.5, 0, { side: THREE.DoubleSide }));
  const stemM = mat("monsterastem", () => std("#4f7a45", 0.6));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + rand() * 0.4, tilt = 0.35 + rand() * 0.5, len = 0.55 + rand() * 0.5;
    const holder = new THREE.Group();
    holder.position.y = 0.4;
    holder.rotation.y = a;
    const stem = cyl(0.008, 0.012, len, stemM, 6);
    stem.position.set(0, len / 2 * Math.cos(tilt), len / 2 * Math.sin(tilt));
    stem.rotation.x = tilt;
    const leaf = shadowed(new THREE.Mesh(leafGeo, leafM));
    leaf.position.set(0, len * Math.cos(tilt), len * Math.sin(tilt));
    leaf.rotation.x = -1.1 - rand() * 0.4;
    leaf.scale.setScalar(0.8 + rand() * 0.45);
    holder.add(stem, leaf);
    g.add(holder);
  }
  return g;
}

// A round cloth over a café table (its top is at 0.76).
function tablecloth(style = "base") {
  const check = { base: ["#fff6ee", "#d9455a"], blue: ["#f4f7fb", "#5a7fa8"] }[style];
  const m = mat(`cloth-${style}`, () => check
    ? std("#ffffff", 0.9, 0, { map: clothTex(check[0], check[1], 10), side: THREE.DoubleSide })
    : style === "lace"
      ? std("#fbf7ee", 0.85, 0, { side: THREE.DoubleSide })
      : std(style === "lemon" ? "#f2dc8a" : "#a8c3a8", 0.95, 0, { side: THREE.DoubleSide }));
  const top = new THREE.Mesh(new THREE.CircleGeometry(0.405, 40), m);
  top.rotation.x = -Math.PI / 2; top.position.y = 0.764;
  const skirt = new THREE.Mesh(new THREE.CylinderGeometry(0.405, 0.43, 0.2, 40, 1, true), m);
  skirt.position.y = 0.664;
  const g = group(shadowed(top, false, true), shadowed(skirt));
  if (style === "lace") {
    // A scalloped hem.
    const hem = mat("lacehem", () => std("#ffffff", 0.8));
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.03, 8, 6), hem), Math.cos(a) * 0.43, 0.56, Math.sin(a) * 0.43));
      g.children.at(-1).scale.set(1, 0.6, 0.35);
      g.children.at(-1).rotation.y = -a;
    }
  }
  return g;
}

// A pendant over a table, hanging `drop` from the ceiling (no light of its own: the bulb glows).
function tableLamp(style = "base", drop = 1.2) {
  const cord = cyl(0.004, 0.004, drop, mat("cord", () => std("#1d1d1f", 0.6)), 6);
  cord.position.y = -drop / 2; cord.castShadow = false;
  const bulbM = mat("bulb", () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd79a", emissiveIntensity: 6 }));
  let shade;
  if (style === "rattan") {
    shade = lathe([[0.02, 0], [0.06, -0.03], [0.2, -0.17], [0.21, -0.18], [0.02, -0.02]], mat("rattanshade", () => std("#c9a26a", 0.9, 0, { map: clothTex("#c9a26a", "#9a7442", 12), side: THREE.DoubleSide })), 32);
  } else if (style === "glass") {
    shade = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 16), mat("glassball", () => std("#e8f4f0", 0.05, 0, { transparent: true, opacity: 0.35 })));
    shade.position.y = -0.12;
  } else {
    const [tint, rough, metal] = { brass: ["#b89252", 0.3, 0.9], pink: ["#f0c0c8", 0.45, 0] }[style] || ["#f6f3ee", 0.4, 0];
    shade = lathe([[0.02, 0], [0.09, -0.02], [0.15, -0.09], [0.16, -0.15], [0.155, -0.15], [0.02, -0.03]], mat(`domeshade-${tint}`, () => std(tint, rough, metal, { side: THREE.DoubleSide })), 32);
  }
  const holder = group(shade);
  holder.position.y = -drop;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.04, 14, 10), bulbM);
  bulb.position.y = -drop - 0.11;
  return group(cord, holder, bulb);
}

// A cake under a glass dome on a footed plate.
function cakeStand(style = "base") {
  const g = new THREE.Group();
  const plate = mat("cakeplate", () => std("#f6f3ee", 0.25));
  g.add(lathe([[0, 0], [0.08, 0], [0.03, 0.02], [0.025, 0.1], [0.16, 0.11], [0.17, 0.125], [0, 0.12]], plate, 32));
  if (style === "macaron") {
    const colors = ["#f6c6cf", "#c9e4d6", "#fbe3a6", "#d8c8ee", "#f6c6cf", "#c9e4d6"];
    for (let layer = 0; layer < 4; layer++) {
      const r = 0.13 - layer * 0.03, n = Math.max(3, Math.round(r * 50));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + layer;
        const c = colors[(i + layer) % colors.length];
        g.add(at(cyl(0.024, 0.024, 0.026, mat(`macaron-${c}`, () => std(c, 0.6)), 14), Math.cos(a) * r, 0.14 + layer * 0.03, Math.sin(a) * r));
      }
    }
  } else {
    const [sponge, cream, top, bit] = {
      choco: ["#6b4030", "#4a2a1e", "#3a2016", "#f2d17a"], matcha: ["#c9d9a0", "#fff6ee", "#8fae6a", "#f6f3ee"], lemon: ["#f6e6b0", "#fff6ee", "#f6dc6a", "#f2c14e"],
    }[style] || ["#f3dcb0", "#fff6ee", "#f2a7b0", "#d9364a"];
    g.add(at(cyl(0.12, 0.12, 0.1, mat(`sponge-${sponge}`, () => std(sponge, 0.7)), 32), 0, 0.175, 0));
    g.add(at(cyl(0.122, 0.122, 0.012, mat(`cream-${cream}`, () => std(cream, 0.6)), 32), 0, 0.17, 0));
    g.add(at(cyl(0.123, 0.123, 0.02, mat(`icing-${top}`, () => std(top, 0.45)), 32), 0, 0.232, 0));
    const berry = mat(`cakebit-${bit}`, () => std(bit, 0.4));
    for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.add(at(new THREE.Mesh(new THREE.SphereGeometry(0.018, 10, 8), berry), Math.cos(a) * 0.08, 0.255, Math.sin(a) * 0.08)); }
  }
  const dome = lathe([[0.165, 0], [0.165, 0.18], [0.14, 0.28], [0.08, 0.33], [0, 0.345]], mat("cakedome", () => std("#eef6f4", 0.04, 0, { transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false })), 32);
  dome.position.y = 0.12; dome.castShadow = false;
  g.add(dome, at(new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8), mat("domeknob", () => std("#c9a25a", 0.3, 0.8))), 0, 0.47, 0));
  return g;
}

// A leaning A-frame ladder with small pots on its steps.
function plantLadder(woodColor = "#a07850") {
  const wood = mat(`ladder-${woodColor}`, () => std(woodColor, 0.6));
  const g = new THREE.Group();
  g.add(contact(0.35, 0.3, 0.25));
  for (const x of [-0.3, 0.3]) for (const z of [-0.22, 0.22]) {
    const leg = rbox(0.04, 1.25, 0.04, 0.01, wood);
    leg.position.set(x, 0.6, z * 0.55);
    leg.rotation.x = z > 0 ? -0.18 : 0.18;
    g.add(leg);
  }
  const pots = ["#d7cbb8", "#c0704a", "#e9e3d8", "#9cc7b4", "#f0c0c8"];
  for (let i = 0; i < 3; i++) {
    const y = 0.32 + i * 0.36, depth = 0.2 - i * 0.045;
    for (const side of [-1, 1]) {
      g.add(at(rbox(0.64, 0.025, 0.09, 0.006, wood), 0, y, side * depth));
      if (i < 2 || side > 0) g.add(at(smallPot(i * 2 + side + 3, pots[(i * 2 + (side > 0 ? 1 : 0)) % pots.length]), (side * 0.13), y + 0.012, side * depth));
    }
  }
  return g;
}

// A bucket by the door with three closed umbrellas.
function umbrellaStand(style = "base") {
  const g = new THREE.Group();
  g.add(contact(0.18));
  g.add(at(cyl(0.12, 0.11, 0.38, mat("umbrellabucket", () => std("#3a3a3e", 0.4, 0.6)), 24), 0, 0.19, 0));
  const colors = {
    yellow: ["#f2c14e", "#f6d26a", "#e9a83a"], clear: ["#dfe7ea", "#e8eef0", "#d6e2e6"], pink: ["#f0b8c4", "#f6d6dc", "#e59aa6"], navy: ["#3d4f73", "#f4efe6", "#2f3b55"],
  }[style] || ["#d9455a", "#2f3b55", "#d9455a"];
  const clear = style === "clear";
  colors.forEach((c, i) => {
    const u = new THREE.Group();
    const canopy = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.62, 8), mat(`umbrella-${c}`, () => std(c, clear ? 0.1 : 0.7, 0, clear ? { transparent: true, opacity: 0.55 } : {})));
    canopy.rotation.x = Math.PI; canopy.position.y = 0.42;
    const shaft = cyl(0.007, 0.007, 0.2, mat("steel", () => std("#d8d8dc", 0.22, 1)), 6);
    shaft.position.y = 0.82;
    const handle = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.01, 8, 16, Math.PI), mat("umbrellahandle", () => std("#6b4a33", 0.5)));
    handle.position.set(0.035, 0.92, 0); handle.rotation.z = 0;
    u.add(canopy, shaft, handle);
    u.position.set((i - 1) * 0.05, 0.05, (i % 2) * 0.04 - 0.02);
    u.rotation.set((i - 1) * 0.12, i * 1.3, (i - 1) * -0.15);
    g.add(u);
  });
  return g;
}

// A fireplace with a mantel, logs and a flickering fire (built facing +z).
function fireplace(style = "base") {
  const g = new THREE.Group();
  const tile = { white: ["#f4efe6", "#d9cfc0"], green: ["#6f9a84", "#e6dccb"] }[style];
  const bodyM = style === "marble" ? mat("fpmarble", () => std("#ffffff", 0.2, 0, { map: marble().map }))
    : style === "iron" ? mat("fpiron", () => std("#2e2e33", 0.45, 0.6))
    : tile ? mat(`fptile-${style}`, () => std("#ffffff", 0.3, 0, { map: paint(256, 256, (c, w, h) => {
      c.fillStyle = tile[1]; c.fillRect(0, 0, w, h);
      for (let row = 0; row < 8; row++) for (let col = 0; col < 8; col++) { c.fillStyle = tile[0]; c.globalAlpha = 0.9 + ((row * 5 + col * 3) % 4) * 0.035; c.fillRect(col * 32 + 2, row * 32 + 2, 28, 28); }
      c.globalAlpha = 1;
    }) }))
    : mat("fpbrick", () => std("#ffffff", 0.85, 0, { map: paint(256, 256, (c, w, h) => {
      c.fillStyle = "#d9cbb8"; c.fillRect(0, 0, w, h);
      for (let row = 0; row < 12; row++) for (let col = -1; col < 6; col++) {
        c.fillStyle = ["#a8553d", "#b5634a", "#9a4a35"][(row * 3 + col + 9) % 3];
        c.fillRect(col * 48 + (row % 2) * 24 + 2, row * 21 + 2, 44, 17);
      }
    }) }));
  g.add(at(rbox(1.1, 1.05, 0.34, 0.02, bodyM), 0, 0.525, 0));
  g.add(at(rbox(1.3, 0.06, 0.42, 0.015, mat(style === "iron" ? "fpmantel-dark" : "fpmantel", () => std(style === "iron" ? "#1d1d20" : "#6b4a33", 0.5))), 0, 1.08, 0.03));
  const hole = rbox(0.62, 0.55, 0.06, 0.04, mat("firebox", () => std("#1a1412", 0.9)));
  g.add(at(hole, 0, 0.36, 0.15));
  const logs = mat("logs", () => std("#5a3a28", 0.9));
  for (const [x, r] of [[-0.1, 0.3], [0.1, -0.3]]) { const l = cyl(0.04, 0.04, 0.4, logs, 10); l.rotation.set(0, r, Math.PI / 2); l.position.set(x * 0.3, 0.14, 0.2); g.add(l); }
  const flameM = mat("flame", () => new THREE.MeshStandardMaterial({ color: "#ffb347", emissive: "#ff8a2c", emissiveIntensity: 3, transparent: true, opacity: 0.9 }));
  const flames = [];
  for (const [x, s] of [[-0.08, 1], [0.06, 0.8], [0, 1.2]]) {
    const f = new THREE.Mesh(new THREE.ConeGeometry(0.06 * s, 0.22 * s, 10), flameM);
    f.position.set(x, 0.24 + 0.05 * s, 0.21);
    f.castShadow = false;
    g.add(f); flames.push(f);
  }
  const light = new THREE.PointLight("#ff9a4a", 1.4, 3, 1.6);
  light.position.set(0, 0.4, 0.5);
  g.add(light);
  // On the mantel: two candles and a little frame.
  const wax = mat("candle", () => std("#fbf3e4", 0.6));
  for (const x of [-0.45, -0.33]) g.add(at(cyl(0.025, 0.025, 0.12 + (x > -0.4 ? 0.05 : 0), wax, 12), x, 1.17 + (x > -0.4 ? 0.025 : 0), 0.05));
  g.add(at(rbox(0.22, 0.26, 0.03, 0.008, mat("goldframe", () => std("#c9a25a", 0.3, 0.8))), 0.32, 1.24, -0.02));
  g.userData.flames = flames;
  return g;
}

// Two soft bean bags round a low pouf (built facing +z).
function beanbags(style = "base") {
  const [c1, c2, floor] = {
    mint: ["#9cc7b4", "#5e8f7a", "#f2ede4"], lavender: ["#b39ddb", "#f0b8c4", "#f6efe6"], pink: ["#f0b8c4", "#e59aa6", "#f6efe6"], gray: ["#9aa0a6", "#c9cdd2", "#efe9df"],
  }[style] || ["#d9a441", "#c0704a", "#efe4cf"];
  const g = new THREE.Group();
  g.add(contact(0.75, 0.5, 0.22));
  const rug = new THREE.Mesh(new THREE.CircleGeometry(0.72, 40), mat(`bbrug-${floor}`, () => std(floor, 0.95)));
  rug.rotation.x = -Math.PI / 2; rug.position.y = 0.008; rug.receiveShadow = true;
  g.add(rug);
  [[-0.42, 0.4, c1], [0.42, -0.4, c2]].forEach(([x, ry, c]) => {
    const bag = new THREE.Group();
    bag.add(at(ellipsoid(0.32, 0.2, 0.3, mat(`beanbag-${c}`, () => std(c, 0.95)), 20), 0, 0.18, 0));
    bag.add(at(ellipsoid(0.26, 0.22, 0.12, mat(`beanbag-${c}`, () => std(c, 0.95)), 20), 0, 0.33, -0.2));
    bag.position.x = x; bag.rotation.y = ry;
    g.add(bag);
  });
  g.add(at(cyl(0.16, 0.16, 0.2, mat("pouf", () => std("#c9a26a", 0.95, 0, { map: clothTex("#c9a26a", "#a07a44", 16) })), 24), 0, 0.1, 0.35));
  g.add(at(cup("#f6f3ee"), 0.04, 0.2, 0.35));
  return g;
}

// Three small frames hung together: coffee drawings, botanical prints or animal portraits (built facing +z).
function gallery(theme = "base") {
  const draw = (kind, i) => paint(160, 200, (c, w, h) => {
    const bg = { base: ["#f3e6d0", "#efe0c4", "#f6ead8"], plant: ["#eef3ea", "#f4f0e4", "#e8f0e6"], animal: ["#fbefd8", "#e8f0f6", "#fbe3e6"],
      sea: ["#e6f1f6", "#f4efe4", "#dcecf4"], fruit: ["#fbf1e4", "#f6efe6", "#fdf3e0"] }[kind][i];
    c.fillStyle = bg; c.fillRect(0, 0, w, h);
    if (kind === "sea") {
      c.fillStyle = "#5e97bf"; c.fillRect(0, h * 0.6, w, h * 0.4);
      c.fillStyle = "#8cbbd8"; for (let k = 0; k < 4; k++) c.fillRect(14 + k * 36, h * (0.68 + (k % 2) * 0.08), 22, 4);
      if (i === 0) { c.fillStyle = "#f2c14e"; c.beginPath(); c.arc(w * 0.5, h * 0.36, 26, 0, Math.PI * 2); c.fill(); }
      else if (i === 1) { c.fillStyle = "#fdfaf3"; c.beginPath(); c.moveTo(w * 0.5, h * 0.58); c.lineTo(w * 0.5, h * 0.2); c.lineTo(w * 0.72, h * 0.58); c.fill(); c.fillStyle = "#b8453a"; c.fillRect(w * 0.34, h * 0.58, w * 0.42, 9); }
      else { c.fillStyle = "#e9dcc8"; c.beginPath(); c.ellipse(w * 0.5, h * 0.62, 60, 14, 0, 0, Math.PI * 2); c.fill(); c.fillStyle = "#5f9a5a"; c.fillRect(w * 0.5 - 3, h * 0.3, 6, 56); for (const s of [-1, 1]) { c.beginPath(); c.ellipse(w * 0.5 + s * 22, h * 0.3, 26, 8, s * 0.4, 0, Math.PI * 2); c.fill(); } }
    } else if (kind === "fruit") {
      const fruit = [["#e0607a", "#5f9a5a"], ["#f2c14e", "#5f9a5a"], ["#f08a5c", "#4f7a45"]][i];
      c.fillStyle = fruit[0]; c.beginPath(); c.arc(w / 2, h * 0.56, 40, 0, Math.PI * 2); c.fill();
      c.fillStyle = "rgba(255,255,255,0.35)"; c.beginPath(); c.arc(w / 2 - 14, h * 0.5, 10, 0, Math.PI * 2); c.fill();
      c.fillStyle = fruit[1]; c.beginPath(); c.ellipse(w / 2 + 14, h * 0.33, 16, 7, -0.5, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#6b4a33"; c.fillRect(w / 2 - 2, h * 0.3, 4, 18);
    } else if (kind === "plant") {
      c.strokeStyle = "#4f7a45"; c.lineWidth = 4;
      c.beginPath(); c.moveTo(w / 2, h * 0.9); c.lineTo(w / 2, h * 0.2); c.stroke();
      c.fillStyle = ["#5f9a5a", "#7fa58c", "#4f7a45"][i];
      for (let k = 0; k < 5; k++) for (const s of [-1, 1]) { c.beginPath(); c.ellipse(w / 2 + s * 22, h * (0.3 + k * 0.12), 22, 9, s * 0.5, 0, Math.PI * 2); c.fill(); }
    } else if (kind === "animal") {
      const fur = ["#e9dcc8", "#a3a3a6", "#9a6c4a"][i];
      c.fillStyle = fur;
      c.beginPath(); c.arc(w / 2, h * 0.55, 46, 0, Math.PI * 2); c.fill();
      c.beginPath(); c.moveTo(w / 2 - 44, h * 0.42); c.lineTo(w / 2 - 30, h * 0.22); c.lineTo(w / 2 - 12, h * 0.38); c.fill();
      c.beginPath(); c.moveTo(w / 2 + 44, h * 0.42); c.lineTo(w / 2 + 30, h * 0.22); c.lineTo(w / 2 + 12, h * 0.38); c.fill();
      c.fillStyle = "#2a211d"; c.beginPath(); c.arc(w / 2 - 16, h * 0.53, 5, 0, Math.PI * 2); c.arc(w / 2 + 16, h * 0.53, 5, 0, Math.PI * 2); c.fill();
      c.fillStyle = "#c98b86"; c.beginPath(); c.arc(w / 2, h * 0.6, 5, 0, Math.PI * 2); c.fill();
    } else {
      c.fillStyle = "#6b4030";
      if (i === 1) { c.beginPath(); c.ellipse(w / 2, h / 2, 34, 50, 0.3, 0, Math.PI * 2); c.fill(); c.strokeStyle = "#f3e6d0"; c.lineWidth = 5; c.beginPath(); c.moveTo(w / 2 - 6, h / 2 - 44); c.quadraticCurveTo(w / 2 + 14, h / 2, w / 2 + 4, h / 2 + 44); c.stroke(); }
      else {
        c.fillStyle = "#fffaf1"; c.fillRect(w / 2 - 36, h * 0.45, 72, 56); c.strokeStyle = "#6b4030"; c.lineWidth = 6; c.strokeRect(w / 2 - 36, h * 0.45, 72, 56);
        c.beginPath(); c.arc(w / 2 + 40, h * 0.58, 14, -Math.PI / 2, Math.PI / 2); c.stroke();
        c.strokeStyle = "#b99a7a"; c.lineWidth = 4; for (const dx of [-14, 0, 14]) { c.beginPath(); c.moveTo(w / 2 + dx, h * 0.4); c.quadraticCurveTo(w / 2 + dx + 10, h * 0.32, w / 2 + dx, h * 0.24); c.stroke(); }
      }
    }
  });
  const frameM = mat("galleryframe", () => std("#2a211d", 0.5));
  const g = new THREE.Group();
  [[-0.17, 0.32, 0.26, 0.32], [0.17, 0.36, 0.26, 0.32], [0, -0.06, 0.52, 0.36]].forEach(([x, y, w, h], i) => {
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.06, h - 0.06), std("#ffffff", 0.85, 0, { map: draw(theme, i) }));
    pic.position.set(x, y, 0.016);
    g.add(at(rbox(w, h, 0.025, 0.006, i === 2 ? mat("goldframe", () => std("#c9a25a", 0.3, 0.8)) : frameM), x, y, 0), pic);
  });
  return g;
}

// A round cushion with a cat curled up on it.
function catBed(style = "base") {
  const m = mat(`catbed-${style}`, () => style === "check" ? std("#ffffff", 0.95, 0, { map: clothTex("#f4efe6", "#7f93a6", 8) })
    : std({ pink: "#f0c0c8", mint: "#a8d4c4", gray: "#b9bec4" }[style] || "#efe4cf", 0.95));
  const g = new THREE.Group();
  g.add(contact(0.36));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.09, 12, 32), m);
  rim.rotation.x = Math.PI / 2; rim.position.y = 0.09; rim.castShadow = true;
  g.add(rim, at(cyl(0.27, 0.28, 0.06, m, 32), 0, 0.03, 0));
  const kitty = animal({ kind: style === "pink" || style === "mint" ? "graycat" : "cat", sit: true, seed: style === "check" || style === "gray" ? 61 : 58 });
  kitty.scale.setScalar(0.38);
  kitty.position.set(0, 0.06, 0);
  kitty.rotation.y = 0.6;
  g.add(kitty);
  return g;
}

// A standing A-frame board: today's menu in chalk, a whiteboard in marker, or a cork board with notes.
function easel(style = "base") {
  const art = paint(256, 320, (c, w, h) => {
    if (style === "cork") {
      c.fillStyle = "#c9a06a"; c.fillRect(0, 0, w, h);
      c.fillStyle = "rgba(120,80,40,0.25)"; for (let i = 0; i < 400; i++) c.fillRect((i * 97) % w, (i * 53) % h, 2, 2);
      [["#fff7c2", 24, 26, -0.08], ["#ffd6de", 130, 40, 0.1], ["#d8f0e0", 40, 160, 0.06], ["#ffffff", 136, 170, -0.05]].forEach(([col, x, y, r]) => {
        c.save(); c.translate(x + 45, y + 50); c.rotate(r); c.fillStyle = col; c.fillRect(-45, -50, 90, 100);
        c.fillStyle = "#8a6a4a"; for (let k = 0; k < 3; k++) c.fillRect(-32, -24 + k * 18, 64 - k * 12, 5);
        c.fillStyle = "#d9455a"; c.beginPath(); c.arc(0, -42, 6, 0, Math.PI * 2); c.fill(); c.restore();
      });
      return;
    }
    const white = style === "white" || style === "pink";
    c.fillStyle = { white: "#f6f3ee", pink: "#f8e1e6", navy: "#2f3b55" }[style] || "#2f3b33"; c.fillRect(0, 0, w, h);
    c.fillStyle = style === "pink" ? "#c9566e" : white ? "#3f7fa8" : "#f6f3ee";
    c.font = "700 34px sans-serif"; c.textAlign = "center"; c.fillText("MENU", w / 2, 56);
    const inks = style === "pink" ? ["#c9566e", "#8a5a3c", "#5e8f7a"] : white ? ["#d9455a", "#2f7a4e", "#3b2a1e"] : ["#f2d17a", "#f6c6cf", "#c9e4d6"];
    for (let i = 0; i < 4; i++) {
      c.fillStyle = inks[i % 3];
      c.fillRect(34, 96 + i * 50, 120, 9);
      c.fillRect(190, 96 + i * 50, 34, 9);
    }
    c.strokeStyle = inks[0]; c.lineWidth = 4; c.beginPath(); c.arc(w / 2, 300, 14, Math.PI, 0); c.stroke();
  });
  const wood = mat("easelwood", () => std("#8a5a3c", 0.6));
  const g = new THREE.Group();
  g.add(contact(0.32, 0.22, 0.22));
  const board = group(at(rbox(0.62, 0.8, 0.03, 0.01, wood), 0, 0, 0), at(new THREE.Mesh(new THREE.PlaneGeometry(0.54, 0.7), std("#ffffff", white0(style) ? 0.3 : 0.9, 0, { map: art })), 0, 0, 0.017));
  board.position.set(0, 0.62, 0.12);
  board.rotation.x = -0.2;
  g.add(board);
  const back = rbox(0.05, 1.1, 0.03, 0.01, wood);
  back.position.set(0, 0.52, -0.16); back.rotation.x = 0.3;
  g.add(back);
  for (const x of [-0.28, 0.28]) { const leg = rbox(0.04, 1.15, 0.03, 0.01, wood); leg.position.set(x, 0.55, 0.08); leg.rotation.x = -0.2; g.add(leg); }
  return g;
}

const white0 = (style) => style === "white" || style === "pink";

// Interior styles (data.js DECOR[].styles): what each style changes in its piece's builder. A missing entry is the
// builder's own default (the first style), and pieces with their own named looks get the style id itself.
const STYLES = Object.fromEntries(DECOR.filter((item) => item.styles).map((item) => [item.id, item.styles.map(([id]) => id)]));
const LOOK = {
  "sill-plants": { terra: ["#c0704a", "#b5643f", "#d08a5f"], pastel: ["#f0c0c8", "#bfe0d0", "#f6e0a0"], mint: ["#a8d4c4", "#bfe0d0", "#9cc7b4"], navy: ["#3d4f73", "#5a6d91", "#4a5d84"] },
  "string-lights": { color: ["#ff8a8a", "#8ad0ff", "#9be29b", "#ffd36a"], star: ["#e8f0ff", "#fff6e0", "#dfe9ff"], pink: ["#ffb3c8", "#ffd0dc", "#ff9fb8"], gold: ["#ffc34d", "#ffb52e", "#ffd98a"] },
  "floor-lamp": { black: { metal: "#2a2a2e", metalness: 0.5, shade: "#f6f3ee" }, wood: { metal: "#a07850", metalness: 0, shade: "#e3ecd9" },
    white: { metal: "#efe9df", metalness: 0, shade: "#f6e7d0" }, sage: { metal: "#7f9a86", metalness: 0, shade: "#f4efe6" } },
  "hanging-plants": { macrame: { pot: "#e9dcc6", net: true }, terra: { pot: "#c0704a" }, white: { pot: "#f6f3ee" }, mint: { pot: "#cfe5d8", net: true } },
  "table-flowers": { sunflower: ["#f2c14e", "#f0b43a", "#f6cf5a", "#e9a83a"], lavender: ["#b39ddb", "#9f86cc", "#c8b6e6", "#f4f1ea"],
    tulip: ["#e0607a", "#f08a9a", "#f6c6cf", "#e9a6a0"], white: ["#fbf7ee", "#f4efe6", "#ffffff", "#efe9df"] },
  "mug-shelf": {
    white: { wood: "#efe9df", mugs: ["#f6f3ee", "#dfe7ea", "#f6f3ee", "#e9e2d6", "#f6f3ee", "#dfe7ea"] },
    blue: { wood: "#5a7fa8", mugs: ["#f6f3ee", "#2f4a6a", "#f2c14e", "#f6f3ee", "#9fc2e0", "#e9e2d6"] },
    pink: { wood: "#f0c0c8", mugs: ["#f6f3ee", "#e0607a", "#f6f3ee", "#fbe3a6", "#c9e4d6", "#f6c6cf"] },
    black: { wood: "#2e2e33", mugs: ["#f6f3ee", "#c9a25a", "#e9e2d6", "#3a3a3e", "#f6f3ee", "#b8453a"] },
  },
  "wall-clock": { white: "#f2ede4", gold: "#c9a25a", mint: "#9cc7b4", black: "#2e2e33" },
  curtains: { sage: ["#b5cdb5", "#a3bea3", "#5e7c69"], rose: ["#f0c0c6", "#e5aab2", "#b8453a"], mustard: ["#ecc77a", "#e0b45e", "#9a6a2a"], navy: ["#6b7fa3", "#5a6d91", "#c9a25a"] },
  "record-player": { cream: "#efe4cf", red: "#b8453a", mint: "#9cc7b4", black: "#2e2e33" },
  mirror: { black: { metal: "#2a2a2e", metalness: 0.5 }, pearl: { metal: "#f2ede4", metalness: 0 }, rose: { metal: "#e0a08a", metalness: 0.9 }, wood: { metal: "#a07850", metalness: 0 } },
  bookshelf: { white: "#efe9df", mint: "#9cc7b4", black: "#3a3a3e", pink: "#f0c0c8" },
  sofa: { mustard: ["#e0ae4c", "#cf9c3a"], pink: ["#eaa6b1", "#dc909d"], navy: ["#4a5d84", "#3d4f73"], terra: ["#c97a5a", "#b86a4a"], cream: ["#efe4cf", "#e3d6bd"] },
  "neon-sign": { love: ["Love", "#ff6fae", "#ffb3d6"], open: ["Open", "#5ec4ff", "#b3e4ff"], hello: ["Hello", "#6fdc96", "#c4f5d6"], sweet: ["Sweet", "#b98cff", "#e4d3ff"] },
  piano: { white: "#f2ede4", wood: "#8a5a3c", red: "#6e2a2a", mint: "#9cc7b4" },
  aquarium: { wood: "#8a5a3c", mint: "#a8d4c4", pink: "#f0c0c8", black: "#2e2e33" },
  bunting: { pastel: ["#f6c6cf", "#c9e4d6", "#fbe3a6", "#cfe0f6", "#f3d6c0"], cherry: ["#d9455a", "#fff4ee"], mint: ["#a8d4c4", "#f4efe6", "#cfe5d8"], autumn: ["#c0704a", "#e0ae4c", "#8a5a3c", "#a8553d", "#d9a441"] },
  painting: { sea: "sea", flower: "flower", night: "night", forest: "forest" },
  "xmas-tree": {
    snow: { fir: "#dfe9e6", balls: ["#5ea9d6", "#c9d6e6", "#ffffff", "#9fc2e0"], pot: "#e9e3d8" },
    pink: { fir: "#efb6c2", balls: ["#ffffff", "#f2c14e", "#e0607a", "#c98fb8"], pot: "#f4efe6" },
    gold: { fir: "#2f5d3f", balls: ["#e2b54a", "#f6efe0", "#c9a25a", "#f2d17a"], pot: "#efe4cf" },
    blue: { fir: "#2f5d3f", balls: ["#ffffff", "#9fc2e0", "#5ea9d6", "#c9d6e6"], pot: "#2f3b55" },
  },
  "cat-tower": { pink: { pad: "#f0c0c8", cat: "cat" }, gray: { pad: "#9aa0a6", cat: "cat" }, mint: { pad: "#a8d4c4", cat: "graycat" }, cream: { pad: "#efe4cf", cat: "cat" } },
  teddy: { pastel: ["#f0c0c8", "#cfe0f6", "#fbe3a6", "#c9e4d6"], white: ["#f4efe6", "#ece4d6", "#f8f4ec", "#efe6d8"],
    gray: ["#9aa0a6", "#c9cdd2", "#7a7f86", "#f0c0c8"], honey: ["#d9a441", "#e9c27a", "#b9873a", "#f6dfa0"] },
  chandelier: { black: { metal: "#2a2a2e", metalness: 0.5 }, silver: { metal: "#cfd3d8", metalness: 1 }, rose: { metal: "#e0a08a", metalness: 0.9 }, white: { metal: "#f2ede4", metalness: 0 } },
  trophy: { silver: "#d0d4da", rose: "#e0a08a", bronze: "#b8804a", jade: "#6fb08c" },
  "plant-ladder": { white: "#efe9df", black: "#2e2e33", mint: "#9cc7b4", pink: "#f0c0c8" },
};

// ---------- staff who move about and work ----------

// From the deck to the floor: along the lane, past the bar's right end, down the step.
const DECK_EXIT = [new THREE.Vector3(BAR_R + 0.32, 0, LANE_Z), new THREE.Vector3(BAR_R + 0.32, 0, BAR_Z + 0.6)];
const FLOOR_HOME = new THREE.Vector3(BAR_R + 1.9, 0, BAR_Z + 1.7);
const BREW = Object.values(STATION).filter((st) => st.brew);
const IDLE = Object.values(STATION).filter((st) => !st.register && !st.handoff);

export class StaffCrew {
  constructor(pieces, flow) {
    this.flow = flow;
    this.t = 0;
    this.talk = () => false;
    this.members = pieces.filter((p) => p.object.userData.role).map((p) => {
      const fig = p.object;
      const m = { fig, role: fig.userData.role, home: fig.position.clone(), face: fig.rotation.y, state: "rest", wait: 1 + Math.random() * 3, path: [], station: null, was: false };
      m.cup = fig.userData.rig.hold(heldCup());
      if (m.role !== "floor") m.station = Object.values(STATION).filter((st) => st.z === STAFF_Z).reduce((best, st) => (Math.abs(st.x - fig.position.x) < Math.abs(best.x - fig.position.x) ? st : best));
      return m;
    });
    MOVERS.push(...this.members);
  }

  onDeck(m) { return m.fig.position.x <= PLATFORM.x1 + 0.05 && m.fig.position.z <= PLATFORM.z1 + 0.05; }
  active() { return this.members.filter((m) => m.fig.visible); }
  atRegister() { return this.active().find((m) => m.station?.register && m.state === "work" && this.onDeck(m)) || null; }
  speaker() { return this.atRegister()?.fig || this.active().find((m) => m.role === "cashier")?.fig || this.active()[0]?.fig || null; }
  taken(m) { return new Set(this.active().filter((o) => o !== m && o.station).map((o) => o.station)); }

  // Walk on the deck: back to the lane, along it, and forward to the spot (coming up from the floor first if needed).
  goStation(m, station, then = "work") {
    const pos = m.fig.position;
    const path = [];
    if (!this.onDeck(m)) path.push(DECK_EXIT[1].clone(), DECK_EXIT[0].clone());
    else if (Math.abs(pos.z - LANE_Z) > 0.08 && Math.abs(pos.x - station.x) > 0.1) path.push(new THREE.Vector3(pos.x, 0, LANE_Z));
    if (Math.abs(pos.x - station.x) > 0.1 || !this.onDeck(m)) path.push(new THREE.Vector3(station.x, 0, LANE_Z));
    path.push(new THREE.Vector3(station.x, 0, station.z));
    m.station = station;
    m.path = path;
    m.state = "walk";
    m.then = then;
  }

  // Walk out onto the floor to a spot (via the gap at the bar's end).
  goFloor(m, spot, then) {
    const path = [];
    let from = m.fig.position;
    if (this.onDeck(m)) {
      if (Math.abs(from.z - LANE_Z) > 0.08) path.push(new THREE.Vector3(from.x, 0, LANE_Z));
      path.push(DECK_EXIT[0].clone(), DECK_EXIT[1].clone());
      from = DECK_EXIT[1];
    }
    // Already (almost) there: no shuffle step that would turn them round; they just turn to the new spot's direction.
    if (!path.length && Math.hypot(spot.x - from.x, spot.z - from.z) < 0.3) path.length = 0;
    else path.push(...route(from, [spot]));
    m.station = null;
    m.path = path;
    m.state = "walk";
    m.then = then;
  }

  pickStation(m, list) {
    const taken = this.taken(m);
    const open = list.filter((st) => !taken.has(st) && st !== m.station);
    return open.length ? open[Math.floor(Math.random() * open.length)] : null;
  }

  // A spot beside a table (not behind a chair), facing the table.
  // A place to stand right at a table's edge: not on a chair, not in a guest, not against a wall or other furniture,
  // as close as possible to `seat` (beside the guest being served), facing the middle of the table.
  besideTable(table, seat) {
    const centre = table.position;
    const chairs = this.flow.seats.filter((s2) => s2.table === table).map((s2) => s2.pos);
    const obs = NAV.obstacles().filter((o) => Math.hypot(o.x - centre.x, o.z - centre.z) > 0.7);
    const people = this.flow.pool.filter((c) => c.fig.visible && c.state === "sit" && c.seat?.table !== table).map((c) => c.fig.position);
    const ok = (p) => Math.abs(p.x) < W / 2 - 0.35 && Math.abs(p.z) < D / 2 - 0.35 && p.z > BAR_Z + 0.6
      && !chairs.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < 0.5)
      && !people.some((c) => Math.hypot(p.x - c.x, p.z - c.z) < 0.5)
      && !obs.some((o) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < (o.r + 0.18) ** 2);
    const base = seat ? Math.atan2(seat.pos.x - centre.x, seat.pos.z - centre.z) : 0;
    let best = null;
    for (let i = 0; i < 24; i++) {
      const a = base + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 12);
      const spot = new THREE.Vector3(centre.x + Math.sin(a) * 0.58, 0, centre.z + Math.cos(a) * 0.58);
      if (!ok(spot)) continue;
      // Beside the guest is better than straight across or right on top of their chair.
      const off = Math.abs(Math.atan2(Math.sin(a - base), Math.cos(a - base)));
      const score = seat ? Math.abs(off - Math.PI / 2) : 0;
      if (!best || score < best.score) best = { spot, score, face: Math.atan2(centre.x - spot.x, centre.z - spot.z) };
      if (!seat) break;
    }
    return best && { spot: best.spot, face: best.face };
  }

  // Something to do on the floor: bring a treat to a seated guest, or wipe an empty table.
  floorJob(m) {
    const guests = this.flow.pool.filter((c) => c.state === "sit" && !c.served && !c.seat?.up && c.wait > 6);
    if (guests.length && Math.random() < 0.7) {
      const guest = guests[Math.floor(Math.random() * guests.length)];
      guest.served = true;
      const place = this.besideTable(guest.seat.table, guest.seat);
      if (!place) return false;
      const { spot, face } = place;
      m.job = { kind: "deliver", guest, face };
      m.cup.visible = true;
      this.goFloor(m, spot, "job");
      return true;
    }
    const messy = (table) => this.flow.seats.some((seat) => seat.table === table && seat.leftAt != null);
    const tables = [...new Set(this.flow.seats.filter((seat) => !seat.up).map((seat) => seat.table))].filter((table) => table.visible
      && !this.flow.seats.some((seat) => seat.table === table && seat.taken)
      && !this.active().some((o) => o.job?.table === table) && (messy(table) || !(this.t - (table.userData.wipedAt ?? -99) < 60)));
    if (tables.length) {
      // Tables with empty cups left on them come first.
      const dirty = tables.filter(messy);
      const table = (dirty.length ? dirty : tables)[Math.floor(Math.random() * (dirty.length || tables.length))];
      const place = this.besideTable(table, this.flow.seats.find((seat) => seat.table === table));
      if (!place) return false;
      const { spot, face } = place;
      m.job = { kind: "wipe", face, table };
      table.userData.wipedAt = this.t;
      this.goFloor(m, spot, "job");
      return true;
    }
    return false;
  }

  brewSound(station) {
    if (station === STATION.espresso) this.sfx?.("espresso");
    else if (station === STATION.grinder) this.sfx?.("grind");
    else this.sfx?.("pour");
  }

  decide(m) {
    const queue = this.flow.queue.length > 0;
    const register = this.active().find((o) => o.station?.register);
    if (m.role !== "floor") {
      // Someone always heads for the register when guests are waiting.
      if (queue && !register && (m.role === "cashier" || !this.active().some((o) => o.role === "cashier"))) { this.goStation(m, STATION.till); return; }
      if (m.station?.register && queue) { m.state = "work"; m.wait = 1.5; return; }
      // Make the next drink someone ordered: brew it, then hand it over at the end of the bar.
      const order = this.flow.orders.find((o) => !o.taken && !o.ready);
      if (order && (m.role === "bar" || !queue)) {
        const free = BREW.filter((st) => !this.taken(m).has(st));
        if (free.length) {
          order.taken = m;
          m.order = order;
          const near = free.reduce((a, b) => (Math.abs(a.x - m.fig.position.x) <= Math.abs(b.x - m.fig.position.x) ? a : b));
          if (near === m.station && m.state === "work" && Math.abs(m.fig.position.x - near.x) < 0.1) { m.state = "brew"; m.wait = 2 + Math.random(); this.brewSound(m.station); }
          else this.goStation(m, near, "brew");
          return;
        }
      }
      if (m.role === "cashier" && !queue && Math.random() < 0.25 && !this.active().some((o) => o.role === "floor") && this.floorJob(m)) return;
    } else {
      if (Math.random() < 0.75 && this.floorJob(m)) return;
      this.goFloor(m, FLOOR_HOME.clone().add(new THREE.Vector3((Math.random() - 0.5) * 1.8, 0, (Math.random() - 0.5) * 1.2)), "rest");
      return;
    }
    // Nothing waiting: busy hands somewhere else on the deck now and then.
    const station = Math.random() < 0.7 ? this.pickStation(m, IDLE) : null;
    if (station) this.goStation(m, station);
    else if (m.station && this.onDeck(m)) { m.state = "work"; m.wait = 2 + Math.random() * 3; }
    else { const st = this.pickStation(m, IDLE); if (st) this.goStation(m, st); else { m.state = "rest"; m.wait = 1.5; } }
  }

  update(t, dt) {
    this.t = t;
    // Now and then two of the staff chat.
    this.chatAt ??= t + 18;
    if (t > this.chatAt) {
      this.chatAt = t + 22 + Math.random() * 26;
      const crew = this.active().filter((m) => m.state !== "walk");
      if (crew.length >= 2) {
        const a = pick(crew), b = pick(crew.filter((m) => m !== a));
        const [x, y] = say(LINES.crew);
        if (this.talk(a.fig, x, { kind: "staff" })) this.talk(b.fig, y, { delay: 1.9, force: true, kind: "staff" });
      }
    }
    // Orders whose guest has gone are dropped.
    this.flow.orders = this.flow.orders.filter((o) => o.guest.state === "queue" || o.guest.state === "pickup" || o.guest.state === "shuffle");
    for (const m of this.members) {
      const fig = m.fig;
      if (!fig.visible) { if (m.order) m.order.taken = null; m.order = null; m.was = false; continue; }
      if (!m.was) { // just hired (or shown again): start at home
        m.was = true;
        fig.position.copy(m.home);
        m.state = "rest"; m.wait = 0.5 + Math.random() * 2; m.path = []; m.job = null; m.order = null;
        m.cup.visible = false;
      }
      if (m.order && !this.flow.orders.includes(m.order)) { m.order = null; m.cup.visible = false; if (m.state === "brew" || m.state === "hand" || m.then === "brew" || m.then === "hand") { m.state = "rest"; m.wait = 0.3; } }
      m.walking = false;
      m.working = null;
      if (m.state === "walk") {
        if (walkStep(m, dt, WALK_SPEED * 1.15)) {
          if (m.then === "work") { m.state = "work"; m.face = m.station.face; m.wait = m.station.register ? 1.5 : 2.5 + Math.random() * 3.5; }
          else if (m.then === "brew") { m.state = "brew"; m.face = m.station.face; m.wait = 2 + Math.random() * 1.4; this.brewSound(m.station); }
          else if (m.then === "hand") { m.state = "hand"; m.face = m.station.face; m.wait = 1.1; }
          else if (m.then === "job") { m.state = "job"; m.face = m.job.face; m.wait = m.job.kind === "wipe" ? 4.5 + Math.random() * 1.5 : 2.4; }
          else { m.state = "rest"; m.wait = m.role === "floor" ? 5 + Math.random() * 4 : 2 + Math.random() * 3; m.face = Math.PI * 0.85; }
        }
      } else if (m.state === "work") {
        m.working = m.station?.work || "reach";
        if (m.station?.register && !this.flow.queue.length) m.working = null;
        m.wait -= dt;
        if (m.wait <= 0) {
          if (!m.station?.register && Math.random() < 0.06) this.talk(fig, say(LINES.work), { kind: "work" });
          this.decide(m);
        }
      } else if (m.state === "brew") {
        m.working = "brew";
        m.wait -= dt;
        if (m.wait <= 0) {
          // Drink made: carry it to the hand-off spot (or wait a moment if someone is standing there).
          if (this.taken(m).has(STATION.handoff)) m.wait = 0.4;
          else { m.cup.visible = true; this.goStation(m, STATION.handoff, "hand"); }
        }
      } else if (m.state === "hand") {
        m.working = "serve";
        m.wait -= dt;
        if (m.order && !m.order.ready && m.wait < 0.55 && !this.flow.placeCup(m.order)) m.wait = 0.6; // bar full: hold it a moment
        else if (m.order && m.order.ready && !m.order.said) {
          m.order.said = true;
          m.cup.visible = false;
          this.sfx?.("cup");
          const guest = m.order.guest;
          if (Math.random() < 0.5 && this.talk(fig, say(LINES.ready), { kind: "staff" }) && Math.random() < 0.6) this.talk(guest.fig, say(LINES.thanks), { delay: 1.2, force: true, kind: "love" });
        }
        if (m.wait <= 0) { m.order = null; m.cup.visible = false; this.decide(m); }
      } else if (m.state === "job") {
        m.working = m.job.kind === "wipe" ? "wipe" : "serve";
        m.wait -= dt;
        if (m.job.kind === "deliver" && !m.job.said && m.wait < 1.2) {
          m.job.said = true;
          m.cup.visible = false;
          this.flow.serveTreat(m.job.guest);
          if (this.talk(fig, say(LINES.deliver), { kind: "treat" }) && m.job.guest.state === "sit") this.talk(m.job.guest.fig, say(LINES.delivered), { delay: 1.3, force: true, kind: "love" });
        }
        // Done: stay put a moment (still facing the table) before looking for the next thing to do.
        if (m.job.kind === "wipe" && m.wait < 1 && !m.job.cleared) { m.job.cleared = true; this.flow.clearTable(m.job.table); }
        if (m.wait <= 0) { m.job = null; m.state = "rest"; m.wait = 3 + Math.random() * 4; }
      } else {
        m.wait -= dt;
        if (m.wait <= 0) this.decide(m);
      }
      animateFigure(m, t, dt);
    }
  }
}

// ---------- walking around furniture ----------

// The scene fills this with what stands on the floor: [{ x, z, r }] circles for visible tables and furniture.
const NAV = { obstacles: () => [] };
const ROOM_PAD = 0.3;

// Expand a list of waypoints so every leg goes around obstacles instead of through them.
// An obstacle that contains the start or the end of a leg (e.g. the table you sit at) is ignored for that leg.
function route(from, points, obs = NAV.obstacles()) {
  const holder = (p) => obs.find((o) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < o.r * o.r);
  // The point just outside an obstacle's circle in the direction of p (step out of / into a table this way).
  const rim = (o, p) => {
    const dx = p.x - o.x, dz = p.z - o.z, n = Math.hypot(dx, dz) || 1;
    return new THREE.Vector3(o.x + (dx / n) * (o.r + 0.12), 0, o.z + (dz / n) * (o.r + 0.12));
  };
  const out = [];
  let a = from.clone();
  const start = holder(a);
  if (start) { a = rim(start, a); out.push(a.clone()); }
  for (const b of points) {
    const end = holder(b);
    if (end && !(end === holder(a))) { const entry = rim(end, b); out.push(...detour(a, entry, obs, 0), b.clone()); }
    else out.push(...detour(a, b, obs, 0));
    a = b;
  }
  return out;
}
function detour(a, b, obs, depth) {
  if (depth > 5) return [b.clone()];
  const abx = b.x - a.x, abz = b.z - a.z;
  const len2 = abx * abx + abz * abz || 1e-9;
  let hit = null, hitT = Infinity;
  for (const o of obs) {
    const inside = (p) => (p.x - o.x) ** 2 + (p.z - o.z) ** 2 < o.r * o.r;
    if (inside(a) || inside(b)) continue;
    const t = Math.max(0, Math.min(1, ((o.x - a.x) * abx + (o.z - a.z) * abz) / len2));
    const px = a.x + abx * t, pz = a.z + abz * t;
    if ((px - o.x) ** 2 + (pz - o.z) ** 2 < o.r * o.r && t < hitT) { hit = { o, px, pz }; hitT = t; }
  }
  if (!hit) return [b.clone()];
  const { o, px, pz } = hit;
  let dx = px - o.x, dz = pz - o.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) { dx = -abz; dz = abx; } // the leg goes straight through the centre: step to one side
  const n = Math.hypot(dx, dz);
  const clampX = (x) => Math.max(-W / 2 + ROOM_PAD, Math.min(W / 2 - ROOM_PAD, x));
  const clampZ = (z) => Math.max(-D / 2 + ROOM_PAD, Math.min(D / 2 - ROOM_PAD, z));
  const side = (sign, gap) => new THREE.Vector3(clampX(o.x + (sign * dx / n) * (o.r + gap)), 0, clampZ(o.z + (sign * dz / n) * (o.r + gap)));
  const free = (p) => !obs.some((q) => (p.x - q.x) ** 2 + (p.z - q.z) ** 2 < q.r * q.r);
  // Step round the near side if there is room there (not in a wall or other furniture), else the far side, a bit wider each try.
  let via = null;
  for (const gap of [0.12, 0.35, 0.65]) {
    via = [side(1, gap), side(-1, gap)].find(free);
    if (via) break;
  }
  via ||= side(1, 0.12);
  return [...detour(a, via, obs, depth + 1), ...detour(via, b, obs, depth + 1)];
}

// Walk toward the next point of `c.path`; returns true when the path is done.
// Everyone who walks; two walkers who meet on the floor step round each other instead of passing through.
const MOVERS = [];
// People on the street (passers-by) and a test for places a guest can't step into outside; set once the city exists.
const PAVEMENT = { people: [], blocked: () => false, pushOut: () => {} };
const PERSONAL = 0.8;
const onDeckAt = (p) => p.x <= PLATFORM.x1 + 0.3 && p.z < BAR_Z - 0.2;
function walkStep(c, dt, speed = WALK_SPEED) {
  const target = c.path?.[0];
  if (!target) return true;
  const pos = c.fig.position;
  const to = new THREE.Vector3(target.x - pos.x, 0, target.z - pos.z);
  const dist = to.length();
  if (dist < (c.path.length > 1 ? 0.12 : 0.03)) { c.path.shift(); return !c.path.length; } // corners are rounded, the last point is exact
  to.normalize();
  const step = Math.min(dist, speed * dt);
  const deck = onDeckAt(pos);
  const level = pos.y > F2 - 0.3 ? 2 : pos.y < 0.15 ? 1 : 0; // 0: on the stair
  const inside = Math.abs(pos.x) < W / 2 && Math.abs(pos.z) < D / 2 && level > 0;
  // Behind the bar people keep a smaller distance (the lane is narrow); on the pavement they also step round passers-by.
  const outside = !inside && level === 1 && (Math.abs(pos.x) > W / 2 + 0.05 || Math.abs(pos.z) > D / 2 + 0.05);
  const room = deck ? 0.45 : outside ? 0.62 : PERSONAL;
  let px = 0, pz = 0;
  if ((inside || outside) && dist > 0.15) {
    const others = outside ? [...MOVERS, ...PAVEMENT.people] : MOVERS;
    for (const o of others) {
      if (o === c || !o.fig.visible || !o.fig.parent || o.state === "sit" || Math.abs(o.fig.position.y - pos.y) > 0.4) continue;
      if (!outside && onDeckAt(o.fig.position) !== deck) continue;
      const ax = pos.x - o.fig.position.x, az = pos.z - o.fig.position.z;
      const d = Math.hypot(ax, az);
      if (d >= room || d < 1e-4) continue;
      if (ax * to.x + az * to.z > 0.25 * d && d > 0.34) continue; // already past them (unless still touching)
      const k = ((room - d) / room) * Math.min(1, dist / 0.6) * 2.2;
      // Away from the other, leaning to one's own right so that both pick the same side.
      px += (ax / d * 0.6 - to.z) * k;
      pz += (az / d * 0.6 + to.x) * k;
    }
  }
  let nx = pos.x + to.x * step, nz = pos.z + to.z * step;
  if (px || pz) {
    const size = Math.hypot(px, pz), push = speed * dt * Math.min(1.25, size) / size;
    const sx2 = nx + px * push, sz2 = nz + pz * push;
    const clear = outside
      ? !PAVEMENT.blocked(sx2, sz2)
      : deck
      ? sz2 > BACKWORK_Z - 0.05 && sz2 < STAFF_Z + 0.05 && sx2 > PLATFORM.x0 + 0.3 && sx2 < PLATFORM.x1 + 0.3
      : Math.abs(sx2) < W / 2 - 0.2 && Math.abs(sz2) < D / 2 - 0.2 && (level === 2 || sz2 > BAR_Z + 0.45)
        && !(level === 2 ? NAV.upstairs() : NAV.obstacles()).some((q) => (sx2 - q.x) ** 2 + (sz2 - q.z) ** 2 < q.r * q.r);
    if (clear) { nx = sx2; nz = sz2; }
  }
  pos.x = nx; pos.z = nz;
  // Outside: never stand in a passer-by, another guest or a piece of street furniture.
  if (outside) {
    for (const o of [...MOVERS, ...PAVEMENT.people]) {
      if (o === c || !o.fig.visible || !o.fig.parent || Math.abs(o.fig.position.y - pos.y) > 0.4) continue;
      const dx = pos.x - o.fig.position.x, dz = pos.z - o.fig.position.z, d = Math.hypot(dx, dz);
      if (d < 0.34 && d > 1e-4 && !PAVEMENT.blocked(pos.x + dx / d * (0.34 - d) * 0.5, pos.z + dz / d * (0.34 - d) * 0.5)) {
        pos.x += dx / d * (0.34 - d) * 0.5; pos.z += dz / d * (0.34 - d) * 0.5;
      }
    }
    PAVEMENT.pushOut(pos);
  }
  // Guests climb the stair tread by tread (staff keep to the floor and the deck, see animateFigure).
  if (c.fig.userData.guest) pos.y += (groundAt(pos, pos.y) - pos.y) * Math.min(1, dt * 16);
  c.face = Math.atan2(to.x, to.z);
  c.walking = true;
  return false;
}

function animateFigure(m, t, dt) {
  const fig = m.fig;
  if (m.face !== undefined) {
    let diff = m.face - fig.rotation.y;
    diff = Math.atan2(Math.sin(diff), Math.cos(diff));
    fig.rotation.y += diff * Math.min(1, dt * 10);
  }
  const ground = floorY(fig.position.x, fig.position.z);
  fig.position.y += (ground - fig.position.y) * Math.min(1, dt * 14);
  fig.userData.rig.work = m.working || null; // the rig does the walking, the hands at work and the cup
}

// ---------- room ----------

function buildRoom(root) {
  // Walls (and what hangs on them) live in their own groups so the one between the camera and the room can step aside.
  const backG = new THREE.Group(), leftG = new THREE.Group();
  root.add(backG, leftG);
  const floorTex = woodPlanks({ base: "#8c684a", planks: 10 });
  floorTex.map.repeat.set(3.2 * W / 7.2, 3.2 * D / 6); floorTex.roughnessMap.repeat.set(3.2 * W / 7.2, 3.2 * D / 6);
  const floorM = std("#ffffff", 0.5, 0, { map: floorTex.map, roughnessMap: floorTex.roughnessMap });
  const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorM), false, true);
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);


  const wallTex = plaster({ base: "#e8ddcf" });
  const wallM = std("#ffffff", 0.92, 0, { map: wallTex.map });
  const back = shadowed(new THREE.Mesh(new THREE.BoxGeometry(W, WALL_H, T), wallM), true, true);
  back.position.set(0, WALL_H / 2, -D / 2 - T / 2);
  // Left wall is built around the window opening so daylight falls through onto the floor.
  const z0 = -D / 2 - T, z1 = D / 2, wz0 = WIN_Z - 1.25, wz1 = WIN_Z + 1.25, wy0 = 0.9, wy1 = 2.6;
  const leftPart = (y0, y1, za, zb) => {
    const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(T, y1 - y0, zb - za), wallM), true, true);
    m.position.set(-W / 2 - T / 2, (y0 + y1) / 2, (za + zb) / 2);
    return m;
  };
  backG.add(back);
  leftG.add(leftPart(0, wy0, z0, z1), leftPart(wy1, WALL_H, z0, z1), leftPart(wy0, wy1, z0, wz0), leftPart(wy0, wy1, wz1, z1));
  // Sage wainscoting with a rail on the left wall and the right half of the back wall.
  const panelM = std("#8fa08a", 0.75);
  const railM = std("#6f8069", 0.6);
  leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.9, D), panelM)), -W / 2 + 0.0125, 0.45, 0));
  leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, D), railM)), -W / 2 + 0.025, 0.9, 0));
  const wainW = W / 2 - BAR_R - 0.35;
  backG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(wainW, 0.9, 0.025), panelM)), W / 2 - wainW / 2, 0.45, -D / 2 + 0.0125));
  backG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(wainW, 0.04, 0.05), railM)), W / 2 - wainW / 2, 0.9, -D / 2 + 0.025));
  for (let i = 0; i < Math.floor((D - 0.6) / 0.65) + 1; i++) leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.7, 0.6), railM)), -W / 2 + 0.03, 0.45, -D / 2 + 0.4 + i * 0.65));
  // Wall caps: show the cut, a darker section line.
  const capM = std("#cbbfae", 0.8);
  backG.add(at(new THREE.Mesh(new THREE.BoxGeometry(W + T, 0.02, T + 0.002), capM), -T / 2, WALL_H + 0.01, -D / 2 - T / 2));
  leftG.add(at(new THREE.Mesh(new THREE.BoxGeometry(T + 0.002, 0.02, D + T), capM), -W / 2 - T / 2, WALL_H + 0.01, -T / 2));

  // Skirting boards.
  const skirtM = std("#5a3a28", 0.5);
  backG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, 0.03), skirtM)), 0, 0.06, -D / 2 + 0.015));
  leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, D), skirtM)), -W / 2 + 0.015, 0.06, 0));

  // Subway tile backsplash behind the bar.
  const tiles = subwayTiles();
  const splashW = BAR_R + 0.6 + W / 2;
  tiles.map.repeat.set(splashW * 1.2, 1.2); tiles.roughnessMap.repeat.set(splashW * 1.2, 1.2);
  const tileM = std("#ffffff", 0.25, 0, { map: tiles.map, roughnessMap: tiles.roughnessMap });
  const splash = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(splashW, 1.5), tileM), false, true);
  splash.position.set(-W / 2 + splashW / 2, 0.75 + 0.12, -D / 2 + 0.005);
  backG.add(splash);

  // Window in the left wall: frame, mullions, glass with a soft outside view.
  const frameM = std("#2d2b28", 0.45, 0.4);
  const view = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ map: windowView(), toneMapped: true }));
  view.rotation.y = Math.PI / 2; view.position.set(-W / 2 + 0.006, 1.75, WIN_Z);
  leftG.add(view);
  const glassM = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.03, transparent: true, opacity: 0.12, envMapIntensity: 1.5 });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), glassM);
  glass.rotation.y = Math.PI / 2; glass.position.set(-W / 2 + 0.02, 1.75, WIN_Z);
  leftG.add(glass);
  const bar = (w, h, d, x, y, z) => leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameM)), x, y, z));
  bar(0.06, 0.06, 2.5, -W / 2 + 0.03, 2.58, WIN_Z);
  bar(0.06, 0.06, 2.5, -W / 2 + 0.03, 0.92, WIN_Z);
  for (const z of [-1.22, -0.4, 0.4, 1.22]) bar(0.05, 1.7, 0.05, -W / 2 + 0.03, 1.75, WIN_Z + z);
  bar(0.04, 0.04, 2.45, -W / 2 + 0.03, 2.05, WIN_Z);
  // Sill.
  leftG.add(at(rbox(0.22, 0.04, 2.6, 0.01, std("#9c6c46", 0.5)), -W / 2 + 0.11, 0.9, WIN_Z));
  metreUV(wallM, backG, leftG);
  return { back: backG, left: leftG, wallM, floorM, floorBase: { map: floorTex.map, roughnessMap: floorTex.roughnessMap } };
}

// Wall UVs in metres (u along the wall, v up), so a patterned wallpaper keeps one size across every wall piece.
function metreUV(material, ...groups) {
  const v = new THREE.Vector3(), n = new THREE.Vector3();
  for (const g of groups) g.traverse((mesh) => {
    if (!mesh.isMesh || mesh.material !== material) return;
    const { position: pos, normal: nor, uv } = mesh.geometry.attributes;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos, i).add(mesh.position);
      n.fromBufferAttribute(nor, i);
      uv.setXY(i, Math.abs(n.x) > 0.5 ? v.z : v.x, v.y);
    }
    uv.needsUpdate = true;
  });
  // The plain plaster stays as broad as it was.
  material.map.repeat.set(1 / 6, 1 / 3.2);
}

function buildBar(root) {
  const counterFront = std("#ffffff", 0.6, 0, { map: slats().map });
  const top = std("#ffffff", 0.2, 0, { map: marble().map });
  const z = BAR_Z;
  const bar = group(
    at(rbox(BAR_LEN, BAR_H - 0.03, 0.62, 0.02, counterFront), 0, (BAR_H - 0.03) / 2, 0),
    at(rbox(BAR_LEN + 0.1, 0.05, 0.7, 0.012, top), 0, BAR_H - 0.025, 0.02),
    at(rbox(BAR_LEN - 0.1, 0.06, 0.5, 0.01, std("#2b2b2b", 0.6)), 0, 0.03, 0.06),
  );
  bar.position.set(BAR_X, 0, z);
  root.add(bar);
  // Raised duckboard floor behind the bar: the staff stand on it so they can be seen over the counter.
  const deck = woodPlanks({ base: "#a57a55", planks: 6 });
  deck.map.repeat.set(3, 0.8);
  const deckW = PLATFORM.x1 - PLATFORM.x0, deckD = PLATFORM.z1 - PLATFORM.z0;
  const platform = shadowed(rbox(deckW, STEP_H, deckD, 0.015, std("#ffffff", 0.6, 0, { map: deck.map })), false, true);
  platform.position.set((PLATFORM.x0 + PLATFORM.x1) / 2, STEP_H / 2, (PLATFORM.z0 + PLATFORM.z1) / 2);
  root.add(platform);
  // Back counter along the wall.
  const backLen = BAR_R + 0.05 + W / 2;
  const backCounter = group(
    at(rbox(backLen, BACK_H - 0.03, 0.55, 0.02, std("#e9e3d8", 0.6)), 0, (BACK_H - 0.03) / 2, 0),
    at(rbox(backLen + 0.05, 0.04, 0.6, 0.01, top), 0, BACK_H - 0.02, 0),
  );
  backCounter.position.set(-W / 2 + backLen / 2, 0, -D / 2 + 0.29);
  root.add(backCounter);
  return z;
}

// The second floor: a slab over the whole shop with a stairwell, walls on the two far sides (with windows), low
// parapets on the camera sides, and the stair from the ground floor. Returns the group (shown only when looking at
// the upper floor), its wall groups, and the obstacle circles of the stair (downstairs) and the stairwell (upstairs).
function buildUpstairs(root) {
  const g = new THREE.Group();
  const backG = new THREE.Group(), leftG = new THREE.Group();
  g.add(backG, leftG);
  const wood = mat("gallerywood", () => std("#6e4b33", 0.55));
  const iron = mat("blackmetal", () => std("#26262a", 0.35, 0.8));
  // Floor: four slabs round the stairwell, planks on top.
  const planks = woodPlanks({ base: "#9a7656", planks: 10 });
  const top = std("#ffffff", 0.52, 0, { map: planks.map, roughnessMap: planks.roughnessMap });
  planks.map.wrapS = planks.map.wrapT = THREE.RepeatWrapping;
  const slabM = mat("slabedge", () => std("#d9cdbd", 0.85));
  const slab = (x0, x1, z0, z1) => {
    const w = x1 - x0, d = z1 - z0;
    g.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, F2 - WALL_H, d), slabM), true, true), (x0 + x1) / 2, (WALL_H + F2) / 2, (z0 + z1) / 2));
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), top);
    const uv = f.geometry.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * w) * 0.42, (z0 + (1 - uv.getY(i)) * d) * 0.42);
    f.rotation.x = -Math.PI / 2; f.position.set((x0 + x1) / 2, F2 + 0.001, (z0 + z1) / 2);
    f.receiveShadow = true;
    g.add(f);
  };
  const X0 = -W / 2 - T, X1 = W / 2 + T, Z0 = -D / 2 - T, Z1 = D / 2 + T;
  slab(X0, HOLE.x0, Z0, Z1); slab(HOLE.x1, X1, Z0, Z1); slab(HOLE.x0, HOLE.x1, Z0, HOLE.z0); slab(HOLE.x0, HOLE.x1, HOLE.z1, Z1);
  // Walls on the far sides, with windows; skirting and a cap on the cut.
  const wallTex = plaster({ base: "#ece3d6" });
  const wallM = std("#ffffff", 0.92, 0, { map: wallTex.map });
  const capM = std("#cbbfae", 0.8);
  const skirtM = std("#5a3a28", 0.5);
  const y0 = F2, y1 = F2 + WALL2_H;
  backG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(W + T, WALL2_H, T), wallM), true, true), -T / 2, (y0 + y1) / 2, -D / 2 - T / 2));
  backG.add(at(new THREE.Mesh(new THREE.BoxGeometry(W + T, 0.02, T + 0.002), capM), -T / 2, y1 + 0.01, -D / 2 - T / 2));
  backG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, 0.03), skirtM)), 0, y0 + 0.06, -D / 2 + 0.015));
  leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(T, WALL2_H, D + T), wallM), true, true), -W / 2 - T / 2, (y0 + y1) / 2, -T / 2));
  leftG.add(at(new THREE.Mesh(new THREE.BoxGeometry(T + 0.002, 0.02, D + T), capM), -W / 2 - T / 2, y1 + 0.01, -T / 2));
  leftG.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, D), skirtM)), -W / 2 + 0.015, y0 + 0.06, 0));
  const frameM = std("#2d2b28", 0.45, 0.4);
  const view = windowView();
  const windowAt = (parent, x, z, ry, width = 1.8) => {
    const w = group(
      at(new THREE.Mesh(new THREE.PlaneGeometry(width, 1.3), new THREE.MeshBasicMaterial({ map: view, toneMapped: true })), 0, 0, 0.004),
      at(shadowed(rbox(width + 0.12, 0.07, 0.07, 0.01, frameM)), 0, 0.68, 0.03), at(shadowed(rbox(width + 0.12, 0.07, 0.07, 0.01, frameM)), 0, -0.68, 0.03),
      at(shadowed(rbox(0.07, 1.4, 0.07, 0.01, frameM)), -width / 2 - 0.03, 0, 0.03), at(shadowed(rbox(0.07, 1.4, 0.07, 0.01, frameM)), width / 2 + 0.03, 0, 0.03),
      at(rbox(0.04, 1.3, 0.04, 0.01, frameM), 0, 0, 0.03), at(rbox(width + 0.3, 0.04, 0.2, 0.01, std("#9c6c46", 0.5)), 0, -0.7, 0.1),
    );
    w.position.set(x, F2 + 1.5, z); w.rotation.y = ry;
    parent.add(w);
  };
  for (const x of [-3.2, 0.4, 3.0]) windowAt(backG, x, -D / 2 + 0.005, 0);
  for (const z of [-1.6, 2.0]) windowAt(leftG, -W / 2 + 0.005, z, Math.PI / 2, 2.2);
  // Low parapets on the camera sides, like the ground floor's shop front.
  const para = 0.55;
  g.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(T, para, D + T), wallM)), W / 2 + T / 2, F2 + para / 2, -T / 2));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(T + 0.04, 0.04, D + T + 0.04), wood), W / 2 + T / 2, F2 + para + 0.02, -T / 2));
  g.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(W + 2 * T, para, T), wallM)), 0, F2 + para / 2, D / 2 + T / 2));
  g.add(at(new THREE.Mesh(new THREE.BoxGeometry(W + 2 * T + 0.04, 0.04, T + 0.04), wood), 0, F2 + para + 0.02, D / 2 + T / 2));
  // Railing round the stairwell (open at the top of the stair).
  const railing = (x0, z0, x1, z1) => {
    const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 0.3) + 1);
    g.add(shadowed(at(rbox(0.06, 0.04, len + 0.03, 0.012, wood), (x0 + x1) / 2, F2 + 0.6, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0))));
    for (let i = 0; i < n; i++) { const k = i / (n - 1); g.add(at(cyl(0.012, 0.012, 0.58, iron, 6), x0 + (x1 - x0) * k, F2 + 0.29, z0 + (z1 - z0) * k)); }
  };
  railing(HOLE.x0, HOLE.z0, HOLE.x0, HOLE.z1);
  railing(HOLE.x0, HOLE.z1, HOLE.x1, HOLE.z1);
  railing(HOLE.x1, HOLE.z1, HOLE.x1, HOLE.z0);
  root.add(g);

  // The stair itself stands on the ground floor (always shown): open treads between two stringers, handrails.
  const s = new THREE.Group();
  const run = STAIR.bottom - STAIR.top, slope = Math.atan2(F2, run), len = Math.hypot(F2, run);
  for (const x of [STAIR.x0 + 0.03, STAIR.x1 - 0.03]) {
    const stringer = at(shadowed(rbox(0.05, 0.24, len + 0.12, 0.01, wood)), x, F2 / 2 - 0.03, (STAIR.top + STAIR.bottom) / 2);
    stringer.rotation.x = slope;
    s.add(stringer);
    const hand = at(rbox(0.045, 0.04, len + 0.05, 0.012, wood), x, F2 / 2 + 0.62, (STAIR.top + STAIR.bottom) / 2);
    hand.rotation.x = slope;
    s.add(shadowed(hand));
    for (let i = 0; i <= STAIR.steps; i += 2) s.add(at(cyl(0.012, 0.012, 0.6, iron, 6), x, i * RISE + 0.3, Math.max(STAIR.bottom - i * TREAD - (i ? 0 : 0.05), STAIR.top + 0.02)));
  }
  const treadM = mat("treadwood", () => std("#9c7352", 0.5));
  for (let i = 0; i < STAIR.steps; i++) {
    s.add(at(shadowed(rbox(STAIR.x1 - STAIR.x0 - 0.06, 0.045, TREAD + 0.03, 0.01, treadM)), STAIR_X, (i + 1) * RISE - 0.022, STAIR.bottom - (i + 0.5) * TREAD));
  }
  root.add(s);
  const below = [];
  for (let z = STAIR.bottom - 0.32; z > STAIR.top; z -= 0.4) below.push({ x: STAIR_X, z, r: 0.42 });
  const above = [];
  for (let z = HOLE.z1 - 0.25; z > HOLE.z0 + 0.1; z -= 0.4) above.push({ x: STAIR_X, z, r: 0.58 });
  metreUV(wallM, backG, leftG, g);
  return { group: g, walls: { back: backG, left: leftG }, below, above, wallM, floorM: top, floorBase: { map: planks.map, roughnessMap: planks.roughnessMap } };
}

// ---------- the scene class ----------

export class CafeScene {
  constructor(host, { quality = "high" } = {}) {
    this.host = host;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    // Render a little above the screen's pixels (up to 2×) so thin edges stay clean on ordinary monitors.
    this.renderer.setPixelRatio(Math.min(Math.max(window.devicePixelRatio || 1, 1.5), 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    host.appendChild(this.renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#cfdde6");
    scene.fog = new THREE.Fog("#cfdde6", 45, 95);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.25;
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(18, 1, 1, 180);
    this.target = new THREE.Vector3(-0.2, 0.9, 0.1);
    this.distance = 23.5;
    // The player's view: angle around the room, height, zoom and a pan offset. `view` eases toward `goal`.
    this.home = { azimuth: Math.PI / 4, elevation: Math.atan2(0.62, 0.78), zoom: 1, panX: 0, panZ: 0, lift: 0 };
    this.view = { ...this.home };
    this.goal = { ...this.home };
    this.insets = { top: 0, right: 0, bottom: 0, left: 0 };
    this.fit = { distance: 23.5, target: this.target.clone() };

    // Light: a big soft key from the open front-right corner and a warm fill bouncing off the floor.
    const hemi = new THREE.HemisphereLight("#fff4e6", "#a88a6c", 0.22);
    scene.add(hemi);
    this.hemi = hemi;
    const sun = new THREE.DirectionalLight("#ffeacc", 2.8);
    sun.position.set(7, 13, 8);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = 10.5;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 40 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
    scene.add(sun, sun.target);
    this.sun = sun;
    // Warm lamps inside that take over in the evening.
    this.inLights = [[BAR_X, BAR_Z + 0.4], [-2.6, 1.8], [2.4, 1.4]].map(([x, z]) => {
      const light = new THREE.PointLight("#ffc98a", 0, 9, 1.6);
      light.position.set(x, 2.6, z);
      scene.add(light);
      return light;
    });
    this.mood = { day: 1, warm: 0, overcast: 0, rain: 0, snow: 0 };
    this.moodGoal = { ...this.mood };
    // Light coming in through the window.
    const windowLight = new THREE.SpotLight("#ffe2b8", 160, 14, 0.6, 0.45, 1.5);
    windowLight.position.set(-W / 2 - 3.5, 4.2, WIN_Z - 0.5);
    windowLight.target.position.set(-W / 2 + 4.6, 0, WIN_Z - 0.3);
    windowLight.castShadow = true;
    windowLight.shadow.mapSize.set(1024, 1024);
    windowLight.shadow.bias = -0.0005; windowLight.shadow.normalBias = 0.02;
    scene.add(windowLight, windowLight.target);
    this.windowLight = windowLight;

    const root = new THREE.Group();
    scene.add(root);
    this.root = root;
    this.walls = buildRoom(root);
    const barZ = buildBar(root);
    this.up = buildUpstairs(root);
    this.floor = 1;
    this.up.group.visible = false;
    this.pieces = this.buildPieces(barZ);
    for (const piece of this.pieces) (piece.object.userData.floor === 2 ? this.up.group : root).add(piece.object);
    this.flow = new CustomerFlow(root, this.seats);
    this.rider = new DeliveryRider(root);
    MOVERS.push(this.rider);
    this.city = new City(root, { W, D, T, WALL_H, DOOR_Z, WALK_X, WALK_Z });
    PAVEMENT.people = this.city.walkers;
    PAVEMENT.pushOut = (pos) => this.city.pushOut(pos);
    PAVEMENT.blocked = (x, z) => (Math.abs(x) < W / 2 + 0.12 && Math.abs(z) < D / 2 + 0.12) || this.city.blocked(x, z);
    // Every figure in the room; their rigs are moved once a frame.
    this.figures = [];
    root.traverse((o) => { if (o.userData?.rig) this.figures.push(o); });

    this.bubbles = new Bubbles(host);
    this.flow.talk = (fig, text, options) => this.bubbles.say(fig, text, this.flow.t, options);
    this.bubbles.hidden = (fig) => (this.floor === 2 ? fig.position.y < F2 - 1.2 : upstairs(fig));
    const blocksOn = (floor) => this.pieces.filter((p) => p.shown !== false && p.object.userData.block && (p.object.userData.floor || 1) === floor)
      .map((p) => ({ x: p.object.position.x, z: p.object.position.z, r: p.object.userData.block }));
    NAV.obstacles = () => blocksOn(1).concat(this.up.below);
    NAV.upstairs = () => blocksOn(2).concat(this.up.above);
    this.route = route; // for checks in development
    this.crew = new StaffCrew(this.pieces, this.flow);
    // Sounds of the shop (till, machines, cups, door bell) go to whoever listens (`onSound`, set by the page).
    const sfx = (name) => this.onSound?.(name);
    this.flow.sfx = sfx; this.crew.sfx = sfx; this.city.onBell = () => sfx("bell");
    this.crew.talk = (fig, text, options) => this.bubbles.say(fig, text, this.crew.t, options);
    this.rider.talk = (fig, text, options) => this.bubbles.say(fig, text, this.flow.t, options);
    this.flow.staff = () => this.crew.speaker();
    this.flow.staffReady = () => Boolean(this.crew.atRegister());

    const composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    composer.addPass(new RenderPass(scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.18, 0.5, 0.92);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.tiltH = new ShaderPass(tiltShader(true));
    this.tiltV = new ShaderPass(tiltShader(false));
    composer.addPass(this.tiltH);
    composer.addPass(this.tiltV);
    this.grade = new ShaderPass(gradeShader());
    composer.addPass(this.grade);
    // Edge smoothing last, so the grade and blur don't bring back stair-steps.
    composer.addPass(new SMAAPass());
    this.composer = composer;

    this.clock = new THREE.Clock();
    this.resize();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
    this.bindControls(this.renderer.domElement);
    this.onScreen = true;
    this.visibility = new IntersectionObserver(([entry]) => { this.onScreen = entry.isIntersecting; });
    this.visibility.observe(host);
    this.running = true;
    this.loop = this.loop.bind(this);
    this.frame = requestAnimationFrame(this.loop);
  }

  // Every piece of the shop and the purchase that makes it appear: [line, how many you need].
  buildPieces(barZ) {
    const list = [];
    const add = (object, need = null) => { list.push({ object, need }); return object; };
    // Furniture people walk around: a circle of radius r on the floor.
    const block = (object, r) => { object.userData.block = r; return object; };
    const staff = (fig, x, need, role, face = 0) => {
      fig.position.set(x, STEP_H, STAFF_Z);
      fig.rotation.y = face;
      fig.userData.walker = true;
      fig.userData.role = role;
      return add(fig, need);
    };
    const backX = (-W / 2 + BAR_R + 0.05) / 2; // centre of the back counter
    add(at(register(), BAR_R - 0.35, BAR_H, barZ + 0.05, -0.25));
    const shelves = new THREE.Group();
    shelves.add(at(shelf(2.8), backX - 1.0, 1.85, -D / 2 + 0.13), at(shelf(2.8), backX - 1.0, 2.35, -D / 2 + 0.13));
    for (let i = 0; i < 8; i++) shelves.add(at(jar(i), backX - 2.2 + i * 0.32, 1.87, -D / 2 + 0.13));
    const bagColors = ["#c9b08a", "#3f5d4a", "#a8452f", "#2f3b55", "#d8c7a6", "#7a5a3a"];
    for (let i = 0; i < 6; i++) shelves.add(at(coffeeBag(bagColors[i], i), backX - 2.1 + i * 0.36, 2.37, -D / 2 + 0.13));
    const counterCups = new THREE.Group();
    for (let i = 0; i < 6; i++) counterCups.add(at(cup(i % 2 ? "#e9e2d6" : "#2f4a3f", 1.1), backX - 2.4 + i * 0.3, BACK_H, -D / 2 + 0.3));
    add(counterCups);
    add(shelves).userData.wall = "back";
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.95), std("#ffffff", 0.9, 0, { map: chalkboard().map }));
    const menu = group(at(rbox(1.4, 1.05, 0.04, 0.01, std("#5a3a28", 0.5)), 0, 0, -0.01), at(board, 0, 0, 0.012));
    add(at(menu, backX + 1.9, 2.2, -D / 2 + 0.03)).userData.wall = "back";
    // Pendants hang from the (unseen) ceiling over the bar; they step aside with the back wall.
    add(group(...[-2.1, -0.7, 0.7, 2.1].map((x) => at(pendant(0.95), BAR_X + x, WALL_H, barZ)))).userData.wall = "back";
    block(add(at(plant(1, 1.3), -W / 2 + 0.35, 0, BAR_Z + 0.9), ["decor:aquarium", -1]), 0.32);
    block(add(at(plant(2, 0.9, "#b98a6a"), 1.45, 0, -D / 2 + 0.55), ["roaster", -1]), 0.3);
    block(add(at(plant(3, 1.1), -W / 2 + 0.4, 0, D / 2 - 0.4), ["decor:bookshelf", -1]), 0.32);
    // Staff behind the bar (they walk between stations, see StaffCrew). The owner (you) is always there.
    this.owner = staff(animal({ kind: "cat", outfit: "apron", cloth: "#6b4a33", seed: 21 }), STATION.drip.x, null, "bar");
    staff(animal({ kind: "rabbit", outfit: "apron", cloth: "#3d5a4c", extra: "cap", seed: 31 }), STATION.till.x, ["parttimer", 1], "cashier");
    const server = staff(animal({ kind: "dog", outfit: "apron", cloth: "#3d5a4c", extra: "cap", seed: 32 }), BAR_R + 0.6, ["parttimer", 10], "floor");
    server.position.set(BAR_R + 1.6, 0, BAR_Z + 1.4);
    const server2 = staff(animal({ kind: "bear", outfit: "apron", cloth: "#5a4a6b", extra: "cap", seed: 33 }), BAR_R + 0.6, ["parttimer", 50], "floor");
    server2.position.set(BAR_R + 2.4, 0, BAR_Z + 1.9);
    add(at(dripStand(), STATION.drip.x, BAR_H, barZ - 0.05, Math.PI));
    this.espresso = add(at(espressoMachine(), STATION.espresso.x, BAR_H, barZ - 0.02, Math.PI), ["espresso", 1]);
    add(at(grinder(), STATION.grinder.x, BAR_H, barZ - 0.02, Math.PI), ["espresso", 10]);
    add(at(cupStack(), STATION.handoff.x + 0.35, BAR_H, barZ - 0.12));
    this.barista = staff(animal({ kind: "bear", outfit: "apron", cloth: "#2f3b30", seed: 4 }), STATION.espresso.x, ["barista", 1], "bar");
    staff(animal({ kind: "graycat", outfit: "apron", cloth: "#2f3b30", seed: 8 }), STATION.grinder.x, ["barista", 25], "bar");
    staff(animal({ kind: "panda", outfit: "apron", cloth: "#6b4a33", seed: 9 }), STATION.handoff.x, ["barista", 50], "bar");
    block(add(at(showcase(), BAR_R + 1.3, 0, barZ - 0.02), ["dessert", 1]), 0.75);
    // Tables; guests walk in and sit at them on their own (CustomerFlow).
    const rug = group(rbox(2.6, 0.012, 3.8, 0.005, std("#c9b79c", 0.95)), at(rbox(2.4, 0.014, 3.6, 0.005, std("#b59f80", 0.95)), 0, 0.002, 0));
    add(at(rug, -4.1, 0.006, 1.85), ["seats", 5]);
    const tables = [
      // [x, z, turn, seats needed]; turns put each pair of chairs where there is room to walk up to them.
      [-1.2, 2.9, Math.PI / 4, 0], [-4.1, 0.6, Math.PI / 4, 0], [-4.1, 3.1, Math.PI / 4, 3],
      [1.4, 3.1, Math.PI / 4, 6], [-1.7, 0.7, -Math.PI / 4, 10], [3.9, 2.7, -Math.PI / 4, 15],
      [2.2, 1.3, Math.PI / 4, 20],
    ];
    this.seats = [];
    tables.forEach(([x, z, ry, n], i) => {
      const set = block(add(at(tableSet(3 + i * 2, 0), x, 0, z, ry), ["seats", n]), 0.86);
      for (const seat of set.userData.seats) {
        const local = new THREE.Vector3(seat.x, 0, seat.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        const pos = local.clone().add(set.position);
        const approach = local.clone().setLength(local.length() + 0.5).add(set.position);
        this.seats.push({ table: set, pos, approach, ry: seat.ry + ry, taken: null, local: { x: seat.x, z: seat.z } });
      }
    });
    block(add(at(roaster(), 1.45, 0, -D / 2 + 0.55, -0.2), ["roaster", 1]), 0.55);
    block(add(at(breadRack(), BAR_R + 2.75, 0, -D / 2 + 0.24), ["bakery", 1]), 0.62);
    block(add(at(goodsIsland(), 3.0, 0, -1.6, 0.25), ["goods", 1]), 0.7);
    add(at(frames(3), -W / 2 + 0.02, 1.85, -D / 2 + 1.0), ["branch", 1]).userData.wall = "left";
    block(add(at(sacks(), 2.3, 0, -3.15, 0.3), ["farm", 1]), 0.55);
    add(at(worldMap(), BAR_R + 2.75, 2.3, -D / 2 + 0.02), ["global", 1]).userData.wall = "back";

    // Upstairs (see buildUpstairs): more tables, a sofa corner, plants and lamps. The first tables are there from the
    // start; the rest come with more seats.
    const up = (object, need = null, wall = null) => { object.userData.floor = 2; const o = add(object, need); if (wall) o.userData.wall = wall; return o; };
    const upTables = [
      [-4.0, -3.0, Math.PI / 4, 0], [-1.4, -3.0, -Math.PI / 4, 0], [1.3, -3.0, Math.PI / 4, 0], [-1.4, -0.3, Math.PI / 4, 0],
      [-4.0, -0.3, -Math.PI / 4, 25], [1.4, -0.4, -Math.PI / 4, 30], [-4.0, 2.6, Math.PI / 4, 35], [-1.4, 2.6, -Math.PI / 4, 40],
      [1.4, 2.6, Math.PI / 4, 50], [3.9, 2.5, -Math.PI / 4, 60],
    ];
    upTables.forEach(([x, z, ry, n], i) => {
      const set = block(up(at(tableSet(40 + i * 3, 0), x, F2, z, ry), ["seats", n]), 0.86);
      for (const seat of set.userData.seats) {
        const local = new THREE.Vector3(seat.x, 0, seat.z).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
        const pos = local.clone().add(set.position);
        const approach = local.clone().setLength(local.length() + 0.5).add(set.position);
        this.seats.push({ table: set, pos, approach, ry: seat.ry + ry, taken: null, up: true, local: { x: seat.x, z: seat.z } });
      }
    });
    const upRug = group(rbox(3.0, 0.012, 2.2, 0.005, std("#b8a68c", 0.95)), at(rbox(2.8, 0.014, 2.0, 0.005, std("#a3433a", 0.9)), 0, 0.002, 0));
    up(at(upRug, -1.4, F2 + 0.006, -0.3));
    block(up(at(plant(11, 1.2), -W / 2 + 0.4, F2, -D / 2 + 0.4)), 0.32);
    block(up(at(plant(12, 1.0, "#b98a6a"), 3.0, F2, -D / 2 + 0.4)), 0.3);
    block(up(at(plant(13, 1.1), -W / 2 + 0.4, F2, D / 2 - 0.4)), 0.32);
    block(up(at(bookshelf(), -W / 2 + 0.17, F2, 0.2, Math.PI / 2)), 0.55);
    up(group(...[[-4.0, -3.0], [-1.4, -3.0], [1.3, -3.0], [-1.4, -0.3], [-4.0, 2.6], [1.4, 2.6]].map(([x, z], i) => at(pendant(0.9, i % 2 === 0), x, F2 + WALL2_H, z))), null, "back");

    // Interior pieces (decor). Each is shown once it is bought, in the style picked for it: every style of a piece is
    // built in its place and only the one that is out shows (setLevel, "look:<piece>:<style>").
    const decor = (object, id, wall, style) => {
      const o = add(object, [`decor:${id}`, 1]);
      if (wall) o.userData.wall = wall;
      o.userData.decor = id;
      if (style) o.userData.lookNeed = [`look:${id}:${style}`, 1];
      return o;
    };
    const upDecor = (object, id, wall, style) => { const o = decor(object, id, wall, style); o.userData.floor = 2; return o; };
    const each = (id, make) => STYLES[id].map((style) => make(LOOK[id]?.[style], style));
    each("sill-plants", (p, s) => decor(at(sillPlants(p), -W / 2 + 0.13, 0.92, WIN_Z), "sill-plants", "left", s));
    each("floor-lamp", (p, s) => block(decor(at(floorLamp(p), -W / 2 + 0.3, 0, -0.15), "floor-lamp", null, s), 0.25));
    this.wallClocks = each("wall-clock", (p, s) => decor(at(wallClock(p), -W / 2 + 0.01, 2.35, -1.0, Math.PI / 2), "wall-clock", "left", s));
    this.records = each("record-player", (p, s) => decor(at(recordPlayer(p), backX + 2.4, BACK_H, -D / 2 + 0.32, 0.2), "record-player", null, s));
    each("bookshelf", (p, s) => block(decor(at(bookshelf(p), -W / 2 + 0.17, 0, D / 2 - 0.65, Math.PI / 2), "bookshelf", null, s), 0.55));
    each("neon-sign", (p, s) => decor(at(neonSign(p), BAR_R + 1.3, 2.4, -D / 2 + 0.02), "neon-sign", "back", s));
    this.tanks = each("aquarium", (p, s) => block(decor(at(aquarium(p), -W / 2 + 0.24, 0, -0.95, Math.PI / 2), "aquarium", null, s), 0.58));
    each("painting", (p, s) => decor(at(painting(p), -W / 2 + 0.02, 2.45, D / 2 - 0.65, Math.PI / 2), "painting", "left", s));
    each("cat-tower", (p, s) => block(decor(at(catTower(p), W / 2 - 0.5, 0, D / 2 - 0.55, -Math.PI / 2), "cat-tower", null, s), 0.48));
    each("chandelier", (p, s) => decor(at(chandelier(p), -2.6, WALL_H, 1.8), "chandelier", null, s));
    each("trophy", (p, s) => decor(at(trophy(p), backX + 0.2, 2.37, -D / 2 + 0.13), "trophy", "back", s));
    // Round 12 pieces: lights and flags along the walls, plants and curtains at the window, and upstairs a mirror, a
    // sofa, a piano by the stairwell, a Christmas tree in the corner and plush bears on the window sills.
    each("string-lights", (p, s) => decor(at(group(at(stringLights(4.6, 0.3, p), -2.9, 0, 0), at(stringLights(4.4, 0.28, p), 1.6, 0, 0)), 0, 2.98, -D / 2 + 0.01), "string-lights", "back", s));
    each("hanging-plants", (p = {}, s) => decor(group(...[[-0.85, 0.55, 1], [0, 0.75, 2], [0.85, 0.5, 3]].map(([dz, drop, seed]) => at(hangingPlant(seed, drop, p.pot, p.net), -W / 2 + 0.6, WALL_H, WIN_Z + dz))), "hanging-plants", null, s));
    each("mug-shelf", (p, s) => decor(at(mugShelf(p), -W / 2 + 0.01, 1.42, -2.15, Math.PI / 2), "mug-shelf", "left", s));
    each("curtains", (p, s) => decor(at(curtains(2.75, 1.95, p), -W / 2 + 0.01, 0.82, WIN_Z, Math.PI / 2), "curtains", "left", s));
    each("bunting", (p, s) => decor(at(bunting(4.4, 0.2, p), -W / 2 + 0.01, 3.0, 1.45, Math.PI / 2), "bunting", "left", s));
    each("bunting", (p, s) => upDecor(at(bunting(3.6, 0.22, p), -1.4, F2 + 2.55, -D / 2 + 0.01), "bunting", "back", s));
    each("mirror", (p, s) => upDecor(at(archMirror(p), -1.4, F2 + 1.05, -D / 2 + 0.01), "mirror", "back", s));
    each("sofa", (p, s) => block(upDecor(at(sofaCorner(p), 4.85, F2, 0.85, -Math.PI / 2), "sofa", null, s), 0.9));
    // The piano stands beside the stairwell, keys toward the room; the group's origin is the middle of piano + bench,
    // so one circle keeps walkers off both.
    each("piano", (p, s) => {
      const g = group(at(piano(p), 0, 0, -0.39));
      g.scale.setScalar(0.92);
      return block(upDecor(at(g, 3.3, F2, -2.25), "piano", null, s), 0.62);
    });
    each("xmas-tree", (p, s) => block(upDecor(at(xmasTree(p), 4.95, F2, 3.9), "xmas-tree", null, s), 0.5));
    each("teddy", (p = ["#b9875a", "#e8d3b0", "#8a5a3c", "#f0c0c8"], s) => {
      upDecor(group(
        at(teddy(p[0], 0.3), -W / 2 + 0.12, F2 + 0.82, -1.95, Math.PI / 2), at(teddy(p[1], 0.26), -W / 2 + 0.12, F2 + 0.82, -1.35, Math.PI / 2),
        at(teddy(p[2], 0.3), -W / 2 + 0.12, F2 + 0.82, 2.3, Math.PI / 2),
      ), "teddy", null, s);
      upDecor(at(teddy(p[3], 0.26), 4.8, F2 + 0.49, 1.21, -Math.PI / 2), "teddy", null, s).userData.alsoNeeds = ["decor:sofa", 1];
    });
    // Round 14 pieces: a monstera and a plant ladder at the front, an umbrella stand by the door, a cake on the bar;
    // upstairs a fireplace, bean bags, a picture wall, a sleeping cat and a menu easel.
    each("monstera", (p, s) => block(decor(at(monstera(s), 0.15, 0, 4.0, 0.4), "monstera", null, s), 0.35));
    each("plant-ladder", (p, s) => block(decor(at(plantLadder(p), 2.75, 0, 4.0, 0.15), "plant-ladder", null, s), 0.4));
    each("umbrella", (p, s) => block(decor(at(umbrellaStand(s), W / 2 - 0.3, 0, 1.2), "umbrella", null, s), 0.2));
    each("cake-stand", (p, s) => decor(at(cakeStand(s), BAR_R - 1.1, BAR_H, barZ + 0.02), "cake-stand", null, s));
    this.fires = each("fireplace", (p, s) => block(upDecor(at(fireplace(s), -W / 2 + 0.19, F2, -3.2, Math.PI / 2), "fireplace", "left", s), 0.45));
    each("beanbag", (p, s) => block(upDecor(at(beanbags(s), 0, F2, 3.55), "beanbag", null, s), 0.6));
    each("gallery", (p, s) => upDecor(at(gallery(s), 1.7, F2 + 1.5, -D / 2 + 0.01), "gallery", "back", s));
    each("cat-bed", (p, s) => block(upDecor(at(catBed(s), -2.7, F2, 3.85), "cat-bed", null, s), 0.35));
    each("easel", (p, s) => block(upDecor(at(easel(s), 2.7, F2, 3.85, 0.5), "easel", null, s), 0.35));
    // On every table (they show with their table): flowers, a cloth, and downstairs a pendant overhead.
    this.tableBits = [];
    let n = 0;
    for (const piece of list) {
      if (!piece.object.userData.seats) continue;
      const bit = (object, look) => { object.visible = false; piece.object.add(object); this.tableBits.push({ object, look }); };
      n++;
      each("table-flowers", (p, s) => bit(at(vase(n + 3, p), 0.02, 0.74, -0.02), `look:table-flowers:${s}`));
      each("tablecloth", (p, s) => bit(tablecloth(s), `look:tablecloth:${s}`));
      if (piece.object.userData.floor !== 2) each("table-lamps", (p, s) => bit(at(tableLamp(s, WALL_H - 1.85), 0, WALL_H, 0), `look:table-lamps:${s}`));
    }
    return list;
  }

  // Wall and floor styles from the 인테리어 tab ({ wall, floor } decor ids; missing = the original).
  setLooks(looks = {}) {
    const key = `${looks.wall || ""}|${looks.floor || ""}`;
    if (this.looksKey === key) return;
    this.looksKey = key;
    this.styleTex ||= new Map();
    const tex = (name, make) => { if (!this.styleTex.has(name)) this.styleTex.set(name, make()); return this.styleTex.get(name); };
    const wall = looks.wall?.replace("wall-", "");
    const floor = looks.floor?.replace("floor-", "");
    // Walls: one tile of wallpaper per 0.75 m on both floors.
    for (const [m, base] of [[this.walls.wallM, this.walls.wallBase], [this.up.wallM, this.up.wallBase]]) {
      if (!m) continue;
      m.userData.base ||= m.map;
      if (wall) {
        const t = tex(`wall-${wall}`, () => { const w = wallpaper(wall).map; w.repeat.set(1 / 0.75, 1 / 0.75); return w; });
        m.map = t;
      } else m.map = m.userData.base;
      m.needsUpdate = true;
    }
    // Floors: about one tile per metre (the upper floor's UVs are already in 0.42 m units).
    const set = (m, base, ground) => {
      if (floor) {
        const t = tex(`floor-${floor}-${ground ? 1 : 2}`, () => {
          const f = floorPattern(floor).map;
          if (ground) f.repeat.set(W / 1.1, D / 1.1); else f.repeat.set(1 / (0.42 * 1.1), 1 / (0.42 * 1.1));
          return f;
        });
        m.map = t; m.roughnessMap = null; m.roughness = floor === "dark" || floor === "parquet" ? 0.5 : 0.35;
      } else { m.map = base.map; m.roughnessMap = base.roughnessMap; m.roughness = ground ? 0.5 : 0.52; }
      m.needsUpdate = true;
    };
    set(this.walls.floorM, this.walls.floorBase, true);
    set(this.up.floorM, this.up.floorBase, false);
    this.wake();
  }

  // Show what the player owns. `counts` maps line ids to how many they have.
  setLevel(counts = {}) {
    const meets = (need) => {
      if (!need) return true;
      const [id, n] = need;
      return n < 0 ? !(counts[id] > 0) : (counts[id] || 0) >= n;
    };
    const t = this.clock.getElapsedTime();
    for (const piece of this.pieces) {
      const was = piece.shown;
      piece.shown = meets(piece.need) && meets(piece.object.userData.alsoNeeds) && meets(piece.object.userData.lookNeed);
      piece.object.visible = piece.shown && !this.hiddenWalls?.[piece.object.userData.wall];
      // Something new set down in the shop pops into place (not on first load).
      if (this.levelSet && piece.shown && !was) { piece.popAt = t; piece.base ||= piece.object.scale.clone(); this.wake(); }
    }
    this.levelSet = true;
    for (const bit of this.tableBits) bit.object.visible = counts[bit.look] > 0;
    this.rider.setEnabled((counts.delivery || 0) >= 1);
    this.flow.decor = Object.keys(counts).filter((id) => id.startsWith("decor:") && !id.includes(":", 6) && counts[id] > 0).map((id) => id.slice(6));
    this.flow.setLevel(Object.fromEntries(Object.entries(counts).filter(([id]) => !id.startsWith("decor:") && !id.startsWith("look:"))));
  }

  // A hand-made coffee: the owner lifts an arm for a moment.
  pour() {
    this.owner.userData.rig.pourAt = this.clock.getElapsedTime();
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    const ratio = this.renderer.getPixelRatio();
    this.size = { w, h };
    for (const pass of [this.tiltH, this.tiltV]) pass.uniforms.resolution.value.set(w * ratio, h * ratio);
    this.camera.aspect = w / h;
    // Fit the whole diorama (plinth corners and wall tops) into the part of the screen the panels leave free.
    const { top, right, bottom, left } = this.insets;
    const freeW = Math.max(0.3, (w - left - right) / w), freeH = Math.max(0.3, (h - top - bottom) / h);
    const wantX = (left - right) / w, wantY = (bottom - top) / h;
    const home = this.home;
    const place = (target, distance) => {
      const flat = Math.cos(home.elevation);
      this.camera.position.set(
        target.x + Math.sin(home.azimuth) * flat * distance,
        target.y + Math.sin(home.elevation) * distance,
        target.z + Math.cos(home.azimuth) * flat * distance,
      );
      this.camera.lookAt(target);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
    };
    const corners = [];
    for (const x of [-W / 2 - 0.3, W / 2 + 1.2]) for (const z of [-D / 2 - 0.3, D / 2 + 1.2]) for (const y of [0, WALL_H]) corners.push(new THREE.Vector3(x, y, z));
    const aim = new THREE.Vector3(-0.2, 0.9, 0.1);
    let distance = this.distance;
    for (let pass = 0; pass < 4; pass++) {
      place(aim, distance);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const corner of corners) {
        const p = corner.clone().project(this.camera);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.distanceTo(aim);
      const rightV = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const upV = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      const cx = (minX + maxX) / 2 - wantX, cy = (minY + maxY) / 2 - wantY;
      aim.addScaledVector(rightV, cx * half * this.camera.aspect).addScaledVector(upV, cy * half);
      distance *= Math.max((maxX - minX) / 2 / (0.95 * freeW), (maxY - minY) / 2 / (0.92 * freeH));
    }
    this.fit = { distance, target: aim };
    this.applyView();
  }

  // Pixels covered by floating panels; the diorama is framed in what is left.
  setInsets(insets) {
    const next = { top: 0, right: 0, bottom: 0, left: 0, ...insets };
    if (Object.keys(next).every((key) => Math.abs(next[key] - this.insets[key]) < 1)) return;
    this.insets = next;
    this.resize();
  }

  applyView() {
    const v = this.view;
    const target = this.fit.target.clone();
    target.x += v.panX; target.z += v.panZ; target.y += v.lift || 0;
    const distance = this.fit.distance * v.zoom;
    if (this.scene.fog) { this.scene.fog.near = distance + 18; this.scene.fog.far = distance + 75; }
    const flat = Math.cos(v.elevation);
    this.camera.position.set(
      target.x + Math.sin(v.azimuth) * flat * distance,
      target.y + Math.sin(v.elevation) * distance,
      target.z + Math.cos(v.azimuth) * flat * distance,
    );
    this.camera.lookAt(target);
    this.camera.updateProjectionMatrix();
    this.target.copy(target);
    this.updateWalls();
  }

  // A wall that stands between the camera and the room steps aside (with what hangs on it).
  updateWalls() {
    const dir = this.camera.position.clone().sub(this.target).normalize();
    const hidden = { back: dir.z < -0.12, left: dir.x < -0.12 };
    this.walls.back.visible = !hidden.back;
    this.walls.left.visible = !hidden.left;
    this.up.walls.back.visible = !hidden.back;
    this.up.walls.left.visible = !hidden.left;
    this.hiddenWalls = hidden;
    if (this.city) { this.city.focus = { x: this.view.panX, z: this.view.panZ }; this.city.updateView(this.camera, this.target); }
    this.windowLight.intensity = hidden.left ? 0 : 160 * (this.mood?.day ?? 1) * (1 - 0.6 * (this.mood?.overcast || 0));
    for (const piece of this.pieces || []) {
      const wall = piece.object.userData.wall;
      if (wall) piece.object.visible = piece.shown !== false && !hidden[wall];
    }
  }

  resetView() { this.goal = { ...this.home, lift: this.floor === 2 ? F2 : 0 }; this.wake(); }

  // Which floor the view shows. Upstairs guests live on layer 1, drawn (and casting shadows) only with the upper floor.
  setFloor(n) {
    this.floor = n === 2 ? 2 : 1;
    const up = this.floor === 2;
    this.up.group.visible = up;
    this.goal.lift = up ? F2 : 0;
    for (const camera of [this.camera, this.sun.shadow.camera, this.windowLight.shadow.camera]) {
      if (up) camera.layers.enable(1); else camera.layers.disable(1);
    }
    this.wake();
  }

  // How many guests are upstairs right now (shown on the floor button).
  upstairsCount() { return this.flow.pool.filter((c) => c.state !== "idle" && upstairs(c.fig)).length; }

  // Guests who have climbed the stair move to layer 1, and back to layer 0 when they come down.
  sortFloors() {
    for (const c of this.flow.pool) {
      const up = c.state !== "idle" && upstairs(c.fig);
      if (c.fig.userData.up === up) continue;
      c.fig.userData.up = up;
      c.fig.traverse((o) => o.layers.set(up ? 1 : 0));
    }
  }

  // The town's time and weather (see world.js): light, sky, lamps, rain or snow, guests, and street events.
  setWorld(world) {
    const h = world.hour;
    const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
    const tri = (a, m, b, x) => (x <= a || x >= b ? 0 : x < m ? (x - a) / (m - a) : (b - x) / (b - m));
    const w = world.weather.id;
    this.moodGoal = {
      day: smooth(5.3, 7.3, h) * (1 - smooth(18, 20, h)),
      warm: Math.max(tri(5.2, 6.6, 8.6, h), tri(16.6, 18.6, 20, h)),
      overcast: w === "cloudy" ? 0.55 : w === "rain" ? 1 : w === "snow" ? 0.7 : 0,
      rain: w === "rain" ? 1 : 0,
      snow: w === "snow" ? 1 : 0,
    };
    this.flow.world = world;
    if (this.eventId !== (world.event?.id || null)) {
      this.eventId = world.event?.id || null;
      this.city.setEvent(this.eventId);
    }
  }

  easeMood(dt, t) {
    const m = this.mood, g = this.moodGoal;
    let moving = false;
    for (const key of Object.keys(g)) {
      const d = g[key] - m[key];
      if (Math.abs(d) > 1e-3) { m[key] += Math.sign(d) * Math.min(Math.abs(d), dt * 0.35); moving = true; }
    }
    if (moving || !this.moodSet) { this.applyMood(); this.moodSet = true; }
    // The busker strums, and now and then a note floats up.
    if (this.eventId === "busking" && t > (this.noteAt || 0)) {
      this.noteAt = t + 3.5 + Math.random() * 3;
      this.bubbles.say(this.city.busker, Math.random() < 0.5 ? "♪" : "♫ ♪", t, { force: true, kind: "chat" });
    }
  }

  applyMood() {
    const { day, warm, overcast, rain, snow } = this.mood;
    const night = 1 - day;
    const c = (a, b, k) => new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, k)));
    this.sun.intensity = 2.8 * day * (1 - 0.62 * overcast) + 0.3 * night;
    this.sun.color.copy(c(c("#ffeacc", "#ffb27a", warm * (1 - overcast)), "#9fb4e0", night));
    this.hemi.intensity = 0.22 + 0.22 * overcast * day + 0.04 * night;
    this.hemi.color.copy(c(c("#fff4e6", "#dfe6ec", overcast), "#5d6c90", night));
    const sky = c(c(c("#cfdde6", "#efcaa6", warm), "#aab4bd", overcast * 0.85), "#1b2232", night);
    this.scene.background.copy(sky);
    this.scene.fog.color.copy(sky);
    this.scene.environmentIntensity = 0.25 * (0.35 + 0.65 * day);
    this.renderer.toneMappingExposure = 0.9 - 0.06 * night + 0.04 * overcast * day;
    for (const light of this.inLights) light.intensity = 7 * night + 2 * overcast * day;
    this.windowLight.intensity = this.hiddenWalls?.left ? 0 : 160 * day * (1 - 0.6 * overcast);
    this.city.setMood({ night, wet: Math.max(rain, snow * 0.4), rain: rain > 0.5 });
    this.city.setPrecip(rain, snow);
  }

  // Settings: speech bubbles on/off, and "normal" quality renders at the screen's own pixels (lighter on old PCs).
  setBubbles(on) {
    this.bubbles.off = !on;
    if (!on) { this.bubbles.list.forEach((b) => b.el.remove()); this.bubbles.list = []; }
  }
  setQuality(level) {
    const dpr = window.devicePixelRatio || 1;
    const ratio = level === "normal" ? Math.min(dpr, 1.25) : Math.min(Math.max(dpr, 1.5), 2);
    if (Math.abs(ratio - this.renderer.getPixelRatio()) < 0.01) return;
    this.renderer.setPixelRatio(ratio);
    this.composer.setPixelRatio(ratio);
    this.resize();
    this.wake();
  }

  // Mouse: drag to turn, right-drag or shift-drag to slide, wheel to zoom (the button resets).
  // Touch: one finger turns, two fingers pinch and slide. A press that barely moves is a click (`onClick`).
  // Dragging moves the view directly with the pointer (no easing), so the room stays under the mouse.
  bindControls(el) {
    el.style.touchAction = "none";
    const pointers = new Map();
    let gesture = null;
    const clamp = (v) => {
      v.elevation = Math.min(1.3, Math.max(0.22, v.elevation));
      v.zoom = Math.min(2.2, Math.max(0.22, v.zoom));
      v.panX = Math.min(W / 2 + 8, Math.max(-W / 2 - 4, v.panX));
      v.panZ = Math.min(D / 2 + 8, Math.max(-D / 2 - 4, v.panZ));
    };
    // Apply a change to the view now and keep the goal with it.
    const direct = (change) => {
      change(this.view);
      clamp(this.view);
      for (const key of ["azimuth", "elevation", "panX", "panZ"]) this.goal[key] = this.view[key];
      this.applyView();
      this.wake();
    };
    const slide = (v, dx, dy) => {
      // World units per screen pixel at the target, so the floor follows the pointer.
      const scale = (this.fit.distance * v.zoom * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * 2) / Math.max(1, el.clientHeight);
      const a = v.azimuth, lift = 1 / Math.sin(Math.max(0.3, v.elevation));
      v.panX -= (Math.cos(a) * dx - Math.sin(a) * dy * lift) * scale;
      v.panZ -= (-Math.sin(a) * dx - Math.cos(a) * dy * lift) * scale;
    };
    const turn = (v, dx, dy) => {
      // Dragging across the whole stage turns the room a full turn.
      v.azimuth -= (dx / Math.max(1, el.clientWidth)) * Math.PI * 2;
      v.elevation += (dy / Math.max(1, el.clientHeight)) * 2.6;
    };
    const spread = () => { const [a, b] = [...pointers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
    const middle = () => { const [a, b] = [...pointers.values()]; return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; };
    const down = (event) => {
      el.setPointerCapture?.(event.pointerId);
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      this.dragging = true;
      if (pointers.size === 1) {
        gesture = { mode: event.button === 2 || event.shiftKey ? "slide" : "turn", startX: event.clientX, startY: event.clientY, moved: 0, x: event.clientX, y: event.clientY };
      } else if (pointers.size === 2) {
        gesture = { mode: "pinch", spread: spread(), mid: middle(), moved: 99 };
      }
      this.wake();
    };
    const move = (event) => {
      if (!pointers.has(event.pointerId) || !gesture) return;
      pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      if (gesture.mode === "pinch" && pointers.size === 2) {
        const next = spread(), mid = middle();
        const ratio = next > 0 && gesture.spread > 0 ? gesture.spread / next : 1;
        const dx = mid.x - gesture.mid.x, dy = mid.y - gesture.mid.y;
        direct((v) => { v.zoom *= ratio; slide(v, dx, dy); });
        this.goal.zoom = this.view.zoom;
        gesture.spread = next; gesture.mid = mid;
      } else if (pointers.size === 1) {
        gesture.moved = Math.max(gesture.moved, Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY));
        // Until the press has moved a few pixels it may still be a click; the first move then catches up in full.
        if (gesture.moved < 6) return;
        const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
        gesture.x = event.clientX; gesture.y = event.clientY;
        direct((v) => (gesture.mode === "slide" ? slide(v, dx, dy) : turn(v, dx, dy)));
      }
    };
    const up = (event) => {
      if (!pointers.has(event.pointerId)) return;
      pointers.delete(event.pointerId);
      if (gesture && gesture.mode !== "pinch" && gesture.moved < 6 && pointers.size === 0 && event.type === "pointerup" && event.button !== 2) {
        const point = { clientX: event.clientX, clientY: event.clientY };
        this.poke(point);
        this.onClick?.(point);
      }
      if (pointers.size === 0) { gesture = null; this.dragging = false; }
      else if (pointers.size === 1) {
        const [p] = [...pointers.values()];
        gesture = { mode: "turn", startX: p.x, startY: p.y, x: p.x, y: p.y, moved: 99 };
      }
    };
    const wheel = (event) => {
      event.preventDefault();
      this.goal.zoom *= Math.exp(event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015));
      clamp(this.goal);
      this.wake();
    };
    const menu = (event) => event.preventDefault();
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", menu);
    this.unbind = () => {
      el.removeEventListener("pointerdown", down); el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up); el.removeEventListener("pointercancel", up);
      el.removeEventListener("wheel", wheel); el.removeEventListener("contextmenu", menu);
    };
  }

  // Render at the display's full rate for a moment after any view change; otherwise ~30 fps is enough.
  wake() { this.busyUntil = performance.now() + 400; }

  // Ease the view toward the goal (wheel zoom, reset); frame-rate independent. Returns true while moving.
  easeView(dt) {
    const v = this.view, g = this.goal;
    const k = 1 - Math.exp(-dt * 16);
    let moving = false;
    for (const key of ["azimuth", "elevation", "zoom", "panX", "panZ", "lift"]) {
      const diff = g[key] - v[key];
      if (Math.abs(diff) > 1e-4) { v[key] += diff * k; moving = true; } else v[key] = g[key];
    }
    if (moving) { this.applyView(); this.wake(); }
    return moving;
  }

  // The figure under a click (guests, staff, the owner): the nearest one whose body, from feet to head, is under the point.
  figureAt(clientX, clientY) {
    const box = this.host.getBoundingClientRect();
    const x = clientX - box.left, y = clientY - box.top;
    const screen = (v) => { v.project(this.camera); return { x: (v.x + 1) / 2 * box.width, y: (1 - v.y) / 2 * box.height }; };
    const feet = new THREE.Vector3(), head = new THREE.Vector3();
    let best = null, bestD = Infinity;
    const staff = this.crew.active().map((m) => m.fig);
    for (const fig of [...this.flow.people(), ...staff, this.owner]) {
      if (!fig?.visible || this.bubbles.hidden(fig) || fig.parent?.visible === false) continue;
      fig.getWorldPosition(feet);
      fig.userData.head.getWorldPosition(head);
      head.y += 0.18;
      const a = screen(feet), b = screen(head);
      const len = Math.hypot(b.x - a.x, b.y - a.y);
      if (len < 4) continue;
      const k = Math.max(0, Math.min(1, ((x - a.x) * (b.x - a.x) + (y - a.y) * (b.y - a.y)) / (len * len)));
      const d = Math.hypot(x - (a.x + (b.x - a.x) * k), y - (a.y + (b.y - a.y) * k));
      if (d < len * 0.32 && d < bestD) { best = fig; bestD = d; }
    }
    return best;
  }

  // A click on someone: they hop and say something; the first click on a guest this visit tells the game (a small tip).
  poke(point) {
    const fig = this.figureAt(point.clientX, point.clientY);
    if (!fig) return;
    const t = this.clock.getElapsedTime();
    const rig = fig.userData.rig;
    if (t - (fig.userData.pokedAt || -9) < 1.2) return;
    fig.userData.pokedAt = t;
    rig.hopAt = t;
    const guest = this.flow.pool.find((c) => c.fig === fig && c.state !== "idle");
    const isStaff = !guest;
    this.bubbles.list = this.bubbles.list.filter((b) => (b.fig === fig ? (b.el.remove(), false) : true));
    const own = speciesLines(fig.userData.species);
    const line = own.length && Math.random() < 0.3 ? say(own) : say(isStaff ? LINES.pokeStaff : LINES.pokeGuest);
    this.bubbles.say(fig, line, t, { force: true, kind: isStaff ? "staff" : "love" });
    if (guest && !guest.poked) { guest.poked = true; this.onPoke?.("guest", point); }
    else if (isStaff) this.onPoke?.("staff", point);
    this.wake();
  }

  // Customers near the counter give a small happy hop.
  // An order went out: the delivery bear sets off if it is in the shop.
  dispatch() { this.rider.hurry(); }

  cheer() {
    const t = this.clock.getElapsedTime();
    this.flow.rush();
    const guests = this.flow.people().filter((p) => p.visible);
    if (!guests.length) return;
    guests[Math.floor(Math.random() * guests.length)].userData.rig.hopAt = t;
  }

  loop(stamp = 0) {
    if (!this.running) return;
    this.frame = requestAnimationFrame(this.loop);
    const busy = this.dragging || stamp < (this.busyUntil || 0);
    if (!this.onScreen || (!busy && stamp - (this.lastFrame || 0) < 32)) return;
    this.lastFrame = stamp;
    const t = this.clock.getElapsedTime();
    const dt = Math.min(0.1, t - (this.lastT ?? t));
    this.lastT = t;
    this.easeView(dt);
    this.flow.update(t, dt);
    this.crew.update(t, dt);
    this.rider.update(t, dt);
    this.sortFloors();
    this.city.update(t, dt, MOVERS);
    this.easeMood(dt, t);
    for (const fig of this.figures) {
      if (!fig.visible || fig.parent?.visible === false) continue;
      fig.userData.rig.update(t, dt);
    }
    this.animateDecor(t);
    this.composer.render();
    this.bubbles.update(t, this.camera, this.size.w, this.size.h);
  }

  // Small life in the interior pieces: the clock tells the real time, the record spins, fish swim; new pieces pop in.
  animateDecor(t) {
    const clock = this.wallClocks.find((c) => c.visible);
    if (clock) {
      const now = new Date();
      const m = now.getMinutes() + now.getSeconds() / 60;
      clock.userData.hands.minute.rotation.z = -(m / 60) * Math.PI * 2;
      clock.userData.hands.hour.rotation.z = -(((now.getHours() % 12) + m / 60) / 12) * Math.PI * 2;
    }
    const record = this.records.find((r) => r.visible);
    if (record) record.userData.vinyl.rotation.y = -t * 3.5;
    const fire = this.fires.find((f) => f.visible);
    if (fire) fire.userData.flames.forEach((f, i) => { const k = 1 + Math.sin(t * (7 + i * 2.3) + i) * 0.12 + Math.sin(t * 13.1 + i * 4) * 0.06; f.scale.set(1 / Math.sqrt(k), k, 1 / Math.sqrt(k)); });
    const tank = this.tanks.find((x) => x.visible);
    if (tank) {
      for (const f of tank.userData.fish) {
        const { y, speed, phase } = f.userData;
        const k = t * speed * 0.5 + phase;
        f.position.set(Math.sin(k) * 0.34, y + Math.sin(k * 2.3) * 0.02, Math.cos(k * 0.7) * 0.08);
        f.rotation.y = Math.cos(k) >= 0 ? 0 : Math.PI;
      }
    }
    for (const piece of this.pieces) {
      if (piece.popAt === undefined) continue;
      const k = (t - piece.popAt) / 0.45;
      if (k >= 1) { piece.object.scale.copy(piece.base); piece.popAt = undefined; continue; }
      const c = 1.70158, e = 1 + (c + 1) * (k - 1) ** 3 + c * (k - 1) ** 2; // ease out with a little overshoot
      piece.object.scale.copy(piece.base).multiplyScalar(Math.max(0.01, e));
      this.wake();
    }
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.visibility.disconnect();
    this.unbind?.();
    this.bubbles.dispose();
    this.composer.dispose?.();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

// Tilt-shift: blur grows with distance from a horizontal focus band (separable, two passes).
function tiltShader(horizontal) {
  return {
    uniforms: {
      tDiffuse: { value: null },
      resolution: { value: new THREE.Vector2(1, 1) },
      focus: { value: 0.5 },
      band: { value: 0.16 },
      amount: { value: 3.2 },
      dir: { value: horizontal ? new THREE.Vector2(1, 0) : new THREE.Vector2(0, 1) },
    },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform vec2 resolution; uniform float focus; uniform float band; uniform float amount; uniform vec2 dir;
      varying vec2 vUv;
      void main(){
        float d = max(0.0, abs(vUv.y - focus) - band);
        float r = smoothstep(0.0, 0.35, d) * amount;
        vec2 step = dir / resolution * r;
        vec4 c = texture2D(tDiffuse, vUv) * 0.2270270270;
        c += texture2D(tDiffuse, vUv + step * 1.3846153846) * 0.3162162162;
        c += texture2D(tDiffuse, vUv - step * 1.3846153846) * 0.3162162162;
        c += texture2D(tDiffuse, vUv + step * 3.2307692308) * 0.0702702703;
        c += texture2D(tDiffuse, vUv - step * 3.2307692308) * 0.0702702703;
        gl_FragColor = c;
      }`,
  };
}

// Gentle photographic grade: slight saturation lift, warm highlights and a soft vignette.
function gradeShader() {
  return {
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.299,0.587,0.114));
        c = mix(vec3(l), c, 1.08);
        c *= mix(vec3(1.0), vec3(1.03,1.0,0.96), smoothstep(0.4,1.0,l));
        float v = smoothstep(0.95, 0.35, length(vUv - 0.5));
        c *= mix(0.9, 1.0, v);
        gl_FragColor = vec4(c, 1.0);
      }`,
  };
}
