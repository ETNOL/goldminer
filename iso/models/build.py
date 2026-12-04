# Builds the machine models of the isometric game: one .glb file a machine, beside this script.
#   blender -b --python iso/models/build.py            all of them
#   blender -b --python iso/models/build.py -- dozer   one of them
# The game moves the named parts of a model itself, so each part is modelled around its own pivot and the pivots are listed with each model.
# Blender axes: +X forward, +Z up, +Y the driver's left. Sizes are metres for the smallest machine of a kind; the game scales the rest.
# To change a model by hand instead: import the .glb, edit, and export with the same part names, +Y up, modifiers applied.
import bpy, bmesh, math, os, sys
from mathutils import Matrix

INKS = {'yellow': (0.89, 0.66, 0.11), 'yellow2': (0.78, 0.55, 0.08), 'dark': (0.16, 0.17, 0.2), 'steel': (0.36, 0.38, 0.42), 'glass': (0.5, 0.72, 0.84),
        'rubber': (0.09, 0.09, 0.1), 'lamp': (1.0, 0.93, 0.62), 'red': (0.75, 0.16, 0.12),
        'pants': (0.2, 0.25, 0.4), 'shirt': (0.72, 0.2, 0.16), 'skin': (0.87, 0.68, 0.52), 'hat': (0.36, 0.26, 0.15), 'beard': (0.62, 0.58, 0.52), 'wood': (0.5, 0.36, 0.2)}
ORDER = list(INKS)
mats = {}

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    for name, c in INKS.items():
        m = bpy.data.materials.new(name); m.diffuse_color = (*c, 1)
        if not m.node_tree: m.use_nodes = True
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b: b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = 0.8
        mats[name] = m

class Part:
    def __init__(self, name, pivot=(0, 0, 0)):  # pivot: where the part sits in the Blender scene. The game ignores it and places the part itself.
        self.name, self.pivot, self.bm = name, pivot, bmesh.new()
    def _add(self, bm, ink):
        for f in bm.faces: f.material_index = ORDER.index(ink)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free(); self.bm.from_mesh(me); bpy.data.meshes.remove(me)
    def box(self, c, h, ink, bevel=0.03, pitch=0.0):  # centre, half sizes
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.transform(bm, matrix=Matrix.Diagonal((*h, 1)), verts=bm.verts)
        if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=min(bevel, 0.45 * min(h)), segments=1, affect='EDGES', profile=0.5)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ Matrix.Rotation(pitch, 4, 'Y'), verts=bm.verts)
        self._add(bm, ink)
    def cyl(self, c, r, depth, ink, axis='Y', r2=None, seg=16):
        bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=r if r2 is None else r2, depth=depth)
        rot = Matrix.Rotation(math.pi / 2, 4, 'X') if axis == 'Y' else Matrix.Rotation(math.pi / 2, 4, 'Y') if axis == 'X' else Matrix.Identity(4)
        bmesh.ops.transform(bm, matrix=Matrix.Translation(c) @ rot, verts=bm.verts)
        self._add(bm, ink)
    def prism(self, profile, y0, y1, ink):  # a flat outline in X and Z, pulled out along Y from y0 to y1
        bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, y0, z)) for x, z in profile])
        ex = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, vec=(0, y1 - y0, 0), verts=[v for v in ex['geom'] if isinstance(v, bmesh.types.BMVert)])
        self._add(bm, ink)
    def track(self, y, half, r, w):  # a crawler belt lying along X at side y: half its length between the end wheels, their radius, its width
        self.box((0, y, r), (half, w / 2, r), 'dark', 0)
        for x in (-half, half): self.cyl((x, y, r), r, w, 'dark')
        n = int(2 * half / 0.28) + 1
        for i in range(n):  # grousers along the top and the bottom of the belt
            x = -half + 0.09 + i * (2 * half - 0.18) / (n - 1)
            self.box((x, y, 2 * r + 0.005), (0.05, w / 2 + 0.02, 0.025), 'dark', 0); self.box((x, y, 0.015), (0.05, w / 2 + 0.02, 0.025), 'dark', 0)
        self.cyl((half, y, r), r * 0.7, w + 0.08, 'steel'); self.cyl((-half, y, r), r * 0.63, w + 0.08, 'steel')
        for i in range(3): self.cyl((-half * 0.52 + i * half * 0.52, y, r * 0.5), r * 0.37, w + 0.08, 'steel')
        self.box((0, y, r * 1.13), (half * 0.81, w / 2 + 0.045, 0.06), 'steel', 0.02)
    def wheel(self, x, y, r, w):
        self.cyl((x, y, r), r, w, 'rubber', seg=20); self.cyl((x, y, r), r * 0.55, w + 0.03, 'steel', seg=12); self.cyl((x, y, r), r * 0.2, w + 0.07, 'dark', seg=8)
    def done(self):
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me); self.bm.free()
        for k in ORDER: me.materials.append(mats[k])
        ob = bpy.data.objects.new(self.name, me); ob.location = self.pivot; bpy.context.scene.collection.objects.link(ob)

