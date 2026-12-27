#!/usr/bin/env node
// verify_glb.mjs — independent GLB inspector for cazh Blocks exports.
// Parses the binary GLB directly (no Three.js / Blender) and reports scene nodes,
// triangle counts, Y-up bounds, vertex attributes, material factors and stray content.
//   node assets/baku/verify_glb.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MODELS = join(HERE, '../../public/models');
const FILES = ['board_base.glb', 'tile.glb', 'shard.glb', 'shard_alt.glb'];

const COMP = { 5120: [Int8Array, 1], 5121: [Uint8Array, 1], 5122: [Int16Array, 2], 5123: [Uint16Array, 2], 5125: [Uint32Array, 4], 5126: [Float32Array, 4] };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

function mul4(a, b) { // column-major 4x4
  const o = new Array(16).fill(0);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k];
  return o;
}
const IDENT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
function nodeMatrix(n) {
  if (n.matrix) return n.matrix;
  const [tx, ty, tz] = n.translation ?? [0, 0, 0];
  const [x, y, z, w] = n.rotation ?? [0, 0, 0, 1];
  const [sx, sy, sz] = n.scale ?? [1, 1, 1];
  return [
    (1 - 2 * (y * y + z * z)) * sx, (2 * (x * y + z * w)) * sx, (2 * (x * z - y * w)) * sx, 0,
    (2 * (x * y - z * w)) * sy, (1 - 2 * (x * x + z * z)) * sy, (2 * (y * z + x * w)) * sy, 0,
    (2 * (x * z + y * w)) * sz, (2 * (y * z - x * w)) * sz, (1 - 2 * (x * x + y * y)) * sz, 0,
    tx, ty, tz, 1,
  ];
}

