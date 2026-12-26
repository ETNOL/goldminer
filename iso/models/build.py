# Builds the machine models of the isometric game: one .glb file a machine, beside this script, and the same model as a .js file, which is what the game loads.
#   blender -b --python iso/models/build.py            all of them
#   blender -b --python iso/models/build.py -- dozer   one of them
# The game moves the named parts of a model itself, so each part is modelled around its own pivot and the pivots are listed with each model.
# Blender axes: +X forward, +Z up, +Y the driver's left. Sizes are metres for the smallest machine of a kind; the game scales the rest.
# To change a model by hand instead: import the .glb, edit, and export with the same part names, +Y up, modifiers applied. Then make its .js again: the last lines of this script show how.
import base64, bpy, bmesh, math, os, sys
from mathutils import Matrix, Vector

INKS = {'yellow': (0.89, 0.66, 0.11), 'yellow2': (0.78, 0.55, 0.08), 'dark': (0.16, 0.17, 0.2), 'steel': (0.36, 0.38, 0.42), 'glass': (0.5, 0.72, 0.84),
        'rubber': (0.09, 0.09, 0.1), 'lamp': (1.0, 0.93, 0.62), 'red': (0.75, 0.16, 0.12),
        'pants': (0.2, 0.25, 0.4), 'shirt': (0.72, 0.2, 0.16), 'skin': (0.87, 0.68, 0.52), 'plank': (0.44, 0.31, 0.18), 'hat': (0.36, 0.26, 0.15), 'beard': (0.62, 0.58, 0.52), 'wood': (0.5, 0.36, 0.2)}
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
    def leg(self, a, b, w, ink):  # a square bar from a to b
        a, b = Vector(a), Vector(b); d = b - a; bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
        bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4() @ Matrix.Diagonal((w, w, d.length / 2, 1)), verts=bm.verts)
        self._add(bm, ink)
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
#   breaker      the wrist pin. chisel: the same pin, its point 1.2 below it; the game slides it up and down in the breaker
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

    # --- breaker: a hydraulic hammer on the wrist pin, between two side plates, and the chisel that it drives
    p = Part('breaker', (6.7, 0, 0.3))
    p.box((0, 0, -0.03), (0.16, 0.19, 0.09), 'yellow2', 0.03)
    p.box((0, 0, -0.42), (0.11, 0.12, 0.33), 'dark', 0.03)
    for y in (-0.15, 0.15):
        p.prism([(-0.17, -0.1), (0.17, -0.1), (0.17, -0.62), (0.1, -0.74), (-0.1, -0.74), (-0.17, -0.62)], y - 0.025, y + 0.025, 'yellow')
        for z in (-0.2, -0.58):
            for x in (-0.1, 0.1): p.cyl((x, y * 1.2, z), 0.03, 0.04, 'dark', seg=6)
    p.cyl((0, 0, -0.76), 0.1, 0.08, 'steel', 'Z', seg=12)
    p.cyl((0, 0, 0), 0.07, 0.46, 'dark')
    p.done()
    p = Part('chisel', (6.7, 0, 0.3))
    p.cyl((0, 0, -0.85), 0.062, 0.5, 'steel', 'Z', seg=10)
    p.cyl((0, 0, -1.15), 0.014, 0.1, 'steel', 'Z', r2=0.062, seg=10)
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
#   wheel    the hub, radius 0.35; the game draws it six times, rolls it and steers the front pair
def truck():
    p = Part('chassis')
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
    p = Part('wheel')
    p.cyl((0, 0, 0), 0.33, 0.3, 'rubber', seg=18); p.cyl((0, 0, 0), 0.19, 0.33, 'steel', seg=12); p.cyl((0, 0, 0), 0.07, 0.38, 'dark', seg=8)
    for i in range(10):
        a = i * math.pi / 5; p.box((0.33 * math.cos(a), 0, -0.33 * math.sin(a)), (0.022, 0.15, 0.04), 'rubber', 0, a)
    for i in range(5):
        a = i * math.pi * 0.4; p.cyl((0.13 * math.cos(a), 0, -0.13 * math.sin(a)), 0.025, 0.36, 'dark', seg=6)  # wheel nuts, so that the roll shows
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