# ---------- excavator. Pivots:
#   base, house  the point on the ground under the middle of the machine
#   boom         the foot pin; the boom runs 3.4 along +X to the elbow pin
#   stick        the elbow pin; the stick runs 2.6 along +X to the wrist pin
#   bucket       the wrist pin; the cutting edge is 0.7 below it. The game stretches the bucket along Y to its width.
#   breaker      the wrist pin; the chisel point is 0.7 below it
def excavator():
    # --- base: two tracks, the frame between them and the slew ring
    p = Part('base')
    for y in (-0.85, 0.85): p.track(y, 1.35, 0.3, 0.56)
    p.box((0, 0, 0.5), (0.8, 0.62, 0.16), 'steel', 0.05)
    p.cyl((0, 0, 0.76), 0.6, 0.2, 'dark', 'Z', seg=24)
    p.done()

    # --- house: deck, engine house, counterweight, tank, cab, boom foot. It turns on the slew ring.
    p = Part('house')
    p.box((-0.35, 0, 0.92), (1.3, 0.9, 0.07), 'dark', 0.03)
    p.box((-0.8, 0, 1.42), (0.72, 0.86, 0.43), 'yellow', 0.06)
    for i in range(4): p.box((-0.8 + (i - 1.5) * 0.3, -0.87, 1.45), (0.09, 0.012, 0.26), 'dark', 0)  # louvres on the engine side
    p.box((-1.62, 0, 1.34), (0.26, 0.9, 0.42), 'dark', 0.12)
    p.box((0.42, -0.52, 1.24), (0.5, 0.34, 0.25), 'yellow2', 0.05)
    p.cyl((-0.95, -0.45, 2.1), 0.055, 0.55, 'dark', 'Z', seg=10); p.cyl((-0.95, -0.45, 2.4), 0.075, 0.1, 'dark', 'Z', seg=10)
    p.box((0.4, 0.5, 1.72), (0.52, 0.36, 0.73), 'yellow2', 0.06)          # cab
    p.box((0.4, 0.5, 2.47), (0.56, 0.4, 0.035), 'dark', 0.02)             # roof
    p.box((0.925, 0.5, 1.95), (0.012, 0.28, 0.4), 'glass', 0)             # windscreen
    p.box((0.45, 0.865, 1.98), (0.36, 0.012, 0.34), 'glass', 0)           # door glass
    p.box((0.45, 0.135, 1.98), (0.36, 0.012, 0.34), 'glass', 0)           # glass on the boom side
    p.box((-0.125, 0.5, 2.02), (0.012, 0.26, 0.3), 'glass', 0)            # rear glass
    for y in (-0.17, 0.17): p.prism([(0.3, 0.98), (0.95, 0.98), (0.95, 1.55), (0.7, 1.72), (0.45, 1.6)], y - 0.035, y + 0.035, 'dark')  # boom foot lugs
    p.done()

    # --- boom: a gooseneck from the foot pin to the elbow pin, 3.4 long
    p = Part('boom', (0.7, 0, 1.5))
    p.prism([(-0.12, -0.2), (-0.12, 0.2), (1.5, 0.46), (3.3, 0.2), (3.52, 0.08), (3.52, -0.1), (3.3, -0.14), (1.6, 0.0)], -0.13, 0.13, 'yellow')
    p.cyl((0, 0, 0), 0.13, 0.44, 'dark'); p.cyl((3.4, 0, 0), 0.1, 0.4, 'dark')
    p.prism([(1.25, 0.42), (1.5, 0.62), (1.75, 0.42)], -0.05, 0.05, 'dark')  # lug for the stick ram
    p.done()

    # --- stick: from the elbow pin to the wrist pin, 2.6 long, with a tail behind the elbow for its ram
    p = Part('stick', (4.1, 0, 1.5))
    p.prism([(-0.5, 0.06), (-0.42, 0.3), (0.25, 0.3), (2.5, 0.12), (2.7, 0.06), (2.7, -0.08), (2.5, -0.12), (0.2, -0.2)], -0.1, 0.1, 'yellow2')
    p.cyl((0, 0, 0), 0.11, 0.3, 'dark'); p.cyl((2.6, 0, 0), 0.085, 0.3, 'dark'); p.cyl((-0.4, 0, 0.2), 0.06, 0.26, 'dark')
    p.done()

    # --- bucket: hangs from the wrist pin, mouth up and toward the machine, cutting edge 0.7 below the pin. Half width 0.6.
    OUT = [(0.3, 0.02), (0.4, -0.28), (0.3, -0.56), (0.02, -0.7), (-0.3, -0.63), (-0.44, -0.4)]
    INN = [(-0.39, -0.4), (-0.27, -0.58), (0.02, -0.645), (0.26, -0.53), (0.345, -0.28), (0.25, 0.02)]
    p = Part('bucket', (6.7, 0, 1.5))
    p.prism(OUT + INN, -0.6, 0.6, 'steel')
    for y in (-0.6, 0.57): p.prism(OUT + [(0.02, 0.02)], y, y + 0.03, 'steel')  # cheek plates
    for y in (-0.16, 0.16): p.prism([(-0.1, 0.02), (-0.06, 0.1), (0.08, 0.1), (0.3, 0.02)], y - 0.03, y + 0.03, 'dark')  # hanger lugs
    p.cyl((0, 0, 0.02), 0.07, 0.44, 'dark')
    for i in range(5): p.box((-0.47, -0.48 + i * 0.24, -0.355), (0.09, 0.045, 0.03), 'dark', 0.012, pitch=math.radians(58))  # teeth
    p.done()

    # --- breaker: a hydraulic hammer on the wrist pin, chisel point 0.7 below it
    p = Part('breaker', (6.7, 0, 0.3))
    p.box((0, 0, -0.02), (0.13, 0.15, 0.09), 'yellow2', 0.03)
    p.box((0, 0, -0.3), (0.13, 0.13, 0.22), 'dark', 0.04)
    p.cyl((0, 0, -0.57), 0.06, 0.12, 'steel', 'Z', seg=10)
    p.cyl((0, 0, -0.665), 0.06, 0.07, 'steel', 'Z', r2=0.012, seg=10)
    p.cyl((0, 0, 0), 0.07, 0.36, 'dark')
    p.done()

