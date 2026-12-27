# Architecture

cazh is split into three layers that can evolve independently:

1. **Platform shell** — routing, shelf discovery, shared visual language, storage.
2. **A game module** — everything specific to one casual game, colocated under `src/games/<id>/`.
3. **Per-game Blood engine** — deterministic rules compiled to a standalone `.wasm` module.

The first game, Blocks, also has a Baku asset pack under `assets/baku/`.

```text
src/platform/        React shell, no game rules
src/games/<id>/      UI + renderer + ABI bridge + shelf art + tests
engine/<id>/         Blood package → public/engines/<id>.wasm
public/models/       Baku-exported GLBs used by Blocks
scripts/             engine build/test, new-game scaffold
tests/               Playwright e2e + helpers, Vitest unit tests
```

## Routing and the shelf

`src/App.tsx` reads `window.location.hash` through `useHashRoute`:

| Hash | View |
| --- | --- |
| `#/` or empty | `ArcadeHome` (landing + shelf) |
| `#/play/<id>` | The live game registered with that `id`, or `MissingGame` |
| `#shelf`, `#how` | `ArcadeHome` scrolled to that section |

Hash routing avoids server rewrites for static hosting. `navigate(hash)` and plain `<a href="#/...">` links are all that is needed; the browser back/forward buttons work naturally.