# ---------- wheel loader. Pivots:
#   body     the point on the ground under the middle of the machine
#   wheel    the hub; the game draws it four times and rolls it
#   arm      the pin at the front of the frame; both arms run 1 along +X and the game stretches them to the bucket
#   bucket   the middle of its floor; it is 1 to each side and the game stretches it along Y to its width
def loader():
    p = Part('body')
    p.box((-0.8, 0, 0.95), (0.92, 0.56, 0.3), 'yellow', 0.06)                # rear frame and engine
    p.box((-1.1, 0, 1.35), (0.62, 0.5, 0.2), 'yellow2', 0.08)                # hood
    p.box((-1.76, 0, 0.98), (0.1, 0.7, 0.34), 'dark', 0.04)                  # counterweight
    for i in range(4): p.box((-1.35 + i * 0.17, -0.505, 1.36), (0.045, 0.012, 0.12), 'dark', 0); p.box((-1.35 + i * 0.17, 0.505, 1.36), (0.045, 0.012, 0.12), 'dark', 0)
    p.cyl((-1.1, 0.3, 1.65), 0.05, 0.4, 'dark', 'Z', seg=10); p.cyl((-1.1, 0.3, 1.86), 0.07, 0.07, 'dark', 'Z', seg=10)
    p.box((-0.12, 0, 1.68), (0.42, 0.5, 0.55), 'yellow2', 0.06)              # cab
    p.box((-0.12, 0, 2.26), (0.5, 0.58, 0.035), 'dark', 0.02)
    p.box((0.307, 0, 1.78), (0.012, 0.42, 0.36), 'glass', 0); p.box((-0.547, 0, 1.86), (0.012, 0.4, 0.26), 'glass', 0)
    for y in (-0.507, 0.507): p.box((-0.1, y, 1.8), (0.32, 0.012, 0.34), 'glass', 0)
    p.cyl((0.18, 0, 0.8), 0.2, 0.5, 'dark', 'Z', seg=12)                      # the joint in the middle
    p.box((0.75, 0, 0.8), (0.6, 0.34, 0.2), 'yellow', 0.05)                  # front frame, and the tower the arms hang on
    for y in (-0.42, 0.42): p.prism([(0.1, 0.8), (0.95, 0.72), (0.62, 1.38), (0.25, 1.38)], y - 0.05, y + 0.05, 'yellow')
    for y in (-0.42, 0.42): p.box((0.45, y, 1.43), (0.05, 0.08, 0.06), 'lamp', 0.01)
    for x in (-1.05, 1.05):
        p.cyl((x, 0, 0.5), 0.09, 1.5, 'dark', seg=8)
        for y in (-0.85, 0.85): p.box((x, y, 1.06), (0.46, 0.22, 0.03), 'dark', 0.02)  # fenders
    p.done()
    p = Part('wheel')
    p.cyl((0, 0, 0), 0.47, 0.38, 'rubber', seg=18); p.cyl((0, 0, 0), 0.27, 0.41, 'yellow2', seg=12); p.cyl((0, 0, 0), 0.1, 0.45, 'dark', seg=8)
    for i in range(12):
        a = i * math.pi / 6; p.box((0.47 * math.cos(a), 0, -0.47 * math.sin(a)), (0.035, 0.19, 0.05), 'rubber', 0, a)
    p.done()
    p = Part('arm', (0.4, 0, 1.25))
    for y in (-0.42, 0.42): p.box((0.5, y, 0), (0.52, 0.06, 0.11), 'yellow', 0.02); p.cyl((0, y, 0), 0.13, 0.16, 'dark', seg=10); p.cyl((1, y, 0), 0.1, 0.16, 'dark', seg=10)
    p.cyl((0.55, 0, 0.02), 0.07, 0.84, 'dark', seg=8)
    p.done()
    p = Part('bucket', (2.15, 0, 0.05))
    side = [(0.4, 0.0), (-0.26, 0.0), (-0.44, 0.15), (-0.48, 0.5), (-0.36, 0.86)]
    p.prism([(0.5, 0.0)] + side[1:] + [(-0.29, 0.84), (-0.4, 0.5), (-0.36, 0.2), (-0.22, 0.07), (0.5, 0.04)], -1, 1, 'steel')
    for y in (-0.985, 0.985): p.prism(side + [(0.02, 0.62)], y - 0.015, y + 0.015, 'steel')
    p.box((0.46, 0, 0.025), (0.06, 1.0, 0.03), 'dark', 0.01)                  # cutting edge and teeth
    for i in range(7): p.box((0.55, -0.9 + i * 0.3, 0.025), (0.07, 0.035, 0.025), 'dark', 0.01)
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

