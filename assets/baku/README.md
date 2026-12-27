# cazh Blocks — Baku 3D assets

Final game assets for cazh's first game **Blocks**, modelled and exported with **Baku 0.7.5**
(Blender 5.3.0) in Psychoscript.

## Delivered files

| Final GLB (`public/models/`) | Object / mesh name | Triangles | Exported verts | Size |
|---|---|---:|---:|---:|
| `board_base.glb` | `BoardBase` | 12,552 | 11,730 | 643,136 B |
| `tile.glb` | `Tile` | 1,368 | 794 | 47,848 B |
| `shard.glb` | `Shard` | 212 | 128 | 8,968 B |
| `shard_alt.glb` | `ShardAlt` | 144 | 92 | 6,832 B |

Each GLB holds exactly one mesh node (no lights, cameras, animations, images or temp preview
tiles), with POSITION, NORMAL, TANGENT, TEXCOORD_0, and Principled materials. All transforms are
identity; geometry is baked into mesh data.

Source / build artifacts in `assets/baku/`:

- `cazh_assets.blend` — clean asset scene (`CazhAssets`), 4 mesh objects in the `Assets`
  collection, 0 lights/cameras. This is the source of the GLBs.
- `cazh_preview.blend` — review-only staging: assets + `Preview` collection (floor, 15 tinted
  linked-duplicate tiles, 4 shard copies, 6 area lights, 5 cameras), Cycles CPU, active camera
  `HeroCam`. Temp tiles/shards are object-level tinted linked duplicates; the asset objects
  `Tile`/`Shard`/`ShardAlt` are hidden in render here so they do not sit inside the centre cell.
  `scene.validate` passes on this file (0 errors / 0 warnings).
- `build_cazh_assets.js` — builds all 4 assets, exports GLBs, writes `build_report.json`, saves
  `cazh_assets.blend`.
- `preview_cazh_assets.js` — stages the preview scene, saves `cazh_preview.blend`.
- `render_previews.js` — renders the preview stills and contact sheet (Cycles, 160 spp).
- `verify_glb.mjs` — dependency-free GLB parser (Node) that re-measures bounds, triangle counts,
  attributes, materials and stray content → `glb_verification.json`.
- `check_glb_import.js` — round-trip check: imports the 4 exported GLBs into an empty session and
  renders `renders/glb_roundtrip.png`.
- `build_report.json`, `glb_verification.json`, `renders/render_report.json` — machine-readable
  measurements.
- `renders/` — preview stills (see below).

## Session and runtime

- Session: `cazh-assets` (dedicated; shut down after delivery).
- Runtime: **default** `~/.baku` (`/home/ronin/.baku`); `BAKU_RUNTIME_DIR` was **not** overridden.
- Blender 5.3.0 via Baku 0.7.5. GPU reported: AMD Radeon RX 580 (RADV POLARIS10), Vulkan/HIP.
  EEVEE with raytracing produced corrupted tiles on this GPU (broken image blocks in the floor and
  hairlines), so all stills were rendered with **Cycles CPU** (denoised, AgX Medium High Contrast).
- `cazh-glbcheck` and `cazh-blendcheck` were short-lived verification sessions created and shut
  down during the work; no other sessions existed or were touched.

## Rebuild from scratch

```sh
cd /home/ronin/Projects/cazh
# script root is the project root so public/models is writable
ba --session cazh-assets session.reset --width 1600 --height 1200 --samples 64
ba --session cazh-assets script --root /home/ronin/Projects/cazh /home/ronin/Projects/cazh/assets/baku/build_cazh_assets.js
ba --session cazh-assets script --root /home/ronin/Projects/cazh /home/ronin/Projects/cazh/assets/baku/preview_cazh_assets.js
ba --session cazh-assets script --timeout_ms 900000 --root /home/ronin/Projects/cazh /home/ronin/Projects/cazh/assets/baku/render_previews.js
# independent verification (no Baku needed)
node assets/baku/verify_glb.mjs
# optional visual round-trip of the exported GLBs
ba --session cazh-glbcheck session.reset --width 1200 --height 900 --samples 32
ba --session cazh-glbcheck script --root /home/ronin/Projects/cazh /home/ronin/Projects/cazh/assets/baku/check_glb_import.js
ba --session cazh-glbcheck session.shutdown
ba --session cazh-assets session.shutdown
```

`build_cazh_assets.js` wipes and rebuilds the live scene, so running it alone regenerates the
GLBs and `cazh_assets.blend`. It needs the session alive (`session.reset` first for a fresh
start); `cazh_preview.blend` and the preview renders are produced by the following two scripts.

## Coordinate conventions

