# cazh

**Small games. One more go.**

cazh is a growing shelf of pick-up-and-play browser games. Two games are live: **Blocks** — a tactile 9×9 puzzler with 38 shapes, combo and streak scoring, and glossy 3D tiles that shatter when you clear a line — and **Fruit Merge** — a 2D physics merger where flat-design fruit combine into bigger fruit inside a bright, sunny jar.

![cazh landing page](docs/screenshots/home.png)

![The cazh shelf with Blocks and Fruit Merge](docs/screenshots/shelf.png)

| Blocks | Fruit Merge | Clear + streak |
| --- | --- | --- |
| ![Blocks game screen](docs/screenshots/game.png) | ![Fruit Merge game screen](docs/screenshots/fruit-merge.png) | ![Clearing a line and building a streak](docs/screenshots/clear-streak.png) |
| ![A 5-long bar preview clamped to the bottom-left edge](docs/screenshots/blocks-5bar-hover.png) | <img src="docs/screenshots/fruit-merge-mobile.png" width="210" alt="Fruit Merge on a phone" /> | <img src="docs/screenshots/mobile-game.png" width="210" alt="Blocks on a phone" /> |

Built with **Blood → WebAssembly** for game rules and physics, **Three.js** for the Blocks board, **Canvas 2D** for Fruit Merge’s 2D-with-depth look, and 3D assets for Blocks sculpted and exported with **Baku** (Blender 5.3).

---

## What's in the box

- **The cazh arcade** — a landing page and auto-discovering game shelf (`src/platform/`). Every folder in `src/games/` that exports a `GameDefinition` becomes a playable, listed game. Adding the next one is one command: `bun run new:game <slug>`.
- **Blocks** — the first complete game:
  - 9×9 board arranged as nine 3×3 boxes, grouped by alternating dark pad grays (a subtle checkerboard) instead of divider borders.
  - Three pieces per hand, drawn from a weighted pool of **38 shapes**: 34 classic polyominoes (most within 3×3) plus **horizontal and vertical 4-cell and 5-cell straight bars**. Shapes live in a 5×5 bit-mask grid. Pieces are placed on empty cells (no rotation, Blockudoku-style).
  - The placement preview clamps to the nearest in-bounds anchor when hovering near an edge, so the piece stays visible at the closest legal spot (valid or blocked) instead of disappearing.
  - While a piece is hovered or moved with the keyboard, any rows, columns, or 3×3 boxes it would complete are highlighted in place — one unit or several combo matches at once.
  - Completing any full 9-cell **row**, 9-cell **column**, or 3×3 **box** clears it. Rows, columns and boxes can overlap in one move; overlapping cells are only counted once.
  - **Combo**: two or more units completed in the same placement.
  - **Streak**: clears on back-to-back placements. A non-clearing placement resets the streak.
  - Cleared tiles burst into faceted shards, spin, and drop out of view with camera punch and additive light beams.
  - Sound is synthesised with WebAudio (no audio files); mute preference and best score are saved locally.
  - Works with mouse drag-and-drop, click/tap piece → click/tap square, touch, and a full keyboard path: Tab to a piece or press 1–3, arrows move the preview, Enter/Space places, Esc puts it back.
- **Fruit Merge** — the second complete game:
  - A borderless rounded 2D vertical jar (400×560) rendered in Canvas 2D with flat, solid-colour, face-having fruit, crisp outlines and hard flat shadows — 2D gameplay with a 3D-feeling jar.
  - Drop one of the three smallest fruits (Cherry, Strawberry, Grape) from the top; identical fruits merge into the next bigger fruit when they touch. Chain reactions pause briefly between stages so each intermediate fruit is visible. The ladder runs Cherry → Strawberry → Grape → Orange → Apple → Pear → Peach → Watermelon.
  - Fruit rolls with real rotational dynamics: mass and moment of inertia scale with size, contact friction turns sliding into spinning, heavier fruit shoves lighter fruit aside, and faces/patterns rotate as fruit rolls.
  - Bigger merges pay more (10, 20, 40, 80, 160, 320, 640) and two Watermelons pop for +1,000. Resting fruit above the limit line for 2.5 seconds ends the round.
  - Aim with mouse/touch or ←/→, drop with click/tap/Space/Enter; short drop cooldown buffers one queued tap; procedural sound, saved best score, help and restart dialogs.
  - **Physics lab dev tool** (`#/play/fruit-merge?dev=1`) — live sliders for gravity, solver iterations, position correction, restitution, friction, static grip, damping, speed limits and merge impulses, plus auto-drop, reset jar, reset defaults and copy-values.