# ---------- hydraulic monitor. Pivots:
#   base   the point on the ground under the middle of the machine
#   gun    the swivel, 1.05 up at x 0.45; the nozzle points along +X and ends at 1.4
def monitor():
    p = Part('base')
    for y in (-0.5, 0.5): p.prism([(-0.95, 0.14), (-0.85, 0.02), (0.85, 0.02), (1.02, 0.2), (0.94, 0.24), (0.8, 0.14)], y - 0.09, y + 0.09, 'dark')  # skids
    for x in (-0.6, 0.1, 0.6): p.box((x, 0, 0.17), (0.06, 0.5, 0.04), 'steel', 0.01)
    p.box((-0.42, 0, 0.46), (0.4, 0.3, 0.24), 'yellow', 0.05)                   # pump engine
    p.box((-0.42, 0, 0.73), (0.3, 0.22, 0.05), 'yellow2', 0.03)
    for i in range(4): p.box((-0.62 + i * 0.13, -0.303, 0.48), (0.035, 0.012, 0.13), 'dark', 0); p.box((-0.62 + i * 0.13, 0.303, 0.48), (0.035, 0.012, 0.13), 'dark', 0)
    p.cyl((-0.62, 0.12, 0.92), 0.035, 0.32, 'dark', 'Z', seg=8)
    p.cyl((-0.9, 0, 0.36), 0.2, 0.2, 'steel', 'X', seg=14); p.cyl((-1.02, 0, 0.36), 0.09, 0.1, 'dark', 'X', seg=10)  # the pump, and where the suction hose joins
    p.cyl((0.22, 0, 0.4), 0.07, 0.6, 'steel', 'X', seg=10)
    p.cyl((0.45, 0, 0.55), 0.09, 0.8, 'steel', 'Z', seg=12); p.cyl((0.45, 0, 0.22), 0.17, 0.08, 'dark', 'Z', seg=12); p.cyl((0.45, 0, 0.88), 0.14, 0.06, 'dark', 'Z', seg=12)
    p.done()
    p = Part('gun', (0.45, 0, 1.05))
    p.cyl((0, 0, 0), 0.15, 0.26, 'dark', 'Y', seg=12)
    p.cyl((0.1, 0, 0), 0.12, 0.3, 'steel', 'X', seg=12)
    p.cyl((0.68, 0, 0), 0.115, 1.0, 'yellow', 'X', r2=0.07, seg=12)             # the barrel narrows to the nozzle
    for x in (0.3, 0.75): p.cyl((x, 0, 0), 0.13, 0.05, 'dark', 'X', seg=12)
    p.cyl((1.28, 0, 0), 0.075, 0.24, 'steel', 'X', r2=0.055, seg=12); p.cyl((1.38, 0, 0), 0.07, 0.04, 'dark', 'X', seg=12)
    p.box((-0.45, 0, 0.02), (0.36, 0.03, 0.03), 'steel', 0.01); p.box((-0.82, 0, 0.0), (0.14, 0.17, 0.12), 'dark', 0.02)  # the box of rocks that balances it
    p.done()

