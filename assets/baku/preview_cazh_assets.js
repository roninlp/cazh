// preview_cazh_assets.js — review-only staging for cazh "Blocks" (NOT exported to GLB)
// Adds a "Preview" collection (floor, tinted linked-duplicate tiles, shard showcase copies,
// lights, cameras) and a dark warm-ink world on top of the Assets collection, then saves
// cazh_preview.blend. Run AFTER build_cazh_assets.js in the same live session:
//   ba --session cazh-assets script --root /home/ronin/Projects/cazh /home/ronin/Projects/cazh/assets/baku/preview_cazh_assets.js
import { Vector, Euler } from 'mathutils';

const PREVIEW_BLEND = '/home/ronin/Projects/cazh/assets/baku/cazh_preview.blend';
const rad = (d) => (d * Math.PI) / 180;
function srgbToLinear(c) {
  c /= 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function hexLin(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [srgbToLinear((n >> 16) & 255), srgbToLinear((n >> 8) & 255), srgbToLinear(n & 255)];
}
function makeMat(name, opt) {
  const mat = D.materials.new(name);
  mat.use_nodes = true;
  const b = mat.node_tree.nodes.get('Principled BSDF');
  const c = opt.color;
  b.inputs.get('Base Color').default_value = [c[0], c[1], c[2], 1.0];
  b.inputs.get('Metallic').default_value = opt.metal ?? 0.0;
  b.inputs.get('Roughness').default_value = opt.rough ?? 0.5;
  b.inputs.get('Specular IOR Level').default_value = opt.spec ?? 0.5;
  if (opt.coat) {
    b.inputs.get('Coat Weight').default_value = opt.coat;
    b.inputs.get('Coat Roughness').default_value = opt.coatRough ?? 0.05;
  }
  mat.diffuse_color = [c[0], c[1], c[2], 1.0];
  return mat;
}

// --- reset previous Preview staging (idempotent) ----------------------------
const oldPrev = D.collections.get('Preview');
if (oldPrev) {
  for (const ob of Array.from(oldPrev.objects)) D.objects.remove(ob, { do_unlink: true });
  D.collections.remove(oldPrev);
}
for (const m of Array.from(D.materials)) if (m.name.startsWith('Tint_') || m.name === 'PreviewFloor') D.materials.remove(m);
for (const l of Array.from(D.lights)) if (l.users === 0) D.lights.remove(l);
for (const c of Array.from(D.cameras)) if (c.users === 0) D.cameras.remove(c);

const colAssets = D.collections.get('Assets');
if (!colAssets) throw new Error('Assets collection missing: run build_cazh_assets.js first');
const tileMesh = D.objects.get('Tile').data;
const shardMesh = D.objects.get('Shard').data;
const shardAltMesh = D.objects.get('ShardAlt').data;

const colPrev = D.collections.new('Preview');
C.scene.collection.children.link(colPrev);

// The asset objects Tile/Shard/ShardAlt sit at the origin (= board centre cell). Hide them in
// preview renders; the tinted linked duplicates below stand in for them. (Assets collection
// itself is never touched by preview staging, and GLB export names objects explicitly.)
for (const n of ['Tile', 'Shard', 'ShardAlt']) D.objects.get(n).hide_render = true;

// --- world: dark warm ink ----------------------------------------------------
const world = D.worlds.get('PreviewWorld') || D.worlds.new('PreviewWorld');
C.scene.world = world;
world.use_nodes = true;
const bg = world.node_tree.nodes.get('Background');
bg.inputs.get('Color').default_value = [...hexLin('#15101C'), 1.0];
bg.inputs.get('Strength').default_value = 1.0;

// --- floor -------------------------------------------------------------------
{
  const S = 40, Z = -0.4008;
  const me = D.meshes.new('PreviewFloor');
  me.from_pydata([[-S, -S, Z], [S, -S, Z], [S, S, Z], [-S, S, Z]], [], [[0, 1, 2, 3]]);
  me.update();
  me.materials.append(makeMat('PreviewFloor', { color: hexLin('#15101B'), rough: 0.36, spec: 0.5 }));
  const ob = D.objects.new('PreviewFloor', me);
  colPrev.objects.link(ob);
}

// --- tinted tile materials & instances --------------------------------------
const TINTS = {
  teal: '#1FC8B6',
  coral: '#FF5A5F',
  amber: '#FFB23F',
  violet: '#9B6BFF',
  pink: '#FF7BC6',
};
const tintMats = {};
for (const [name, hex] of Object.entries(TINTS)) {
  tintMats[name] = makeMat('Tint_' + name, { color: hexLin(hex), rough: 0.14, coat: 0.7, coatRough: 0.03, spec: 0.5 });
}
// [colour, col, row]  (col,row in 0..8 ; x=(col-4)*0.66, y=(row-4)*0.66)
const TILE_LAYOUT = [
  ['teal', 1, 2], ['teal', 2, 2], ['teal', 1, 3], ['teal', 2, 3],
  ['coral', 3, 4], ['coral', 4, 4], ['coral', 4, 5],
  ['amber', 5, 4], ['amber', 6, 4], ['amber', 6, 5],
  ['violet', 7, 6], ['violet', 8, 6], ['violet', 7, 7],
  ['pink', 6, 1], ['pink', 7, 1],
];
const previewTiles = [];
for (const [tint, col, row] of TILE_LAYOUT) {
  const ob = D.objects.new(`PrevTile_${tint}_${col}_${row}`, tileMesh);
  colPrev.objects.link(ob);
  ob.location = [(col - 4) * 0.66, (row - 4) * 0.66, 0.0];
  ob.material_slots[0].link = 'OBJECT';
  ob.material_slots[0].material = tintMats[tint];
  ob['preview_only'] = true;
  previewTiles.push(ob);
}

// --- shard showcase copies resting on the board pads (cells 4-6, rows 2-3) ---
function restOnSurface(ob, x, y, rot, surfaceZ) {
  const m = Euler(rot).to_matrix();
  let minZ = Infinity;
  for (const v of ob.data.vertices) {
    const p = m.matmul(v.co);
    if (p.z < minZ) minZ = p.z;
  }
  ob.rotation_euler = rot;
  ob.location = [x, y, surfaceZ - minZ + 0.0006];
}
const SHARD_STAGE = [
  // white hero pair (the actual asset materials) in the 2x2 pad block cols 4-5 / rows 2-3
  { key: 'ShardAlt', ref: 'alt', tint: null, cell: [4, 2], rot: [0, 0, rad(-24)] },
  { key: 'Shard', ref: 'shard', tint: null, cell: [5, 2], rot: [0, 0, rad(18)] },
  // tinted debris copies (linked meshes with object-level material override)
  { key: 'ShardAltT_amber', ref: 'alt', tint: 'amber', cell: [4, 3], rot: [rad(7), rad(-5), rad(66)] },
  { key: 'ShardT_violet', ref: 'shard', tint: 'violet', cell: [5, 3], rot: [rad(-6), rad(8), rad(118)] },
];
const previewShards = [];
for (const s of SHARD_STAGE) {
  const mesh = s.ref === 'alt' ? shardAltMesh : shardMesh;
  const ob = D.objects.new('Prev' + s.key, mesh);
  colPrev.objects.link(ob);
  const cx = (s.cell[0] - 4) * 0.66, cy = (s.cell[1] - 4) * 0.66;
  restOnSurface(ob, cx, cy, s.rot, 0.0);
  if (s.tint) {
    ob.material_slots[0].link = 'OBJECT';
    ob.material_slots[0].material = tintMats[s.tint];
  }
  ob['preview_only'] = true;
  previewShards.push(ob);
}

// --- lights ------------------------------------------------------------------
function addArea(name, loc, target, power, color, size, shape = 'DISK', sizeY = null) {
  const li = D.lights.new(name, 'AREA');
  li.energy = power;
  li.color = color;
  li.shape = shape;
  if (shape === 'RECTANGLE') { li.size = size; li.size_y = sizeY ?? size; } else { li.size = size; }
  const ob = D.objects.new(name, li);
  colPrev.objects.link(ob);
  ob.location = loc;
  ob.rotation_euler = Vector(target).sub(Vector(loc)).to_track_quat('-Z', 'Y').to_euler();
  return ob;
}
// soft warm key (upper front-left)
addArea('L_Key', [-5.5, -6.5, 8.5], [0.0, 0.0, 0.0], 1350, [1.0, 0.93, 0.85], 3.8, 'DISK');
// narrow warm strip-light from front-right for crisp specular streaks on the tile shoulders
addArea('L_Strip', [4.2, -7.2, 5.6], [0.0, 0.0, 0.1], 520, [1.0, 0.90, 0.80], 3.0, 'RECTANGLE', 0.9);
// soft overhead fill so the aubergine board reads
addArea('L_Top', [0.5, 1.5, 10.5], [0.0, 0.0, 0.0], 340, [0.95, 0.88, 1.0], 8.0, 'DISK');
// coloured rim: magenta/violet from back-right
addArea('L_RimMagenta', [6.0, 6.8, 4.2], [0.3, 0.2, 0.0], 2400, [1.0, 0.30, 0.72], 3.5, 'DISK');
// coloured rim: cool cyan from back-left
addArea('L_RimCyan', [-6.8, 5.6, 3.4], [-0.3, 0.2, 0.0], 1600, [0.22, 0.70, 1.0], 3.5, 'DISK');
// low cool fill from front-right
addArea('L_Fill', [6.2, -6.4, 4.6], [0.0, 0.0, 0.0], 350, [0.68, 0.78, 1.0], 5.0, 'DISK');

// --- cameras -----------------------------------------------------------------
const CAMS = {
  HeroCam: { loc: [-5.0, -9.2, 7.3], target: [0.10, -0.42, -0.30], lens: 46, fstop: null },
  TileCam: { loc: [0.84, -1.56, 0.98], target: [0.10, 0.01, 0.14], lens: 62, fstop: 2.8, focus: [0.0, 0.0, 0.27] },
  ShardCam: { loc: [0.15, -3.45, 1.0], target: [0.33, -1.05, 0.0], lens: 52, fstop: 2.8, focus: [0.33, -1.32, 0.03] },
  ShardMacroCam: { loc: [0.30, -2.55, 0.64], target: [0.33, -1.32, 0.03], lens: 52, fstop: 5.6, focus: [0.33, -1.32, 0.03] },
  TopCam: { loc: [0.0, -0.02, 14.0], target: [0.0, 0.0, 0.0], lens: 50, fstop: null },
};
const camObs = {};
for (const [name, c] of Object.entries(CAMS)) {
  const old = D.objects.get(name);
  if (old) D.objects.remove(old, { do_unlink: true });
  const cam = D.cameras.new(name);
  cam.lens = c.lens;
  cam.sensor_width = 36;
  cam.sensor_fit = 'HORIZONTAL';
  cam.clip_start = 0.05;
  cam.clip_end = 300;
  if (c.fstop) {
    cam.dof.use_dof = true;
    cam.dof.aperture_fstop = c.fstop;
    cam.dof.focus_distance = Vector(c.focus ?? c.target).sub(Vector(c.loc)).length;
  }
  const ob = D.objects.new(name, cam);
  colPrev.objects.link(ob);
  ob.location = c.loc;
  ob.rotation_euler = Vector(c.target).sub(Vector(c.loc)).to_track_quat('-Z', 'Y').to_euler();
  camObs[name] = ob;
}
C.scene.camera = camObs.HeroCam;

// --- render settings: Cycles CPU, AgX ---------------------------------------
// (EEVEE on this machine's RADV Polaris GPU produced corrupted tiles in raytraced
//  mode, so previews are rendered with Cycles on CPU; ~15-60 s per still.)
C.scene.render.engine = 'CYCLES';
C.scene.cycles.device = 'CPU';
C.scene.cycles.samples = 160;
C.scene.cycles.use_denoising = true;
C.scene.cycles.use_adaptive_sampling = true;
C.scene.cycles.adaptive_threshold = 0.015;
C.scene.render.resolution_x = 1600;
C.scene.render.resolution_y = 1200;
C.scene.render.resolution_percentage = 100;
C.scene.render.image_settings.file_format = 'PNG';
C.scene.render.image_settings.color_mode = 'RGB';
C.scene.render.film_transparent = false;
const colorNotes = {};
try { C.scene.view_settings.view_transform = 'AgX'; } catch (e) { colorNotes.view = String(e).slice(0, 120); }
try { C.scene.view_settings.look = 'AgX - Medium High Contrast'; } catch (e) { colorNotes.look = String(e).slice(0, 160); }
const eeveeNotes = { engine: 'CYCLES', ...colorNotes };

C.view_layer.update();
const saveRes = await ba.session.save({ path: PREVIEW_BLEND });
return { previewTiles: previewTiles.length, previewShards: previewShards.length, cameras: Object.keys(camObs), eeveeNotes, saveRes };
