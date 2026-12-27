// build_cazh_assets.js — cazh "Blocks" final 3D assets (Psychoscript / Baku 0.7.5, Blender 5.3)
// Builds Tile, BoardBase, Shard, ShardAlt in Blender Z-up coordinates, saves cazh_assets.blend
// and exports selected objects to public/models/*.glb (glTF Y-up).
//
// Run (script root = project root so public/models is writable):
//   ba --session cazh-assets session.reset --width 1600 --height 1200 --samples 64
//   ba --session cazh-assets script --root /home/ronin/Projects/cazh assets/baku/build_cazh_assets.js
//
// Blender coordinates (Z-up):
//   Tile : bottom centre origin, X/Y in [-0.30, 0.30], Z in [0, 0.38]
//   Board: centre origin, footprint 6.84 x 6.84, pads top Z = 0, bottom Z = -0.40
//   Shards: origin at bbox centre
import { Vector } from 'mathutils';

const ROOT = '/home/ronin/Projects/cazh/assets/baku';
const PROJECT = '/home/ronin/Projects/cazh';
const MODELS = '/home/ronin/Projects/cazh/public/models';

// ---------------------------------------------------------------------------
// small helpers
// ---------------------------------------------------------------------------
const rad = (d) => (d * Math.PI) / 180;
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
function srgbToLinear(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexLin(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [srgbToLinear((n >> 16) & 255), srgbToLinear((n >> 8) & 255), srgbToLinear(n & 255)];
}

// Rounded-square ring in XY (CCW seen from +Z), half-extent h, corner radius r, height z.
// 4 corner arcs with n segments each + 4 straight sides => 4*(n+1) vertices.
function rsqRing(h, r, z, n) {
  const pts = [];
  const c = h - r;
  for (let q = 0; q < 4; q++) {
    const cx = q === 0 || q === 3 ? c : -c;
    const cy = q === 0 || q === 1 ? c : -c;
    const a0 = (q * Math.PI) / 2;
    for (let k = 0; k <= n; k++) {
      const a = a0 + (k / n) * (Math.PI / 2);
      pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a), z]);
    }
  }
  return pts;
}

class Geo {
  constructor() {
    this.v = []; // [x,y,z]
    this.f = []; // vertex index lists
    this.m = []; // material index per face
  }
  ring(pts) {
    const ids = [];
    for (const p of pts) {
      this.v.push([p[0], p[1], p[2]]);
      ids.push(this.v.length - 1);
    }
    return ids;
  }
  face(ids, mat) {
    this.f.push(ids);
    this.m.push(mat);
  }
  // band between lower/profile-first ring A and next ring B (same CCW plan order)
  band(A, B, mat) {
    const n = A.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.face([A[i], A[j], B[j], B[i]], mat);
    }
  }
  // planar cap as a triangle fan (keeps every face a tri or quad, clean tangents/export)
  cap(R, mat, up = true) {
    const c = [0, 0, 0];
    for (const i of R) { c[0] += this.v[i][0]; c[1] += this.v[i][1]; c[2] += this.v[i][2]; }
    c[0] /= R.length; c[1] /= R.length; c[2] /= R.length;
    this.v.push(c);
    const ci = this.v.length - 1;
    const n = R.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      this.face(up ? [ci, R[i], R[j]] : [ci, R[j], R[i]], mat);
    }
  }
  // signed volume of the triangle-fan triangulated shell(s) (sanity check for orientation)
  signedVolume() {
    let vol = 0;
    for (const f of this.f) {
      for (let k = 1; k < f.length - 1; k++) {
        const a = this.v[f[0]], b = this.v[f[k]], c = this.v[f[k + 1]];
        vol += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
      }
    }
    return vol;
  }
  bbox() {
    const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
    for (const p of this.v) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], p[k]); mx[k] = Math.max(mx[k], p[k]); }
    return { min: mn, max: mx };
  }
}

