import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { flock } from "./textures.js";
import modelUrl from "./figures.glb?url";

// The cafe's animal figurines. Every character is the same sculpted body and skeleton (figures.glb, made by
// tools/cafe/figure_model.py in Blender) with small variations: head and ears, tail, fur colours and pattern,
// build, size and outfit. `Rig` moves the skeleton: walking with bending knees and swinging arms, sitting,
// carrying a cup, working at the bar, talking, plus small idle life (breathing, looking around, ears, tail, blinks).

const UNIT = 1e-4; // model positions are stored as whole numbers of this many metres
const UV_RANGE = 8; // fur UVs are stored as 0..1 of this many repeats
const ARM_REST = THREE.MathUtils.degToRad(55); // the model's arms point this far out from straight down
const HIP_Y = 0.33;
const SEAT_Y = 0.47; // chair seat (world)
const STRIDE = 0.62; // metres walked per full walk cycle (two steps)

// Kinds of animal. `head` picks the sculpt, the rest are small variations on the shared body.
export const SPECIES = {
  cat: { head: "cat", fur: "#e9dcc8", light: "#f7f1e8", tail: "long", nose: "#c98b86" },
  graycat: { head: "cat", fur: "#a3a3a6", light: "#e9e7e3", tail: "long", nose: "#3a2f2c", build: 0.98 },
  bear: { head: "bear", fur: "#9a6c4a", light: "#d9bd9c", tail: "pom", nose: "#2a211d", build: 1.07, headSize: 1.02 },
  rabbit: { head: "rabbit", fur: "#f2ece3", light: "#fbf8f3", tail: "pom", tailLight: true, nose: "#c98b86", build: 0.95 },
  dog: { head: "dog", fur: "#d2a878", light: "#f3e4cf", tail: "short", nose: "#2a211d", pattern: "#b98d5e", headPattern: true },
  panda: { head: "bear", fur: "#f2efe9", light: "#fbf9f5", tail: "pom", nose: "#2a211d", pattern: "#2b2725", headPattern: true, bodyPattern: true, build: 1.09, headSize: 1.02 },
};
const PINK = "#e7b9ae";

let lib = null;
let loading = null;
// Loads the model once; figures can be made after this resolves.
export function loadFigures() {
  loading ||= new GLTFLoader().loadAsync(modelUrl).then((gltf) => { lib = read(gltf); return lib; });
  return loading;
}

function read(gltf) {
  gltf.scene.updateMatrixWorld(true);
  const parts = new Map();
  let skeleton = null;
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    parts.set(o.name, grab(o.geometry));
    skeleton ||= o.skeleton;
  });
  const names = skeleton.bones.map((bone) => bone.name);
  const index = new Map(names.map((name, i) => [name, i]));
  const unscale = new THREE.Matrix4().makeScale(1 / UNIT, 1 / UNIT, 1 / UNIT);
  const inverses = skeleton.boneInverses.map((m) => m.clone().multiply(unscale));
  // A clean copy of the bones (no meshes), standing in the armature's own frame.
  const top = skeleton.bones.filter((bone) => !bone.parent?.isBone);
  const holder = top[0].parent;
  const template = new THREE.Group();
  if (holder) holder.matrixWorld.decompose(template.position, template.quaternion, template.scale);
  for (const bone of top) template.add(bone.clone(true));
  template.updateMatrixWorld(true);
  // Rest pose of every bone, and the two fixed turns that let poses be given in the figure's own axes
  // (x = its left, y = up, z = front) as if the arms hung straight down.
  const rest = new Map();
  const armTurn = (name) => {
    if (!/^(upperarm|forearm|hand)_/.test(name)) return new THREE.Quaternion();
    return new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), name.endsWith("_L") ? ARM_REST : -ARM_REST);
  };
  template.traverse((bone) => {
    if (!bone.isBone) return;
    const world = new THREE.Quaternion();
    bone.getWorldQuaternion(world);
    const parentTurn = bone.parent.isBone ? armTurn(bone.parent.name) : new THREE.Quaternion();
    const a = bone.quaternion.clone().multiply(world.clone().invert()).multiply(parentTurn);
    const b = armTurn(bone.name).invert().multiply(world);
    rest.set(bone.name, { a, b, position: bone.position.clone(), world: bone.matrixWorld.clone(), fromWorld: bone.matrixWorld.clone().invert() });
  });
  return { parts, names, index, inverses, template, rest };
}

