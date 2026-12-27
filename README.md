# cazh

**Small games. One more go.**

cazh is a growing shelf of pick-up-and-play browser games. The first game is **Blocks** — a tactile 9×9 puzzler with three shapes, combo and streak scoring, and glossy 3D tiles that shatter and fall away when you clear a line.

![cazh landing page](docs/screenshots/home.png)

| Blocks | Clear + streak | On a phone |
| --- | --- | --- |
| ![Blocks game screen](docs/screenshots/game.png) | ![Clearing a line and building a streak](docs/screenshots/clear-streak.png) | <img src="docs/screenshots/mobile-game.png" width="190" alt="Blocks on a phone" /> |

Built with **Blood → WebAssembly** for game rules, **Three.js** for the 3D board, and 3D assets sculpted and exported with **Baku** (Blender 5.3).

---

## What's in the box

- **The cazh arcade** — a landing page and auto-discovering game shelf (`src/platform/`). Every folder in `src/games/` that exports a `GameDefinition` becomes a playable, listed game. Adding the next one is one command: `bun run new:game <slug>`.
- **Blocks** — the first complete game:
  - 9×9 board arranged as nine 3×3 boxes, grouped by alternating dark pad grays (a subtle checkerboard) instead of divider borders.
  - Three polyomino pieces per hand, drawn from a curated set of 34 shapes that fit in 3×3. Pieces are placed on empty cells (no rotation, Blockudoku-style).
  - Completing any full 9-cell **row**, 9-cell **column**, or 3×3 **box** clears it. Rows, columns and boxes can overlap in one move; overlapping cells are only counted once.
  - **Combo**: two or more units completed in the same placement.
  - **Streak**: clears on back-to-back placements. A non-clearing placement resets the streak.
  - Cleared tiles burst into faceted shards, spin, and drop out of view with camera punch and additive light beams.
  - Sound is synthesised with WebAudio (no audio files); mute preference and best score are saved locally.
  - Works with mouse drag-and-drop, click/tap piece → click/tap square, touch, and a full keyboard path: Tab to a piece or press 1–3, arrows move the preview, Enter/Space places, Esc puts it back.
- **Blood WASM engine** (`engine/blocks/`) — all rules, scoring, rack generation, and clearing live in Blood; the frontend never reimplements rules. Fully unit-tested and compiled to `public/engines/blocks.wasm`.
- **Baku asset pipeline** (`assets/baku/`) — `.blend` source, Psychoscript rebuild scripts, preview renders, and verification reports for every GLB in `public/models/`.

---

## Quick start

Prerequisites for this machine:

