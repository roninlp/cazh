// check_glb_import.js — round-trip check: import the four exported GLBs into an EMPTY
// session and render them under Cycles to confirm exported normals/materials/scale.
//   ba --session cazh-glbcheck session.reset --width 1200 --height 900 --samples 32
//   ba --session cazh-glbcheck script --root /home/ronin/Projects/cazh /home/ronin/Projects/cazh/assets/baku/check_glb_import.js
import { Vector, Euler } from 'mathutils';
const MODELS = '/home/ronin/Projects/cazh/public/models';
const OUT = '/home/ronin/Projects/cazh/assets/baku/renders/glb_roundtrip.png';

for (const ob of Array.from(D.objects)) D.objects.remove(ob, { do_unlink: true });
for (const f of ['board_base.glb', 'tile.glb', 'shard.glb', 'shard_alt.glb']) {
  bpy.ops.import_scene.gltf({ filepath: `${MODELS}/${f}` });
}
const names = Array.from(D.objects).map((o) => o.name);
const tile = D.objects.get('Tile');
const shard = D.objects.get('Shard');
const shardAlt = D.objects.get('ShardAlt');
// tile.glb at origin sits at board centre cell; shards.glb at origin would be inside the board
tile.location = [(5 - 4) * 0.66, (5 - 4) * 0.66, 0];
function rest(ob, x, y, rot, z = 0) {
  const m = Euler(rot).to_matrix();
  let mn = Infinity;
  for (const v of ob.data.vertices) mn = Math.min(mn, m.matmul(v.co).z);
  ob.rotation_euler = rot;
  ob.location = [x, y, z - mn + 0.001];
}
rest(shard, (4 - 4) * 0.66, (4 - 4) * 0.66, [0, 0, 0.35]);
rest(shardAlt, (5 - 4) * 0.66, (4 - 4) * 0.66, [0, 0, -0.3]);
// keep a second Tile untouched? tile.glb only imports once; fine.

// world + floor + lights (minimal)
const w = D.worlds.get('World') || D.worlds.new('World');
C.scene.world = w; w.use_nodes = true;
w.node_tree.nodes.get('Background').inputs.get('Color').default_value = [0.012, 0.009, 0.016, 1];
const floorMe = D.meshes.new('Floor');
floorMe.from_pydata([[-30, -30, -0.4009], [30, -30, -0.4009], [30, 30, -0.4009], [-30, 30, -0.4009]], [], [[0, 1, 2, 3]]);
const floor = D.objects.new('Floor', floorMe); C.scene.collection.objects.link(floor);
const fm = D.materials.new('FloorMat'); fm.use_nodes = true;
fm.node_tree.nodes.get('Principled BSDF').inputs.get('Base Color').default_value = [0.01, 0.006, 0.012, 1];
fm.node_tree.nodes.get('Principled BSDF').inputs.get('Roughness').default_value = 0.4;
floorMe.materials.append(fm);

function area(name, loc, target, power, color, size) {
  const li = D.lights.new(name, 'AREA'); li.energy = power; li.color = color; li.size = size;
  const ob = D.objects.new(name, li); C.scene.collection.objects.link(ob);
  ob.location = loc; ob.rotation_euler = Vector(target).sub(Vector(loc)).to_track_quat('-Z', 'Y').to_euler();
}
area('Key', [-5.5, -6.5, 8.5], [0, 0, 0], 1350, [1.0, 0.93, 0.85], 3.8);
area('Fill', [6.2, -6.4, 4.6], [0, 0, 0], 350, [0.68, 0.78, 1.0], 5.0);
area('Rim', [6.0, 6.8, 4.2], [0.3, 0.2, 0], 2200, [1.0, 0.30, 0.72], 3.5);

const cam = D.cameras.new('Cam'); cam.lens = 52; cam.sensor_width = 36;
const camOb = D.objects.new('Cam', cam); C.scene.collection.objects.link(camOb);
camOb.location = [1.55, -2.55, 1.65];
camOb.rotation_euler = Vector([0.55, 0.35, 0.1]).sub(Vector(camOb.location)).to_track_quat('-Z', 'Y').to_euler();
C.scene.camera = camOb;

C.scene.render.engine = 'CYCLES';
C.scene.cycles.samples = 64;
C.scene.cycles.device = 'CPU';
C.scene.cycles.use_denoising = true;
C.scene.render.resolution_x = 1200; C.scene.render.resolution_y = 900; C.scene.render.resolution_percentage = 100;
try { C.scene.view_settings.view_transform = 'AgX'; C.scene.view_settings.look = 'AgX - Medium High Contrast'; } catch (e) {}
C.view_layer.update();

const info = {};
for (const o of Array.from(D.objects)) {
  if (!o.data || !o.data.polygons) continue;
  let mn = [9e9, 9e9, 9e9], mx = [-9e9, -9e9, -9e9];
  for (const v of o.data.vertices) for (let k = 0; k < 3; k++) { const c = (o.matrix_world.matmul(v.co))[k]; mn[k] = Math.min(mn[k], c); mx[k] = Math.max(mx[k], c); }
  info[o.name] = { mats: Array.from(o.data.materials).map((m) => m.name), worldMin: mn.map((v) => +v.toFixed(4)), worldMax: mx.map((v) => +v.toFixed(4)) };
}
const r = await ba.render.frame({ path: OUT, camera: 'Cam' });
return { names, info, render: { path: r.path, ms: r.render_ms, mean_luma: r.stats?.mean_luma } };