function inspect(file) {
  const buf = readFileSync(join(MODELS, file));
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error(`${file}: bad magic`);
  const version = dv.getUint32(4, true), total = dv.getUint32(8, true);
  let off = 12, json = null, bin = null;
  while (off < total) {
    const len = dv.getUint32(off, true), type = dv.getUint32(off + 4, true);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(data));
    else if (type === 0x004e4942) bin = data;
    off += 8 + len;
  }
  if (!json || !bin) throw new Error(`${file}: missing chunk`);
  const binBuf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength);

  function readAccessor(idx) {
    const acc = json.accessors[idx];
    const bv = json.bufferViews[acc.bufferView];
    const [Arr, esz] = COMP[acc.componentType];
    const nc = NCOMP[acc.type];
    const start = (bv.byteOffset ?? 0) + (acc.byteOffset ?? 0);
    const stride = bv.byteStride ?? esz * nc;
    const out = new Arr(acc.count * nc);
    if (stride === esz * nc) {
      out.set(new Arr(binBuf, start, acc.count * nc));
    } else {
      const view = new DataView(binBuf);
      for (let i = 0; i < acc.count; i++) for (let k = 0; k < nc; k++) {
        const o = start + i * stride + k * esz;
        out[i * nc + k] = acc.componentType === 5126 ? view.getFloat32(o, true)
          : acc.componentType === 5123 ? view.getUint16(o, true)
          : acc.componentType === 5125 ? view.getUint32(o, true) : view.getUint8(o);
      }
    }
    return { acc, nc, data: out };
  }

  const materials = (json.materials ?? []).map((m) => {
    const p = m.pbrMetallicRoughness ?? {};
    return {
      name: m.name,
      baseColorFactor: (p.baseColorFactor ?? [1, 1, 1, 1]).map((v) => +v.toFixed(4)),
      baseColorHex: '#' + (p.baseColorFactor ?? [1, 1, 1]).map((v) => Math.round(65535 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)) / 257 | (0 << 8)).map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''),
      metallic: p.metallicFactor ?? 1,
      roughness: p.roughnessFactor ?? 1,
      extensions: m.extensions ? Object.keys(m.extensions) : [],
      doubleSided: m.doubleSided ?? false,
    };
  });

  const mn = [Infinity, Infinity, Infinity], mx = [-Infinity, -Infinity, -Infinity];
  let tris = 0, verts = 0, meshNodes = 0;
  const nodes = [];
  const attrsSeen = new Set();
  let normalsBad = 0;

  function visit(ni, parent) {
    const n = json.nodes[ni];
    const world = mul4(parent, nodeMatrix(n));
    if (n.mesh !== undefined) {
      meshNodes++;
      const mesh = json.meshes[n.mesh];
      nodes.push(n.name ?? mesh.name);
      for (const prim of mesh.primitives) {
        if (prim.mode !== undefined && prim.mode !== 4) throw new Error('non-triangle primitive');
        const pos = readAccessor(prim.attributes.POSITION);
        for (const k of Object.keys(prim.attributes)) attrsSeen.add(k);
        for (let i = 0; i < pos.acc.count; i++) {
          const x = pos.data[i * 3], y = pos.data[i * 3 + 1], z = pos.data[i * 3 + 2];
          const wx = world[0] * x + world[4] * y + world[8] * z + world[12];
          const wy = world[1] * x + world[5] * y + world[9] * z + world[13];
          const wz = world[2] * x + world[6] * y + world[10] * z + world[14];
          mn[0] = Math.min(mn[0], wx); mn[1] = Math.min(mn[1], wy); mn[2] = Math.min(mn[2], wz);
          mx[0] = Math.max(mx[0], wx); mx[1] = Math.max(mx[1], wy); mx[2] = Math.max(mx[2], wz);
        }
        verts += pos.acc.count;
        const idx = prim.indices !== undefined ? readAccessor(prim.indices) : null;
        tris += (idx ? idx.acc.count : pos.acc.count) / 3;
        if (prim.attributes.NORMAL !== undefined) {
          const nor = readAccessor(prim.attributes.NORMAL);
          for (let i = 0; i < nor.acc.count; i++) {
            const l = Math.hypot(nor.data[i * 3], nor.data[i * 3 + 1], nor.data[i * 3 + 2]);
            if (Math.abs(l - 1) > 0.02) normalsBad++;
          }
        }
      }
    }
    for (const c of n.children ?? []) visit(c, world);
  }
  const scene = json.scenes[json.scene ?? 0];
  for (const r of scene.nodes) visit(r, IDENT);

  return {
    file,
    bytes: buf.byteLength,
    generator: json.asset?.generator,
    sceneNodes: nodes,
    meshNodes,
    primitives: json.meshes?.reduce((s, m) => s + m.primitives.length, 0) ?? 0,
    materials,
    triangles: tris,
    vertices: verts,
    attributes: [...attrsSeen].sort(),
    nonUnitNormals: normalsBad,
    boundsYUp: { min: mn.map((v) => +v.toFixed(5)), max: mx.map((v) => +v.toFixed(5)), size: mx.map((v, i) => +(v - mn[i]).toFixed(5)) },
    hasLights: !!(json.extensions?.KHR_lights_punctual || json.extensionsUsed?.includes('KHR_lights_punctual')),
    cameras: json.cameras?.length ?? 0,
    animations: json.animations?.length ?? 0,
    images: json.images?.length ?? 0,
    extensionsUsed: json.extensionsUsed ?? [],
  };
}

const report = FILES.map(inspect);
for (const r of report) {
  console.log(`\n== ${r.file} (${r.bytes} bytes) ==`);
  console.log(`  scene nodes: ${JSON.stringify(r.sceneNodes)}  materials: ${r.materials.map((m) => m.name).join(', ')}`);
  console.log(`  triangles: ${r.triangles}  vertices: ${r.vertices}  attrs: ${r.attributes.join(',')}  nonUnitNormals: ${r.nonUnitNormals}`);
  console.log(`  Y-up bounds: min ${JSON.stringify(r.boundsYUp.min)} max ${JSON.stringify(r.boundsYUp.max)} size ${JSON.stringify(r.boundsYUp.size)}`);
  console.log(`  lights/cameras/animations/images: ${r.hasLights}/${r.cameras}/${r.animations}/${r.images}  ext: ${r.extensionsUsed.join(',') || '-'}`);
  for (const m of r.materials) console.log(`    mat ${m.name}: ${m.baseColorHex} ${JSON.stringify(m.baseColorFactor.slice(0, 3))} metal=${m.metallic} rough=${m.roughness} ext=${m.extensions.join(',') || '-'}`);
}
writeFileSync(join(HERE, 'glb_verification.json'), JSON.stringify(report, null, 2));