Blender is Z-up; glTF export converts to Y-up with `(x, y, z)_blender → (x, z, -y)_gltf`.
All bounds below are **glTF Y-up** as exported (`ba.export.glb` and `verify_glb.mjs` agree).

### `tile.glb` — hero block

- Pivot: bottom centre. Blender bounds X,Y ∈ [-0.30, 0.30], Z ∈ [0, 0.38].
- **Y-up bounds: min `(-0.30, 0.00, -0.30)` → max `(0.30, 0.38, 0.30)`**, size 0.60 × 0.38 × 0.60.
- Profile: rounded-square plan (corner radius 0.132 at base, 0.076 at shoulder start, tapering
  with the inset), 18 mm bottom roundover, softly barrelled wall (max half-width 0.300 at
  z = 0.145), generous 8-segment elliptical top shoulder (inset 0.075, rise 0.108, tangent to wall
  and top), flat 0.026 top rim, then a crisp 45° inset step (0.007 deep / 0.008 inward) framing a
  flat inset top panel at z = 0.373. Bevel segments ≥ 3 on the top edge (8 shoulder segments).
- Shading: smooth with sharp edge flags only at > 30° creases (bottom rim and inset step); planar
  top-down UVs across the footprint. 1,368 tris, 794 exported verts.
- Material `TileWhite`: neutral white resin (linear base 0.90/0.90/0.92, roughness 0.16, coat
  weight 0.65, coat roughness 0.035). Runtime overrides with `MeshPhysicalMaterial` and tints.

### `board_base.glb` — the table

- Pivot: board centre. Blender X,Y ∈ [-3.42, 3.42], Z ∈ [-0.40, +0.044].
- **Y-up bounds: min `(-3.42, -0.40, -3.42)` → max `(3.42, 0.044, 3.42)`**, footprint
  6.84 × 6.84, height 0.444.
- Single joined mesh `BoardBase` with 4 material slots:
  - `BoardAubergine` (`#271B30`, roughness 0.42): main plinth slab + raised rim frame.
  - `BoardRecess` (`#15101C`, roughness 0.50): recessed foot and tray floor / inner rim wall.
  - `BoardPad` (`#343040`, roughness 0.36): 81 socket pads, 0.60 × 0.60 with corner radius 0.080,
    0.06 gutters, chamfered 14 mm edge, **top surface exactly at Z = 0.000** (so a tile at Z = 0
    sits flush; blended into socket floor Z = -0.030).
  - `BoardBrass` (`#C39B5E`, metallic 0.85, roughness 0.28): rounded-square inlay ring on the rim
    top (0.028 wide, top at Z = +0.044) and four 0.020-wide raised separator bars in the 3×3
    gutters (top at Z = -0.004, base embedded in the tray floor).
- Layering (bottom → top): recessed foot plinth (h = 3.345, bottom Z = -0.400) → main plinth slab
  (h = 3.42, 30 mm bottom/top roundovers, Z = -0.345…-0.075) → raised rim frame (outer h = 3.38,
  28 mm outer roundover, top Z = +0.036; inner opening h = 2.97 with corner radius 0.17 and an
  18 mm rounded lip) → tray floor Z = -0.030 → pads → brass inlays. All outer corners are
  concentric rounded-square offsets (corner radius 0.375 at the 3.42 footprint) with 8 segments
  per corner; the foot's dark recessed band gives a layered silhouette.
- 3×3 box grouping: separators sit in the gutters between columns/rows 2|3 and 5|6, i.e. at
  Blender x ∈ {-0.33, +0.99} and y ∈ {-0.33, +0.99}; in Y-up glTF coordinates the bars run along
  Z at X ∈ {-0.33, 0.99} and along X at Z ∈ {-0.99, 0.33}. The 0.66 cell pitch is unchanged
  (padding between all pads stays 0.06).
- Triangle breakdown (12,552 total): 81 pads = 9,720; foot + plinth slab = 1,224; rim + tray
  deck = 936; brass inlay ring = 576; 4 separator bars = 96. Every shell is closed; zero
  degenerate triangles and zero non-manifold edges. No coplanar overlapping faces (pads are based
  4 mm inside the tray floor; inlays 4 mm inside rim/deck; rim base 5 mm inside the slab).
- glTF extensions used: `KHR_materials_specular` (only `BoardRecess`, specular 0.45 instead of
  default 0.5). No textures/UV-dependent features; a planar top-down UV is included.

### `shard.glb` and `shard_alt.glb` — shatter debris