// Stack of rounded-square rings lofted along +Z. matBelow = material of band from previous ring.
class Loft {
  constructor(geo, n) {
    this.g = geo;
    this.n = n;
    this.rings = [];
    this.mats = [];
  }
  push(h, z, r, matBelow) {
    const ids = this.g.ring(rsqRing(h, r, z, this.n));
    this.rings.push(ids);
    if (this.rings.length > 1) this.mats.push(matBelow ?? 0);
    return ids;
  }
  finish(bottomMat, topMat) {
    for (let i = 0; i < this.rings.length - 1; i++) this.g.band(this.rings[i], this.rings[i + 1], this.mats[i]);
    if (bottomMat !== null && bottomMat !== undefined) this.g.cap(this.rings[0], bottomMat, false);
    if (topMat !== null && topMat !== undefined) this.g.cap(this.rings[this.rings.length - 1], topMat, true);
  }
}

function trisOf(geo) {
  return geo.f.reduce((s, f) => s + (f.length - 2), 0);
}

// ---------------------------------------------------------------------------
// materials
// ---------------------------------------------------------------------------
function makeMat(name, opt) {
  const mat = D.materials.new(name);
  mat.use_nodes = true;
  const nt = mat.node_tree;
  const b = nt.nodes.get('Principled BSDF');
  const c = opt.color;
  b.inputs.get('Base Color').default_value = [c[0], c[1], c[2], 1.0];
  b.inputs.get('Metallic').default_value = opt.metal ?? 0.0;
  b.inputs.get('Roughness').default_value = opt.rough ?? 0.5;
  b.inputs.get('IOR').default_value = opt.ior ?? 1.5;
  b.inputs.get('Specular IOR Level').default_value = opt.spec ?? 0.5;
  if (opt.coat) {
    b.inputs.get('Coat Weight').default_value = opt.coat;
    b.inputs.get('Coat Roughness').default_value = opt.coatRough ?? 0.05;
  }
  mat.diffuse_color = [c[0], c[1], c[2], 1.0];
  mat.roughness = opt.rough ?? 0.5;
  mat.metallic = opt.metal ?? 0.0;
  return mat;
}

// ---------------------------------------------------------------------------
// 1. TILE — glossy resin "domino / gemstone" block, bottom-centre pivot
// ---------------------------------------------------------------------------
function buildTileGeo() {
  const g = new Geo();
  const N = 8; // corner segments
  const H = 0.300; // half footprint
  const R = (h) => Math.max(0.02, 0.132 - (H - h) * 0.72); // corner radius follows the inset
  const rings = [];
  // bottom roundover (rb = 0.018) ending tangent-vertical at wall base
  const rb = 0.018;
  // softly barrelled wall: +0.300 at z=0.145, tapering to 0.297 at z=0.018 / z=0.272
  const wallH = (z) => 0.300 - 0.003 * Math.pow((z - 0.145) / 0.127, 2);
  const hWallBase = wallH(rb);
  for (let s = 0; s <= 4; s++) {
    const t = (s / 4) * (Math.PI / 2);
    rings.push({ h: hWallBase - rb + rb * Math.sin(t), z: rb - rb * Math.cos(t) });
  }
  for (const z of [0.085, 0.150, 0.215, 0.272]) rings.push({ h: wallH(z), z });
  // generous elliptical top shoulder (8 segments): vertical tangent at wall top,
  // horizontal tangent where it meets the flat top face at z=0.380
  const zS = 0.272, zTop = 0.380, hTop = 0.222;
  const hS = wallH(zS);
  for (let s = 1; s <= 8; s++) {
    const t = (s / 8) * (Math.PI / 2);
    rings.push({ h: hTop + (hS - hTop) * Math.cos(t), z: zS + (zTop - zS) * Math.sin(t) });
  }
  // flat top rim (0.026 wide)
  rings.push({ h: 0.196, z: 0.380 });
  // crisp inset top panel: 45-degree chamfer step 0.007 deep / 0.008 inward -> flat panel z=0.373
  rings.push({ h: 0.188, z: 0.373 });
  const ids = rings.map((r) => g.ring(rsqRing(r.h, R(r.h), r.z, N)));
  for (let i = 0; i < ids.length - 1; i++) g.band(ids[i], ids[i + 1], 0);
  g.cap(ids[0], 0, false);
  g.cap(ids[ids.length - 1], 0, true);
  return g;
}

