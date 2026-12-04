import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { chalkboard, flock, marble, plaster, seeded, slats, softDot, subwayTiles, windowView, woodPlanks } from "./textures.js";

// A realistic miniature (tilt-shift diorama) of the cafe: a cut-away room on a wooden plinth, seen from a fixed
// isometric angle. Everything is built from code (no downloads); `setLevel` shows the pieces the player has bought.

const W = 7.2; // room width (x)
const D = 6; // room depth (z)
const WALL_H = 3.1;
const T = 0.16; // wall thickness
const BAR_H = 0.8; // bar top (kept low so the staff behind it stay in view)
const BACK_H = 0.76; // back counter top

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
  return group(pot, soil, leaves);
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
  const g = group(roundTable());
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
  g.add(at(cyl(0.05, 0.05, 1.4, steel, 16), -0.22, 1.7, -0.2));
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

function pendant(drop = 1.1) {
  const cord = cyl(0.004, 0.004, drop, mat("cord", () => std("#1d1d1f", 0.6)), 6);
  cord.position.y = -drop / 2;
  cord.castShadow = false;
  const shade = lathe([[0.02, 0], [0.03, -0.02], [0.13, -0.16], [0.135, -0.17], [0.125, -0.17], [0.02, -0.03]],
    mat("shade", () => std("#2f4a3f", 0.4, 0.3, { side: THREE.DoubleSide })), 32);
  shade.position.y = -drop;
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 10), mat("bulb", () => new THREE.MeshStandardMaterial({ color: "#fff3d6", emissive: "#ffd79a", emissiveIntensity: 6 })));
  bulb.position.y = -drop - 0.13;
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

// Animal figurines: soft flocked fur (sheen + fine bump), glossy bead eyes, cloth outfits.
const SPECIES = {
  cat: { fur: "#e9dcc8", muzzle: "#f7f1e8", ear: "cat" },
  graycat: { fur: "#a3a3a6", muzzle: "#e9e7e3", ear: "cat" },
  bear: { fur: "#9a6c4a", muzzle: "#d9bd9c", ear: "round" },
  rabbit: { fur: "#f2ece3", muzzle: "#fbf8f3", ear: "long" },
  dog: { fur: "#d2a878", muzzle: "#f3e4cf", ear: "floppy" },
  panda: { fur: "#f2efe9", muzzle: "#fbf9f5", ear: "round", earColor: "#2b2725", patch: "#2b2725" },
};
let flockMap = null;
function furMat(color) {
  return mat(`fur-${color}`, () => {
    flockMap ||= flock();
    const sheen = new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.45);
    return new THREE.MeshPhysicalMaterial({ color, roughness: 0.95, sheen: 1, sheenColor: sheen, sheenRoughness: 0.45, bumpMap: flockMap, bumpScale: 0.6 });
  });
}
function ellipsoid(rx, ry, rz, material, seg = 24) {
  const m = shadowed(new THREE.Mesh(new THREE.SphereGeometry(1, seg, Math.round(seg * 0.75)), material));
  m.scale.set(rx, ry, rz);
  return m;
}
// Point on the head's surface in direction (x, y, z), for eyes and the nose.
function onHead(r, x, y, z, lift = 0) {
  const v = new THREE.Vector3(x, y, z).normalize();
  return new THREE.Vector3(v.x * (r[0] + lift), v.y * (r[1] + lift), v.z * (r[2] + lift));
}