# ---------- dredge. Pivots:
#   hull     the waterline under the middle of the boat
#   truss    one end; it runs 1 along +X and the game stretches it: the digging ladder and the stacker
#   pan      the middle of one bucket of the chain, its mouth along +X
def dredge():
    p = Part('hull')
    p.prism([(-3.0, 0.0), (2.6, 0.0), (3.0, 0.3), (3.0, 0.6), (-3.0, 0.6)], -1.5, 1.5, 'dark')
    p.box((0, 0, 0.63), (2.98, 1.48, 0.035), 'wood', 0)
    for y in (-1.51, 1.51): p.box((0, y, 0.5), (3.0, 0.04, 0.06), 'yellow2', 0.02)
    p.box((-0.75, 0, 1.4), (1.5, 1.05, 0.74), 'yellow', 0.04)                   # the wash house
    p.prism([(-2.35, 2.12), (-0.75, 2.5), (0.85, 2.12), (0.85, 2.2), (-0.75, 2.58), (-2.35, 2.2)], -1.15, 1.15, 'steel')
    p.prism([(-2.25, 2.13), (-0.75, 2.5), (0.75, 2.13)], -1.0, 1.0, 'yellow')
    for y in (-1.058, 1.058):
        for i in range(8): p.box((-2.1 + i * 0.385, y, 1.36), (0.018, 0.012, 0.68), 'yellow2', 0)
        for i in range(3): p.box((-1.75 + i * 0.75, y, 1.6), (0.2, 0.02, 0.17), 'glass', 0); p.box((-1.75 + i * 0.75, y, 1.41), (0.24, 0.03, 0.025), 'dark', 0)
        p.box((0.45, y, 1.18), (0.2, 0.02, 0.5), 'wood', 0.01)
    p.cyl((-1.7, 0.6, 2.75), 0.1, 0.9, 'dark', 'Z', seg=12); p.cyl((-1.7, 0.6, 3.22), 0.14, 0.08, 'dark', 'Z', seg=12)
    p.box((0.35, 0.5, 2.72), (0.42, 0.45, 0.36), 'yellow2', 0.04); p.box((0.35, 0.5, 3.11), (0.52, 0.55, 0.035), 'dark', 0.02)  # the winchman's house
    p.box((0.777, 0.5, 2.8), (0.012, 0.36, 0.22), 'glass', 0)
    for y in (0.043, 0.957): p.box((0.35, y, 2.8), (0.32, 0.012, 0.22), 'glass', 0)
    for y in (-0.9, 0.9):                                                          # the gantry at the bow
        p.prism([(2.45, 0.6), (2.75, 0.6), (3.22, 3.4), (3.08, 3.4)], y - 0.07, y + 0.07, 'steel'); p.prism([(1.2, 0.6), (1.35, 0.6), (3.16, 3.3), (3.08, 3.4)], y - 0.05, y + 0.05, 'steel')
    p.box((3.15, 0, 3.4), (0.09, 1.0, 0.09), 'steel', 0.02); p.cyl((3.15, 0, 3.25), 0.14, 0.3, 'dark', seg=12)
    for y in (-1.25, 1.25): p.cyl((-2.65, y, 1.7), 0.08, 3.0, 'steel', 'Z', seg=8); p.box((-2.65, y, 0.9), (0.16, 0.16, 0.22), 'dark', 0.03)  # spuds
    for x in (-2.9, -1.0, 1.0, 2.6):                                               # rail
        for y in (-1.42, 1.42): p.box((x, y, 0.92), (0.018, 0.018, 0.28), 'steel', 0)
    for y in (-1.42, 1.42): p.box((-0.15, y, 1.19), (2.77, 0.016, 0.016), 'steel', 0)
    p.box((2.0, -0.75, 0.68), (0.55, 0.55, 0.04), 'dark', 0.01)                  # where the wash table's concentrates lie
    p.cyl((1.5, 1.0, 0.86), 0.2, 0.36, 'red', 'Z', seg=12); p.cyl((1.95, 1.05, 0.86), 0.2, 0.36, 'steel', 'Z', seg=12)
    p.done()
    p = Part('truss')
    for y in (-0.2, 0.2):
        for z in (-0.13, 0.13): p.box((0.5, y, z), (0.5, 0.03, 0.03), 'steel', 0)
        for i in range(6):
            a, b = (-0.13, 0.13) if i % 2 else (0.13, -0.13)
            p.prism([(i / 6, a - 0.02), (i / 6, a + 0.02), ((i + 1) / 6, b + 0.02), ((i + 1) / 6, b - 0.02)], y - 0.015, y + 0.015, 'steel')
    for i in range(7): p.box((i / 6, 0, 0.13), (0.006, 0.2, 0.02), 'dark', 0)
    p.done()
    p = Part('pan')
    p.prism([(0.15, 0.13), (0.1, -0.1), (-0.12, -0.1), (-0.15, 0.0), (-0.11, 0.0), (-0.09, -0.06), (0.07, -0.06), (0.11, 0.13)], -0.27, 0.27, 'yellow2')
    for y in (-0.265, 0.265): p.prism([(0.15, 0.13), (0.1, -0.1), (-0.12, -0.1), (-0.15, 0.0)], y - 0.015, y + 0.015, 'yellow2')
    p.box((0.145, 0, 0.13), (0.03, 0.29, 0.02), 'dark', 0)
    p.done()