// One part's vertices as plain arrays in metres.
function grab(geometry) {
  const { position, normal, uv, color, skinIndex, skinWeight } = geometry.attributes;
  const n = position.count;
  const out = { n, position: new Float32Array(n * 3), normal: new Float32Array(n * 3), uv: uv ? new Float32Array(n * 2) : null,
    mask: color ? new Float32Array(n * 3) : null, skinIndex: new Uint16Array(n * 4), skinWeight: new Float32Array(n * 4), index: Array.from(geometry.index.array) };
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    out.position.set([position.getX(i) * UNIT, position.getY(i) * UNIT, position.getZ(i) * UNIT], i * 3);
    v.set(normal.getX(i), normal.getY(i), normal.getZ(i)).normalize();
    out.normal.set([v.x, v.y, v.z], i * 3);
    if (uv) out.uv.set([uv.getX(i) * UV_RANGE, uv.getY(i) * UV_RANGE], i * 2);
    if (color) out.mask.set([color.getX(i), color.getY(i), color.getZ(i)], i * 3);
    out.skinIndex.set([skinIndex.getX(i), skinIndex.getY(i), skinIndex.getZ(i), skinIndex.getW(i)], i * 4);
    const w = [skinWeight.getX(i), skinWeight.getY(i), skinWeight.getZ(i), skinWeight.getW(i)];
    const sum = w[0] + w[1] + w[2] + w[3] || 1;
    out.skinWeight.set(w.map((x) => x / sum), i * 4);
  }
  return out;
}

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Join parts into one skinned geometry. `paint(part)` returns a fixed colour or a function of the part's mask;
// `build` widens or slims the tummy (everything worn over it follows, since it rides the same bones).
function join(list, build = 1) {
  const total = list.reduce((sum, { part }) => sum + part.n, 0);
  const position = new Float32Array(total * 3), normal = new Float32Array(total * 3), uv = new Float32Array(total * 2);
  const color = new Float32Array(total * 3), skinIndex = new Uint16Array(total * 4), skinWeight = new Float32Array(total * 4);
  const index = [];
  const torso = new Set(["hips", "spine", "chest"].map((name) => lib.index.get(name)));
  let at = 0;
  const c = new THREE.Color();
  for (const { part, paint } of list) {
    position.set(part.position, at * 3);
    normal.set(part.normal, at * 3);
    if (part.uv) uv.set(part.uv, at * 2);
    skinIndex.set(part.skinIndex, at * 4);
    skinWeight.set(part.skinWeight, at * 4);
    for (let i = 0; i < part.n; i++) {
      if (typeof paint === "function") paint(c, part.mask ? part.mask[i * 3] : 0, part.mask ? part.mask[i * 3 + 1] : 0, part.mask ? part.mask[i * 3 + 2] : 0);
      else c.copy(paint);
      color.set([c.r, c.g, c.b], (at + i) * 3);
      if (build !== 1) {
        let w = 0;
        for (let k = 0; k < 4; k++) if (torso.has(part.skinIndex[i * 4 + k])) w += part.skinWeight[i * 4 + k];
        const y = part.position[i * 3 + 1];
        const k = 1 + (build - 1) * w * smooth(0.2, 0.36, y) * smooth(0.68, 0.5, y);
        position[(at + i) * 3] *= k;
        position[(at + i) * 3 + 2] *= k;
      }
    }
    for (const i of part.index) index.push(i + at);
    at += part.n;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(position, 3));
  g.setAttribute("normal", new THREE.BufferAttribute(normal, 3));
  g.setAttribute("uv", new THREE.BufferAttribute(uv, 2));
  g.setAttribute("color", new THREE.BufferAttribute(color, 3));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(skinIndex, 4));
  g.setAttribute("skinWeight", new THREE.BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.6, 0), 1.2);
  g.boundingBox = new THREE.Box3(new THREE.Vector3(-0.7, -0.1, -0.7), new THREE.Vector3(0.7, 1.5, 0.7));
  return g;
}