function buildTileObj(name, mat, col) {
  const geo = buildTileGeo();
  const me = D.meshes.new(name);
  me.from_pydata(geo.v, [], geo.f);
  me.update();
  me.materials.append(mat);
  me.polygons.foreach_set('material_index', new Int32Array(geo.m));
  me.shade_smooth();
  me.set_sharp_from_angle(rad(30));
  // planar top-down UV (0..1 across the 0.60 footprint)
  const uvl = me.uv_layers.new({ name: 'UVMap' });
  for (let li = 0; li < me.loops.length; li++) {
    const p = geo.v[me.loops[li].vertex_index];
    uvl.data[li].uv = [(p[0] + 0.3) / 0.6, (p[1] + 0.3) / 0.6];
  }
  me.update();
  const ob = D.objects.new(name, me);
  col.objects.link(ob);
  return { ob, geo, tris: trisOf(geo) };
}

// ---------------------------------------------------------------------------
// 2. BOARD — one joined mesh with 4 material slots
//    mats: 0 Aubergine, 1 Recess, 2 Pad, 3 Brass
// ---------------------------------------------------------------------------
const M_AUB = 0, M_REC = 1, M_PAD = 2, M_BRASS = 3;

function buildBoardGeo() {
  const g = new Geo();
  const N = 8;
  // concentric outer family: corner radius R(h) = h - 3.045  (flat side span constant 6.09)
  const R_OUT = (h) => h - 3.045;

  // --- part 1: foot + main plinth slab -------------------------------------
  {
    const L = new Loft(g, N);
    const footH = 3.345, footZ0 = -0.400, footZ1 = -0.335, rb = 0.028;
    for (let s = 0; s <= 4; s++) {
      const t = (s / 4) * (Math.PI / 2);
      const h = footH - rb + rb * Math.sin(t), z = footZ0 + rb * (1 - Math.cos(t));
      L.push(h, z, R_OUT(h), M_REC);
    }
    L.push(footH, footZ1, R_OUT(footH), M_REC); // foot wall top
    const slabH = 3.420, rs = 0.030, slabBot = -0.345, slabTop = -0.075;
    L.push(slabH - rs, slabBot, R_OUT(slabH - rs), M_AUB); // overhang underside
    for (let s = 1; s <= 4; s++) {
      const t = (s / 4) * (Math.PI / 2);
      const h = slabH - rs + rs * Math.sin(t), z = slabBot + rs * (1 - Math.cos(t));
      L.push(h, z, R_OUT(h), M_AUB); // bottom roundover -> wall at z=-0.315
    }
    const zWall0 = slabBot + rs; // -0.315
    const zWall1 = slabTop - rs; // -0.105
    L.push(slabH, zWall1, R_OUT(slabH), M_AUB); // wall top
    for (let s = 1; s <= 4; s++) {
      const t = (s / 4) * (Math.PI / 2);
      const h = slabH - rs + rs * Math.cos(t), z = zWall1 + rs * Math.sin(t);
      L.push(h, z, R_OUT(h), M_AUB); // top roundover -> ends at (3.390, -0.075)
    }
    L.push(3.300, slabTop, R_OUT(3.300), M_AUB); // slab top (hidden under rim + deck)
    L.finish(M_REC, M_AUB);
  }

  // --- part 2: raised rim + recessed deck floor ----------------------------
  {
    const L = new Loft(g, N);
    const rimBase = -0.080, rimOuter = 3.380, rr = 0.028;
    L.push(rimOuter, rimBase, R_OUT(rimOuter), M_AUB);
    L.push(rimOuter, -0.020, R_OUT(rimOuter), M_AUB);
    L.push(rimOuter, 0.008, R_OUT(rimOuter), M_AUB);
    for (let s = 1; s <= 4; s++) {
      const psi = (s / 4) * (Math.PI / 2);
      const h = rimOuter - rr + rr * Math.cos(psi), z = 0.008 + rr * Math.sin(psi);
      L.push(h, z, R_OUT(h), M_AUB); // ends (3.352, 0.036, r=0.307)
    }
    L.push(2.988, 0.036, 0.188, M_AUB); // rim top inner edge (rim top flat 3.352 -> 2.988)
    for (let s = 1; s <= 4; s++) {
      const phi = (s / 4) * (Math.PI / 2);
      L.push(2.988 - 0.018 * Math.sin(phi), 0.018 + 0.018 * Math.cos(phi), 0.188 - 0.018 * Math.sin(phi), M_REC);
    }
    L.push(2.970, -0.030, 0.170, M_REC); // inner wall bottom -> deck floor at Z=-0.030
    L.finish(M_AUB, M_REC);
  }

  // --- part 3: brass inlay ring on the rim top -----------------------------
  {
    const sec = [];
    const P = (h, z, r) => sec.push(g.ring(rsqRing(h, r, z, N)));
    P(3.284, 0.032, R_OUT(3.284));
    P(3.284, 0.038, R_OUT(3.284));
    const hM = 3.278 + 0.006 * Math.cos(Math.PI / 4), zM = 0.038 + 0.006 * Math.sin(Math.PI / 4);
    P(hM, zM, R_OUT(hM));
    P(3.278, 0.044, R_OUT(3.278));
    P(3.262, 0.044, R_OUT(3.262));
    const hM2 = 3.262 - 0.006 * Math.sin(Math.PI / 4);
    P(hM2, zM, R_OUT(hM2));
    P(3.256, 0.038, R_OUT(3.256));
    P(3.256, 0.032, R_OUT(3.256));
    for (let k = 0; k < sec.length; k++) g.band(sec[k], sec[(k + 1) % sec.length], M_BRASS);
  }

  // --- part 4: four raised brass separator bars in the every-3-cell gutters
  {
    const w = 0.010, zb = -0.036, z1 = -0.009, zt = -0.004, ch = 0.005, Lh = 2.975;
    const sec = [
      [-w, zb], [w, zb], [w, z1], [w - ch, zt], [-w + ch, zt], [-w, z1],
    ]; // CCW in (lateral, z) -> prism along +axis
    for (const axis of ['y', 'x']) {
      for (const c of axis === 'y' ? [-0.33, 0.99] : [-0.33, 0.99]) {
        const A = [], B = [];
        for (const [u, z] of sec) {
          // axis 'x': bar runs along X in the gutter row y = c ; axis 'y': bar runs along Y in the gutter column x = c
          const pA = axis === 'x' ? [-Lh, c + u, z] : [c - u, -Lh, z];
          const pB = axis === 'x' ? [Lh, c + u, z] : [c - u, Lh, z];
          A.push(g.v.push(pA) - 1);
          B.push(g.v.push(pB) - 1);
        }
        for (let i = 0; i < sec.length; i++) {
          const j = (i + 1) % sec.length;
          g.face([A[i], A[j], B[j], B[i]], M_BRASS);
        }
        g.cap(A, M_BRASS, false);
        g.cap(B, M_BRASS, true);
      }
    }
  }

  // --- part 5: 81 socket pads (0.60 x 0.60, corner r 0.08, top at Z=0) -------
  {
    for (let row = 0; row < 9; row++) {
      for (let col = 0; col < 9; col++) {
        const cx = (col - 4) * 0.66, cy = (row - 4) * 0.66;
        const NP = 4;
        const ph = 0.300, pr = 0.080, pz0 = -0.034, pz1 = -0.014, pc = 0.014;
        // loft into a temp Geo then translate into the board shell
        const T = new Loft(new Geo(), NP);
        T.push(ph, pz0, pr, M_PAD);
        T.push(ph, pz1, pr, M_PAD);
        T.push(ph - pc, 0.0, pr - pc, M_PAD);
        T.finish(M_PAD, M_PAD);
        const tg = T.g;
        const base = g.v.length;
        for (const p of tg.v) g.v.push([p[0] + cx, p[1] + cy, p[2]]);
        for (let k = 0; k < tg.f.length; k++) g.face(tg.f[k].map((i) => i + base), tg.m[k]);
      }
    }
  }
  return g;
}