# ---------- scraper. Pivots:
#   tractor  the hitch, on the ground under it; the game swings it a little into a turn
#   bowl     the axle of the rear wheels; the game drops its front end to cut
#   tire     the hub; the game draws it four times and rolls it
def scraper():
    p = Part('tractor', (0.95, 0, 0))
    p.box((1.3, 0, 1.15), (0.85, 0.5, 0.32), 'yellow', 0.07); p.box((1.45, 0, 1.52), (0.68, 0.42, 0.08), 'yellow2', 0.05)      # hood
    p.box((2.17, 0, 1.12), (0.03, 0.42, 0.28), 'dark', 0); p.box((2.24, 0, 0.72), (0.08, 0.78, 0.13), 'dark', 0.03)            # grille and bumper
    for y in (-0.33, 0.33): p.box((2.2, y, 1.36), (0.03, 0.08, 0.06), 'lamp', 0.01)
    for i in range(4):
        for y in (-0.505, 0.505): p.box((1.05 + i * 0.17, y, 1.2), (0.045, 0.012, 0.13), 'dark', 0)
    p.cyl((1.75, 0.26, 1.78), 0.05, 0.5, 'dark', 'Z', seg=10); p.cyl((1.2, -0.22, 1.66), 0.1, 0.2, 'dark', 'Z', seg=10)        # stack and air cleaner
    p.box((0.35, 0, 0.72), (0.5, 0.3, 0.14), 'dark', 0.03); p.cyl((0, 0, 0.95), 0.16, 0.75, 'dark', 'Z', seg=12)                 # frame and hitch pin
    p.box((0.42, 0.38, 1.42), (0.4, 0.42, 0.42), 'yellow2', 0.05); p.box((0.42, 0.38, 2.14), (0.46, 0.48, 0.035), 'dark', 0.02)    # the cab sits to one side
    for x in (0.05, 0.79):
        for y in (0.0, 0.76): p.box((x, y, 1.95), (0.03, 0.03, 0.2), 'dark', 0)
    p.box((0.83, 0.38, 1.72), (0.012, 0.34, 0.2), 'glass', 0)
    for y in (-0.045, 0.805): p.box((0.42, y, 1.72), (0.32, 0.012, 0.2), 'glass', 0)
    p.cyl((1.15, 0, 0.62), 0.09, 1.7, 'dark', seg=8)
    for y in (-0.86, 0.86): p.box((1.15, y, 1.3), (0.6, 0.25, 0.03), 'dark', 0.02)
    p.done()
    p = Part('bowl', (-2.05, 0, 0.62))
    side = [(-0.35, -0.12), (1.75, -0.12), (2.05, 0.1), (2.05, 0.95), (1.3, 1.08), (-0.35, 1.08)]
    for y in (-1.02, 1.02): p.prism(side, y - 0.04, y + 0.04, 'yellow')
    for x in (0.1, 0.75, 1.4):
        for y in (-1.07, 1.07): p.box((x, y, 0.9 if x < 0.5 else 0.5), (0.05, 0.03, 0.15 if x < 0.5 else 0.55), 'yellow2', 0.01)  # ribs. The one at the wheel ends on the fender
    p.box((0.75, 0, -0.1), (1.1, 1.0, 0.04), 'steel', 0); p.box((-0.33, 0, 0.5), (0.05, 1.0, 0.56), 'yellow2', 0.02)                # floor, and the plate that pushes the load out
    p.box((1.84, 0, -0.2), (0.14, 1.04, 0.03), 'steel', 0, 0.35)                                                                # the cutting edge
    for i in range(6): p.box((1.94, -0.88 + i * 0.352, -0.25), (0.07, 0.04, 0.025), 'dark', 0, 0.35)
    for y in (-1.06, 1.06): p.prism([(1.2, 0.72), (3.0, 1.12), (3.0, 1.3), (1.2, 0.95)], y - 0.05, y + 0.05, 'yellow')          # draft arms up to the yoke
    p.box((2.98, 0, 1.2), (0.09, 1.1, 0.12), 'yellow', 0.03); p.prism([(2.9, 1.08), (3.12, 0.78), (3.12, 1.3), (2.9, 1.32)], -0.22, 0.22, 'yellow')
    p.box((-0.75, 0, 0.12), (0.4, 0.42, 0.14), 'dark', 0.03); p.box((-1.12, 0, 0.12), (0.05, 0.62, 0.24), 'steel', 0.02)          # push block
    p.cyl((0, 0, 0), 0.09, 1.7, 'dark', seg=8)
    for y in (-0.88, 0.88): p.box((0.02, y, 0.7), (0.66, 0.29, 0.03), 'dark', 0.02)
    for y in (-0.6, 0.6): p.box((0.17, y, 0.3), (0.49, 0.02, 0.4), 'yellow2', 0); p.box((0.65, y * 1.33, 0.3), (0.02, 0.21, 0.4), 'yellow2', 0)  # wheel boxes, so that no tire stands in the load
    p.done()
    p = Part('tire')
    p.cyl((0, 0, 0), 0.6, 0.44, 'rubber', seg=20); p.cyl((0, 0, 0), 0.33, 0.47, 'yellow2', seg=12); p.cyl((0, 0, 0), 0.12, 0.52, 'dark', seg=8)
    for i in range(14):
        a = i * math.pi / 7; p.box((0.6 * math.cos(a), 0, -0.6 * math.sin(a)), (0.035, 0.22, 0.05), 'rubber', 0, a)
    p.done()

