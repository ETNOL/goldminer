# Builds iso/models/excavator.glb. Run:  blender -b --python iso/models/excavator.py
# The game moves six named parts itself: base, house, boom, stick, bucket, breaker. Each part is modelled around its own pivot:
#   base, house  the point on the ground under the middle of the machine
#   boom         the foot pin; the boom runs 3.4 along +X to the elbow pin
#   stick        the elbow pin; the stick runs 2.6 along +X to the wrist pin
#   bucket       the wrist pin; the cutting edge is 0.7 below it. The game stretches the bucket along Y to its width.
#   breaker      the wrist pin; the chisel point is 0.7 below it
# Blender axes: +X forward, +Z up, +Y the driver's left. Sizes are metres for the middle excavator; the game scales the rest.
# To change the model by hand instead: import the .glb, edit, and export with the same part names, +Y up, modifiers applied.
import bpy, bmesh, math, os
from mathutils import Matrix, Vector

INKS = {'yellow': (0.89, 0.66, 0.11), 'yellow2': (0.78, 0.55, 0.08), 'dark': (0.16, 0.17, 0.2), 'steel': (0.36, 0.38, 0.42), 'glass': (0.5, 0.72, 0.84)}
bpy.ops.wm.read_factory_settings(use_empty=True)
mats = {}
for name, c in INKS.items():
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*c, 1)
    try: m.use_nodes = True
    except Exception: pass
    if m.node_tree:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b: b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = 0.8
    mats[name] = m
ORDER = list(INKS)

class Part:
    def __init__(self, name, pivot=(0, 0, 0)):
        self.name, self.pivot, self.bm = name, pivot, bmesh.new()
    def _add(self, bm, ink):
        for f in bm.faces: f.material_index = ORDER.index(ink)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new('tmp'); bm.to_mesh(me); bm.free(); self.bm.from_mesh(me); bpy.data.meshes.remove(me)
    def box(self, c, h, ink, bevel=0.03, pitch=0.0):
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
    def done(self):
        me = bpy.data.meshes.new(self.name); self.bm.to_mesh(me); self.bm.free()
        for k in ORDER: me.materials.append(mats[k])
        ob = bpy.data.objects.new(self.name, me); ob.location = self.pivot; bpy.context.scene.collection.objects.link(ob)

# --- base: two tracks, the frame between them and the slew ring
p = Part('base')
for y in (-0.85, 0.85):
    p.box((0, y, 0.3), (1.35, 0.28, 0.3), 'dark', 0)
    for x in (-1.35, 1.35): p.cyl((x, y, 0.3), 0.3, 0.56, 'dark')
    for i in range(10):  # grousers along the top and the bottom of the belt
        x = -1.26 + i * 0.28
        p.box((x, y, 0.605), (0.05, 0.3, 0.025), 'dark', 0); p.box((x, y, -0.005 + 0.02), (0.05, 0.3, 0.025), 'dark', 0)
    p.cyl((1.35, y, 0.3), 0.21, 0.64, 'steel'); p.cyl((-1.35, y, 0.3), 0.19, 0.64, 'steel')
    for x in (-0.7, 0, 0.7): p.cyl((x, y, 0.15), 0.11, 0.64, 'steel')
    p.box((0, y, 0.34), (1.1, 0.325, 0.06), 'steel', 0.02)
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

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'excavator.glb')
bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', export_yup=True, export_apply=True, export_animations=False)
print('WROTE', out)