- [Bun](https://bun.sh) (dependencies and scripts)
- [Blood](https://github.com/anomalyco/blood) `0.0.25` on `PATH` with Clang 16+ (the WASM engine build uses `blood build … --target wasm32-unknown-unknown`)
- A WebGL-capable browser

```sh
cd /home/ronin/Projects/cazh
bun install
bun run dev          # builds the Blood engine, then serves http://127.0.0.1:4173
```

Production build and local preview:

```sh
bun run build        # rebuilds engine + typechecks + vite build -> dist/
bun run preview      # serves dist/ on http://127.0.0.1:4173
```

The app uses hash routing (`#/` and `#/play/blocks`) and Vite's relative `base: './'`, so `dist/` can be served from any static host or subfolder.

### Useful commands

| Command | What it does |
| --- | --- |
| `bun run dev` | Build `public/engines/blocks.wasm`, start Vite dev server |
| `bun run build` | Engine build, `tsc --noEmit`, production Vite bundle |
| `bun run preview` | Serve the production bundle |
| `bun run engine:build` | Rebuild every `engine/<id>/` Blood package to `public/engines/<id>.wasm` |
| `bun run engine:test` | Run native `blood test --all-reaching` in every engine |
| `bun run test` | Vitest unit tests (helpers, WASM ABI, cover art pattern) |
| `bun run test:e2e` | Playwright browser tests (starts/reuses the dev server) |
| `bun run typecheck` | TypeScript check, including tests |
| `bun run new:game <slug> --title "Title"` | Scaffold a new game module + Blood engine + shelf entry |
| `bun run verify` | Engine tests + unit tests + typecheck + browser tests + production build |

To replay a specific game, add `?seed=<number>` to the game hash, e.g. `http://127.0.0.1:4173/#/play/blocks?seed=12345`. The RNG is deterministic in the engine; tests use seed URLs plus an independent WASM oracle.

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
│  engine/blocks/ (Blood package, 34 shapes, pure rules)                          │
│    blocks.blood + blocks_tests.blood                                           │
│       └─ compiled by `blood build --target wasm32-unknown-unknown` ──►          │
│          public/engines/blocks.wasm                                             │
└────────────────────────────────────────────────────────────────────────────────┘
                                │ GLTFLoader
┌───────────────────────────────▼────────────────────────────────────────────────┐
│  public/models/  board_base.glb · tile.glb · shard.glb · shard_alt.glb          │
│    authored in assets/baku/cazh_assets.blend via Baku scripts, verified         │
└────────────────────────────────────────────────────────────────────────────────┘
```

- **One state pointer, no global mutable state.** The host allocates `GameState` once in WASM memory (`blood_alloc(276, 8)`) and passes the pointer to every export. The engine is deterministic for a given seed. `engine.ts` only marshals numbers; `tests/helpers/blocks-oracle.ts` loads the same WASM directly in Node to verify browser behavior.
- **Rendering is separate from rules.** `BoardRenderer` owns the Three.js scene and exposes `setBoard`, `setGhost`, `spawnClear`, `pickAnchor`, and `clearEffects`. React drives it from engine snapshots. Tiles and shards are `InstancedMesh`es; clear effects use analytic ballistic motion (no physics engine) plus temporary plane beams and a decaying camera shake.
- **The shelf is a convention, not a list.** `registry.ts` uses `import.meta.glob('../games/*/index.ts', { eager: true })` for lightweight manifests and shelf art, sorts by `order`, and treats the first live game as the featured hero. Extra live games render automatically under “More on the shelf”. Heavy game screens use `loadComponent` dynamic imports, so Blocks and Three.js load on demand (~240 kB main bundle; ~670 kB lazy Blocks chunk).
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
│       └── blocks/             Blocks game: UI, ABI bridge, renderer, audio, cover, tests
├── engine/
│   └── blocks/                 Blood package: blocks.blood + blocks_tests.blood + manifest
├── assets/baku/                Baku source .blend, Psychoscript, verification, preview renders
├── public/
│   ├── engines/blocks.wasm     compiled engine (rebuilt by `bun run engine:build`)
│   ├── models/*.glb            exported Baku assets loaded at runtime
│   └── favicon.svg
├── scripts/
│   ├── build-engines.mjs       compile every engine/<id>/ to public/engines/<id>.wasm
│   ├── test-engines.mjs        run every engine's Blood tests
│   └── new-game.mjs            scaffold a new game module + engine + shelf entry
├── tests/
│   ├── helpers/                WASM oracle + camera/picking helpers
│   ├── unit/                   engine WASM integration tests (Vitest)
│   ├── landing.spec.ts         shelf/hero/best-score/mobile tests
│   ├── blocks.spec.ts          full gameplay, combo, streak, drag, restart, game over
│   └── mobile.spec.ts          touch/tap flow on a 390×844 phone viewport
├── docs/                       architecture, adding games, engine spec, screenshots
├── vite.config.ts, vitest.config.ts, playwright.config.ts, tsconfig.json
└── package.json, bun.lock
```

---

## Testing

```sh
bun run engine:test    # 18 Blood tests: rules, scoring, clears, refill, game over, fuzz
bun run test           # 21 Vitest tests: helpers, cover art, WASM ABI, board GLB contract, scaffolder
bun run test:e2e       # 15 Playwright tests in headless Chromium
bun run typecheck
bun run build
```

The browser suite covers: landing → game navigation, best-score persistence, deterministic line clears, rack cycling, combo and streak payout UI, drag-and-drop, rejected invalid drops, Escape-to-cancel, keyboard-only play (1–3 pick, arrows move, Enter places), restart confirmation, help dialog with focus trapping/restoration, a complete 14-move game to game over with new-best modal (including landscape-phone scrolling), the engine-load error state, mute persistence, not-found routing, mobile no-overflow layout, and touch tap-to-place. Vitest additionally parses the shipped `board_base.glb` to assert that the 3×3 grouping uses alternating pad materials (45 light / 36 dark pads in checkerboard boxes) and that the brass material is only on the outer rim inlay.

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

cazh currently ships one complete game and a tested path for adding more. Deliberate non-goals for this first version: accounts/cloud leaderboards, online multiplayer, saved mid-game state, piece rotation, and PWA/offline install. Natural next steps are more games, daily seeded challenges (the engine is already deterministic per seed), and a global best-score backend.