function buildBoardObj(matAubergine, matRecess, matPad, matBrass, col) {
  const geo = buildBoardGeo();
  const me = D.meshes.new('BoardBase');
  me.from_pydata(geo.v, [], geo.f);
  me.update();
  for (const m of [matAubergine, matRecess, matPad, matBrass]) me.materials.append(m);
  me.polygons.foreach_set('material_index', Int32Array.from(geo.m));
  me.shade_smooth();
  me.set_sharp_from_angle(rad(30));
  const uvl = me.uv_layers.new({ name: 'UVMap' });
  for (let li = 0; li < me.loops.length; li++) {
    const p = geo.v[me.loops[li].vertex_index];
    uvl.data[li].uv = [p[0] / 6.84 + 0.5, p[1] / 6.84 + 0.5];
  }
  me.update();
  const ob = D.objects.new('BoardBase', me);
  col.objects.link(ob);
  return { ob, geo, tris: trisOf(geo) };
}

// ---------------------------------------------------------------------------
// 3. SHARDS — convex hull of hand-placed points + Bevel modifier (hardened normals)
// ---------------------------------------------------------------------------
function buildShardObj(name, points, bevelWidth, mat, col, opts = {}) {
  const me0 = D.meshes.new(name + '_pts');
  me0.from_pydata(points, [], []);
  me0.update();
  const ob = D.objects.new(name, me0);
  col.objects.link(ob);
  bpy.ops.object.select_all({ action: 'DESELECT' });
  ob.select_set(true);
  C.view_layer.objects.active = ob;
  bpy.ops.object.mode_set({ mode: 'EDIT' });
  bpy.ops.mesh.select_all({ action: 'SELECT' });
  bpy.ops.mesh.convex_hull({});
  bpy.ops.object.mode_set({ mode: 'OBJECT' });

  const mod = ob.modifiers.new('Bevel', 'BEVEL');
  mod.width = bevelWidth;
  mod.segments = opts.segments ?? 2;
  mod.limit_method = 'ANGLE';
  mod.angle_limit = rad(20);
  mod.profile = 0.5;
  mod.harden_normals = true;
  mod.miter_outer = 'MITER_SHARP';
  C.view_layer.update();
  const dg = C.evaluated_depsgraph_get();
  const baked = D.meshes.new_from_object(ob.evaluated_get(dg));
  ob.modifiers.remove(mod);
  const old = ob.data;
  ob.data = baked;
  D.meshes.remove(old);
  baked.name = name;

  // shade smooth: hardened bevel normals keep facets crisp while bevels stay round
  baked.shade_smooth();
  baked.materials.clear();
  baked.materials.append(mat);

  // centre on bounding-box centre (mesh data), object stays at world origin
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const v of baked.vertices) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v.co[k]); mx[k] = Math.max(mx[k], v.co[k]); }
  const ctr = [(mn[0] + mx[0]) / 2, (mn[1] + mx[1]) / 2, (mn[2] + mx[2]) / 2];
  for (const v of baked.vertices) v.co = [v.co[0] - ctr[0], v.co[1] - ctr[1], v.co[2] - ctr[2]];
  baked.update();

  // simple box-projected UV
  const uvl = baked.uv_layers.new({ name: 'UVMap' });
  for (let li = 0; li < baked.loops.length; li++) {
    const p = baked.vertices[baked.loops[li].vertex_index].co;
    uvl.data[li].uv = [p[0] / 0.26 + 0.5, p[2] / 0.26 + 0.5];
  }
  baked.update();
  let tris = 0, verts = 0;
  for (const p of baked.polygons) { tris += p.loop_total - 2; verts += p.loop_total; }
  // looptris count is exact
  baked.calc_loop_triangles();
  tris = baked.loop_triangles.length;
  return { ob, me: baked, tris };
}