export function animal({ kind = "cat", outfit = null, cloth = "#3d5a4c", seed = 1, sit = false, extra = null } = {}) {
  const sp = SPECIES[kind] || SPECIES.cat;
  const rand = seeded(seed);
  const fur = furMat(sp.fur);
  const light = furMat(sp.muzzle);
  const clothM = mat(`cloth-${cloth}`, () => std(cloth, 0.88));
  const bead = mat("bead", () => new THREE.MeshPhysicalMaterial({ color: "#16110e", roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }));
  const g = new THREE.Group();
  const body = new THREE.Group();
  g.add(body);
  // Legs: short and round, paws a little lighter.
  const legs = [];
  for (const x of [-0.105, 0.105]) {
    const leg = new THREE.Group();
    leg.position.set(x, 0.2, 0);
    leg.add(at(ellipsoid(0.085, 0.12, 0.09, fur), 0, -0.08, 0));
    leg.add(at(ellipsoid(0.08, 0.05, 0.11, light), 0, -0.17, 0.035));
    if (sit) leg.rotation.x = -Math.PI / 2;
    body.add(leg); legs.push(leg);
  }
  // Pear-shaped body with a lighter tummy.
  const torso = lathe([[0, 0], [0.17, 0.01], [0.235, 0.1], [0.245, 0.24], [0.215, 0.38], [0.15, 0.48], [0.07, 0.53], [0, 0.54]], fur, 32);
  torso.scale.z = 0.86; torso.position.y = 0.12;
  body.add(torso);
  body.add(at(ellipsoid(0.16, 0.18, 0.08, light), 0, 0.33, 0.14));
  if (sp.patch) {
    const patch = furMat(sp.patch);
    for (const leg of legs) leg.children[0].material = patch;
  }
  // Outfits.
  if (outfit === "apron") {
    const apron = lathe([[0.01, 0], [0.25, 0], [0.255, 0.12], [0.24, 0.26], [0.2, 0.36], [0.01, 0.36]], clothM, 32, 0, Math.PI * 0.62);
    apron.rotation.y = Math.PI * 0.19; apron.scale.set(1.04, 1, 0.92);
    apron.position.y = 0.1;
    body.add(apron);
    body.add(at(rbox(0.2, 0.16, 0.03, 0.01, clothM), 0, 0.47, 0.17)).children.at(-1).rotation.x = -0.25;
  } else if (outfit === "dress") {
    const skirt = lathe([[0, 0.34], [0.2, 0.34], [0.25, 0.2], [0.3, 0.02], [0.29, 0], [0.24, 0.02], [0, 0.02]], clothM, 40);
    skirt.scale.z = 0.88; skirt.position.y = 0.1;
    body.add(skirt);
    body.add(at(ellipsoid(0.17, 0.1, 0.15, clothM), 0, 0.5, 0));
  } else if (outfit === "sweater") {
    const top = lathe([[0, 0.18], [0.243, 0.18], [0.25, 0.24], [0.222, 0.38], [0.155, 0.48], [0.09, 0.52], [0, 0.52]], clothM, 32);
    top.scale.z = 0.88; top.position.y = 0.12;
    body.add(top);
  } else if (outfit === "scarf") {
    body.add(at(shadowed(new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.035, 10, 24), clothM)), 0, 0.62, 0)).children.at(-1).rotation.x = Math.PI / 2;
    body.add(at(rbox(0.07, 0.2, 0.03, 0.012, clothM), 0.06, 0.52, 0.13));
  }
  // Arms.
  const arms = [];
  for (const side of [-1, 1]) {
    const arm = new THREE.Group();
    arm.position.set(side * 0.2, 0.55, 0.02);
    const sleeve = outfit === "sweater" || outfit === "dress" ? clothM : fur;
    arm.add(at(shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.16, 6, 14), sleeve)), 0, -0.1, 0));
    arm.add(at(ellipsoid(0.058, 0.06, 0.058, light), 0, -0.21, 0));
    arm.rotation.z = side * 0.38;
    if (sit) arm.rotation.x = -0.6;
    body.add(arm); arms.push(arm);
  }
  // Head: big and round, muzzle, bead eyes, nose, ears.
  const head = new THREE.Group();
  head.position.y = 0.88;
  const r = [0.255, 0.235, 0.23];
  head.add(ellipsoid(...r, fur, 32));
  if (sp.patch) {
    const patch = furMat(sp.patch);
    for (const sx of [-1, 1]) head.add(at(ellipsoid(0.06, 0.05, 0.02, patch), ...onHead(r, sx * 0.4, 0.12, 0.9, -0.012).toArray())).children.at(-1).lookAt(0, 0, 0);
  }
  const muzzle = ellipsoid(0.115, 0.075, 0.08, light);
  muzzle.position.copy(onHead(r, 0, -0.38, 0.92, -0.05));
  head.add(muzzle);
  for (const sx of [-1, 1]) head.add(at(ellipsoid(0.03, 0.036, 0.022, bead, 16), ...onHead(r, sx * 0.4, 0.12, 0.9, -0.006).toArray()));
  const nose = ellipsoid(0.028, 0.02, 0.02, mat(`nose-${kind}`, () => std(kind === "rabbit" || kind === "cat" ? "#c98b86" : "#2a211d", 0.35)), 14);
  nose.position.copy(onHead(r, 0, -0.2, 1, 0.01));
  head.add(nose);
  const earM = sp.earColor ? furMat(sp.earColor) : fur;
  const inner = mat("earinner", () => std("#e7b9ae", 0.8));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Group();
    if (sp.ear === "cat") {
      ear.add(shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.085, 0.15, 18), earM)));
      ear.add(at(shadowed(new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.09, 14), inner)), 0, -0.015, 0.028));
      ear.position.set(sx * 0.15, 0.2, -0.01); ear.rotation.z = -sx * 0.32;
    } else if (sp.ear === "round") {
      ear.add(ellipsoid(0.075, 0.075, 0.035, earM));
      ear.add(at(ellipsoid(0.045, 0.045, 0.02, sp.earColor ? earM : light), 0, 0, 0.018));
      ear.position.set(sx * 0.18, 0.18, -0.02); ear.rotation.z = -sx * 0.4;
    } else if (sp.ear === "long") {
      ear.add(at(ellipsoid(0.055, 0.17, 0.03, earM), 0, 0.14, 0));
      ear.add(at(ellipsoid(0.03, 0.13, 0.012, inner), 0, 0.14, 0.022));
      ear.position.set(sx * 0.09, 0.18, -0.03); ear.rotation.z = -sx * 0.15; ear.rotation.x = -0.15;
    } else {
      ear.add(at(ellipsoid(0.06, 0.13, 0.03, furMat(new THREE.Color(sp.fur).offsetHSL(0, 0, -0.12).getStyle())), 0, -0.09, 0));
      ear.position.set(sx * 0.22, 0.12, -0.02); ear.rotation.z = sx * 0.35;
    }
    head.add(ear);
  }
  if (extra === "cap") {
    const capM = mat("capcloth", () => std("#3d5a4c", 0.8));
    head.add(at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), capM)), 0, 0.1, -0.02));
  }
  if (extra === "rider") {
    const helmetM = mat("helmet", () => std("#e8e4dc", 0.25, 0.1));
    head.add(at(shadowed(new THREE.Mesh(new THREE.SphereGeometry(0.275, 28, 14, 0, Math.PI * 2, 0, Math.PI * 0.5), helmetM)), 0, 0.03, -0.02));
    body.add(at(rbox(0.38, 0.4, 0.28, 0.04, mat("deliverybox", () => std("#d0613f", 0.55))), 0, 0.42, -0.3));
  }
  // Tail.
  const tail = kind === "rabbit" || kind === "bear" || kind === "panda"
    ? at(ellipsoid(0.07, 0.07, 0.07, kind === "rabbit" ? light : fur), 0, 0.2, -0.22)
    : at(shadowed(new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.28, 6, 10), fur)), 0, 0.3, -0.26);
  if (kind === "cat" || kind === "graycat" || kind === "dog") tail.rotation.x = -0.9;
  body.add(tail);
  head.rotation.z = (rand() - 0.5) * 0.12;
  body.add(head);
  g.scale.setScalar(0.95);
  if (sit) body.position.y = 0.36;
  g.userData = { legs, arms, head, body, phase: rand() * 10, sit };
  return g;
}

