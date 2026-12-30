# Architecture

cazh is split into three layers that can evolve independently:

1. **Platform shell** — routing, shelf discovery, shared visual language, storage.
2. **A game module** — everything specific to one casual game, colocated under `src/games/<id>/`.
3. **Per-game Blood engine** — deterministic rules compiled to a standalone `.wasm` module.

Blocks (the first game) has a Baku asset pack under `assets/baku/`; Fruit Merge (the second) is a 2D Canvas game with a Blood physics engine.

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

Shapes are 25-bit masks over a 5×5 grid (`bit = dy * 5 + dx`). Indices 0..33 are the original polyominoes (3×3 masks re-encoded into the 5-wide grid); indices 34..37 are the straight **I4/I5 bars** in both orientations (masks 15, 33825, 31, 1082401; weights 3, 3, 2, 2). `NUM_SHAPES = 38`, `TOTAL_WEIGHT = 105`.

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
- **Match preview** — for a valid anchor, `previewMatches` (preview-only mirror of the clear rule) predicts the completed rows, columns and 3×3 boxes and passes their masks to `setMatchPreview` along with the active piece's colour. Every matched tile turns solid opaque piece colour and lifts slightly, with no overlay borders or transparent beams; all matches highlight together for combos, and the preview clears the moment the pointer leaves or the piece is placed. The same masks are published on the board stage's `data-match-*` attributes for tests, and keyboard announcements mention how many matches the placement would clear.
- **Shatter** — `spawnClear` receives the cleared cell indexes and their pre-clear colours. For each cell it spawns 4–6 instanced shards (two crystal variants) with random offsets, outward/upward velocities, and tumble angular velocities. Gravity is integrated with a clamped `dt`; shards are culled below `y = −4.8` or at end of life. Two `InstancedMesh` pools (512 each) render them with `instanceColor`.
- **Beams and punch** — completed rows/columns get additive plane beams; completed boxes get a soft flat glow; a short decaying camera shake scales with unit count and streak. All temporary resources are disposed as they expire. When `prefers-reduced-motion: reduce` matches, the shake is skipped and clear effects keep the shatter readable with fewer, slower, lower-launch shards.
- **Picking** — `pickAnchor(clientX, clientY, w, h)` converts a pointer position into a top-left anchor using the same camera constants as `resize()`. For 4- and 5-long pieces the anchor is based on the bounding-box centre; `updateHover` then **clamps the anchor** to `0..(9−height)` / `0..(9−width)` so hovering near or past an edge keeps the ghost visible at the nearest in-bounds spot (green when it fits, red when blocked) instead of hiding it. Clicks use the same clamp. The Playwright helper mirrors the camera constants to compute clicks precisely; if the camera framing or cell pitch changes, update both `renderer.ts` and `tests/helpers/ui.ts`.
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

## Fruit Merge engine & 2D renderer

`engine/fruit-merge/fruit_merge.blood` (package `fruit_merge`, 8,236-byte state) owns all gameplay physics and rules. The ABI uses `u32`/`f32` scalars and the same host-owned pointer pattern as Blocks:

- `cazh_fruit_state_size()`, `reset(g, seed_lo, seed_hi)`, `step(g)`, `drop(g, x) -> u32`, `can_drop(g)`.
- Fruit list getters (`count`, `fruit_x/y/radius/tier`, `fruit_spin`, `fruit_angle`), totals (`score`, `best_tier`, `merges`, `current`, `next`, `dropped`, `game_over`, `danger`), `tier_count`, `tier_radius`.
- A batch-swapped event queue (`poll_events` then `event_x/y/tier/kind`) for merge/pop visuals and sound.
- Live physics tuning (`param_count`, `param_get(g, id)`, `param_set(g, id, value)`, `params_reset(g)`) covering 21 values: gravity, solver iterations, positional correction, pair/wall/floor restitution, rest velocity, pair/wall/floor friction, pair static grip and slip speed, air/spin/roll damping, rest roll speed, speed/spin limits, and merge bounce/max speed/max spin. Defaults are initialised lazily and survive `reset`; `params_reset` restores them.

Simulation details:

- Fixed 120 Hz step; gravity 990 u/s² applied before position updates; 12 iterations of pairwise circle collision resolution per step with 0.75 positional correction. Each disk has mass proportional to area (`r²`) and rotational inertia `I = ½ m r²`; contact friction is Coulomb-clamped and couples linear and angular velocity, so fruit slides briefly then rolls across the floor, walls and other fruit. A wide static-friction grip absorbs slow tangential slip (`< 260 u/s`) between touching fruit so piles under pressure do not creep. Restitution is bouncy (pair 0.55, wall 0.34, floor 0.20), with light Coulomb contact friction (pair 0.19, wall 0.45, floor 0.40), static grip 0.77, strong spin/roll damping (0.887/0.898), a 700 u/s speed cap, grounded sleep below 7 u/s and merge pops that bounce at 190 u/s (capped at 720) with up to 30 rad/s spin — the default profile chosen through the live dev panel.
- Board 400×560 with rounded bottom corners (radius 36, open top); fruit centres are constrained to the eroded rounded rectangle so edge-dropped fruit rolls out of the corners onto the floor. Overflow line at y=92. 8 tiers with radii `[15, 20, 26, 33, 41, 50, 60, 72]`. Only tiers 0..2 spawn (weights 50/32/18); `current` is the held fruit, `next` is shown in the top bar. `drop` spawns at `y = -r` (clamped x), advances the queue and starts a 48-tick cooldown. `best_tier` is the highest tier ever present (including spawns); the UI separately tracks the highest tier *created by a merge* via events so “Best fruit” never shows a spawned Grape before the player has actually merged anything.
- Identical tiers within 0.5 units of contact merge into a new fruit one tier up at the midpoint with the average parent velocity plus a small upward kick, mean orientation, angular-momentum-scaled spin (`(r_old/r_new)^4`) and a fresh 0.75 s overflow grace. Merging into tier n pays `2^(n-1) * 10`; two tier-7 Watermelons both vanish, emit a `kind=1` event and pay 1,000. A newly merged fruit is held for 12 ticks (0.1 s) before it can merge again; if it already touches a same-tier partner, the pair is linked, stays in contact (inelastic, no merge pop) during the delay, and merges after it — so chain reactions show each intermediate fruit stage by stage.
- Overflow: any fruit older than 0.75 s whose top is above y=92 accumulates the danger timer; the timer resets when the line is clear and game over fires at 300 ticks (2.5 s). After game over the engine is frozen and drops are rejected.

`src/games/fruit-merge/engine.ts` is the typed bridge, exposing `tierRadii` read once at load, `snapshot()`/`pollEvents()`, and `paramCount()/getParam()/setParam()/resetParams()`. `renderer.ts` is a pure Canvas 2D class:

- Engine coordinates (400×560) are mapped onto a DPR-aware canvas. The jar interior is clipped directly to a borderless rounded rectangle (36-unit corner radius), so the pastel sky and fruit reach the edge. No WebGL or Three.js is loaded for this game.
- `drawFruit` draws each fruit in a flat vector style: solid base disc with a solid darker crescent and crisp outline, hard flat offset shadow, clipped flat patterns (seeds, stripes, citrus dimples, peach crease, leaf/stem), and a bigger, cuter face with sparkly eyes and rosy cheeks — no gradients, specular highlights or rim light. Surface patterns, stem/leaf and face rotate with the engine's `angle`, so rolling reads clearly; the Next preview, badge and ladder icons use angle 0 so every fruit looks consistent.
- The jar draws a clean, happy pastel sky backdrop with a flat sun and clouds, a borderless rounded silhouette, dashed limit pill (animated DANGER state when the overflow timer is running), aim guide, held fruit preview, settled fruits, merge rings, sparkle particles and floating score numbers. No external images or 3D assets are used.
- Input/loop: `FruitMerge.tsx` runs the engine at a fixed step with an accumulator, polls events each frame, updates React HUD state only when values change, and tracks the best merged tier. Pointer aim/drop and keyboard ←/→/Space/Enter/↓ are both supported. A click/tap during the 0.4 s drop cooldown sets a single pending drop that fires as soon as the engine is ready. Reduced-motion preferences are respected by CSS and the score count-up.
- Physics dev panel: visiting `#/play/fruit-merge?dev=1` mounts `PhysicsDevPanel` (metadata in `physicsParams.ts`), a fixed live-tuning panel with sliders for all 21 engine parameters, auto-drop and reset-jar helpers, reset-defaults and copy-values actions. Values apply immediately through the engine ABI and persist in `localStorage` (`cazh:fruit-merge:physics-dev`) only while dev mode is active.