// ---------------------------------------------------------------------------
// BUILD
// ---------------------------------------------------------------------------
// wipe scene (idempotent rebuild in a non-empty session)
for (const ob of Array.from(D.objects)) D.objects.remove(ob, { do_unlink: true });
for (const c of Array.from(D.collections)) D.collections.remove(c);
for (const m of Array.from(D.meshes)) D.meshes.remove(m);
for (const m of Array.from(D.materials)) D.materials.remove(m);
for (const c of Array.from(D.cameras)) D.cameras.remove(c);
for (const l of Array.from(D.lights)) D.lights.remove(l);

const colAssets = D.collections.new('Assets');
C.scene.collection.children.link(colAssets);

// materials
const matTile = makeMat('TileWhite', { color: [0.90, 0.90, 0.92], rough: 0.16, coat: 0.65, coatRough: 0.035, spec: 0.5 });
const matShard = makeMat('ShardWhite', { color: [0.91, 0.91, 0.94], rough: 0.10, coat: 0.8, coatRough: 0.02, spec: 0.5 });
const matAub = makeMat('BoardAubergine', { color: hexLin('#271B30'), rough: 0.42, spec: 0.5 });
const matRec = makeMat('BoardRecess', { color: hexLin('#15101C'), rough: 0.50, spec: 0.45 });
const matPad = makeMat('BoardPad', { color: hexLin('#343040'), rough: 0.36, spec: 0.5 });
const matBrass = makeMat('BoardBrass', { color: hexLin('#C39B5E'), rough: 0.28, metal: 0.85 });