- **Two Blood WASM engines** — `engine/blocks/` (rules, scoring, rack, clearing) and `engine/fruit-merge/` (fixed-step 2D circle physics, merging, overflow, scoring, live-tunable physics parameters). The frontends never reimplement rules; each engine is fully tested natively and compiled to `public/engines/*.wasm`.
- **Baku asset pipeline** (`assets/baku/`) — `.blend` source, Psychoscript rebuild scripts, preview renders, and verification reports for every Blocks GLB in `public/models/`.

---

## Quick start

Prerequisites for this machine:

- [Bun](https://bun.sh) (dependencies and scripts)
- [Blood](https://github.com/anomalyco/blood) `0.0.25` on `PATH` with Clang 16+ (the WASM engine build uses `blood build … --target wasm32-unknown-unknown`)
- A browser with WebGL (Blocks) and Canvas 2D (Fruit Merge)

```sh
cd /home/ronin/Projects/cazh
bun install
bun run dev          # builds both Blood engines, then serves http://127.0.0.1:4173
```

Production build and local preview:

```sh
bun run build        # rebuilds engines + typechecks + vite build -> dist/
bun run preview      # serves dist/ on http://127.0.0.1:4173
```

The app uses hash routing (`#/`, `#/play/blocks`, `#/play/fruit-merge`) and Vite's relative `base: './'`, so `dist/` can be served from any static host or subfolder.

### Useful commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Build `public/engines/*.wasm`, start Vite dev server |
| `bun run build` | Engine build, `tsc --noEmit`, production Vite bundle |
| `bun run preview` | Serve the production bundle |
| `bun run engine:build` | Rebuild every `engine/<id>/` Blood package to `public/engines/<id>.wasm` |
| `bun run engine:test` | Run native `blood test --all-reaching` in every engine |
| `bun run test` | Vitest unit tests (helpers, WASM ABIs, asset contracts, covers, scaffolder) |
| `bun run test:e2e` | Playwright browser tests (starts/reuses the dev server) |
| `bun run typecheck` | TypeScript check, including tests |
| `bun run new:game <slug> --title "Title"` | Scaffold a new game module + Blood engine + shelf entry |
| `bun run verify` | Engine tests + unit tests + typecheck + browser tests + production build |

To replay a specific game, add `?seed=<number>` to the game hash, e.g. `http://127.0.0.1:4173/#/play/blocks?seed=1` or `#/play/fruit-merge?seed=2`. Both engines are deterministic for a seed; tests use seed URLs plus independent Node-side WASM oracles. Add `?dev=1` to Fruit Merge (`#/play/fruit-merge?dev=1`) to open the live physics dev panel.

---

## Blocks rules & scoring

The board is 9×9, visually grouped as nine 3×3 boxes. Each turn you have three pieces. A piece must fit entirely inside the board on empty cells; it cannot be rotated. A used slot stays empty until all three pieces have been placed, then the rack refills. When refilling, the engine guarantees at least one piece fits if any piece could fit; the game ends when no remaining piece can be placed.

After a valid placement:

1. Every completed row, column, and 3×3 box is found.
2. All cells belonging to at least one completed unit are cleared (a cell at the intersection of two cleared units is counted once).
3. Points are awarded:

| Component | Points |
| --- | ---: |
| Placement bonus | `+1` per tile placed |
| Cleared-cell bonus | `+10` per unique cleared tile |
| Line / box bonus | `+100` per completed row, column, or 3×3 box |
| Combo bonus | `50 × n × (n − 1)` when `n ≥ 2` units clear in one placement |
| Streak bonus | `100 × (n − 1)` when `n ≥ 2` consecutive placements have cleared |

So a single row cleared by a 1×1 dot pays `1 + 90 + 100 = 191`. Clearing a row and column together with a dot at their intersection pays `1 + 170 + 200 (lines) + 100 (combo) = 471`. A second consecutive single-row clear with a 2-cell piece pays `2 + 90 + 100 + 100 (streak) = 292`.

The exact ABI, state fields, scoring rules, shape set weights, and test requirements are documented in [`docs/ENGINE_SPEC.md`](docs/ENGINE_SPEC.md).

---

## Fruit Merge rules & scoring

The jar is 400×560 units with walls at both sides, a floor, rounded bottom corners (radius 36), and an overflow line 92 units below the top. Fruit collision follows the rounded jar, so fruit dropped along an edge rolls out of the curved corners onto the floor.

- Only Cherry, Strawberry and Grape are dropped from the top (weighted 50 / 32 / 18); bigger fruit only exists through merging.
- When two fruits of the same tier touch, they merge into the next tier up at their midpoint, with a small upward pop. Bigger fruits are heavier and wider.
- Merging into tier 1..7 awards `10, 20, 40, 80, 160, 320, 640` points respectively. Two Watermelons (tier 7) touching pop away for `+1,000` instead of merging further.
- A fruit older than 0.75 s whose top is above the overflow line starts the danger timer; if any fruit remains there for 2.5 s, the round ends. Clearing the line resets the timer.
- Physics runs at a fixed 120 Hz step in WASM with the tuned feel: gravity 990, 12 solver iterations, mass ∝ r², disk rotational inertia, Coulomb contact friction (pair 0.19, wall 0.45, floor 0.40) plus a wide static-friction grip (0.77, slip speeds under 260 u/s) that stops piles creeping, lively pair restitution 0.55, strong spin/roll damping, a 700 u/s speed cap and a lively merge pop (bounce 190, max 720). All 21 solver/physics values can be tuned live through the dev panel and engine ABI. The same seed + drops replay identically.
- ABI: state size, reset, step, drop, canDrop, fruit getters, totals, danger, tier radii/count and a batch-swapped event queue for merge popups/audio. See `engine/fruit-merge/fruit_merge.blood` and `docs/architecture.md`.

---

## Architecture at a glance

```text
┌──────────────────────────── Browser (apps in src/) ────────────────────────────┐
│  React platform shell  ──►  game registry (src/platform/registry.ts)           │
│    • hash routes #/ , #/play/:id      • shelf, hero, dialogs, local best score │
│                                                                                │
│  src/games/blocks/                                                             │
│    index.ts       GameDefinition (auto-discovered by import.meta.glob)         │
│    BlocksGame.tsx React HUD, input state machine, tray, dialogs, sound         │
│    engine.ts      typed C-ABI bridge to the WASM module                        │
│    renderer.ts    Three.js scene: GLB board, instanced tiles, ghosts, shards    │
│    audio.ts       procedural WebAudio synth                                    │
│    BlocksCover.tsx CSS/HTML shelf art (hero / card / mini variants)            │
└───────────────────────────────┬────────────────────────────────────────────────┘
                                │ wasm linear memory + scalar C ABI
┌───────────────────────────────▼────────────────────────────────────────────────┐
│  engine/blocks/ (Blood package, 38 shapes incl. 4/5 bars, pure rules)           │
│    blocks.blood + blocks_tests.blood                                           │
│       └─ compiled by `blood build --target wasm32-unknown-unknown` ──►          │
│          public/engines/blocks.wasm                                             │
└────────────────────────────────────────────────────────────────────────────────┘
                                │ GLTFLoader
┌───────────────────────────────▼────────────────────────────────────────────────┐
│  public/models/  board_base.glb · tile.glb · shard.glb · shard_alt.glb          │
│    authored in assets/baku/cazh_assets.blend via Baku scripts, verified         │
└────────────────────────────────────────────────────────────────────────────────┘

Fruit Merge follows the same pattern in 2D:
┌──────────────────── src/games/fruit-merge/ (Canvas 2D) ────────────────────────┐
│  FruitMerge.tsx  HUD, input, queue buffer, best score, dialogs                 │
│  renderer.ts     flat solid-colour fruit, jar rim, aim preview, particles       │
│  engine.ts       typed bridge to engine/fruit-merge/fruit_merge.blood           │
└───────────────────────────────┬────────────────────────────────────────────────┘
                                │ wasm linear memory + scalar C ABI (f32/i32)
                    public/engines/fruit-merge.wasm (fixed-step 120 Hz physics)
```

- **One state pointer, no global mutable state.** Each host allocates its engine state once in WASM memory (`blood_alloc(state_size, 8)`) and passes the pointer to every export. Blocks state is 276 bytes, Fruit Merge state 8,236 bytes. Engines are deterministic for a seed; `engine.ts` files only marshal numbers, and test oracles (`tests/helpers/blocks-oracle.ts`, `fruit-oracle.ts`) load the same WASM directly in Node to verify browser behavior.
- **Rendering is separate from rules.** `BoardRenderer` owns the Three.js scene and exposes `setBoard`, `setGhost`, `spawnClear`, `pickAnchor`, and `clearEffects`. React drives it from engine snapshots. Tiles and shards are `InstancedMesh`es; clear effects use analytic ballistic motion (no physics engine) plus temporary plane beams and a decaying camera shake.
- **The shelf is a convention, not a list.** `registry.ts` uses `import.meta.glob('../games/*/index.ts', { eager: true })` for lightweight manifests and shelf art, sorts by `order`, and treats the first live game as the featured hero. Extra live games (Fruit Merge is `order: 2`) render automatically under “More on the shelf”. Heavy game screens use `loadComponent` dynamic imports, so Blocks/Three.js and Fruit Merge load on demand as separate chunks.
- **Local-first platform.** No backend, accounts, or tracking. Best scores live in `localStorage` under each game's `bestKey`; sound preference is shared at `cazh:sound`.

More detail: [`docs/architecture.md`](docs/architecture.md) and [`docs/adding-a-game.md`](docs/adding-a-game.md).

---

## Project layout

```text
cazh/
├── index.html                  Vite entry
├── src/
│   ├── main.tsx, App.tsx       fonts, global CSS, hash routing, featured game
│   ├── platform/               registry, game types, Brand, icons, storage, shelf, not-found
│   ├── styles/                 global tokens/reset + landing page styles
│   └── games/
│       ├── blocks/             Blocks: UI, ABI bridge, Three renderer, audio, cover, tests
│       └── fruit-merge/        Fruit Merge: UI, ABI bridge, Canvas 2D renderer, audio, cover
├── engine/
│   ├── blocks/                 Blood package: blocks.blood + tests + manifest (38 shapes)
│   └── fruit-merge/            Blood package: fruit_merge.blood + tests + manifest (physics)
├── assets/baku/                Baku source .blend, Psychoscript, verification, preview renders
├── public/
│   ├── engines/*.wasm          compiled engines (rebuilt by `bun run engine:build`)
│   ├── models/*.glb            exported Baku assets loaded at runtime
│   └── favicon.svg
├── scripts/
│   ├── build-engines.mjs       compile every engine/<id>/ to public/engines/<id>.wasm
│   ├── test-engines.mjs        run every engine's Blood tests
│   └── new-game.mjs            scaffold a new game module + engine + shelf entry
├── tests/
│   ├── helpers/                Blocks + Fruit Merge WASM oracles, camera/picking helpers
│   ├── unit/                   engine ABI, board GLB contract, new-game scaffolder tests
│   ├── landing.spec.ts         shelf/hero/best-score/mobile tests
│   ├── blocks.spec.ts          gameplay, combo, streak, drag, 5-bars/edge clamp, dialogs
│   ├── fruit-merge.spec.ts     shelf, drop/merge, keyboard, restart, phone touch, best score
│   └── mobile.spec.ts          Blocks touch/tap flow on a 390×844 phone viewport
├── docs/                       architecture, adding games, engine spec, screenshots
├── vite.config.ts, vitest.config.ts, playwright.config.ts, tsconfig.json
└── package.json, bun.lock
```

---

## Testing

```sh
bun run engine:test    # 53 Blood tests: Blocks 21 + Fruit Merge 32 (rules, scoring, physics, fuzz)
bun run test           # 40 Vitest tests: helpers, WASM ABIs, asset contracts, covers, scaffolder
bun run test:e2e       # 22 Playwright tests in headless Chromium
bun run typecheck
bun run build
```

The browser suite covers: landing → game navigation, best-score persistence, deterministic Blocks line clears, rack cycling, combo and streak payout UI, drag-and-drop, rejected invalid drops, Escape-to-cancel, keyboard-only play, restart confirmation, help dialog focus trapping/restoration, a complete 14-move game to game over with new-best modal (including landscape-phone scrolling), the engine-load error state, mute persistence, not-found routing, 4/5-long bar rendering and edge-clamped 5-bar placement, mobile no-overflow layouts, touch placement for both games, Fruit Merge shelf launch, dropping two cherries into a Strawberry (+10), Fruit Merge keyboard aiming/dropping, the `?dev=1` physics panel, restart confirmation and saved best score.

Vitest additionally parses the shipped `board_base.glb` to assert that the 3×3 grouping uses alternating pad materials (45 light / 36 dark pads in checkerboard boxes) and that the brass material is only on the outer rim inlay. Raw-WASM tests cover the Blocks 4/5-bar pool, a Blocks combo, Fruit Merge's cooldown/merge event/rounded-corner containment, a full overflow to game over, and the physics dev-panel metadata matching engine defaults.

Playwright uses a cached Chromium if present (`PLAYWRIGHT_CHROMIUM_EXECUTABLE` overrides it); on a new machine run `bunx playwright install chromium` once.

---

## 3D assets with Baku

![Baku-rendered Blocks board and tiles](assets/baku/renders/hero_board.png)

All game 3D assets were modelled in Blender 5.3 through **Baku** (session `cazh-assets`) and exported to `public/models/`:

| Asset | Role | Y-up dimensions | Tris |
| --- | --- | --- | ---: |
| `board_base.glb` | Aubergine tabletop with 81 socket pads in alternating 3×3 grays (checkerboard), brass rim inlay, no divider bars | 6.84 × 0.444 × 6.84 | 12,456 |
| `tile.glb` | Glossy rounded-resin hero tile, bottom-centre pivot | 0.60 × 0.38 × 0.60 | 1,368 |
| `shard.glb` | Elongated crystal splinter for shatter FX | 0.235 × 0.127 × 0.126 | 212 |
| `shard_alt.glb` | Broad cleaved crystal chunk for shatter FX | 0.182 × 0.121 × 0.167 | 144 |

- Source scene: `assets/baku/cazh_assets.blend`; preview staging: `cazh_preview.blend`.
- Rebuild scripts: `build_cazh_assets.js`, `render_previews.js`; independent GLB verification: `verify_glb.mjs` → `glb_verification.json`.
- Full dimensions, pivot conventions, material notes, and rebuild commands: [`assets/baku/README.md`](assets/baku/README.md).
- Runtime asset origin: tiles sit at `y = 0.012` on cell centres `((col − 4) × 0.66, (row − 4) × 0.66)`, tiles are tinted through a single `MeshPhysicalMaterial` (`instanceColor`), and cleared tiles are replaced by instanced shards using the same palette.

---

## Adding the next game

```sh
bun run new:game word-hop --title "Word Hop"
bun run engine:build
bun run dev
```

That creates a placeholder game screen, cover art, auto-discovered shelf entry, and a starter Blood engine. Replace the placeholder with your real rules and screen. Step-by-step guidance and the full game contract live in [`docs/adding-a-game.md`](docs/adding-a-game.md).

---

## Scope & possible next steps

cazh currently ships two complete games (Blocks and Fruit Merge) and the same tested path for adding more. Deliberate non-goals for now: accounts/cloud leaderboards, online multiplayer, saved mid-game state, piece rotation, and PWA/offline install. Natural next steps are more casual games on the shelf, daily seeded challenges (both engines are already deterministic per seed), and a global best-score backend.