Shared platform UI added for Fruit Merge lives in `src/platform/Dialog.tsx` (focus trap/restore, `[data-autofocus]`, backdrop close); Blocks has its own equivalent dialog.

## Build and asset pipelines

| Pipeline | Entry | Output |
| --- | --- | --- |
| Blood engine | `scripts/build-engines.mjs` → `blood build <entry> --target wasm32-unknown-unknown --emit cdylib` | `public/engines/<dir>.wasm` |
| Blood tests | `scripts/test-engines.mjs` → `blood test --all-reaching` | exit status |
| 3D assets | Baku session `cazh-assets`, scripts in `assets/baku/` | `public/models/*.glb`, previews, `.blend` sources |
| Frontend | Vite 8 + React 19 + TypeScript; game screens using `loadComponent` are code-split | `dist/` |

`bun run dev` and `bun run build` both rebuild every engine first (`blocks.wasm` and `fruit-merge.wasm`). The compiled engines are committed alongside the source for convenience, but `public/engines/` is generated by the build script. The asset rebuild is intentionally manual (Baku/Blender), not part of `bun run build`.

## Testing strategy

- **Blood native tests** — 53 tests across two engines:
  - `engine/blocks/blocks_tests.blood` (21): reset/determinism, 38-shape table validity and 5×5 masks, 4/5-bar placement and clears, all rows/columns/boxes, overlapping clears, combo and streak formulas, refill guarantees, game over, invalid placement purity, and multi-seed fuzz invariants.
  - `engine/fruit-merge/fruit_merge_tests.blood` (32): tier table/spawn weights, deterministic queue, drop clamping/cooldown, fall/wall/floor containment, rounded-corner bounce/rollout, sliding-to-rolling friction, heavier-vs-lighter momentum transfer, live physics param defaults/clamps/reset and static grip slip removal, identical-only merges at midpoint, every merge-tier score, tier-7 pop, 3-/4-fruit chains, overflow timing/reset, game-over freeze, event polling, 96-fruit density, replay determinism and fuzz invariants.
- **Vitest** (`src/**/*.test.ts`, `tests/unit/`, 40 tests) covers Blocks mask/placement helpers (including 4/5 bars), Fruit Merge catalog/scoring/aim clamping, cover-art patterns for both games, raw-WASM Blocks scenarios (boot, seed-1 line clear, 4/5-bar pool, combo, naive game over), raw-WASM Fruit Merge scenarios (boot/radii, physics param metadata/defaults, cooldown + cherry→strawberry merge/event, spawn clamping and rounded-corner rollout, full overflow to game over/freeze), two `board_base.glb` contract checks (45/36 alternating pad vertices in checkerboard 3×3 boxes, no inner brass divider bars, bounds intact), and four `new:game` scaffolder checks.
- **Playwright** (`tests/*.spec.ts`, 22 tests) launches Chromium with SwiftShader WebGL and drives the real app. Independent Node-side oracles (`BlocksOracle`, `FruitOracle`) hold the same-WASM state and validate outcomes. Coverage: landing/shelf (including the auto-added Fruit Merge card), best-score persistence for both games, Blocks line clears/rack/combo/streak/drag/drop rejection/Escape/keyboard placement/5-bar edge clamping/restart/help focus/game-over modal + landscape scroll/error card/mute/not-found/phone touch, and Fruit Merge drop+merge (+10), queued fast second tap, keyboard aiming/drop, the `?dev=1` physics panel, help focus trap, restart confirm, phone touch and no-overflow layout.
- **Typecheck** includes tests and config, so helper drift is caught at compile time where possible. Camera constants shared by renderer and test helper are deliberately duplicated with a comment; changing them requires updating both.

## Deliberate constraints

- No state persistence for in-progress games: a reload starts a fresh round (best score is kept). Simplifies the engine state to a single flat struct and avoids stale-version restore bugs while the game is evolving.
- No piece rotation: shapes are fixed polyominoes, matching the Blockudoku-style rules the game is based on. Adding rotation would mean storing an orientation on `RackPiece` and updating both renderer ghost logic and scoring tests.
- WebGL is required for Blocks; Fruit Merge uses Canvas 2D and also works when WebGL is unavailable. The engines and the rest of the platform still load without WebGL; renderer/engine failures show a clear error card with a retry button.
- Assets are procedural/solid-material; there are no baked texture maps yet, keeping the GLB pack under 1 MB and load times short.