`src/platform/registry.ts` discovers games at build time using Vite's `import.meta.glob('../games/*/index.ts', { eager: true })`. Each folder under `src/games/` with an `index.ts` default export of `GameDefinition` is picked up. Manifests stay eager because they are tiny (metadata + lightweight cover art). The playable screen is either an eager `Component` or a `loadComponent` dynamic import; heavy games like Blocks use `loadComponent` so Three.js and the game renderer become a separate chunk fetched only when someone presses Play. `GameHost` wraps that loader in `Suspense` with a branded loading screen. The production main bundle is ~240 kB (~75 kB gzip) while the Blocks chunk (~670 kB, ~169 kB gzip) loads on demand.

`liveGames` keeps entries with `status: 'live'` and a `Component` or `loadComponent`; the first by `order` is the featured hero game. Additional live games are rendered automatically in the “More on the shelf” grid. There is no central list to edit.

`ArcadeHome` reads each game's best score from `localStorage` on mount, so returning from a game (which triggers a remount via the route change) refreshes the shelf. The featured game supplies `Cover` art in three sizes: `hero`, `card`, and `mini` (used by extra shelf cards).

## The Blocks engine boundary

`engine/blocks/` is a single Blood package. Rules, state, RNG, shape definitions, scoring and clear detection all live in `blocks.blood`. It exports a flat C ABI (all scalars `u32`; no BigInt, no heap allocation during play):

- `cazh_blocks_state_size()` — bytes for one `GameState`.
- `cazh_blocks_reset(g, seed_lo, seed_hi)` — deterministic xorshift32 RNG, fresh rack.
- `cazh_blocks_place(g, slot, row, col)` — `1` on valid placement, `0` otherwise; zeroes last-event fields first.
- Board, rack, totals and last-event getters (see `docs/ENGINE_SPEC.md`).

The state is **host-owned**: `engine.ts` calls `blood_alloc(size, 8)` once when the WASM instance is created and passes that pointer as the first argument to every export. Blood has no hidden mutable globals; this keeps the engine testable (native Blood tests construct `GameState` directly) and makes the ABI trivially inspectable. `blood_free` is called on component unmount.

`src/games/blocks/engine.ts` is a thin, typed wrapper returning plain JS numbers and arrays (`GameSnapshot`, `RackPiece`, `PlaceOutcome`). The only rule-adjacent logic in TypeScript is `canPlaceOnBoard` / `pieceCellIndexes` / `decodeMask`, used for the hover ghost and for slice tests. The authoritative placement check happens inside WASM when `place` is called; the UI never mutates the board itself.

### Seeding

`engine.reset(seed?)` turns a single number into two 32-bit seed words:

```ts
const seedLo = seed >>> 0;
const mixed = Math.imul(seedLo ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35;
reset(ptr, seedLo, mixed >>> 0);
```

The URL can carry `?seed=12345` (hash query or page query) for replayable QA runs. `tests/helpers/blocks-oracle.ts` mirrors this tiny conversion so tests can drive the real browser UI from the same raw WASM module.

### Scoring and clearing

After a valid placement the engine:

1. unions every completed row, column and 3×3 box into a unique cleared-cell set;
2. computes the five score components (`placed`, `cleared × 10`, `units × 100`, combo, streak);
3. updates the streak (increment on clears, reset on non-clears), best streak, best combo and total units;
4. clears cells, consumes the rack slot, refills if all three slots are used, and checks whether any remaining piece fits anywhere.

The rack filler retries and then forces a fitting piece whenever any shape fits, so a refill never hands the player an immediately dead hand on a board with open space. `last_*` fields describe the most recent call; invalid placements leave the game untouched and zero the event fields.

## Rendering pipeline (`renderer.ts`)

`BoardRenderer` is a plain class that owns one `<canvas>` and one Three.js scene; React never re-renders the 3D tree.

- **Assets** — `GLTFLoader` loads `board_base.glb`, `tile.glb`, `shard.glb`, and `shard_alt.glb` in parallel. The board keeps its exported Principled materials: the 3×3 grouping is baked into the GLB as alternating pad grays (`BoardPadA` lighter on five boxes, `BoardPadB` darker on four, checkerboard by box parity); there are no divider bars, only a thin brass inlay ring on the outer rim. Tile/shard geometries are extracted, normalised to their intended pivots, and given runtime `MeshPhysicalMaterial`s so instance colours can tint them.
- **Lighting** — hemisphere + key directional (shadow-casting) + warm rim + cool fill + a PMREM `RoomEnvironment` for clearcoat reflections. Tone mapping is ACES Filmic; exposure and light intensities are tuned so the dark aubergine board stays deep while tiles stay saturated.
- **Tiles** — one `InstancedMesh` of up to 81 tiles. `setBoard(board, { spawnCells, immediate })` diffs the display state, seeds per-cell spawn times, and the render loop animates newly placed tiles with a short drop/pop. Empty cells are the Baku socket pads; placed tiles sit on top at `y = 0.012`.
- **Grid geometry** — cell pitch `0.66`, centres `((col − 4) × 0.66, (row − 4) × 0.66)`. Rows increase toward the camera, so row 0 is at the top of the screen.
- **Ghost preview** — nine pooled meshes sharing one transparent material. The component raycasts from the pointer to the plane `y = 0.16`, rounds to the nearest anchor for the piece's bounding box, checks the in-bounds/empty rule against the current board for colour, and calls `setGhost`. A blocked placement is shown in translucent red, while valid cells use the piece colour.
- **Shatter** — `spawnClear` receives the cleared cell indexes and their pre-clear colours. For each cell it spawns 4–6 instanced shards (two crystal variants) with random offsets, outward/upward velocities, and tumble angular velocities. Gravity is integrated with a clamped `dt`; shards are culled below `y = −4.8` or at end of life. Two `InstancedMesh` pools (512 each) render them with `instanceColor`.
- **Beams and punch** — completed rows/columns get additive plane beams; completed boxes get a soft flat glow; a short decaying camera shake scales with unit count and streak. All temporary resources are disposed as they expire. When `prefers-reduced-motion: reduce` matches, the shake is skipped and clear effects keep the shatter readable with fewer, slower, lower-launch shards.
- **Picking** — `pickAnchor(clientX, clientY, w, h)` uses the same camera constants as `resize()`. The Playwright helper mirrors those constants to compute clicks precisely; if the camera framing or cell pitch changes, update both `renderer.ts` and `tests/helpers/ui.ts`.
- **Disposal** — `dispose()` cancels the RAF loop, disconnects the `ResizeObserver`, disposes geometries/materials/render targets, and disposes the renderer.

One renderer caveat: `RoomEnvironment`, `PCFShadowMap`, and `MeshPhysicalMaterial` clearcoat are deliberate choices for Three.js r188; `PCFSoftShadowMap` is removed in this version, so standard `PCFShadowMap` is used.

## Input state machine (`BlocksGame.tsx`)

The component keeps UI state (snapshot, active slot, flash, dialogs) in React and interaction state (drag, hover, refs) in refs so pointer moves stay cheap.

- **Tray pointer down** selects the slot, captures the pointer, and records drag start/movement. A click without movement toggles selection; a drag over the stage updates the ghost; pointer up on a valid ghost places the piece; dropping outside deselects; dropping on an invalid board spot keeps the piece selected for adjustment.
- **Click-to-place** selects a piece (`pointerdown` on the tray) and places on `pointerup` over the stage, computing the ghost anchor from the pointer event directly so a tap needs no prior hover.
- **Keyboard-only play** — pressing **1, 2 or 3** (or Tab to a tray piece and pressing Enter/Space) selects that piece, moves focus to the board stage, and starts a keyboard cursor centred on the board (or at the last hovered anchor, clamped to bounds). Arrow keys move the ghost preview, Enter/Space places, Escape cancels. The cursor is reset after each placement, so the next piece starts centred. A dedicated `aria-live` region announces the cursor position/validity and move results.
- **Escape** cancels an active piece or closes the top dialog. Dialogs capture the opener before moving focus, trap Tab inside (`[data-autofocus]` chooses the initial control), and restore focus to the opener when they close.
- When `engine.place` succeeds, the component updates the board instancing, spawns shatter/beam effects for clears, refreshes the snapshot, updates the stored best score, shows the floating score/`Combo ×n`/`Streak ×n` tags, updates the live region, plays synthesized audio, bumps the rack key on refill (CSS entry animation), and schedules the game-over dialog after `820 ms` so the shatter can finish.
- When the game ends, interactions are blocked immediately (engine `gameOver` flag); the modal's **Play again** resets the engine in place without reloading the scene, and **Back to arcade** triggers the `onExit` callback.

The best score is updated after every placement through `applyBest` (localStorage + ref + state), and `initialBestRef` holds the value at the start of the current game. That lets the UI show “New best” during a run and “New personal best!” on the game-over modal while knowing what was actually beaten. On the first-ever game (`initialBest === 0`), the in-game score badge stays hidden to avoid celebrating every first point; the game-over modal still marks a new best.

## Sound (`audio.ts`)

`BlocksSound` lazily creates an `AudioContext` on the first user gesture, routes voices through a master gain and a `DynamicsCompressor`, and synthesises every cue: select/deselect blips, placement thump + click, clear arpeggio (length scales with units and streak), combo/streak sparkle layers, invalid buzz, rack chime, game-over descent, and new-best fanfare. Noise comes from a cached white-noise buffer through a high-pass filter. Muting ramps the master gain and persists to `cazh:sound`.

## Build and asset pipelines

| Pipeline | Entry | Output |
| --- | --- | --- |
| Blood engine | `scripts/build-engines.mjs` → `blood build <entry> --target wasm32-unknown-unknown --emit cdylib` | `public/engines/<dir>.wasm` |
| Blood tests | `scripts/test-engines.mjs` → `blood test --all-reaching` | exit status |
| 3D assets | Baku session `cazh-assets`, scripts in `assets/baku/` | `public/models/*.glb`, previews, `.blend` sources |
| Frontend | Vite 8 + React 19 + TypeScript; game screens using `loadComponent` are code-split | `dist/` |

`bun run dev` and `bun run build` both rebuild the engine first. The compiled `blocks.wasm` is committed alongside the source for convenience, but `public/engines/` is generated by the build script. The asset rebuild is intentionally manual (Baku/Blender), not part of `bun run build`.

## Testing strategy

- **Blood native tests** (`engine/blocks/blocks_tests.blood`, 18 tests) exercise the pure engine without a browser: reset/determinism, shape table validity, all rows/columns/boxes, overlapping clears, combo and streak formulas, refill guarantees, game over, invalid placement purity, and a multi-seed fuzz invariant test.
- **Vitest** (`src/**/*.test.ts`, `tests/unit/`, 21 tests) covers pure mask/placement helpers, the cover-art pattern (it must not depict completed units), four raw-WASM scenarios against `public/engines/blocks.wasm` (boot, column clear, double combo, complete naive run), two `board_base.glb` contract checks (45/36 alternating pad vertices in checkerboard 3×3 boxes, no inner brass divider bars, bounds/pivot intact), and four `new:game` scaffolder checks run in a throwaway directory (generated files and `loadComponent`, readable names, tricky-title escaping, slug validation/duplicate refusal).
- **Playwright** (`tests/*.spec.ts`, 15 tests) launches Chromium with SwiftShader WebGL and drives the real app. An independent `BlocksOracle` holds the same-WASM state in Node, picks moves, and compares the DOM HUD after each move. Tests cover the landing/shelf, best-score persistence, line clears, rack cycling, combo, streak, drag-and-drop, rejected drops, Escape, keyboard-only placement, restart confirmation, help dialog focus handling, full game-over flow (including landscape modal scrolling), the engine 404 error card, mute persistence, not-found routing, and phone touch placement.
- **Typecheck** includes tests and config, so helper drift is caught at compile time where possible. Camera constants shared by renderer and test helper are deliberately duplicated with a comment; changing them requires updating both.

## Deliberate constraints

- No state persistence for in-progress games: a reload starts a fresh round (best score is kept). Simplifies the engine state to a single flat struct and avoids stale-version restore bugs while the game is evolving.
- No piece rotation: shapes are fixed polyominoes, matching the Blockudoku-style rules the game is based on. Adding rotation would mean storing an orientation on `RackPiece` and updating both renderer ghost logic and scoring tests.
- WebGL is required for Blocks. The engine and the rest of the platform still load without it; a renderer failure shows a clear error card with a retry button.
- Assets are procedural/solid-material; there are no baked texture maps yet, keeping the GLB pack under 1 MB and load times short.
