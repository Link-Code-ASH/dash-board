# Builds the cafe's animal figurines (src/cafe/figures.glb) in Blender, run headless with Blender's Python module:
#   python -m venv bpyenv && bpyenv/bin/pip install bpy && bpyenv/bin/python tools/cafe/figure_model.py
# Blender is Z-up with the front at -Y; the glTF export turns that into three.js's Y-up with the front at +Z.
#
# One base figure, about 1.1 m tall in the game's units, standing with the arms held out a little (the game lowers
# them). Every character is this body and skeleton with a few parts swapped:
#   body        one skin (torso, arms with elbows and mitten hands, legs with knees and feet), lofted from
#               cross-sections, fused by a voxel remesh and weighted automatically to the skeleton
#   head_<k>    a sculpted head per kind (cat, bear, rabbit, dog) with cheeks, a muzzle and the ears fused in;
#               ears follow their own bones
#   eyes_<k>, nose_<k>, mouth_<k>   bead eyes (on blink bones), nose and a small mouth, placed on the head's surface
#   tail_long, tail_short, tail_pom
#   clothes     sweater, dress, apron, scarf (cut from the body's own surface so they fit and bend with it),
#               cap and helmet (on the head)
# Vertex colours are masks, not colours: R = lighter fur (tummy, muzzle, paws), G = pattern (panda limbs and eye
# patches, a dog's darker ears), B = pink (inner ears). The game mixes the real fur colours from them.
import json
import math
import os
import struct
import bpy
import bmesh
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree

