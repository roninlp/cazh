/**
 * Regression guard for the Baku-exported board asset. The first version of the board used
 * brass divider bars for the 3×3 grouping and placed two of them off-centre; the design is
 * now a checkerboard of alternating pad grays with no divider bars. These tests read the
 * actual GLB that ships to the browser, so a bad re-export fails CI before it reaches play.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const GLB_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'public',
  'models',
  'board_base.glb',
);

interface Glb {
  json: {
    materials?: Array<{ name?: string }>;
    meshes?: Array<{ primitives: Array<{ material?: number; attributes: Record<string, number> }> }>;
    accessors?: Array<{
      bufferView?: number;
      byteOffset?: number;
      componentType: number;
      count: number;
      type: string;
    }>;
    bufferViews?: Array<{ byteOffset?: number; byteStride?: number }>;
  };
  bin: Buffer;
}

function readGlb(path: string): Glb {
  const buffer = readFileSync(path);
  const magic = buffer.toString('ascii', 0, 4);
  expect(magic).toBe('glTF');
  let offset = 12;
  let json: Glb['json'] | null = null;
  let bin: Buffer | null = null;
  while (offset < buffer.length) {
    const length = buffer.readUInt32LE(offset);
    const type = buffer.readUInt32LE(offset + 4);
    const chunk = buffer.subarray(offset + 8, offset + 8 + length);
    if (type === 0x4e4f534a) json = JSON.parse(chunk.toString('utf8')) as Glb['json'];
    if (type === 0x004e4942) bin = Buffer.from(chunk);
    offset += 8 + length;
  }
  if (!json || !bin) throw new Error('board_base.glb is missing its JSON or BIN chunk');
  return { json, bin };
}

const FLOAT = 5126;

/** All VEC3 positions (glTF Y-up) for every primitive that uses the named material. */
function positionsForMaterial(glb: Glb, materialName: string): Array<[number, number, number]> {
  const materials = glb.json.materials ?? [];
  const accessors = glb.json.accessors ?? [];
  const views = glb.json.bufferViews ?? [];
  const result: Array<[number, number, number]> = [];

  for (const mesh of glb.json.meshes ?? []) {
    for (const primitive of mesh.primitives) {
      if (primitive.material === undefined) continue;
      if (materials[primitive.material]?.name !== materialName) continue;
      const accessor = accessors[primitive.attributes.POSITION];
      if (!accessor) throw new Error(`${materialName} primitive has no POSITION accessor`);
      if (accessor.componentType !== FLOAT || accessor.type !== 'VEC3') {
        throw new Error(`${materialName} POSITION is not float VEC3`);
      }
      if (accessor.bufferView === undefined) throw new Error('POSITION has no bufferView');
      const view = views[accessor.bufferView];
      const stride = view.byteStride ?? 12;
      const start = (view.byteOffset ?? 0) + (accessor.byteOffset ?? 0);
      for (let i = 0; i < accessor.count; i += 1) {
        const at = start + i * stride;
        result.push([glb.bin.readFloatLE(at), glb.bin.readFloatLE(at + 4), glb.bin.readFloatLE(at + 8)]);
      }
    }
  }
  return result;
}

/** Which 3×3 box a coordinate falls in: box boundaries sit at ±0.99 (gutter centres). */
function boxIndex(coord: number): 0 | 1 | 2 {
  if (coord < -0.99) return 0;
  if (coord > 0.99) return 2;
  return 1;
}

describe('Baku board_base.glb', () => {
  const glb = readGlb(GLB_PATH);
  const materialNames = (glb.json.materials ?? []).map((material) => material.name);
  const padA = positionsForMaterial(glb, 'BoardPadA');
  const padB = positionsForMaterial(glb, 'BoardPadB');

  it('groups the 3×3 boxes with alternating pad grays instead of divider bars', () => {
    expect(materialNames).toEqual([
      'BoardAubergine',
      'BoardRecess',
      'BoardPadA',
      'BoardPadB',
      'BoardBrass',
    ]);
    expect(padA.length).toBeGreaterThan(0);
    expect(padB.length).toBeGreaterThan(0);

    // Five boxes use the lighter pad, four use the darker one → 45 pads vs 36 identical pads.
    expect(padA.length / padB.length).toBeCloseTo(45 / 36, 5);

    for (const [name, positions, parity] of [
      ['BoardPadA', padA, 0],
      ['BoardPadB', padB, 1],
    ] as const) {
      const boxes = new Set<string>();
      for (const [x, y, z] of positions) {
        const bx = boxIndex(x);
        const bz = boxIndex(z);
        expect((bx + bz) % 2, `${name} vertex (${x.toFixed(2)}, ${z.toFixed(2)})`).toBe(parity);
        boxes.add(`${bx},${bz}`);
        // Pads still top out exactly at Y=0 so runtime tiles sit flush on them.
        expect(y).toBeLessThanOrEqual(0.0005);
      }
      const expected =
        parity === 0
          ? ['0,0', '0,2', '1,1', '2,0', '2,2']
          : ['0,1', '1,0', '1,2', '2,1'];
      expect([...boxes].sort()).toEqual(expected.sort());
    }

    // The brass material is now only the outer rim inlay: nothing sits in the play area.
    const brass = positionsForMaterial(glb, 'BoardBrass');
    expect(brass.length).toBeGreaterThan(0);
    for (const [x, , z] of brass) {
      // The rounded-square inlay's innermost diagonal corners are at ~(3.20, 3.20);
      // old divider bars had vertices at |x| or |z| up to 2.975, well inside this bound.
      expect(Math.max(Math.abs(x), Math.abs(z))).toBeGreaterThan(3.1);
    }
  });

  it('keeps the 6.84 square footprint and Y-up bounds the renderer expects', () => {
    const allPrimitives = (glb.json.meshes ?? []).flatMap((mesh) => mesh.primitives);
    const bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (const material of materialNames) {
      if (!material) continue;
      for (const [x, y, z] of positionsForMaterial(glb, material)) {
        bounds.minX = Math.min(bounds.minX, x);
        bounds.minY = Math.min(bounds.minY, y);
        bounds.minZ = Math.min(bounds.minZ, z);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.maxY = Math.max(bounds.maxY, y);
        bounds.maxZ = Math.max(bounds.maxZ, z);
      }
    }
    expect(allPrimitives.length).toBeGreaterThanOrEqual(5);
    expect(bounds.minX).toBeCloseTo(-3.42, 2);
    expect(bounds.maxX).toBeCloseTo(3.42, 2);
    expect(bounds.minZ).toBeCloseTo(-3.42, 2);
    expect(bounds.maxZ).toBeCloseTo(3.42, 2);
    expect(bounds.minY).toBeCloseTo(-0.4, 2);
    expect(bounds.maxY).toBeCloseTo(0.044, 2);
  });
});