# ---------- dozer. Pivots:
#   body    the point on the ground under the middle of the machine. The ripper's mount is part of it only in the game's eyes: rmount, same pivot.
#   blade   the middle of the cutting edge. 0.9 tall and 1.35 to each side; the game stretches it to the blade of each dozer.
#   shank   the middle of the ripper shank, 0.8 long
def dozer():
    p = Part('body')
    for y in (-0.82, 0.82): p.track(y, 1.28, 0.32, 0.48)
    p.box((-0.1, 0, 0.85), (1.25, 0.6, 0.3), 'yellow', 0.06)
    p.box((0.7, 0, 1.32), (0.56, 0.46, 0.22), 'yellow2', 0.06)           # hood
    p.box((1.265, 0, 1.3), (0.012, 0.36, 0.15), 'dark', 0)               # grille
    for i in range(3): p.box((0.45 + i * 0.25, -0.465, 1.34), (0.07, 0.012, 0.12), 'dark', 0); p.box((0.45 + i * 0.25, 0.465, 1.34), (0.07, 0.012, 0.12), 'dark', 0)
    p.cyl((0.9, 0.25, 1.75), 0.05, 0.45, 'dark', 'Z', seg=10); p.cyl((0.9, 0.25, 2.0), 0.07, 0.08, 'dark', 'Z', seg=10)
    p.box((-0.55, 0, 1.6), (0.5, 0.5, 0.46), 'yellow2', 0.06)            # cab
    p.box((-0.55, 0, 2.09), (0.58, 0.58, 0.035), 'dark', 0.02)           # roof
    p.box((-0.035, 0, 1.72), (0.012, 0.4, 0.28), 'glass', 0); p.box((-1.065, 0, 1.72), (0.012, 0.4, 0.28), 'glass', 0)
    for y in (-0.512, 0.512): p.box((-0.55, y, 1.72), (0.38, 0.012, 0.28), 'glass', 0)
    p.box((-1.25, 0, 1.3), (0.2, 0.5, 0.18), 'dark', 0.05)               # tank behind the cab
    for y in (-0.4, 0.4): p.box((1.25, y, 1.02), (0.03, 0.08, 0.06), 'lamp', 0.01)
    p.done()
    p = Part('blade', (1.85, 0, 0))
    p.prism([(0.1, 0.03), (0.0, 0.22), (-0.03, 0.46), (0.03, 0.72), (0.16, 0.9), (0.08, 0.9), (-0.1, 0.7), (-0.14, 0.45), (-0.1, 0.18), (0.0, 0.03)], -1.35, 1.35, 'steel')
    p.box((0.06, 0, 0.03), (0.07, 1.35, 0.035), 'dark', 0.01)            # cutting edge
    for y in (-1.335, 1.335): p.prism([(0.12, 0.0), (0.2, 0.9), (0.06, 0.9), (-0.12, 0.45), (0.0, 0.0)], y - 0.025, y + 0.025, 'steel')  # end plates
    for y in (-1.2, 1.2):
        p.box((-0.7, y, 0.32), (0.62, 0.055, 0.075), 'dark', 0.02)       # push arms, outside the tracks
        p.cyl((-1.3, y, 0.32), 0.1, 0.14, 'steel', seg=10)
    for y in (-0.5, 0.5): p.box((-0.16, y, 0.48), (0.05, 0.08, 0.3), 'dark', 0.02)  # braces on the back of the blade
    p.done()
    p = Part('rmount', (0, 0, 0))
    p.box((-1.6, 0, 0.9), (0.22, 0.32, 0.08), 'steel', 0.03)
    for y in (-0.2, 0.2): p.prism([(-1.4, 0.7), (-1.4, 1.0), (-1.85, 0.98), (-1.85, 0.8)], y - 0.04, y + 0.04, 'dark')
    p.done()
    p = Part('shank', (-1.75, 0, 0.72))
    p.prism([(-0.07, 0.4), (0.07, 0.4), (0.07, -0.18), (0.22, -0.4), (0.13, -0.46), (-0.07, -0.3)], -0.06, 0.06, 'dark')
    p.prism([(0.22, -0.4), (0.3, -0.47), (0.13, -0.46)], -0.065, 0.065, 'steel')
    p.done()