# ---------- wash plant. Every part is drawn by the game where the plant stands; those marked * are stretched along one axis to fit. Pivots:
#   hopper     the middle of its floor; it is 4 square
#   roll       the middle of its axle, which runs along Y
#   feeder     the middle between the two rolls
#   crusher    the same point; it stands over the rolls. fly is the hub of its flywheel
#   flume *    one end of a section, on the floor of the trough; it runs 1 along +X. launder is the same in steel
#   trestle *  the top; it stands 1 high. bent is the same in steel
#   frame      the middle of the drum's axle, which runs along X. drum turns inside it
#   pump       the point on the ground under it
def plant():
    def boards(p, axis, at, half, z0, n, h):
        for i in range(n):
            ink = 'wood' if i % 2 else 'plank'
            c = (at, 0, z0 + h * (i + 0.5)) if axis == 'x' else (0, at, z0 + h * (i + 0.5))
            p.box(c, (0.06, half, h / 2 - 0.012) if axis == 'x' else (half, 0.06, h / 2 - 0.012), ink, 0.015)
    p = Part('hopper')
    boards(p, 'x', -2, 2.02, -0.3, 4, 0.3); boards(p, 'y', -2, 2.02, -0.3, 4, 0.3); boards(p, 'y', 2, 2.02, -0.3, 4, 0.3); boards(p, 'x', 2, 2.02, -0.3, 2, 0.35)
    for x in (-2.07, 2.07):
        for y in (-2.07, 2.07): p.box((x, y, 0.32), (0.1, 0.1, 0.66), 'hat', 0.02)
    for t in (-0.7, 0.7):
        for sd in (-1, 1): p.box((t, sd * 2.12, 0.3), (0.07, 0.06, 0.62), 'hat', 0.015); p.prism([(t - 0.05, 0.62), (t + 0.05, 0.62), (t + 0.05, 0.5), (t - 0.05, 0.5)], min(sd * 2.12, sd * 2.6), max(sd * 2.12, sd * 2.6), 'hat')
        p.box((-2.12, t, 0.3), (0.06, 0.07, 0.62), 'hat', 0.015)
    for y in (-2.0, 2.0): p.box((0, y, 0.925), (2.08, 0.085, 0.02), 'steel', 0)
    p.box((-2.0, 0, 0.925), (0.085, 2.08, 0.02), 'steel', 0)
    p.done()
    p = Part('roll')
    p.cyl((0, 0, 0), 0.19, 1.4, 'steel', seg=12)
    for i in range(6):
        a = i * math.pi / 3; p.box((0.2 * math.cos(a), 0, -0.2 * math.sin(a)), (0.03, 0.68, 0.035), 'dark', 0, a)
    for y in (-0.74, 0.74): p.cyl((0, y, 0), 0.08, 0.12, 'dark', seg=8)
    p.done()
    p = Part('feeder')
    for y in (-0.82, 0.82): p.prism([(-0.55, -0.34), (0.6, -0.34), (0.6, 0.1), (0.42, 0.3), (-0.42, 0.3), (-0.55, 0.1)], y - 0.045, y + 0.045, 'yellow')
    for x in (-0.24, 0.24): p.cyl((x, -0.9, 0), 0.12, 0.08, 'dark', seg=10)
    p.box((0.05, 1.05, 0.02), (0.26, 0.18, 0.17), 'dark', 0.04); p.cyl((0.05, 0.9, 0.02), 0.2, 0.06, 'steel', seg=12)
    p.box((0.52, 0, -0.3), (0.12, 0.8, 0.03), 'steel', 0, 0.5)
    p.done()
    p = Part('crusher')
    for x in (-0.5, 0.5):
        for y in (-0.88, 0.88): p.box((x, y, 0.35), (0.05, 0.05, 0.75), 'steel', 0.01)
    for y in (-0.72, 0.72): p.prism([(-0.55, 0.55), (0.35, 0.55), (0.6, 0.85), (0.6, 1.35), (-0.55, 1.35)], y - 0.05, y + 0.05, 'yellow')
    p.box((-0.52, 0, 0.95), (0.05, 0.7, 0.4), 'yellow', 0.02); p.box((0.56, 0, 1.1), (0.05, 0.7, 0.25), 'yellow2', 0.02)
    p.prism([(-0.75, 1.62), (-0.68, 1.62), (-0.44, 1.33), (-0.5, 1.33)], -0.8, 0.8, 'steel'); p.prism([(0.75, 1.62), (0.68, 1.62), (0.5, 1.33), (0.56, 1.33)], -0.8, 0.8, 'steel')  # the mouth
    for y in (-0.8, 0.8): p.prism([(-0.72, 1.6), (0.72, 1.6), (0.52, 1.33), (-0.48, 1.33)], y - 0.02, y + 0.02, 'steel')
    p.done()
    p = Part('fly', (0.1, -0.98, 1.05))
    p.cyl((0, 0, 0), 0.42, 0.1, 'dark', seg=18); p.cyl((0, 0, 0), 0.3, 0.12, 'steel', seg=18); p.cyl((0, 0, 0), 0.09, 0.22, 'dark', seg=8)
    for i in range(3): p.box((0, 0, 0), (0.36, 0.07, 0.035), 'dark', 0, i * math.pi / 3)
    p.done()
    p = Part('flume')
    p.box((0.5, 0, -0.03), (0.5, 0.62, 0.03), 'wood', 0)
    for y in (-0.62, 0.62): p.box((0.5, y, 0.06), (0.496, 0.03, 0.08), 'wood', 0.01); p.box((0.5, y, 0.21), (0.496, 0.03, 0.065), 'plank', 0.01); p.box((0.5, y, 0.12), (0.045, 0.06, 0.19), 'hat', 0.01)
    p.box((0.5, 0, -0.1), (0.05, 0.74, 0.045), 'hat', 0.01)
    p.done()
    p = Part('launder')
    p.box((0.5, 0, -0.03), (0.5, 0.62, 0.03), 'steel', 0)
    for y in (-0.62, 0.62): p.box((0.5, y, 0.1), (0.5, 0.025, 0.15), 'yellow', 0); p.box((0.5, y, 0.26), (0.5, 0.05, 0.025), 'yellow2', 0); p.box((0.5, y, 0.1), (0.025, 0.05, 0.15), 'yellow2', 0)
    p.box((0.5, 0, -0.1), (0.035, 0.7, 0.05), 'dark', 0)
    p.done()
    for name, ink, w in (('trestle', 'hat', 0.055), ('bent', 'steel', 0.045)):
        p = Part(name)
        for sd in (-1, 1):
            p.leg((0, sd * 0.5, 0), (0, sd * 0.72, -1), w, ink)
        p.leg((0, -0.56, -0.28), (0, 0.67, -0.78), w * 0.6, ink); p.leg((0, 0.56, -0.28), (0, -0.67, -0.78), w * 0.6, ink)
        p.box((0, 0, -0.02), (0.07, 0.66, 0.03), ink, 0)
        p.done()
    p = Part('drum')
    p.cyl((0, 0, 0), 0.56, 2.5, 'steel', 'X', seg=20)
    for x in (-1.24, -0.42, 0.42, 1.24): p.cyl((x, 0, 0), 0.62, 0.09, 'yellow2', 'X', seg=20)
    for x in (-1.29, 1.29): p.cyl((x, 0, 0), 0.5, 0.012, 'dark', 'X', seg=20)       # its open ends
    for i in range(10):
        a = i * math.pi / 5
        for k in range(11):
            x = -1.08 + k * 0.216
            if min(abs(x - q) for q in (-0.42, 0.42)) < 0.08: continue
            bm = bmesh.new(); bmesh.ops.create_cube(bm, size=2)
            bmesh.ops.transform(bm, matrix=Matrix.Rotation(a, 4, 'X') @ Matrix.Translation((x, 0, 0.553)) @ Matrix.Diagonal((0.06, 0.09, 0.014, 1)), verts=bm.verts)
            p._add(bm, 'dark')
    p.done()
    p = Part('frame')
    for y in (-0.66, 0.66): p.box((0, y, -0.66), (1.5, 0.05, 0.07), 'yellow', 0.01)
    for x in (-1.24, 1.24):
        for y in (-0.42, 0.42): p.cyl((x, y, -0.55), 0.12, 0.14, 'dark', 'X', seg=10)
        p.box((x, 0, -0.68), (0.08, 0.7, 0.05), 'yellow', 0.01)
        for y in (-0.72, 0.72): p.box((x, y, 0.08), (0.05, 0.04, 0.78), 'yellow', 0.01)
        p.box((x, 0, 0.86), (0.05, 0.76, 0.045), 'yellow', 0.01)
    p.cyl((0, 0, 0.8), 0.045, 2.7, 'steel', 'X', seg=8)                          # the spray bar
    for i in range(6): p.box((-1.0 + i * 0.4, 0, 0.73), (0.03, 0.03, 0.05), 'dark', 0)
    p.box((0.55, -0.98, -0.45), (0.3, 0.2, 0.2), 'yellow', 0.04); p.box((0.55, -0.98, -0.22), (0.2, 0.14, 0.04), 'dark', 0.02); p.cyl((0.14, -0.86, -0.42), 0.17, 0.08, 'dark', 'X', seg=12)
    p.prism([(-1.75, 0.5), (-1.3, 0.12), (-1.3, 0.02), (-1.75, 0.4)], -0.34, 0.34, 'steel')
    p.done()
    p = Part('pump')
    p.box((0, 0, 0.05), (0.56, 0.36, 0.05), 'dark', 0.01)
    p.box((-0.16, 0, 0.4), (0.32, 0.24, 0.22), 'yellow', 0.05); p.box((-0.16, 0, 0.65), (0.24, 0.18, 0.04), 'yellow2', 0.02); p.cyl((-0.3, 0.1, 0.8), 0.03, 0.26, 'dark', 'Z', seg=8)
    for i in range(4): p.box((-0.34 + i * 0.12, -0.243, 0.42), (0.03, 0.01, 0.12), 'dark', 0); p.box((-0.34 + i * 0.12, 0.243, 0.42), (0.03, 0.01, 0.12), 'dark', 0)
    p.cyl((0.32, 0, 0.34), 0.21, 0.2, 'steel', 'X', seg=14); p.cyl((0.46, 0, 0.34), 0.08, 0.14, 'dark', 'X', seg=10); p.cyl((0.32, 0, 0.6), 0.07, 0.16, 'steel', 'Z', seg=10)
    p.done()

MODELS = {'excavator': excavator, 'dozer': dozer, 'truck': truck, 'loader': loader, 'miner': miner, 'monitor': monitor, 'dredge': dredge, 'plant': plant, 'scraper': scraper}
want = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else list(MODELS)
for name in want:
    reset(); MODELS[name]()
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), name + '.glb')
    bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_animations=False)
    with open(out, 'rb') as f, open(out[:-4] + '.js', 'w') as g:  # the same bytes as a script: a page opened from disk may load that, and not the .glb
        g.write("(self.GLB ||= {})['%s'] = '%s';\n" % (name, base64.b64encode(f.read()).decode()))
    print('WROTE', out)