const cache = new Map();
const cached = (key, make) => { if (!cache.has(key)) cache.set(key, make()); return cache.get(key); };
let materials = null;
function looks() {
  if (materials) return materials;
  const bump = flock();
  materials = {
    // Flocked fur: matte with a soft pale sheen at grazing angles; colours come from the vertices.
    fur: new THREE.MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.95, sheen: 0.85, sheenColor: new THREE.Color("#fff6ea"), sheenRoughness: 0.5, bumpMap: bump, bumpScale: 0.6 }),
    cloth: new THREE.MeshStandardMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.88 }),
    gloss: new THREE.MeshPhysicalMaterial({ color: "#ffffff", vertexColors: true, roughness: 0.14, clearcoat: 1, clearcoatRoughness: 0.06 }),
  };
  return materials;
}

const IDENTITY = new THREE.Matrix4();
const OUTFITS = { apron: ["apron"], sweater: ["sweater"], dress: ["dress"], scarf: ["scarf"] };

// A figure standing at its own origin, facing +z. `userData.rig` drives it (see Rig).
export function figure({ kind = "cat", outfit = null, cloth = "#3d5a4c", seed = 1, sit = false, extra = null, size = 0.95 } = {}) {
  if (!lib) throw new Error("figures are not loaded yet");
  const sp = SPECIES[kind] || SPECIES.cat;
  const mats = looks();
  const part = (name) => lib.parts.get(name);
  const build = sp.build || 1;
  const fur = cached(`fur|${kind}`, () => {
    const base = new THREE.Color(sp.fur), light = new THREE.Color(sp.light), pattern = sp.pattern ? new THREE.Color(sp.pattern) : null, pink = new THREE.Color(PINK);
    const mix = (usePattern) => (c, r, g, b) => {
      c.copy(base).lerp(light, r);
      if (pattern && usePattern) c.lerp(pattern, g);
      c.lerp(pink, b);
    };
    const tailColor = sp.tailLight ? light : sp.bodyPattern ? base : base;
    return join([
      { part: part("body"), paint: mix(sp.bodyPattern) },
      { part: part(`head_${sp.head}`), paint: mix(sp.headPattern) },
      { part: part(`tail_${sp.tail}`), paint: tailColor },
    ], build);
  });
  const face = cached(`face|${sp.head}|${sp.nose}|${extra === "rider"}`, () => join([
    { part: part(`eyes_${sp.head}`), paint: new THREE.Color("#120e0c") },
    { part: part(`nose_${sp.head}`), paint: new THREE.Color(sp.nose) },
    { part: part(`mouth_${sp.head}`), paint: new THREE.Color("#3a2a24") },
    ...(extra === "rider" ? [{ part: part("helmet"), paint: new THREE.Color("#e8e4dc") }] : []),
  ]));
  const worn = [...(OUTFITS[outfit] || []).map((name) => ({ part: part(name), paint: new THREE.Color(cloth) })),
    ...(extra === "cap" ? [{ part: part("cap"), paint: new THREE.Color("#3d5a4c") }] : [])];
  const clothes = worn.length ? cached(`cloth|${outfit}|${cloth}|${extra === "cap"}|${build}`, () => join(worn, build)) : null;

  const g = new THREE.Group();
  const bonesRoot = lib.template.clone(true);
  g.add(bonesRoot);
  const byName = new Map();
  bonesRoot.traverse((o) => { if (o.isBone) byName.set(o.name, o); });
  const skeleton = new THREE.Skeleton(lib.names.map((name) => byName.get(name)), lib.inverses);
  for (const [geometry, material] of [[fur, mats.fur], [face, mats.gloss], [clothes, mats.cloth]]) {
    if (!geometry) continue;
    const mesh = new THREE.SkinnedMesh(geometry, material);
    mesh.bind(skeleton, IDENTITY);
    mesh.frustumCulled = false;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);
  }
  g.scale.setScalar(size);
  const rig = new Rig(g, byName, { kind: sp.head, tail: sp.tail, seed, size, headSize: sp.headSize || 1 });
  rig.sit = sit;
  if (sit) rig.settle();
  // A point at the middle of the head, for speech bubbles.
  const head = new THREE.Object3D();
  head.position.set(0, 0.185, 0);
  byName.get("head").add(head);
  g.userData = { rig, head, size, phase: rig.seed, get sit() { return rig.sit; }, set sit(value) { rig.sit = value; } };
  return g;
}