# ---------- truck. Pivots:
#   chassis  the point on the ground under the middle of the machine
#   bed      the hinge at its rear edge, 2.2 behind the middle and 0.75 up. The bed runs 3.2 along +X from it.
def truck():
    p = Part('chassis')
    for x in (-1.6, -0.6, 1.5):
        for y in (-0.85, 0.85): p.wheel(x, y, 0.35, 0.32)
        p.cyl((x, 0, 0.35), 0.07, 1.6, 'dark', seg=8)
    p.box((0, 0, 0.62), (2.25, 0.5, 0.1), 'steel', 0.03)
    p.box((1.45, 0, 1.3), (0.5, 0.82, 0.55), 'yellow', 0.08)             # cab
    p.box((1.957, 0, 1.52), (0.012, 0.68, 0.24), 'glass', 0)             # windscreen
    for y in (-0.825, 0.825): p.box((1.5, y, 1.52), (0.3, 0.012, 0.22), 'glass', 0)
    p.box((2.1, 0, 1.0), (0.2, 0.76, 0.27), 'yellow2', 0.06)             # nose
    p.box((2.305, 0, 1.0), (0.012, 0.42, 0.15), 'dark', 0)               # grille
    p.box((2.3, 0, 0.6), (0.08, 0.92, 0.1), 'dark', 0.03)                # bumper
    for y in (-0.6, 0.6): p.box((2.31, y, 1.0), (0.02, 0.09, 0.07), 'lamp', 0.01)
    for y in (-0.85, 0.85): p.box((1.5, y, 0.77), (0.44, 0.19, 0.035), 'dark', 0.02)  # fenders
    p.cyl((0.45, -0.62, 0.42), 0.17, 0.7, 'steel', 'X', seg=12)          # fuel tank
    p.cyl((0.95, 0.6, 1.95), 0.05, 0.5, 'dark', 'Z', seg=10)             # stack behind the cab
    for y in (-0.38, 0.38): p.box((-2.26, y, 0.62), (0.015, 0.08, 0.05), 'red', 0.01)
    p.done()
    p = Part('bed', (-2.2, 0, 0.75))
    p.box((1.55, 0, 0.05), (1.6, 0.98, 0.06), 'yellow2', 0.02)
    for y in (-0.98, 0.92): p.prism([(-0.05, 0.08), (3.15, 0.08), (3.15, 1.04), (0.3, 0.92)], y, y + 0.06, 'yellow2')
    for x in (0.7, 1.4, 2.1, 2.8):
        for y in (-1.0, 1.0): p.box((x, y, 0.5), (0.045, 0.03, 0.4), 'yellow', 0.01)  # ribs
    p.box((3.12, 0, 0.6), (0.05, 0.98, 0.56), 'yellow2', 0.02)           # headboard
    p.box((3.5, 0, 1.17), (0.42, 0.9, 0.035), 'yellow2', 0.02)           # cab guard
    for y in (-0.4, 0.4): p.box((1.55, y, -0.07), (1.5, 0.06, 0.06), 'dark', 0.02)
    p.done()