// ---------- room ----------

function buildRoom(root) {
  const floorTex = woodPlanks({ base: "#8c684a", planks: 10 });
  floorTex.map.repeat.set(3.2, 3.2); floorTex.roughnessMap.repeat.set(3.2, 3.2);
  const floorM = std("#ffffff", 0.5, 0, { map: floorTex.map, roughnessMap: floorTex.roughnessMap });
  const floor = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(W, D), floorM), false, true);
  floor.rotation.x = -Math.PI / 2;
  root.add(floor);

  // Plinth: dark walnut base with a thin cream trim, like a museum diorama.
  const plinthM = std("#3b2a20", 0.42, 0);
  const plinth = rbox(W + 0.5, 0.55, D + 0.5, 0.06, plinthM);
  plinth.position.set(0, -0.3, 0);
  root.add(plinth);
  const trim = rbox(W + 0.3, 0.04, D + 0.3, 0.015, std("#d9cdb9", 0.5));
  trim.position.set(0, -0.026, 0);
  root.add(trim);

  const wallTex = plaster({ base: "#e8ddcf" });
  const wallM = std("#ffffff", 0.92, 0, { map: wallTex.map });
  const back = shadowed(new THREE.Mesh(new THREE.BoxGeometry(W, WALL_H, T), wallM), true, true);
  back.position.set(0, WALL_H / 2, -D / 2 - T / 2);
  // Left wall is built around the window opening so daylight falls through onto the floor.
  const z0 = -D / 2 - T, z1 = D / 2, wz0 = -0.35, wz1 = 2.15, wy0 = 0.9, wy1 = 2.6;
  const leftPart = (y0, y1, za, zb) => {
    const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(T, y1 - y0, zb - za), wallM), true, true);
    m.position.set(-W / 2 - T / 2, (y0 + y1) / 2, (za + zb) / 2);
    return m;
  };
  root.add(back, leftPart(0, wy0, z0, z1), leftPart(wy1, WALL_H, z0, z1), leftPart(wy0, wy1, z0, wz0), leftPart(wy0, wy1, wz1, z1));
  // Sage wainscoting with a rail on the left wall and the right half of the back wall.
  const panelM = std("#8fa08a", 0.75);
  const railM = std("#6f8069", 0.6);
  root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.9, D), panelM)), -W / 2 + 0.0125, 0.45, 0));
  root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.04, D), railM)), -W / 2 + 0.025, 0.9, 0));
  root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.9, 0.025), panelM)), W / 2 - 1.35, 0.45, -D / 2 + 0.0125));
  root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(2.7, 0.04, 0.05), railM)), W / 2 - 1.35, 0.9, -D / 2 + 0.025));
  for (let i = 0; i < 9; i++) root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.7, 0.6), railM)), -W / 2 + 0.03, 0.45, -2.6 + i * 0.65));
  // Wall caps: show the cut, a darker section line.
  const capM = std("#cbbfae", 0.8);
  root.add(at(new THREE.Mesh(new THREE.BoxGeometry(W + T, 0.02, T + 0.002), capM), -T / 2, WALL_H + 0.01, -D / 2 - T / 2));
  root.add(at(new THREE.Mesh(new THREE.BoxGeometry(T + 0.002, 0.02, D + T), capM), -W / 2 - T / 2, WALL_H + 0.01, -T / 2));

  // Skirting boards.
  const skirtM = std("#5a3a28", 0.5);
  root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(W, 0.12, 0.03), skirtM)), 0, 0.06, -D / 2 + 0.015));
  root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.12, D), skirtM)), -W / 2 + 0.015, 0.06, 0));

  // Subway tile backsplash behind the bar.
  const tiles = subwayTiles();
  tiles.map.repeat.set(5, 1.2); tiles.roughnessMap.repeat.set(5, 1.2);
  const tileM = std("#ffffff", 0.25, 0, { map: tiles.map, roughnessMap: tiles.roughnessMap });
  const splash = shadowed(new THREE.Mesh(new THREE.PlaneGeometry(4.2, 1.5), tileM), false, true);
  splash.position.set(-1.2, 0.75 + 0.12, -D / 2 + 0.005);
  root.add(splash);

  // Window in the left wall: frame, mullions, glass with a soft outside view.
  const frameM = std("#2d2b28", 0.45, 0.4);
  const view = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), new THREE.MeshBasicMaterial({ map: windowView(), toneMapped: true }));
  view.rotation.y = Math.PI / 2; view.position.set(-W / 2 + 0.006, 1.75, 0.9);
  root.add(view);
  const glassM = new THREE.MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.03, transparent: true, opacity: 0.12, envMapIntensity: 1.5 });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.6), glassM);
  glass.rotation.y = Math.PI / 2; glass.position.set(-W / 2 + 0.02, 1.75, 0.9);
  root.add(glass);
  const bar = (w, h, d, x, y, z) => root.add(at(shadowed(new THREE.Mesh(new THREE.BoxGeometry(w, h, d), frameM)), x, y, z));
  bar(0.06, 0.06, 2.5, -W / 2 + 0.03, 2.58, 0.9);
  bar(0.06, 0.06, 2.5, -W / 2 + 0.03, 0.92, 0.9);
  for (const z of [-0.32, 0.5, 1.3, 2.12]) bar(0.05, 1.7, 0.05, -W / 2 + 0.03, 1.75, z);
  bar(0.04, 0.04, 2.45, -W / 2 + 0.03, 2.05, 0.9);
  // Sill.
  root.add(at(rbox(0.22, 0.04, 2.6, 0.01, std("#9c6c46", 0.5)), -W / 2 + 0.11, 0.9, 0.9));
}