// ---------- motion ----------

const E = new THREE.Euler();
const Q = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const V = new THREE.Vector3();
const BASE = {
  lift: 0, slide: 0, hipP: 0, spineP: 0, chestP: 0, headP: 0,
  // arms: swing (x, forward is negative), spread (out from the side), twist (elbow turned in), elbow, wrist; swing share of the walk
  uLx: 0.04, uLz: 0.5, uLy: 0.3, fL: 0.32, hL: 0.1, aL: 1,
  uRx: 0.04, uRz: 0.5, uRy: 0.3, fR: 0.32, hR: 0.1, aR: 1,
  // legs: thigh swing, thigh turned out, knee, ankle
  tLx: 0, tLy: 0, sL: 0.04, ftL: 0, tRx: 0, tRy: 0, sR: 0.04, ftR: 0,
};
const KEYS = Object.keys(BASE);

export class Rig {
  constructor(root, bones, { kind, tail, seed = 1, size = 0.95, headSize = 1 }) {
    this.root = root;
    this.bones = bones;
    this.kind = kind;
    this.tailKind = tail;
    this.size = size;
    this.seed = (seed * 12.9898) % 10;
    // What the figure is doing; the scene sets these.
    this.sit = false;
    this.carry = false; // holding a cup in the left hand
    this.work = null; // "brew" | "reach" | "till" | "wipe" | "serve"
    this.hopAt = -10; // time of the last happy hop
    this.talkUntil = -10;
    this.pourAt = -10;
    // Inner state.
    this.pose = { ...BASE };
    this.walk = 0;
    this.phase = 0;
    this.last = null;
    this.blinkAt = 1 + this.seed * 0.4;
    this.twitchAt = 2 + this.seed;
    this.twitchSide = 0;
    this.held = [];
    this.ears = ["L", "R"].map((side) => [bones.get(`ear_${kind}_${side}`), bones.get(`ear_${kind}2_${side}`)]);
    this.tail = [1, 2, 3, 4].map((i) => bones.get(`tail${i}`));
    if (headSize !== 1) bones.get("head").scale.setScalar(headSize);
    this.update(0, 0);
  }

  // Jump straight to the pose for the current state (no easing).
  settle() { this.pose = this.goal(0); this.update(this.t || 0, 0); }

  // Put something in the left hand; it stays upright whatever the arm does.
  hold(object, offset = new THREE.Vector3(-0.02, -0.03, 0.045)) {
    this.bones.get("hand_L").add(object);
    this.held.push({ object, offset });
    return object;
  }

  // Fix an object to a bone, given where it should be in the figure's own space while standing at rest.
  attach(object, boneName) {
    const { fromWorld } = lib.rest.get(boneName);
    object.updateMatrix();
    object.matrix.premultiply(fromWorld);
    object.matrix.decompose(object.position, object.quaternion, object.scale);
    this.bones.get(boneName).add(object);
    return object;
  }

  set(name, x, y, z, order = "YXZ") {
    const bone = this.bones.get(name);
    const { a, b } = lib.rest.get(name);
    Q.setFromEuler(E.set(x, y, z, order));
    bone.quaternion.copy(a).multiply(Q).multiply(b);
  }