# ---------- miner, and what the miner carries. Pivots:
#   body     the point on the ground under the miner
#   leg      the hip, 0.5 up; the leg hangs 0.5 down from it. Drawn twice.
#   arm      the shoulder; the arm hangs 0.45 down from it. Drawn twice.
#   bucket   the middle of its bottom
#   barrow   the point on the ground under the miner; the wheelbarrow stands in front
#   handle   the grip end; the handle runs 1 along +X and the game stretches it to the reach of the swing
#   spade, pick   the far end of the handle, pointing on along +X
def miner():
    p = Part('body')
    p.box((0, 0, 0.75), (0.12, 0.2, 0.27), 'shirt', 0.04)
    p.box((0, 0, 0.5), (0.125, 0.205, 0.035), 'dark', 0.01)                                   # belt
    for y in (-0.1, 0.1): p.box((0, y, 0.78), (0.127, 0.025, 0.25), 'dark', 0)                # braces
    p.cyl((0, 0, 1.03), 0.05, 0.06, 'skin', 'Z', seg=8)
    p.box((0.01, 0, 1.14), (0.11, 0.11, 0.11), 'skin', 0.035)
    p.box((0.075, 0, 1.07), (0.06, 0.1, 0.07), 'beard', 0.03)
    p.box((0.125, 0, 1.14), (0.02, 0.025, 0.025), 'skin', 0.008)                              # nose
    p.cyl((0, 0, 1.255), 0.25, 0.03, 'hat', 'Z', seg=14)                                      # brim
    p.cyl((0, 0, 1.335), 0.135, 0.13, 'hat', 'Z', r2=0.11, seg=12)
    p.cyl((0, 0, 1.285), 0.14, 0.03, 'dark', 'Z', seg=12)                                     # band
    p.done()
    p = Part('leg', (0, 0.1, 0.5))
    p.box((0, 0, -0.21), (0.075, 0.08, 0.22), 'pants', 0.025); p.box((0.035, 0, -0.455), (0.115, 0.082, 0.045), 'dark', 0.02)
    p.done()
    p = Part('arm', (0, 0.26, 0.96))
    p.box((0, 0, -0.14), (0.057, 0.057, 0.17), 'shirt', 0.025); p.box((0, 0, -0.33), (0.043, 0.043, 0.07), 'skin', 0.015); p.box((0, 0, -0.42), (0.048, 0.04, 0.04), 'skin', 0.015)
    p.done()
    p = Part('bucket', (0.05, 0.6, 0))
    p.cyl((0, 0, 0.12), 0.085, 0.24, 'steel', 'Z', r2=0.115, seg=12); p.cyl((0, 0, 0.241), 0.1, 0.004, 'dark', 'Z', seg=12)
    for y in (-0.112, 0.112): p.box((0, y, 0.25), (0.008, 0.008, 0.045), 'dark', 0)
    p.box((0, 0, 0.292), (0.008, 0.12, 0.008), 'dark', 0)                                     # bail
    p.done()
    p = Part('barrow', (1.2, -1.0, 0))
    p.prism([(0.42, 0.52), (1.0, 0.52), (0.9, 0.3), (0.52, 0.3)], -0.24, 0.24, 'steel')
    p.box((0.71, 0, 0.521), (0.25, 0.2, 0.004), 'dark', 0)
    p.cyl((1.05, 0, 0.14), 0.14, 0.07, 'rubber', seg=14); p.cyl((1.05, 0, 0.14), 0.06, 0.09, 'steel', seg=8)
    for y in (-0.2, 0.2):
        p.prism([(0.16, 0.5), (0.16, 0.54), (1.07, 0.17), (1.07, 0.12)], y - 0.018, y + 0.018, 'wood')
        p.box((0.5, y, 0.15), (0.02, 0.02, 0.15), 'dark', 0)
    p.done()
    p = Part('handle', (0, -0.6, 0.6))
    p.cyl((0.5, 0, 0), 0.02, 1.0, 'wood', 'X', seg=8)
    p.done()
    p = Part('spade', (1.0, -0.6, 0.6))
    p.cyl((0.03, 0, 0), 0.028, 0.1, 'steel', 'X', seg=8)
    p.prism([(0.06, -0.012), (0.06, 0.012), (0.3, 0.012), (0.3, -0.012)], -0.085, 0.085, 'steel')
    p.done()
    p = Part('pick', (1.0, -0.9, 0.6))
    p.cyl((0.0, 0, 0), 0.035, 0.08, 'dark', 'X', seg=8)
    p.prism([(-0.035, 0.0), (0.03, 0.0), (0.06, 0.2), (0.0, 0.34), (-0.01, 0.2)], -0.02, 0.02, 'dark')
    p.prism([(-0.035, 0.0), (0.03, 0.0), (0.05, -0.16), (0.01, -0.24), (-0.02, -0.16)], -0.03, 0.03, 'dark')
    p.done()

MODELS = {'excavator': excavator, 'dozer': dozer, 'truck': truck, 'miner': miner}
want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(MODELS)
for name in want:
    reset(); MODELS[name]()
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_animations=False)
    print('WROTE', out)