// tile
const tile = buildTileObj('Tile', matTile, colAssets);

// board
const board = buildBoardObj(matAub, matRec, matPad, matBrass, colAssets);

// shards
const shardPts = [
  // waist ring 1 (x = -0.020)
  [-0.020, -0.070, 0.024],
  [-0.020, -0.012, 0.070],
  [-0.020, 0.064, 0.036],
  [-0.020, 0.050, -0.054],
  [-0.020, -0.044, -0.064],
  // waist ring 2 (x = +0.048), rotated + tighter
  [0.048, -0.054, 0.032],
  [0.048, -0.004, 0.060],
  [0.048, 0.056, 0.026],
  [0.048, 0.040, -0.046],
  [0.048, -0.038, -0.054],
  // tips (asymmetric)
  [-0.135, 0.004, 0.006],
  [0.132, -0.006, -0.005],
];
const shardAltPts = [
  // broad cleaved top face (z ~ +0.054..+0.062), irregular hexagon
  [-0.078, -0.058, 0.056],
  [0.028, -0.090, 0.062],
  [0.096, -0.008, 0.058],
  [0.062, 0.074, 0.060],
  [-0.044, 0.084, 0.054],
  [-0.096, 0.022, 0.058],
  // jagged underside points (z ~ -0.044..-0.062)
  [-0.046, -0.022, -0.062],
  [0.030, -0.048, -0.050],
  [0.056, 0.026, -0.060],
  [-0.022, 0.046, -0.044],
  [0.006, -0.006, -0.054],
];
const shard = buildShardObj('Shard', shardPts, 0.010, matShard, colAssets, { segments: 2 });
const shardAlt = buildShardObj('ShardAlt', shardAltPts, 0.008, matShard, colAssets, { segments: 2 });

// report geometry
function meshStats(ob) {
  const me = ob.data;
  me.calc_loop_triangles();
  let mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  for (const v of me.vertices) for (let k = 0; k < 3; k++) { mn[k] = Math.min(mn[k], v.co[k]); mx[k] = Math.max(mx[k], v.co[k]); }
  return {
    object: ob.name,
    triangles: me.loop_triangles.length,
    vertices: me.vertices.length,
    polygons: me.polygons.length,
    bounds_blender_zup: { min: mn.map((x) => +x.toFixed(4)), max: mx.map((x) => +x.toFixed(4)) },
    materials: Array.from(me.materials).map((m) => m.name),
  };
}
const stats = {
  tile: meshStats(tile.ob),
  board: meshStats(board.ob),
  shard: meshStats(shard.ob),
  shard_alt: meshStats(shardAlt.ob),
  geo_signed_volume: {
    tile: +tile.geo.signedVolume().toFixed(6),
    board: +board.geo.signedVolume().toFixed(4),
  },
  geo_tris_build: { tile: tile.tris, board: board.tris },
};

// ---------------------------------------------------------------------------
// EXPORT selected objects only (glTF Y-up)
// ---------------------------------------------------------------------------
const exports = {};
exports.board_base = await ba.export.glb({ path: `${MODELS}/board_base.glb`, objects: ['BoardBase'] });
exports.tile = await ba.export.glb({ path: `${MODELS}/tile.glb`, objects: ['Tile'] });
exports.shard = await ba.export.glb({ path: `${MODELS}/shard.glb`, objects: ['Shard'] });
exports.shard_alt = await ba.export.glb({ path: `${MODELS}/shard_alt.glb`, objects: ['ShardAlt'] });
stats.exports = exports;

// ---------------------------------------------------------------------------
// SAVE clean asset scene
// ---------------------------------------------------------------------------
C.scene.name = 'CazhAssets';
C.view_layer.update();
const saveRes = await ba.session.save({ path: `${ROOT}/cazh_assets.blend` });

fs.write('assets/baku/build_report.json', JSON.stringify(stats, null, 2));
return { stats, saveRes };