  // The slow part of the pose for what the figure is doing now (eased toward each frame).
  goal() {
    const p = { ...BASE };
    if (this.sit) {
      Object.assign(p, {
        lift: SEAT_Y / this.size + 0.074 - HIP_Y, slide: -0.02, spineP: -0.05, chestP: 0.03,
        tLx: -1.46, tRx: -1.46, tLy: 0.13, tRy: 0.13, sL: 1.38, sR: 1.38, ftL: 0.2, ftR: 0.2,
        uLx: -0.42, uRx: -0.42, uLz: 0.42, uRz: 0.42, uLy: 0.75, uRy: 0.75, fL: 0.95, fR: 0.95, aL: 0, aR: 0,
      });
    }
    const w = this.work;
    if (w === "brew") Object.assign(p, { chestP: 0.14, headP: 0.2, uLx: -0.72, uRx: -0.78, uLz: 0.3, uRz: 0.3, uLy: 0.55, uRy: 0.55, fL: 0.85, fR: 0.8, aL: 0, aR: 0 });
    else if (w === "reach") Object.assign(p, { chestP: -0.04, headP: -0.2, uLx: -2.0, uLz: 0.25, uLy: 0.2, fL: 0.3, uRx: -0.3, fR: 0.6, aL: 0, aR: 0 });
    else if (w === "till") Object.assign(p, { chestP: 0.1, headP: 0.24, uLx: -0.66, uLz: 0.26, uLy: 0.6, fL: 0.95, uRx: -0.45, uRy: 0.5, fR: 0.9, aL: 0, aR: 0 });
    else if (w === "wipe") Object.assign(p, { hipP: 0.1, chestP: 0.16, headP: 0.22, uLx: -1.15, uLz: 0.22, uLy: 0.35, fL: 0.35, hL: 0.25, uRx: -0.35, uRz: 0.18, fR: 0.6, aL: 0, aR: 0 });
    else if (w === "serve") Object.assign(p, { chestP: 0.12, headP: 0.1, uLx: -1.05, uLz: 0.2, uLy: 0.5, fL: 0.55, hL: -0.2, uRx: -0.2, fR: 0.7, aL: 0, aR: 0 });
    if ((this.carry || this.held.some((h) => h.object.visible)) && !w) Object.assign(p, { uLx: -0.3, uLz: 0.3, uLy: 0.85, fL: 1.35, hL: -0.1, aL: 0.12 });
    return p;
  }