- Convex hulls of hand-placed points, Bevel modifier (width 0.010 / 0.008, 2 segments, hardened
  normals) → flat crystal facets with round bevel highlights, then centred on the bounding box
  centre with identity object transforms. Smooth-shaded, hardened bevel normals.
- `shard.glb` — elongated double-terminated crystal splinter (12 source points, asymmetric tips).
  **Y-up bounds: min `(-0.11752, -0.06347, -0.06301)` → max `(0.11752, 0.06347, 0.06301)`**,
  size 0.2350 × 0.1269 × 0.1260, 212 tris, 128 verts.
- `shard_alt.glb` — broad cleaved chunk with an irregular flat top facet and jagged underside
  (11 source points). **Y-up bounds: min `(-0.09122, -0.06032, -0.08337)` → max
  `(0.09122, 0.06032, 0.08337)`**, size 0.1824 × 0.1207 × 0.1667 (corner-to-corner about 0.24),
  144 tris, 92 verts.
- Material `ShardWhite` (linear 0.91/0.91/0.94, roughness 0.10, coat weight 0.80, coat roughness
  0.02), extension `KHR_materials_clearcoat`. Runtime tints both.

## Verification

- `ba.export.glb` stats and the independent `verify_glb.mjs` parser agree on names, triangle
  counts and bounds; 0 degenerate tris, 0 non-manifold edges, all normals unit length, no
  lights/cameras/animations/images in any GLB (`glb_verification.json`).
- `renders/glb_roundtrip.png` shows the four GLBs re-imported into an empty Blender session:
  smooth tile bevels, crisp inset panel, correct board materials, brass inlay, and clean shard
  facets.
- `cazh_assets.blend` re-opened cleanly: 4 mesh objects, no lights/cameras. `scene.validate`
  reports only the expected `missing_camera` (it is an asset-only file; use `cazh_preview.blend`
  for rendering).
- `cazh_preview.blend` re-opened cleanly: 35 objects, Cycles CPU, active `HeroCam`,
  `scene.validate` ok (0 errors / 0 warnings).

## Preview renders (`assets/baku/renders/`)

| File | Camera | What it shows |
|---|---|---|
| `hero_board.png` | `HeroCam` | Hero beauty shot: board with 15 tinted tiles (teal, coral, amber, violet, pink) and 4 shards, dark warm-ink floor, warm key + magenta/cyan rims |
| `tile_closeup.png` | `TileCam` | Macro of the tile shoulder, inset top panel and gloss highlights (coral + amber tiles) |
| `shard_view.png` | `ShardCam` | Both white shard variants resting on pads with tinted copies behind |
| `shard_macro.png` | `ShardMacroCam` | Tighter macro of the two white shards |
| `board_top.png` | `TopCam` | Top-down check of the 9×9 pad grid, 3×3 brass separators and inlay ring |
| `contact_sheet.png` | — | 2×2 sheet of hero, tile close-up, shard view, top view (`contact_sheet.cells.json`) |
| `glb_roundtrip.png` | — | Round-trip render from the exported GLBs in a fresh session |

All stills are 1600×1200 PNG rendered with Cycles CPU, 160 samples (adaptive), denoised,
AgX Medium High Contrast. Preview tiles use temp `Tint_*` materials (coral `#FF5A5F`, teal
`#1FC8B6`, amber `#FFB23F`, violet `#9B6BFF`, pink `#FF7BC6`) that are **not** in any GLB.

## Deviations / notes

- **Board top above Y = 0:** socket pads top out exactly at Y = 0 as specified, but the raised rim
  reaches Y = +0.036 and the brass inlay ring Y = +0.044 so the frame reads as slightly raised.
  Body bottom is Y = -0.400. Footprint is exactly 6.84 × 6.84.
- **Board triangle count 12,552** is under the ~15k target; pads are the bulk (9,720) because
  each pad is a closed chamfered rounded square (4 corner segments). Visual style trades rounded
  pad *edges* (crisp 45° chamfer, rounded in plan) for that budget.
- **3×3 separators on a 9×9 grid are asymmetric** (gutters at -0.33 and +0.99, not ±0.66),
  which is the correct geometry for 3×3 boxes of 3 cells.
- **Shard triangle counts** are 212 and 144 (lower end of "a few hundred"), a result of starting
  from 11–12 point convex hulls and a 2-segment bevel.
- **EEVEE not used for previews:** raytraced EEVEE corrupted tiles on this GPU; Cycles CPU was
  used instead (preview-only issue, unrelated to the GLBs).
- **Preview-only extras:** `cazh_preview.blend`, `preview_cazh_assets.js`, `render_previews.js`
  and the `Preview` collection exist only for review; exports and `cazh_assets.blend` contain
  the four assets alone.