OUT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "src", "cafe", "figures.glb"))
bpy.ops.wm.read_factory_settings(use_empty=True)
TAU = math.tau
FRONT = Vector((0, -1, 0))
def V(*a): return Vector(a)
def lerp(a, b, t): return a + (b - a) * t
def smooth(a, b, x):
    t = min(1, max(0, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
def mat(name):
    return bpy.data.materials.get(name) or bpy.data.materials.new(name)
def link(name, bm, material=None, normals=True):
    if normals:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(obj)
    if material:
        me.materials.append(mat(material))
    for p in me.polygons:
        p.use_smooth = True
    return obj
def activate(obj):
    for o in bpy.context.selected_objects:
        o.select_set(False)
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
def modify(obj, kind, **props):
    m = obj.modifiers.new(kind.lower(), kind)
    for k, v in props.items():
        setattr(m, k, v)
    activate(obj)
    bpy.ops.object.modifier_apply(modifier=m.name)
def shade(obj):
    for p in obj.data.polygons:
        p.use_smooth = True
    return obj
def fuse(obj, voxel=0.006, smooth_steps=3, grid=0.012, tris=None):
    """Union of the overlapping shells into one smooth skin, rebuilt as an even grid of quads about `grid` wide."""
    modify(obj, "REMESH", mode="VOXEL", voxel_size=voxel, use_smooth_shade=True)
    if smooth_steps:
        modify(obj, "SMOOTH", factor=0.5, iterations=smooth_steps)
    if grid:
        modify(obj, "REMESH", mode="VOXEL", voxel_size=grid, use_smooth_shade=True)
        modify(obj, "SMOOTH", factor=0.5, iterations=1)
    now = sum(len(p.vertices) - 2 for p in obj.data.polygons)
    if tris and now > tris:
        modify(obj, "DECIMATE", ratio=tris / now)
    return shade(obj)

def loft(bm, rings, seg=16, ref=None, power=2.0, caps=True, arc=None):
    """A tube through rings [(centre, radius along ref, radius across)]; `arc` = (from, to) keeps part of the round."""
    ref = ref or V(1, 0, 0)
    loops = []
    n = len(rings)
    a0, a1 = arc or (0, TAU)
    count = seg if arc is None else seg + 1
    for i, (c, ru, rv) in enumerate(rings):
        t = (rings[min(i + 1, n - 1)][0] - rings[max(i - 1, 0)][0]).normalized()
        u = (ref - t * ref.dot(t)).normalized()
        v = t.cross(u)
        e = 2 / power
        loop = []
        for k in range(count):
            a = a0 + (a1 - a0) * k / seg
            ca, sa = math.cos(a), math.sin(a)
            loop.append(bm.verts.new(c + u * ru * math.copysign(abs(ca) ** e, ca) + v * rv * math.copysign(abs(sa) ** e, sa)))
        loops.append(loop)
    for a, b in zip(loops, loops[1:]):
        for k in range(seg):
            j = (k + 1) % count
            bm.faces.new((a[k], a[j], b[j], b[k]))
    if caps and arc is None:
        for loop, flip in ((loops[0], True), (loops[-1], False)):
            centre = bm.verts.new(sum((v.co for v in loop), Vector()) / seg)
            for k in range(seg):
                j = (k + 1) % seg
                bm.faces.new((centre, loop[j], loop[k]) if flip else (centre, loop[k], loop[j]))
    return loops
def ellipsoid(bm, centre, radii, seg=24, rings=16):
    made = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1)
    for v in made["verts"]:
        v.co = V(v.co.x * radii[0], v.co.y * radii[1], v.co.z * radii[2]) + Vector(centre)
    return made["verts"]

# ---- Proportions ------------------------------------------------------------------------------------------
# Torso, bottom to top: (z, y, half width, half depth). A soft pear with a round tummy.
TORSO = [
    (0.225, 0.004, 0.085, 0.08), (0.255, 0.004, 0.158, 0.134), (0.31, 0.0, 0.178, 0.154), (0.375, -0.006, 0.182, 0.16),
    (0.45, -0.004, 0.17, 0.148), (0.53, 0.002, 0.15, 0.128), (0.59, 0.004, 0.126, 0.108), (0.64, 0.004, 0.094, 0.086),
    (0.69, 0.002, 0.078, 0.076), (0.74, 0.0, 0.07, 0.07),
]
# Leg, top to bottom: (z, y, radius across, radius front-back); knee at 0.19.
LEG_X = 0.098
HIP_Z, KNEE_Z, ANKLE_Z = 0.33, 0.19, 0.06
LEG = [(0.345, 0.0, 0.078, 0.086), (0.27, 0.0, 0.08, 0.088), (0.19, -0.004, 0.07, 0.076), (0.125, 0.0, 0.066, 0.07), (0.065, 0.004, 0.062, 0.064), (0.02, 0.004, 0.058, 0.06)]
# Arm: distance along it from the shoulder: (d, radius front-back, radius across). Elbow at 0.105, wrist at 0.205.
SHOULDER = V(0.15, 0.0, 0.6)
ARM_REST = math.radians(55)   # the resting arm points this far out from straight down
ELBOW, WRIST, TIP = 0.105, 0.205, 0.295
ARM = [(-0.03, 0.058, 0.058), (0.03, 0.062, 0.063), (0.105, 0.055, 0.056), (0.16, 0.052, 0.053), (0.205, 0.05, 0.05),
       (0.225, 0.055, 0.05), (0.25, 0.059, 0.05), (0.275, 0.05, 0.043), (0.292, 0.028, 0.026)]
HEAD = V(0, -0.008, 0.88)   # centre of every head
NECK_Z = 0.695

def arm_dir(sx): return V(sx * math.sin(ARM_REST), 0, -math.cos(ARM_REST))
def arm_point(sx, d): return V(sx * SHOULDER.x, SHOULDER.y, SHOULDER.z) + arm_dir(sx) * d
def arm_reach(co):
    """(distance along the arm, distance from its axis) for the arm on this point's side."""
    sx = 1 if co.x >= 0 else -1
    rel = co - arm_point(sx, 0)
    d = rel.dot(arm_dir(sx))
    return d, (rel - arm_dir(sx) * d).length

# ---- Skeleton -----------------------------------------------------------------------------------------------
BONES = {
    "hips": ((0, 0, HIP_Z), (0, 0, 0.42), None),
    "spine": ((0, 0, 0.42), (0, 0, 0.52), "hips"),
    "chest": ((0, 0, 0.52), (0, 0, 0.64), "spine"),
    "neck": ((0, 0, 0.64), (0, 0, NECK_Z), "chest"),
    "head": ((0, 0, NECK_Z), (0, 0, 1.0), "neck"),
    "tail1": ((0, 0.15, 0.3), (0, 0.245, 0.315), "hips"),
    "tail2": ((0, 0.245, 0.315), (0, 0.315, 0.38), "tail1"),
    "tail3": ((0, 0.315, 0.38), (0, 0.34, 0.48), "tail2"),
    "tail4": ((0, 0.34, 0.48), (0, 0.31, 0.6), "tail3"),
}
EYE_X, EYE_Z = 0.103, HEAD.z - 0.004
for side, sx in (("L", 1), ("R", -1)):
    BONES.update({
        f"upperarm_{side}": (arm_point(sx, 0), arm_point(sx, ELBOW), "chest"),
        f"forearm_{side}": (arm_point(sx, ELBOW), arm_point(sx, WRIST), f"upperarm_{side}"),
        f"hand_{side}": (arm_point(sx, WRIST), arm_point(sx, TIP), f"forearm_{side}"),
        f"thigh_{side}": ((sx * LEG_X, 0, HIP_Z), (sx * LEG_X, -0.004, KNEE_Z), "hips"),
        f"shin_{side}": ((sx * LEG_X, -0.004, KNEE_Z), (sx * LEG_X, 0.004, ANKLE_Z), f"thigh_{side}"),
        f"foot_{side}": ((sx * LEG_X, 0.004, ANKLE_Z), (sx * LEG_X, -0.11, 0.025), f"shin_{side}"),
        f"eye_{side}": ((sx * EYE_X, -0.2, EYE_Z), (sx * EYE_X, -0.2, EYE_Z + 0.03), "head"),
    })

# Ears: a path of (centre, half width, half thickness) per kind; `ref` is the direction the width lies along.
class Ear:
    def __init__(self, kind, sx, path, ref, bones, inner=None, cup=0.0):
        self.kind, self.sx, self.ref, self.inner, self.cup = kind, sx, ref, inner, cup
        self.path = [(V(sx * x, y, z), w, th) for (x, y, z), w, th in path]
        self.bones = bones   # distances along the path (0..1) where each ear bone starts
        pts = [p for p, _, _ in self.path]
        self.lengths = [0.0]
        for a, b in zip(pts, pts[1:]):
            self.lengths.append(self.lengths[-1] + (b - a).length)
    def at(self, t):
        d = t * self.lengths[-1]
        for i in range(len(self.path) - 1):
            if d <= self.lengths[i + 1] or i == len(self.path) - 2:
                k = (d - self.lengths[i]) / (self.lengths[i + 1] - self.lengths[i])
                return self.path[i][0].lerp(self.path[i + 1][0], k)
    def build(self, bm):
        # A rounded tip: one more small ring just past the end.
        rings = list(self.path)
        loft(bm, rings, seg=16, ref=self.ref)
    def locate(self, co):
        """(t along the ear 0..1, offset across its width, offset through its thickness, half width, half thickness)"""
        best = None
        for i in range(len(self.path) - 1):
            (a, wa, ta), (b, wb, tb) = self.path[i], self.path[i + 1]
            ab = b - a
            k = min(1, max(0, (co - a).dot(ab) / ab.length_squared))
            p = a + ab * k
            d = (co - p).length
            if best is None or d < best[0]:
                tan = ab.normalized()
                u = (self.ref - tan * self.ref.dot(tan)).normalized()
                v = tan.cross(u)
                best = (d, (self.lengths[i] + ab.length * k) / self.lengths[-1], (co - p).dot(u), (co - p).dot(v), lerp(wa, wb, k), lerp(ta, tb, k))
        return best[1:]
    def weight(self, co):
        t, du, dv, w, th = self.locate(co)
        if abs(du) > w + 0.02 or abs(dv) > th + 0.016:
            return 0.0, t
        return smooth(0.1, 0.38, t), t

EARS = {
    # pointed, cupped a little
    "cat": lambda sx: Ear("cat", sx, [((0.105, 0.004, 0.985), 0.088, 0.046), ((0.128, 0.002, 1.03), 0.08, 0.04), ((0.152, -0.002, 1.09), 0.052, 0.028), ((0.17, -0.006, 1.135), 0.022, 0.016), ((0.176, -0.008, 1.15), 0.006, 0.006)],
                           V(1, 0, 0), [0.0], inner="B", cup=0.012),
    # round
    "bear": lambda sx: Ear("bear", sx, [((0.125, 0.006, 0.99), 0.05, 0.036), ((0.152, 0.006, 1.025), 0.076, 0.038), ((0.178, 0.004, 1.06), 0.07, 0.034), ((0.196, 0.002, 1.086), 0.04, 0.024), ((0.202, 0.002, 1.096), 0.012, 0.01)],
                            V(1, 0, 0), [0.0], inner="R", cup=0.012),
    # long, standing, a little apart
    "rabbit": lambda sx: Ear("rabbit", sx, [((0.062, 0.012, 1.0), 0.046, 0.03), ((0.07, 0.014, 1.07), 0.05, 0.028), ((0.084, 0.02, 1.17), 0.058, 0.026), ((0.1, 0.03, 1.27), 0.05, 0.022), ((0.112, 0.038, 1.335), 0.03, 0.016), ((0.116, 0.04, 1.35), 0.008, 0.007)],
                              V(1, 0, 0), [0.0, 0.5], inner="B", cup=0.009),
    # hanging down beside the head
    "dog": lambda sx: Ear("dog", sx, [((0.15, 0.0, 0.985), 0.058, 0.03), ((0.215, 0.0, 0.98), 0.062, 0.026), ((0.268, -0.002, 0.935), 0.07, 0.024), ((0.29, -0.006, 0.86), 0.066, 0.022), ((0.284, -0.01, 0.79), 0.044, 0.018), ((0.28, -0.011, 0.772), 0.01, 0.008)],
                           V(0, 1, 0), [0.22, 0.6]),
}
for kind, make in EARS.items():
    for side, sx in (("L", 1), ("R", -1)):
        ear = make(sx)
        cuts = ear.bones + [1.0]
        parent = "head"
        for i, start in enumerate(ear.bones):
            name = f"ear_{kind}{'' if i == 0 else i + 1}_{side}"
            BONES[name] = (ear.at(start), ear.at(cuts[i + 1]), parent)
            parent = name

arm_data = bpy.data.armatures.new("rig")
rig = bpy.data.objects.new("rig", arm_data)
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode="EDIT")
for name, (head, tail, parent) in BONES.items():
    bone = arm_data.edit_bones.new(name)
    bone.head, bone.tail = Vector(head), Vector(tail)
    bone.roll = 0
    if parent:
        bone.parent = arm_data.edit_bones[parent]