  update(t, dt) {
    this.t = t;
    const root = this.root;
    // Walking is read from how far the figure was moved since the last frame, so the feet keep pace with it.
    let moved = 0;
    if (this.last && dt > 0) moved = Math.hypot(root.position.x - this.last.x, root.position.z - this.last.z);
    (this.last ||= new THREE.Vector3()).copy(root.position);
    if (moved > 0.5) moved = 0;
    const walking = dt > 0 && moved / dt > 0.12 && !this.sit;
    this.walk += ((walking ? 1 : 0) - this.walk) * Math.min(1, dt * 9);
    this.phase += (moved / STRIDE) * Math.PI * 2;
    // Standing still: let the cycle run on to the next moment both feet are together.
    if (!walking) this.phase -= dt * 3 * Math.sin(2 * this.phase);

    const goal = this.goal();
    const p = this.pose;
    const ease = Math.min(1, dt * 9);
    for (const key of KEYS) p[key] += (goal[key] - p[key]) * ease;

    const k = this.walk, still = 1 - k;
    const ph = this.phase, s = this.seed;
    const sw = Math.sin(ph), cw = Math.cos(ph);
    const seated = smooth(0.05, 0.2, p.lift);
    const free = still * (1 - seated);

    // Happy hop and talking.
    const hop = t - this.hopAt < 0.5 ? Math.sin(((t - this.hopAt) / 0.5) * Math.PI) : 0;
    const talk = t < this.talkUntil ? smooth(0, 0.25, this.talkUntil - t) * smooth(0, 0.2, t - this.talkFrom) : 0;
    const pourT = t - this.pourAt;
    const pour = pourT < 0.9 ? Math.sin((pourT / 0.9) * Math.PI) : 0;
    const w = this.work;
    const beat = t + s;

    // Hips: bob twice a step, sway over the standing foot, turn with the stride.
    const breathe = Math.sin(beat * 1.9);
    const shift = Math.sin(beat * 0.53) * free;
    const hips = this.bones.get("hips");
    const restHips = lib.rest.get("hips").position;
    hips.position.set(
      restHips.x - 0.012 * k * cw + 0.008 * shift,
      restHips.y + p.lift + k * (0.013 * Math.cos(2 * ph) - 0.008) + hop * 0.13 + 0.002 * breathe * still,
      restHips.z + p.slide,
    );
    this.set("hips", p.hipP + 0.05 * k, -0.13 * k * sw, -0.045 * k * cw + 0.025 * shift);
    this.set("spine", p.spineP + 0.03 * k + 0.012 * breathe * still, 0.08 * k * sw, 0.03 * k * cw - 0.02 * shift + (w === "wipe" ? Math.sin(beat * 6) * 0.04 : 0));
    this.set("chest", p.chestP + 0.03 * k + 0.014 * breathe, 0.13 * k * sw, 0.025 * k * cw - 0.012 * shift);
    // Head: steady while walking, looking around when idle, nodding along when talking.
    const look = (Math.sin(beat * 0.41) * 0.2 + Math.sin(beat * 0.97 + s) * 0.07) * still;
    const tilt = Math.sin(beat * 0.33 + 1.3) * 0.045 * still;
    this.set("neck", p.headP * 0.4 + talk * Math.sin(t * 9) * 0.03, look * 0.4 - 0.05 * k * sw, tilt * 0.4);
    this.set("head", p.headP * 0.6 - 0.03 * k + 0.02 * k * Math.cos(2 * ph + 0.6) + talk * Math.sin(t * 9) * 0.05 - hop * 0.12, look * 0.6 - 0.05 * k * sw, tilt * 0.6 - 0.02 * k * cw);

    // Legs.
    for (const [side, sign, tx, ty, sh, ft] of [["L", 1, p.tLx, p.tLy, p.sL, p.ftL], ["R", -1, p.tRx, p.tRy, p.sR, p.ftR]]) {
      const a = sign * sw, lifted = Math.max(0, sign * cw);
      const thigh = tx - 0.56 * k * a + 0.03 * k - hop * 0.35 * (1 - seated);
      const dangle = seated * Math.sin(beat * 1.6 + (sign > 0 ? 0 : 2.1)) * 0.14;
      const knee = sh + k * (0.1 + 0.95 * lifted ** 1.4) + dangle + hop * 0.7 * (1 - seated);
      this.set(`thigh_${side}`, thigh, sign * ty, sign * 0.02 * k);
      this.set(`shin_${side}`, knee, 0, 0);
      this.set(`foot_${side}`, ft - (thigh - tx + knee - sh) * 0.55 + 0.28 * k * Math.max(0, -a) * (1 - lifted), 0, 0);
    }

    // Arms: swing against the legs with a loose elbow; work and talk add their own small moves.
    for (const [side, sign, ux, uz, uy, fo, ha, share] of [["L", 1, p.uLx, p.uLz, p.uLy, p.fL, p.hL, p.aL], ["R", -1, p.uRx, p.uRz, p.uRy, p.fR, p.hR, p.aR]]) {
      const a = sign * sw;
      let x = ux + 0.5 * k * a * share, z = uz + 0.02 * breathe * still, y = uy, f = fo + k * share * (0.12 + 0.3 * Math.max(0, -a));
      if (side === "L") {
        if (w === "brew") { x += Math.sin(beat * 5) * 0.1; f += Math.sin(beat * 5 + 1) * 0.12; }
        else if (w === "reach") { x += Math.sin(beat * 2.4) * 0.22; f += Math.sin(beat * 2.4 + 0.8) * 0.2; }
        else if (w === "till") f += Math.max(0, Math.sin(beat * 7)) * 0.22;
        else if (w === "wipe") { z += Math.sin(beat * 4.5) * 0.14; x += Math.cos(beat * 4.5) * 0.08; } // small circles on the tabletop
        x -= pour * 0.95; f += pour * 0.35;
      } else {
        if (w === "brew") { x += Math.sin(beat * 5 + 1.6) * 0.1; f += Math.sin(beat * 5 + 2.6) * 0.12; }
        if (talk && !w) { x -= talk * (0.55 + Math.sin(t * 5.2 + s) * 0.12); f += talk * (0.75 + Math.sin(t * 7 + s) * 0.18); y += talk * 0.2; }
      }
      if (hop) { x -= hop * 0.5; z += hop * 1.3; f -= hop * Math.min(f, 0.6); }
      this.set(`upperarm_${side}`, x, -sign * y, sign * z, "XZY");
      this.set(`forearm_${side}`, -f, 0, 0);
      this.set(`hand_${side}`, -ha, 0, 0);
    }

    // Ears follow a beat behind, and flick now and then.
    if (t > this.twitchAt) { this.twitchSide = Math.random() < 0.5 ? 0 : 1; this.twitchFrom = t; this.twitchAt = t + 2.5 + Math.random() * 6; }
    const flick = t - (this.twitchFrom ?? -10) < 0.28 ? Math.sin(((t - this.twitchFrom) / 0.28) * Math.PI) : 0;
    const bounce = k * Math.cos(2 * ph - 0.9) + hop * 1.2;
    this.ears.forEach(([ear], i) => {
      const sign = i === 0 ? 1 : -1;
      const f = this.twitchSide === i ? flick : 0;
      const side = i === 0 ? "L" : "R";
      if (this.kind === "rabbit") {
        this.set(`ear_rabbit_${side}`, -0.07 * bounce - 0.16 * f, 0, sign * (0.02 * Math.sin(beat * 0.7 + i) - 0.1 * f));
        this.set(`ear_rabbit2_${side}`, -0.14 * bounce - 0.25 * f, 0, 0);
      } else if (this.kind === "dog") {
        this.set(`ear_dog_${side}`, 0, 0, sign * (0.1 * Math.max(0, bounce) + 0.18 * f));
        this.set(`ear_dog2_${side}`, 0, 0, sign * (0.16 * Math.max(0, bounce) + 0.12 * f));
      } else if (ear) {
        this.set(`ear_${this.kind}_${side}`, -0.03 * bounce, 0, -sign * 0.3 * f);
      }
    });

    // Tail: a slow sway that runs down its length; livelier when walking.
    if (this.tailKind === "pom") {
      this.set("tail1", 0, Math.sin(beat * 9) * 0.18 * Math.max(0, Math.sin(beat * 0.6)) * still + 0.1 * k * sw, 0);
    } else {
      const amp = this.tailKind === "long" ? 0.2 : 0.3, rate = this.tailKind === "long" ? 1.3 : 3.4;
      for (let i = 0; i < 4; i++) {
        const a = Math.sin(beat * rate - i * 0.7) * amp * (0.5 + i * 0.25) * (0.6 + 0.4 * still) + 0.12 * k * Math.sin(ph - i * 0.6);
        this.set(`tail${i + 1}`, i === 0 ? -0.25 * seated : 0.06 * Math.sin(beat * 0.8 - i), a, 0);
      }
    }

    // Blink.
    if (t > this.blinkAt + 0.14) this.blinkAt = t + 2.2 + Math.random() * 4.5;
    const shut = t > this.blinkAt ? 0.12 : 1;
    this.bones.get("eye_L").scale.set(1, shut, 1);
    this.bones.get("eye_R").scale.set(1, shut, 1);

    // Things in the hand stay level.
    if (this.held.length) {
      Q2.identity();
      const chain = [];
      for (let b = this.bones.get("hand_L"); b && b !== root; b = b.parent) chain.push(b);
      for (let i = chain.length - 1; i >= 0; i--) Q2.multiply(chain[i].quaternion);
      Q2.invert();
      for (const { object, offset } of this.held) {
        object.quaternion.copy(Q2);
        object.position.copy(V.copy(offset).applyQuaternion(Q2)).y += 0.05;
      }
    }
  }

  say(t, seconds = 2.6) { this.talkFrom = t; this.talkUntil = t + seconds; }
}