function buildBar(root) {
  const counterFront = std("#ffffff", 0.6, 0, { map: slats().map });
  const top = std("#ffffff", 0.2, 0, { map: marble().map });
  const z = -D / 2 + 1.25;
  const bar = group(
    at(rbox(3.6, BAR_H - 0.03, 0.62, 0.02, counterFront), 0, (BAR_H - 0.03) / 2, 0),
    at(rbox(3.7, 0.05, 0.7, 0.012, top), 0, BAR_H - 0.025, 0.02),
    at(rbox(3.5, 0.06, 0.5, 0.01, std("#2b2b2b", 0.6)), 0, 0.03, 0.06),
  );
  bar.position.set(-1.45, 0, z);
  root.add(bar);
  // Back counter along the wall.
  const backCounter = group(
    at(rbox(4.1, BACK_H - 0.03, 0.55, 0.02, std("#e9e3d8", 0.6)), 0, (BACK_H - 0.03) / 2, 0),
    at(rbox(4.15, 0.04, 0.6, 0.01, top), 0, BACK_H - 0.02, 0),
  );
  backCounter.position.set(-1.2, 0, -D / 2 + 0.29);
  root.add(backCounter);
  return z;
}

// ---------- the scene class ----------

export class CafeScene {
  constructor(host, { quality = "high" } = {}) {
    this.host = host;
    this.quality = quality;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.9;
    host.appendChild(this.renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#ebe5dc");
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.25;
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(18, 1, 1, 100);
    this.target = new THREE.Vector3(-0.2, 0.9, 0.1);
    this.azimuth = Math.PI / 4;
    this.distance = 23.5;

    // Light: a big soft key from the open front-right corner and a warm fill bouncing off the floor.
    const hemi = new THREE.HemisphereLight("#fff4e6", "#a88a6c", 0.22);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#ffeacc", 2.8);
    sun.position.set(6, 11, 7);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const s = 6;
    Object.assign(sun.shadow.camera, { left: -s, right: s, top: s, bottom: -s, near: 1, far: 30 });
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
    scene.add(sun, sun.target);
    // Light coming in through the window.
    const windowLight = new THREE.SpotLight("#ffe2b8", 160, 14, 0.6, 0.45, 1.5);
    windowLight.position.set(-W / 2 - 3.5, 4.2, 0.4);
    windowLight.target.position.set(0.5, 0, 0.6);
    windowLight.castShadow = true;
    windowLight.shadow.mapSize.set(1024, 1024);
    windowLight.shadow.bias = -0.0005; windowLight.shadow.normalBias = 0.02;
    scene.add(windowLight, windowLight.target);

    const root = new THREE.Group();
    scene.add(root);
    this.root = root;
    buildRoom(root);
    const barZ = buildBar(root);
    this.pieces = this.buildPieces(barZ);
    this.people = [];
    for (const piece of this.pieces) root.add(piece.object);
    root.traverse((o) => { if (o.userData?.legs) this.people.push(o); });

    this.steam = this.buildSteam();
    root.add(this.steam);

    const composer = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
    composer.addPass(new RenderPass(scene, this.camera));
    this.gtao = new GTAOPass(scene, this.camera, 1, 1);
    this.gtao.blendIntensity = 1.25;
    this.gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.6, thickness: 2, scale: 1.4, samples: 16 });
    this.gtao.updatePdMaterial({ radius: 6, rings: 2, samples: 16 });
    composer.addPass(this.gtao);
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.18, 0.5, 0.92);
    composer.addPass(this.bloom);
    composer.addPass(new OutputPass());
    this.tiltH = new ShaderPass(tiltShader(true));
    this.tiltV = new ShaderPass(tiltShader(false));
    composer.addPass(this.tiltH);
    composer.addPass(this.tiltV);
    this.grade = new ShaderPass(gradeShader());
    composer.addPass(this.grade);
    this.composer = composer;

    this.clock = new THREE.Clock();
    this.resize();
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(host);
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
    const behind = barZ - 0.53;
    // Staff stand on a hidden step behind the bar so they can be seen over it.
    const step = 0.2;
    add(at(register(), 0.0, BAR_H, barZ + 0.05, -0.25));
    const shelves = new THREE.Group();
    shelves.add(at(shelf(2.2), -1.7, 1.85, -D / 2 + 0.13), at(shelf(2.2), -1.7, 2.35, -D / 2 + 0.13));
    for (let i = 0; i < 6; i++) shelves.add(at(jar(i), -2.6 + i * 0.32, 1.87, -D / 2 + 0.13));
    const bagColors = ["#c9b08a", "#3f5d4a", "#a8452f", "#2f3b55", "#d8c7a6"];
    for (let i = 0; i < 5; i++) shelves.add(at(coffeeBag(bagColors[i], i), -2.5 + i * 0.36, 2.37, -D / 2 + 0.13));
    for (let i = 0; i < 6; i++) shelves.add(at(cup(i % 2 ? "#e9e2d6" : "#2f4a3f", 1.1), -2.55 + i * 0.3, BACK_H, -D / 2 + 0.3));
    add(shelves);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.95), std("#ffffff", 0.9, 0, { map: chalkboard().map }));
    const menu = group(at(rbox(1.4, 1.05, 0.04, 0.01, std("#5a3a28", 0.5)), 0, 0, -0.01), at(board, 0, 0, 0.012));
    add(at(menu, 0.25, 2.2, -D / 2 + 0.03));
    add(group(...[-2.6, -1.45, -0.3].map((x) => at(pendant(0.95), x, WALL_H, barZ))));
    add(at(plant(1, 1.3), -W / 2 + 0.35, 0, -0.65));
    add(at(plant(2, 0.9, "#b98a6a"), 3.1, 0, -2.4), ["roaster", -1]);
    // The owner (you) is always behind the bar.
    this.owner = add(at(animal({ kind: "cat", outfit: "apron", cloth: "#6b4a33", seed: 21 }), -0.55, step, behind));
    add(at(animal({ kind: "rabbit", outfit: "apron", cloth: "#3d5a4c", extra: "cap", seed: 31 }), 0.2, step, behind), ["parttimer", 1]);
    add(at(animal({ kind: "dog", outfit: "apron", cloth: "#3d5a4c", extra: "cap", seed: 32 }), 1.1, 0, 0.25, -0.6), ["parttimer", 25]);
    this.espresso = add(at(espressoMachine(), -1.6, BAR_H, barZ - 0.02, Math.PI), ["espresso", 1]);
    add(at(grinder(), -0.95, BAR_H, barZ - 0.02, Math.PI), ["espresso", 10]);
    this.barista = add(at(animal({ kind: "bear", outfit: "apron", cloth: "#2f3b30", seed: 4 }), -2.15, step, behind), ["barista", 1]);
    add(at(animal({ kind: "graycat", outfit: "apron", cloth: "#2f3b30", seed: 8 }), -2.85, step, behind, 0.4), ["barista", 25]);
    add(at(showcase(), 1.15, 0, barZ - 0.02), ["dessert", 1]);
    // Customers waiting at the counter.
    add(at(animal({ kind: "panda", outfit: "scarf", cloth: "#b8574a", seed: 11 }), 0.1, 0, barZ + 0.95, Math.PI), ["parttimer", 1]);
    add(at(animal({ kind: "rabbit", outfit: "dress", cloth: "#8fa5b8", seed: 12 }), 0.35, 0, barZ + 1.8, Math.PI + 0.2), ["espresso", 1]);
    add(at(animal({ kind: "dog", outfit: "sweater", cloth: "#c9a86a", seed: 19 }), -0.75, 0, barZ + 0.95, Math.PI - 0.15), ["dessert", 10]);
    // Tables, each with a seated guest once the coffee is good enough.
    const rug = group(rbox(2.2, 0.012, 3.2, 0.005, std("#c9b79c", 0.95)), at(rbox(2.0, 0.014, 3.0, 0.005, std("#b59f80", 0.95)), 0, 0.002, 0));
    add(at(rug, -2.3, 0.006, 1.6), ["seats", 5]);
    const tables = [[-0.35, 2.15, 0.3, 0], [-2.6, 1.0, 0, 5], [-2.6, 2.3, 0, 15], [1.55, 2.2, 0.2, 30]];
    const guests = [
      { kind: "cat", outfit: "dress", cloth: "#c98f7a", seed: 13 }, { kind: "bear", outfit: "sweater", cloth: "#7e93a6", seed: 14 },
      { kind: "rabbit", outfit: "sweater", cloth: "#d8c49a", seed: 15 }, { kind: "graycat", outfit: "scarf", cloth: "#8a9a7a", seed: 16 },
    ];
    tables.forEach(([x, z, ry, n], i) => {
      const set = add(at(tableSet(3 + i * 2, 2 - (i % 2)), x, 0, z, ry), ["seats", n]);
      set.userData.seats.forEach((seat, k) => {
        const guest = animal({ ...guests[(i + k) % 4], seed: guests[(i + k) % 4].seed + k * 7, sit: true });
        guest.position.set(seat.x, 0, seat.z);
        guest.rotation.y = seat.ry;
        const holder = group(guest);
        holder.position.copy(set.position); holder.rotation.y = ry;
        add(holder, k ? ["dessert", Math.max(1, n)] : ["barista", 1]).userData.alsoNeeds = ["seats", n];
      });
    });
    add(at(animal({ kind: "bear", outfit: "sweater", cloth: "#3e4a5a", extra: "rider", seed: 41 }), 2.45, 0, -0.95, -Math.PI / 2 - 0.3), ["delivery", 1]);
    add(at(roaster(), 2.85, 0, -2.45, -0.2), ["roaster", 1]);
    add(at(breadRack(), 1.95, 0, -D / 2 + 0.24), ["bakery", 1]);
    add(at(goodsIsland(), 2.45, 0, 0.45, 0.25), ["goods", 1]);
    add(at(frames(3), -W / 2 + 0.02, 1.85, -2.45), ["branch", 1]);
    add(at(sacks(), 2.9, 0, -1.6, 0.3), ["farm", 1]);
    add(at(worldMap(), 1.95, 2.3, -D / 2 + 0.02), ["global", 1]);
    return list;
  }

  // Show what the player owns. `counts` maps line ids to how many they have.
  setLevel(counts = {}) {
    const meets = (need) => {
      if (!need) return true;
      const [id, n] = need;
      return n < 0 ? !(counts[id] > 0) : (counts[id] || 0) >= n;
    };
    for (const piece of this.pieces) piece.object.visible = meets(piece.need) && meets(piece.object.userData.alsoNeeds);
  }

  // A hand-made coffee: the owner's arm moves and a puff of steam rises.
  pour() {
    this.pourAt = this.clock.getElapsedTime();
  }

  buildSteam() {
    const tex = softDot();
    const g = new THREE.Group();
    const material = new THREE.SpriteMaterial({ map: tex, color: "#ffffff", transparent: true, opacity: 0.25, depthWrite: false });
    for (let i = 0; i < 6; i++) {
      const sprite = new THREE.Sprite(material.clone());
      sprite.userData.offset = i / 6;
      g.add(sprite);
    }
    g.position.set(-1.78, BAR_H + 0.33, -D / 2 + 1.5);
    return g;
  }

  resize() {
    const w = Math.max(1, this.host.clientWidth), h = Math.max(1, this.host.clientHeight);
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    const ratio = this.renderer.getPixelRatio();
    this.gtao.setSize(w * ratio, h * ratio);
    for (const pass of [this.tiltH, this.tiltV]) pass.uniforms.resolution.value.set(w * ratio, h * ratio);
    this.camera.aspect = w / h;
    // Frame the whole diorama (plinth corners and wall tops) whatever the shape of the box, with a small margin.
    const place = (distance) => {
      this.camera.position.set(
        this.target.x + Math.sin(this.azimuth) * distance * 0.78,
        this.target.y + distance * 0.62,
        this.target.z + Math.cos(this.azimuth) * distance * 0.78,
      );
      this.camera.lookAt(this.target);
      this.camera.updateProjectionMatrix();
      this.camera.updateMatrixWorld();
    };
    // Centre the projected diorama (a little above the middle, leaving room for the brew button) and fit it.
    const corners = [];
    for (const x of [-W / 2 - 0.3, W / 2 + 0.3]) for (const z of [-D / 2 - 0.3, D / 2 + 0.3]) for (const y of [-0.55, WALL_H]) corners.push(new THREE.Vector3(x, y, z));
    const aim = new THREE.Vector3(-0.2, 0.9, 0.1);
    let distance = this.distance;
    for (let pass = 0; pass < 3; pass++) {
      this.target.copy(aim);
      place(distance);
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const corner of corners) {
        const p = corner.clone().project(this.camera);
        minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y);
      }
      const half = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2)) * this.camera.position.distanceTo(this.target);
      const right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
      const up = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
      const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2 - 0.04;
      aim.addScaledVector(right, cx * half * this.camera.aspect).addScaledVector(up, cy * half);
      const extent = Math.max((maxX - minX) / 2 / 0.96, (maxY - minY) / 2 / 0.93);
      distance *= extent;
    }
    this.target.copy(aim);
    place(distance);
    this.dirty = true;
  }

  loop(stamp = 0) {
    if (!this.running) return;
    this.frame = requestAnimationFrame(this.loop);
    if (!this.onScreen || stamp - (this.lastFrame || 0) < 32) return;
    this.lastFrame = stamp;
    const t = this.clock.getElapsedTime();
    for (const p of this.people) {
      if (!p.visible && !p.parent?.visible) continue;
      const { head, arms, phase, sit } = p.userData;
      head.rotation.y = Math.sin(t * 0.4 + phase) * 0.18;
      if (!sit) arms[0].rotation.x = Math.sin(t * 0.8 + phase) * 0.06;
    }
    // Pouring: the owner lifts an arm for a moment and the steam thickens.
    const since = t - (this.pourAt ?? -10);
    const pour = since < 0.9 ? Math.sin(Math.min(1, since / 0.9) * Math.PI) : 0;
    this.owner.userData.arms[1].rotation.x = -pour * 0.9;
    const steamy = this.espresso.visible ? 1 : 0.6;
    this.steam.position.x = this.espresso.visible ? -1.78 : -0.55;
    this.steam.position.z = this.espresso.visible ? -D / 2 + 1.0 : -D / 2 + 1.35;
    this.steam.children.forEach((sprite) => {
      const k = (t * 0.25 + sprite.userData.offset) % 1;
      sprite.position.set(Math.sin(k * 6 + sprite.userData.offset * 9) * 0.04, k * 0.5, 0);
      sprite.scale.setScalar(0.06 + k * 0.16 + pour * 0.06);
      sprite.material.opacity = Math.sin(k * Math.PI) * (0.16 * steamy + pour * 0.25);
    });
    this.composer.render();
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.observer.disconnect();
    this.visibility.disconnect();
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

// Gentle photographic grade: slight saturation lift, warm highlights, soft vignette and fine grain.
function gradeShader() {
  return {
    uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
    vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }",
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float time; varying vec2 vUv;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
      void main(){
        vec3 c = texture2D(tDiffuse, vUv).rgb;
        float l = dot(c, vec3(0.299,0.587,0.114));
        c = mix(vec3(l), c, 1.08);
        c *= mix(vec3(1.0), vec3(1.03,1.0,0.96), smoothstep(0.4,1.0,l));
        float v = smoothstep(0.95, 0.35, length(vUv - 0.5));
        c *= mix(0.9, 1.0, v);
        c += (hash(vUv * 900.0) - 0.5) * 0.012;
        gl_FragColor = vec4(c, 1.0);
      }`,
  };
}