bpy.ops.object.mode_set(mode="OBJECT")
BODY_BONES = {"hips", "spine", "chest", "neck"} | {f"{b}_{s}" for b in ("upperarm", "forearm", "hand", "thigh", "shin", "foot") for s in "LR"}
for bone in arm_data.bones:
    bone.use_deform = bone.name in BODY_BONES   # only these take part in the body's automatic weights

# ---- Masks and UVs ------------------------------------------------------------------------------------------
def paint(obj, mask):
    """mask(co, normal) -> (light, pattern, pink)"""
    layer = obj.data.color_attributes.new("mask", "FLOAT_COLOR", "POINT")
    for v in obj.data.vertices:
        r, g, b = mask(v.co, v.normal)
        layer.data[v.index].color = (min(1, max(0, r)), min(1, max(0, g)), min(1, max(0, b)), 1)
    obj.data.color_attributes.active_color = layer
    obj.data.color_attributes.render_color_index = 0
UV_RANGE = 8.0   # UVs are stored as 0..1 of this many repeats (the game multiplies them back)
def box_uv(obj, scale=1 / 0.42):
    """Each face is mapped flat along its main direction: fine for the fur's small, even grain."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    uv = bm.loops.layers.uv.new("UVMap")
    for f in bm.faces:
        n = f.normal
        axis = max(range(3), key=lambda i: abs(n[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][axis]
        for l in f.loops:
            l[uv].uv = ((l.vert.co[a] * scale + UV_RANGE / 2) / UV_RANGE, (l.vert.co[b] * scale + UV_RANGE / 2) / UV_RANGE)
    bm.to_mesh(obj.data)
    bm.free()

# ---- Body -------------------------------------------------------------------------------------------------
bm = bmesh.new()
loft(bm, [(V(0, y, z), w, d) for z, y, w, d in TORSO], seg=32, power=2.15)
for sx in (1, -1):
    loft(bm, [(V(sx * LEG_X, y, z), rx, ry) for z, y, rx, ry in LEG], seg=20)
    ellipsoid(bm, (sx * (LEG_X + 0.004), -0.042, 0.04), (0.07, 0.108, 0.042))
    loft(bm, [(arm_point(sx, d), rf, ra) for d, rf, ra in ARM], seg=18, ref=FRONT)
    ellipsoid(bm, arm_point(sx, 0.232) + FRONT * 0.045 + V(0, 0, 0.012), (0.022, 0.024, 0.022), seg=12, rings=8)   # thumb
body = link("body", bm, "fur")
fuse(body, voxel=0.0065, smooth_steps=5, grid=0.0185)
for v in body.data.vertices:
    v.co.z = max(v.co.z, 0.0)
def body_mask(co, n):
    d, r = arm_reach(co)
    arm = smooth(0.0, 0.05, d) * smooth(0.105, 0.08, r)
    tummy = smooth(1.12, 0.82, math.hypot(co.x / 0.128, (co.z - 0.4) / 0.165)) * smooth(-0.02, -0.08, co.y)
    paws = max(smooth(WRIST - 0.02, WRIST + 0.02, d) * arm, smooth(0.088, 0.062, co.z))
    limbs = max(arm, smooth(0.265, 0.235, co.z), smooth(0.555, 0.59, co.z) * smooth(0.7, 0.66, co.z))
    return max(tummy, paws), limbs, 0
paint(body, body_mask)
box_uv(body)

# ---- Heads ------------------------------------------------------------------------------------------------
HEADS = {
    #          cranium radii            cheeks (wider, fuller)   muzzle centre, radii                 nose radii
    "cat": dict(cranium=(0.238, 0.208, 0.2), cheek=(0.11, 0.07), muzzle=((0, -0.172, -0.062), (0.088, 0.062, 0.056)), nose=(0.022, 0.014, 0.016), tris=4200),
    "bear": dict(cranium=(0.236, 0.212, 0.206), cheek=(0.09, 0.06), muzzle=((0, -0.18, -0.066), (0.108, 0.082, 0.078)), nose=(0.034, 0.02, 0.025), tris=4200),
    "rabbit": dict(cranium=(0.222, 0.202, 0.208), cheek=(0.1, 0.07), muzzle=((0, -0.168, -0.056), (0.078, 0.056, 0.052)), nose=(0.02, 0.013, 0.015), tris=4800),
    "dog": dict(cranium=(0.23, 0.208, 0.2), cheek=(0.09, 0.05), muzzle=((0, -0.198, -0.064), (0.094, 0.098, 0.072)), nose=(0.033, 0.021, 0.024), tris=4800),
}
def cranium_side(kind, co):
    rel = co - HEAD
    r = HEADS[kind]["cranium"]
    return math.sqrt((rel.x / r[0]) ** 2 + (rel.y / r[1]) ** 2 + (rel.z / r[2]) ** 2)
def muzzle_side(kind, co, grow=1.0):
    c, r = HEADS[kind]["muzzle"]
    rel = co - HEAD - Vector(c)
    return math.sqrt((rel.x / (r[0] * grow)) ** 2 + (rel.y / (r[1] * grow)) ** 2 + (rel.z / (r[2] * grow)) ** 2)

heads, ears_of, faces = {}, {}, {}
def bind_bone(obj, weights):
    """weights(co) -> {bone: weight}"""
    groups = {}
    for v in obj.data.vertices:
        ws = {b: w for b, w in weights(v.co).items() if w > 1e-4}
        total = sum(ws.values())
        for bone, w in ws.items():
            if bone not in groups:
                groups[bone] = obj.vertex_groups.new(name=bone)
            groups[bone].add([v.index], w / total, "REPLACE")
    activate(obj)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE")

for kind, spec in HEADS.items():
    bm = bmesh.new()
    skull = ellipsoid(bm, HEAD, spec["cranium"], seg=48, rings=32)
    # Full cheeks: the lower half of the face is a little wider and rounder toward the front.
    wide, full = spec["cheek"]
    for v in skull:
        rel = v.co - HEAD
        low = smooth(0.02, -0.09, rel.z) * smooth(-0.2, -0.1, rel.z)
        front = smooth(0.06, -0.08, rel.y)
        v.co.x += rel.x * wide * low * (0.4 + 0.6 * front)
        v.co.y += rel.y * full * low * front
    ellipsoid(bm, HEAD + Vector(spec["muzzle"][0]), spec["muzzle"][1])
    ears = [EARS[kind](sx) for sx in (1, -1)]
    for ear in ears:
        ear.build(bm)
    head = link(f"head_{kind}", bm, "fur")
    fuse(head, voxel=0.0058, smooth_steps=4, grid=0.0185)
    # Hollow the front of an upright ear a little, like a real one.
    hollow = {}
    for v in head.data.vertices:
        for ear in ears:
            if not ear.cup:
                continue
            t, du, dv, w, th = ear.locate(v.co)
            if abs(du) > w + 0.02 or abs(dv) > th + 0.016 or v.normal.y > -0.25:
                continue
            k = max(0, 1 - (du / (w * 0.72)) ** 2) * smooth(0.06, 0.3, t) * smooth(0.98, 0.72, t)
            if k > 0:
                hollow[v.index] = k
                v.co.y += ear.cup * k
    def head_mask(co, n, kind=kind, ears=ears, hollow=hollow):
        light = smooth(1.42, 1.0, muzzle_side(kind, co))
        pattern = pink = 0.0
        index = None
        for ear in ears:
            w, t = ear.weight(co)
            if kind == "dog":
                pattern = max(pattern, smooth(0.02, 0.2, t) if w > 0 or (cranium_side(kind, co) > 1.1 and abs(co.x) > 0.2 and co.y > -0.1) else 0)
            if kind == "bear":
                pattern = max(pattern, smooth(0.04, 0.2, t) if cranium_side(kind, co) > 1.03 and co.z > HEAD.z + 0.08 else 0)
        if kind == "bear":   # a panda's eye patches: tilted ovals around the eyes
            for sx in (1, -1):
                dx, dz = co.x - sx * (EYE_X + 0.006), co.z - (EYE_Z - 0.006)
                a = sx * 0.5
                u, w2 = dx * math.cos(a) - dz * math.sin(a), dx * math.sin(a) + dz * math.cos(a)
                pattern = max(pattern, smooth(1.15, 0.85, math.hypot(u / 0.05, w2 / 0.066)) * smooth(-0.08, -0.12, co.y))
        return light, pattern, pink
    paint(head, head_mask)
    # The hollow of the ear: pink for cats and rabbits, lighter fur for bears.
    layer = head.data.color_attributes["mask"]
    for index, k in hollow.items():
        c = list(layer.data[index].color)
        k = smooth(0.15, 0.6, k)
        if ears[0].inner == "B":
            c[2] = max(c[2], k)
        else:
            c[0] = max(c[0], k * 0.9)
        layer.data[index].color = c
    box_uv(head)
    def head_weights(co, kind=kind, ears=ears):
        out = {}
        for ear, side in zip(ears, "LR"):
            w, t = ear.weight(co)
            if kind == "dog" and cranium_side(kind, co) < 1.1:
                w = 0
            if w <= 0:
                continue
            cuts = ear.bones + [1.0]
            for i, start in enumerate(ear.bones):
                name = f"ear_{kind}{'' if i == 0 else i + 1}_{side}"
                rise = 1.0 if i == 0 else smooth(start - 0.12, start + 0.12, t)
                fall = 1.0 if i == len(ear.bones) - 1 else 1 - smooth(cuts[i + 1] - 0.12, cuts[i + 1] + 0.12, t)
                out[name] = w * rise * fall
        out["head"] = max(0.0, 1 - sum(out.values()))
        return out
    bind_bone(head, head_weights)
    heads[kind], ears_of[kind] = head, ears

    # Face: bead eyes, nose and a small mouth, set on the sculpted surface.
    depsgraph_mesh = head.data
    tree = BVHTree.FromPolygons([v.co for v in depsgraph_mesh.vertices], [tuple(p.vertices) for p in depsgraph_mesh.polygons])
    def surface(x, z):
        hit = tree.ray_cast(V(x, -1, z), V(0, 1, 0))
        return hit[0], hit[1]
    bm = bmesh.new()
    for sx in (1, -1):
        p, n = surface(sx * EYE_X, EYE_Z)
        ellipsoid(bm, p + V(0, 0.006, 0), (0.0265, 0.017, 0.031), seg=16, rings=10)
    eyes = link(f"eyes_{kind}", bm, "bead")
    mz = HEAD.z + spec["muzzle"][0][2]
    nose_z = mz + spec["muzzle"][1][2] * 0.42
    p, n = surface(0, nose_z)
    nr = spec["nose"]
    bm = bmesh.new()
    ellipsoid(bm, p + V(0, nr[1] * 0.45, 0), nr, seg=18, rings=12)
    nose = link(f"nose_{kind}", bm, "nose")
    # Mouth: a short line down from the nose and two small curves, lying on the muzzle.
    bm = bmesh.new()
    def stroke(points, r=0.0042):
        pts = []
        for x, z in points:
            q, _ = surface(x, z)
            pts.append(q + V(0, -r * 0.2, 0))
        loft(bm, [(q, r, r) for q in pts], seg=6, ref=V(0, -1, 0))
    down = nr[2] * 0.7
    reach = spec["muzzle"][1][0] * (0.42 if kind in ("cat", "rabbit") else 0.5)
    drop = spec["muzzle"][1][2] * 0.5
    m0 = nose_z - down - drop * 0.75
    stroke([(0, nose_z - down * 0.6), (0, nose_z - down - drop * 0.4), (0, m0)])
    for sx in (1, -1):
        stroke([(0, m0), (sx * reach * 0.35, m0 - drop * 0.22), (sx * reach * 0.75, m0 - drop * 0.12), (sx * reach, m0 + drop * 0.16)])
    mouth = link(f"mouth_{kind}", bm, "line")
    faces[kind] = (eyes, nose, mouth)

# ---- Tails ------------------------------------------------------------------------------------------------
TAIL_PATH = [V(*BONES["tail1"][0]), V(*BONES["tail2"][0]), V(*BONES["tail3"][0]), V(*BONES["tail4"][0]), V(*BONES["tail4"][1])]
def tail_weights(co, bones=4):
    best = None
    for i in range(bones):
        a, b = TAIL_PATH[i], TAIL_PATH[i + 1]
        ab = b - a
        k = min(1, max(0, (co - a).dot(ab) / ab.length_squared))
        d = (co - (a + ab * k)).length
        if best is None or d < best[0]:
            best = (d, i, k)
    _, i, k = best
    out = {f"tail{i + 1}": 1.0}
    if k < 0.3 and i > 0:
        w = 0.5 * (1 - k / 0.3)
        out = {f"tail{i + 1}": 1 - w, f"tail{i}": w}
    elif k > 0.7 and i < bones - 1:
        w = 0.5 * (k - 0.7) / 0.3
        out = {f"tail{i + 1}": 1 - w, f"tail{i + 2}": w}
    if i == 0 and k < 0.35:
        out = {"tail1": 0.5 + 0.5 * k / 0.35, "hips": 0.5 - 0.5 * k / 0.35}
    return out
def tail(name, rings, bones, light=0.0):
    bm = bmesh.new()
    loft(bm, rings, seg=14, ref=V(1, 0, 0))
    obj = link(name, bm, "fur")
    fuse(obj, voxel=0.006, smooth_steps=2, grid=0.016)
    paint(obj, lambda co, n: (light, 0, 0))
    box_uv(obj)
    bind_bone(obj, lambda co: tail_weights(co, bones))
    return obj
def along(points, radii):
    return [(p, r, r) for p, r in zip(points, radii)]
tail("tail_long", along([V(0, 0.1, 0.295), V(0, 0.17, 0.3), V(0, 0.245, 0.315), V(0, 0.315, 0.38), V(0, 0.34, 0.48), V(0, 0.322, 0.565), V(0, 0.31, 0.6), V(0, 0.305, 0.612)],
                        [0.03, 0.036, 0.036, 0.035, 0.034, 0.033, 0.026, 0.008]), 4)
tail("tail_short", along([V(0, 0.1, 0.3), V(0, 0.175, 0.31), V(0, 0.24, 0.335), V(0, 0.285, 0.395), V(0, 0.3, 0.45), V(0, 0.302, 0.462)],
                         [0.03, 0.038, 0.037, 0.03, 0.02, 0.007]), 2)
bm = bmesh.new()
ellipsoid(bm, (0, 0.178, 0.31), (0.066, 0.062, 0.064))
pom = link("tail_pom", bm, "fur")
paint(pom, lambda co, n: (1, 0, 0))
box_uv(pom)
bind_bone(pom, lambda co: {"tail1": 0.7, "hips": 0.3})

# ---- Skinning the body ------------------------------------------------------------------------------------
activate(body)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type="ARMATURE_AUTO")
for bone in arm_data.bones:
    bone.use_deform = True
for kind, (eyes, nose, mouth) in faces.items():
    bind_bone(eyes, lambda co: {"eye_L" if co.x > 0 else "eye_R": 1})
    bind_bone(nose, lambda co: {"head": 1})
    bind_bone(mouth, lambda co: {"head": 1})

# ---- Clothes ----------------------------------------------------------------------------------------------
def torso_at(z):
    for lo, hi in zip(TORSO, TORSO[1:]):
        if lo[0] <= z <= hi[0]:
            t = (z - lo[0]) / (hi[0] - lo[0])
            return tuple(lerp(a, b, t) for a, b in zip(lo, hi))
    return TORSO[0] if z < TORSO[0][0] else TORSO[-1]
def plain(obj, material="cloth"):
    """Clothes need no fur masks or UVs."""
    me = obj.data
    for layer in list(me.color_attributes):
        me.color_attributes.remove(layer)
    while me.uv_layers:
        me.uv_layers.remove(me.uv_layers[0])
    me.materials.clear()
    me.materials.append(mat(material))
    return shade(obj)
def from_body(name, low=None, high=None, sleeve=None, front=None, side=None, grow=0.012, thick=0.011):
    """A piece of clothing cut out of the body's own surface, so it fits and keeps the body's weights."""
    obj = body.copy()
    obj.data = body.data.copy()
    obj.name = obj.data.name = name
    bpy.context.scene.collection.objects.link(obj)
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    def cut(co, no, only=None):
        geom = [g for g in (bm.verts[:] + bm.edges[:] + bm.faces[:]) if only is None or all(only(v.co) for v in (g.verts if hasattr(g, "verts") else [g]))]
        bmesh.ops.bisect_plane(bm, geom=geom, plane_co=co, plane_no=no, clear_outer=True)
    if low is not None: cut(V(0, 0, low), V(0, 0, -1))
    if high is not None: cut(V(0, 0, high), V(0, 0, 1))
    if sleeve is not None:
        for sx in (1, -1):
            cut(arm_point(sx, sleeve), arm_dir(sx), only=lambda co, sx=sx: co.x * sx > 0.12 and arm_reach(co)[0] > 0.03 and arm_reach(co)[1] < 0.1)
    if front is not None: cut(V(0, front, 0), V(0, 1, 0))
    if side is not None:
        cut(V(side, 0, 0), V(1, 0, 0))
        cut(V(-side, 0, 0), V(-1, 0, 0))
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * (grow + thick)
    bm.to_mesh(obj.data)
    bm.free()
    plain(obj)
    modify(obj, "SOLIDIFY", thickness=thick, offset=-1, use_rim_only=True)   # just the outside and a thick edge
    return shade(obj)
def join(name, parts):
    activate(parts[0])
    for part in parts[1:]:
        part.select_set(True)
    bpy.ops.object.join()
    parts[0].name = parts[0].data.name = name
    return shade(parts[0])
def like_body(obj):
    m = obj.modifiers.new("weights", "DATA_TRANSFER")
    m.object = body
    m.use_vert_data = True
    m.data_types_verts = {"VGROUP_WEIGHTS"}
    m.vert_mapping = "POLYINTERP_NEAREST"
    activate(obj)
    bpy.ops.object.datalayout_transfer(modifier=m.name)
    bpy.ops.object.modifier_apply(modifier=m.name)
    rig.select_set(True)
    bpy.context.view_layer.objects.active = rig
    bpy.ops.object.parent_set(type="ARMATURE")
def skirt_weights(top, hem):
    """Hangs from the hips and is carried a little by each thigh toward the hem."""
    def weights(co):
        down = smooth(top, hem, co.z)
        legs = 0.5 * down
        left = smooth(-0.1, 0.1, co.x)
        up = 0.35 * (1 - down)
        return {"hips": 1 - legs - up, "spine": up, "thigh_L": legs * left, "thigh_R": legs * (1 - left)}
    return weights
def wrap(bm, rows, seg=48, arc=None, pleats=0, depth=0.0):
    """An open sheet around the body through rows [(z, y, radius across, radius front-back)], top to bottom."""
    a0, a1 = arc or (0, TAU)
    count = seg if arc is None else seg + 1
    loops = []
    for i, (z, y, rx, ry) in enumerate(rows):
        k = i / (len(rows) - 1)
        loop = []
        for j in range(count):
            a = a0 + (a1 - a0) * j / seg
            wave = 1 + depth * k * math.cos(a * pleats) if pleats else 1
            loop.append(bm.verts.new(V(math.cos(a) * rx * wave, y + math.sin(a) * ry * wave, z)))
        loops.append(loop)
    for a, b in zip(loops, loops[1:]):
        for j in range(seg):
            n = (j + 1) % count
            bm.faces.new((a[j], b[j], b[n], a[n]))
def sheet(name, rows, weights, thick=0.01, **options):
    bm = bmesh.new()
    wrap(bm, rows, **options)
    obj = link(name, bm, "cloth")
    modify(obj, "SOLIDIFY", thickness=thick, offset=1)
    shade(obj)
    if weights == "body":
        like_body(obj)
    else:
        bind_bone(obj, weights)
    return obj
def solid(name, build, weights, material="cloth", smooth_steps=0):
    bm = bmesh.new()
    build(bm)
    obj = link(name, bm, material)
    if smooth_steps:
        modify(obj, "SMOOTH", factor=0.5, iterations=smooth_steps)
    if weights == "body":
        like_body(obj)
    else:
        bind_bone(obj, weights)
    return obj
def fit(z, grow):
    _, y, w, d = torso_at(z)
    return (z, y, w + grow, d + grow)

def band(bm, centre, axis, ref, ru, rv, r, rw=None, seg=24, tseg=8):
    """A soft ring around `axis` at `centre`: ru along ref, rv across; r thick outward, rw thick along the axis."""
    rw = rw or r
    axis = axis.normalized()
    u = (ref - axis * ref.dot(axis)).normalized()
    v = axis.cross(u)
    loops = []
    for i in range(seg):
        a = i / seg * TAU
        out = (u * math.cos(a) * rv + v * math.sin(a) * ru).normalized()
        mid = centre + u * math.cos(a) * ru + v * math.sin(a) * rv
        loops.append([bm.verts.new(mid + out * r * math.cos(b) + axis * rw * math.sin(b)) for b in (j / tseg * TAU for j in range(tseg))])
    for i in range(seg):
        a, b = loops[i], loops[(i + 1) % seg]
        for j in range(tseg):
            n = (j + 1) % tseg
            bm.faces.new((a[j], b[j], b[n], a[n]))
def arm_radius(d):
    for lo, hi in zip(ARM, ARM[1:]):
        if lo[0] <= d <= hi[0]:
            t = (d - lo[0]) / (hi[0] - lo[0])
            return lerp(lo[1], hi[1], t), lerp(lo[2], hi[2], t)
def cuffs(bm, d, grow, r, rw):
    rf, ra = arm_radius(d)
    for sx in (1, -1):
        band(bm, arm_point(sx, d), arm_dir(sx), FRONT, rf + grow, ra + grow, r, rw)

# Sweater: long sleeves to the wrist, a soft collar roll and a hem band.
sweater = from_body("sweater", low=0.275, high=0.672, sleeve=0.19, grow=0.013, thick=0.012)
def ring(bm, z, grow, r=0.014, rz=None, seg=40, tseg=10, y=0.0, rx=None, ry=None):
    """A soft ring lying around the torso at height z."""
    _, ty, w, d = torso_at(z)
    rx, ry = rx or w + grow, ry or d + grow
    rz = rz or r
    loops = []
    for i in range(seg):
        a = i / seg * TAU
        out = V(math.cos(a), math.sin(a), 0)
        centre = V(math.cos(a) * rx, ty + y + math.sin(a) * ry, z)
        loops.append([bm.verts.new(centre + out * r * math.cos(b) + V(0, 0, rz * math.sin(b))) for b in (j / tseg * TAU for j in range(tseg))])
    for i in range(seg):
        a, b = loops[i], loops[(i + 1) % seg]
        for j in range(tseg):
            n = (j + 1) % tseg
            bm.faces.new((a[j], b[j], b[n], a[n]))
collar = solid("collar", lambda bm: ring(bm, 0.668, 0.0, r=0.02, rz=0.017, rx=0.098, ry=0.09), lambda co: {"chest": 0.6, "neck": 0.4})
hem = solid("hem", lambda bm: ring(bm, 0.286, 0.02, r=0.013, rz=0.02), "body")
cuff = solid("cuff", lambda bm: cuffs(bm, 0.19, 0.014, 0.011, 0.014), lambda co: {"forearm_L" if co.x > 0 else "forearm_R": 1})
sweater = join("sweater", [sweater, collar, hem, cuff])

# Dress: a short-sleeved top and a flared, softly pleated skirt above the knees.
top = from_body("dresstop", low=0.455, high=0.672, sleeve=0.085, grow=0.012, thick=0.011)
skirt = sheet("skirt", [fit(0.49, 0.016), fit(0.455, 0.024), (0.4, -0.004, 0.218, 0.194), (0.33, -0.002, 0.25, 0.226), (0.27, 0.0, 0.276, 0.252), (0.245, 0.0, 0.285, 0.26)],
              skirt_weights(0.47, 0.245), thick=0.01, seg=60, pleats=10, depth=0.03)
dcollar = solid("dcollar", lambda bm: ring(bm, 0.666, 0.0, r=0.03, rz=0.008, rx=0.1, ry=0.092), lambda co: {"chest": 0.6, "neck": 0.4})
dcuff = solid("dcuff", lambda bm: cuffs(bm, 0.082, 0.016, 0.012, 0.012), lambda co: {"upperarm_L" if co.x > 0 else "upperarm_R": 1})
dress = join("dress", [top, skirt, dcollar, dcuff])

# Apron: one sheet, a narrow bib on the chest widening into a wrap around the front, with a waist tie, a bow at
# the back and a neck strap.
def apron_sheet(bm):
    rows = [(0.632, 0.016, 21), (0.6, 0.017, 24), (0.56, 0.018, 28), (0.53, 0.019, 36), (0.512, 0.021, 74), (0.5, 0.022, 108), (0.46, 0.024, 114)]
    rows = [(*fit(z, grow), half) for z, grow, half in rows] + [(0.38, -0.006, 0.21, 0.188, 114), (0.3, -0.004, 0.224, 0.202, 113), (0.262, -0.002, 0.228, 0.206, 112)]
    seg = 44
    loops = []
    for z, y, rx, ry, half in rows:
        loop = []
        for j in range(seg + 1):
            a = math.radians(270 + half * (2 * j / seg - 1))
            loop.append(bm.verts.new(V(math.cos(a) * rx, y + math.sin(a) * ry, z)))
        loops.append(loop)
    for a, b in zip(loops, loops[1:]):
        for j in range(seg):
            bm.faces.new((a[j], b[j], b[j + 1], a[j + 1]))
def apron_weights(co):
    if co.z >= 0.5:
        chest = smooth(0.5, 0.6, co.z)
        return {"chest": chest, "spine": 1 - chest}
    return skirt_weights(0.5, 0.262)(co)
bm = bmesh.new()
apron_sheet(bm)
apron_main = link("apronmain", bm, "cloth")
modify(apron_main, "SOLIDIFY", thickness=0.009, offset=1)
bind_bone(shade(apron_main), apron_weights)
tie = solid("tie", lambda bm: ring(bm, 0.512, 0.024, r=0.008, rz=0.015), "body")
def bow(bm):
    _, y, w, d = torso_at(0.512)
    back = y + d + 0.03
    for sx in (1, -1):
        ellipsoid(bm, (sx * 0.04, back, 0.515), (0.042, 0.014, 0.026), seg=12, rings=8)
        loft(bm, [(V(sx * 0.012, back, 0.505), 0.012, 0.006), (V(sx * 0.03, back + 0.006, 0.45), 0.014, 0.005), (V(sx * 0.04, back + 0.008, 0.41), 0.012, 0.004)], seg=8, ref=V(1, 0, 0))
    ellipsoid(bm, (0, back + 0.004, 0.514), (0.015, 0.014, 0.017), seg=10, rings=6)
knot = solid("bow", bow, lambda co: {"spine": 0.6, "hips": 0.4})
def strap(bm):
    for sx in (1, -1):
        loft(bm, [(V(sx * 0.036, -0.112, 0.626), 0.013, 0.006), (V(sx * 0.066, -0.082, 0.655), 0.013, 0.006), (V(sx * 0.094, -0.012, 0.672), 0.013, 0.006),
                  (V(sx * 0.07, 0.055, 0.674), 0.013, 0.006), (V(sx * 0.0, 0.086, 0.672), 0.013, 0.006)], seg=8, ref=V(0, 0, 1), power=3)
neckstrap = solid("strap", strap, lambda co: {"chest": 0.75, "neck": 0.25})
apron = join("apron", [apron_main, tie, knot, neckstrap])

# Scarf: a soft roll around the neck with two ends hanging in front.
def scarf_shape(bm):
    ring(bm, 0.668, 0.0, r=0.04, rz=0.034, rx=0.112, ry=0.104, seg=36, tseg=12)
    loft(bm, [(V(0.05, -0.118, 0.672), 0.04, 0.016), (V(0.062, -0.146, 0.61), 0.042, 0.015), (V(0.07, -0.165, 0.535), 0.044, 0.014), (V(0.074, -0.172, 0.475), 0.045, 0.013), (V(0.075, -0.173, 0.462), 0.04, 0.008)],
         seg=14, ref=V(1, 0, 0), power=3.2)
    loft(bm, [(V(0.01, -0.125, 0.668), 0.036, 0.015), (V(-0.006, -0.15, 0.61), 0.038, 0.014), (V(-0.016, -0.168, 0.555), 0.04, 0.013), (V(-0.018, -0.171, 0.543), 0.035, 0.008)],
         seg=14, ref=V(1, 0, 0), power=3.2)
scarf = solid("scarf", scarf_shape, lambda co: {"chest": 0.55 + 0.4 * smooth(0.62, 0.5, co.z), "neck": 0.45 * (1 - smooth(0.62, 0.5, co.z)), "spine": 0.0001})

# Hats sit on the head (ears come through a cap; a helmet covers the top half).
def flat_bottom(verts, z, pinch=0.94):
    for v in verts:
        if v.co.z < z:
            v.co.z = z
            v.co.x *= pinch
            v.co.y = (v.co.y - HEAD.y) * pinch + HEAD.y
def cap_shape(bm):
    dome = ellipsoid(bm, HEAD + V(0, 0.012, 0.09), (0.212, 0.2, 0.124), seg=32, rings=20)
    flat_bottom(dome, HEAD.z + 0.096)
    brim = ellipsoid(bm, HEAD + V(0, -0.205, 0.1), (0.135, 0.09, 0.011), seg=24, rings=8)
    for v in brim:
        v.co.z -= max(0, -(v.co.y - HEAD.y) - 0.19) * 0.35
    ellipsoid(bm, HEAD + V(0, 0.012, 0.214), (0.02, 0.02, 0.01), seg=10, rings=6)
cap = solid("cap", cap_shape, lambda co: {"head": 1})
def helmet_shape(bm):
    shell = ellipsoid(bm, HEAD + V(0, 0.014, 0.018), (0.268, 0.244, 0.232), seg=36, rings=24)
    flat_bottom(shell, HEAD.z + 0.035, pinch=0.97)
    brim = ellipsoid(bm, HEAD + V(0, -0.225, 0.05), (0.15, 0.07, 0.014), seg=24, rings=8)
helmet = solid("helmet", helmet_shape, lambda co: {"head": 1}, material="shell")

# ---- Export -----------------------------------------------------------------------------------------------
for obj in bpy.data.objects:
    if obj.type == "MESH":
        shade(obj)
bpy.ops.export_scene.gltf(filepath=OUT, export_format="GLB", export_yup=True, export_skins=True, export_animations=False,
                          export_materials="EXPORT", export_texcoords=True, export_normals=True, export_apply=False,
                          export_vertex_color="ACTIVE", export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
                          export_all_influences=False)

# ---- Pack: 16-bit positions, 8-bit normals, weights and masks (KHR_mesh_quantization), about half the size ---------
UNIT = 1e-4   # stored positions are whole numbers of this; the skin's inverse bind matrices scale them back
def pack(path):
    data = open(path, "rb").read()
    json_len = struct.unpack_from("<I", data, 12)[0]
    gltf = json.loads(data[20:20 + json_len])
    binary = data[20 + json_len + 8:]
    out = bytearray()
    views = []
    def read(accessor):
        view = gltf["bufferViews"][accessor["bufferView"]]
        kind = {5120: "i1", 5121: "u1", 5122: "<i2", 5123: "<u2", 5125: "<u4", 5126: "<f4"}[accessor["componentType"]]
        width = {"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT4": 16}[accessor["type"]]
        start = view.get("byteOffset", 0) + accessor.get("byteOffset", 0)
        stride = view.get("byteStride")
        item = np.dtype(kind).itemsize * width
        if stride and stride != item:
            raw = np.frombuffer(binary, dtype="u1", count=(accessor["count"] - 1) * stride + item, offset=start)
            rows = np.stack([raw[i * stride:i * stride + item] for i in range(accessor["count"])])
            return np.frombuffer(rows.tobytes(), dtype=kind).reshape(accessor["count"], width)
        return np.frombuffer(binary, dtype=kind, count=accessor["count"] * width, offset=start).reshape(accessor["count"], width)
    def write(accessor, array, component, target=None, normalized=False):
        while len(out) % 4: out.append(0)
        raw = np.ascontiguousarray(array).tobytes()
        view = {"buffer": 0, "byteOffset": len(out), "byteLength": len(raw)}
        if target: view["target"] = target
        views.append(view)
        out.extend(raw)
        accessor.update(bufferView=len(views) - 1, componentType=component)
        accessor.pop("byteOffset", None)
        accessor.pop("normalized", None)
        if normalized: accessor["normalized"] = True
    roles = {}
    for mesh in gltf["meshes"]:
        for prim in mesh["primitives"]:
            for name, index in prim["attributes"].items(): roles[index] = name
            roles[prim["indices"]] = "INDEX"
    for skin in gltf.get("skins", []): roles[skin["inverseBindMatrices"]] = "IBM"
    for index, accessor in enumerate(gltf["accessors"]):
        role = roles.get(index)
        array = read(accessor)
        if role == "POSITION":
            q = np.round(array / UNIT).astype("<i2")
            q = np.concatenate([q, np.zeros((len(q), 1), "<i2")], axis=1)   # padded to 8 bytes
            write(accessor, q, 5122, 34962)
            views[-1]["byteStride"] = 8
            accessor["min"] = [int(v) for v in q[:, :3].min(axis=0)]
            accessor["max"] = [int(v) for v in q[:, :3].max(axis=0)]
        elif role == "NORMAL":
            q = np.round(array * 127).astype("i1")
            q = np.concatenate([q, np.zeros((len(q), 1), "i1")], axis=1)
            write(accessor, q, 5120, 34962, normalized=True)
            views[-1]["byteStride"] = 4
        elif role == "WEIGHTS_0":
            f = array.astype("f4") / (65535 if accessor["componentType"] == 5123 else 255 if accessor["componentType"] == 5121 else 1)
            q = np.round(f / np.maximum(f.sum(axis=1, keepdims=True), 1e-6) * 255).astype("u1")
            write(accessor, q, 5121, 34962, normalized=True)
        elif role == "COLOR_0":
            f = array.astype("f4") / (65535 if accessor["componentType"] == 5123 else 255 if accessor["componentType"] == 5121 else 1)
            if f.shape[1] == 3: f = np.concatenate([f, np.ones((len(f), 1), "f4")], axis=1)
            write(accessor, np.round(np.clip(f, 0, 1) * 255).astype("u1"), 5121, 34962, normalized=True)
            accessor["type"] = "VEC4"
        elif role == "TEXCOORD_0":
            write(accessor, np.round(np.clip(array, 0, 1) * 65535).astype("<u2"), 5123, 34962, normalized=True)
        elif role == "IBM":
            m = array.reshape(-1, 4, 4).copy()   # column-major: rows of this array are the matrix's columns
            m[:, :3, :] *= UNIT
            write(accessor, m.reshape(-1, 16).astype("<f4"), 5126)
        elif role == "INDEX":
            write(accessor, array.astype("<u2") if array.max() < 65535 else array.astype("<u4"), 5123 if array.max() < 65535 else 5125, 34963)
        else:
            write(accessor, array, accessor["componentType"], 34962 if role else None)
            if accessor.get("normalized") is None and role == "JOINTS_0": pass
    while len(out) % 4: out.append(0)
    gltf["bufferViews"] = views
    gltf["buffers"] = [{"byteLength": len(out)}]
    gltf["extensionsUsed"] = sorted(set(gltf.get("extensionsUsed", [])) | {"KHR_mesh_quantization"})
    gltf["extensionsRequired"] = sorted(set(gltf.get("extensionsRequired", [])) | {"KHR_mesh_quantization"})
    text = json.dumps(gltf, separators=(",", ":")).encode()
    text += b" " * (-len(text) % 4)
    with open(path, "wb") as f:
        f.write(struct.pack("<4sII", b"glTF", 2, 12 + 8 + len(text) + 8 + len(out)))
        f.write(struct.pack("<I4s", len(text), b"JSON") + text)
        f.write(struct.pack("<I4s", len(out), b"BIN\0") + bytes(out))
print("vertices", {o.name: len(o.data.vertices) for o in bpy.data.objects if o.type == "MESH"})
print("exported", os.path.getsize(OUT))
pack(OUT)
print("wrote", OUT, os.path.getsize(OUT))
