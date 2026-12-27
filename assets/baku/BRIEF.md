# Baku asset brief — cazh Blocks

Create the 3D assets for cazh's first game, **Blocks**, using Baku (Blender 5.3).
The game is a tactile, premium tabletop toy: colourful glossy bevelled blocks on a dark
aubergine-ink board. Assets are rendered in Three.js via `GLTFLoader`; the browser tints tiles
and shards per instance, so geometry and pivots are what matter most.

## Delivery locations

- Baku /.blend source: `/home/ronin/Projects/cazh/assets/baku/`
  - save `cazh_assets.blend`
  - keep the Psychoscript source (e.g. `build_cazh_assets.js`) so the assets can be rebuilt
  - preview renders in `/home/ronin/Projects/cazh/assets/baku/renders/`
- Final GLBs (selected objects only, no lights/cameras):
  - `/home/ronin/Projects/cazh/public/models/board_base.glb`
  - `/home/ronin/Projects/cazh/public/models/tile.glb`
  - `/home/ronin/Projects/cazh/public/models/shard.glb`
  - `/home/ronin/Projects/cazh/public/models/shard_alt.glb`
  - Write a short `/home/ronin/Projects/cazh/assets/baku/README.md` documenting final dimensions
    and any coordinate notes.

Use a dedicated Baku session (e.g. `cazh-assets`) and shut down only that session when done.

## Coordinate convention (important)

Blender is Z-up; glTF export converts to Y-up. Build in Blender coordinates:

- Board top/socket surface is at **Z = 0**. The board is centred on X=0, Y=0 and extends
  downward. Cell pitch is **0.66**, cells are centred on `x = (col - 4) * 0.66`,
  `y = (row - 4) * 0.66` for `col,row in 0..8`. Outermost cell centres are at ±2.64.
  Footprint of the 81 cells is ±2.94. The board base should span about ±3.42 (6.84 square).
- Placed tiles sit at cell centres on top of the board with their **bottom at Z = 0**
  (after Y-up export: bottom at Y=0). Tile geometry is therefore Z from 0 to 0.38, centred
  in X/Y. Do not centre the tile pivot vertically.
- Shards have their origin at the centre of their bounding box so they can tumble around
  their own centre in Three.js.

## Assets

### 1. `tile.glb` — the hero block

- Footprint 0.60 × 0.60, height 0.38 (fits inside a 0.66 pitch with a 0.06 gap).
- Rounded-square plan with generous soft corners, strong bevelled / rounded top edges
  (bevel segments >= 3), clean smooth shading and crisp normals (no shading artifacts).
- Think "expensive glossy resin domino / gemstone tile", not a raw default cube.
- A subtle top-edge or top-face detail is welcome if it survives bevel (e.g. very slight
  cushion/inset) but keep the top face clean enough to tint.
- Single mesh, white/neutral material (runtime overrides with `MeshPhysicalMaterial` and
  tints each instance). Keep triangle count reasonable (roughly 300–2,000 tris).
- Origin at X=0, Y=0, Z=0 (bottom centre). Apply transforms so the exported mesh bounds are
  X,Y ≈ [-0.30, 0.30], Z ≈ [0, 0.38].

### 2. `board_base.glb` — the table

- One static mesh (or a few joined meshes sharing a material; ideally 1–3 objects) named
  `BoardBase`. Footprint ≈ 6.84 × 6.84, top at Z=0 (socket pads may sit within ±0.02 of 0),
  body down to Z ≈ -0.40.
- Layered, premium tabletop object:
  - rounded-square outer plinth (corner radius ~0.32–0.40) with a soft bevelled edge,
  - a slightly raised outer rim / frame around the play area with a subtle warm or lighter
    accent line,
  - 81 individual rounded-square socket pads (0.60 × 0.60 with ~0.06 gutters) themed as
    recessed dark pads that read clearly when empty,
  - 3×3 box grouping must be shown by alternating pad grays in a checkerboard: five boxes use
    a slightly lighter gray (`BoardPadA`) and four touching boxes use a slightly darker gray
    (`BoardPadB`), so neighbouring 3×3 blocks never share the same shade. Do NOT use internal
    divider bars, seams or yellow/brass borders for the 3×3 grouping. Keep empty-board contrast
    gentle; game tiles must pop.
- Materials: deep aubergine / obsidian matte-satin board, two close graphite/aubergine pad grays
  (`BoardPadA` lighter, `BoardPadB` darker), optional muted brass or pale lavender inlay ring on
  the outer frame only (never between boxes). No image textures required. Export Principled
  materials so GLB carries them.
- Keep under ~15k triangles ideally. Clean normals, no z-fighting coplanar overlaps (offset
  pads by a tiny amount if layered).
- Origin at board centre (X=0, Y=0); Z top around 0.

### 3. `shard.glb` and `shard_alt.glb` — shatter debris

- Two distinct small crystal/resin chunk meshes, roughly 0.16–0.26 across, origin at bbox
  centre, with faceted / bevelled shapes (not spheres, not plain cubes). White neutral
  material; runtime tints them. They replace cleared tiles as they shatter and tumble under
  gravity. A few hundred triangles each is plenty.

## Lighting & previews (review only, not exported)

- Render with EEVEE or Cycles (whatever the session supports) on a dark warm-ink background
  with soft key light and coloured rim, to check silhouettes and bevelled highlights.
- Save preview renders: a hero beauty shot showing the board with a few coloured tiles on it
  (you may make temp coloured copies in the scene for the preview), plus a tile close-up and
  a shard view. Put them in `assets/baku/renders/`.
- Confirm exported bounds with `ba.export.glb` stats and report them.

## Quality checks

- Use `ba render.contact_sheet` / previews, `ba scene.validate`, and inspect images.
- Verify the GLBs exist, are small, and each contains the expected object(s) and bounds.
- Report: file list, Y-up bounds of each asset, triangle counts, any deviations from the
  brief, and paths to preview renders.
