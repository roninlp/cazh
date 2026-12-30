# cazh — working notes for agents

cazh is a static React/Vite arcade whose game rules/physics are written in **Blood** and compiled to WebAssembly. Two games are live: **Blocks** (Three.js + Baku GLBs) and **Fruit Merge** (Canvas 2D). Read `README.md` first, then `docs/architecture.md`, `docs/adding-a-game.md`, and `docs/ENGINE_SPEC.md` as needed.

## Commands

```sh
bun install
bun run dev              # engine build (both engines) + Vite on http://127.0.0.1:4173
bun run engine:build     # Blood -> public/engines/<id>.wasm
bun run engine:test      # native Blood tests for every engine (Blocks 21, Fruit Merge 32)
bun run test             # Vitest unit/WASM tests (40)
bun run test:e2e         # Playwright (22; uses cached Chromium or PLAYWRIGHT_CHROMIUM_EXECUTABLE)
bun run typecheck
bun run build
bun run verify           # engine tests + unit + typecheck + e2e + production build
```

## Map

- `src/platform/` — shell only: registry auto-discovery, shelf, routing, Brand/icons, storage, shared `Dialog.tsx`.
- `src/games/blocks/` — Blocks UI, WASM bridge (`engine.ts`), Three renderer (`renderer.ts`), WebAudio (`audio.ts`), cover art, tests.
- `src/games/fruit-merge/` — Fruit Merge UI (`FruitMerge.tsx`), WASM bridge (`engine.ts`), catalog (`fruitCatalog.ts`), Canvas 2D renderer (`renderer.ts`), WebAudio (`audio.ts`), cover art, tests.
- `engine/blocks/` — authoritative Blocks rules/state/scoring/exports. See `docs/ENGINE_SPEC.md`.
- `engine/fruit-merge/` — authoritative 2D physics/merging/overflow/scoring/exports (`fruit_merge.blood`, `fruit_merge_tests.blood`).
- `assets/baku/` — Blocks `.blend` source, Psychoscript rebuild scripts, verification and previews. See `assets/baku/README.md`.
- `public/models/` — Baku-exported GLBs loaded by Blocks' `renderer.ts`.
- `tests/` — Playwright specs + helpers (`helpers/blocks-oracle.ts`, `helpers/fruit-oracle.ts`, `helpers/ui.ts`) and Vitest unit tests.
- `scripts/` — engine build/test and `new-game.mjs` scaffolding.

## Invariants and traps

- **Rules live in Blood, not TypeScript.** `engine.ts` bridges only marshal the C ABI. If you change rules/scoring/physics, update the engine, its Blood tests, the TS bridge/oracle, UI copy (rules/help), and `docs/ENGINE_SPEC.md` or `docs/architecture.md` together.
- **State is host-owned.** Neither WASM module has mutable globals. The host allocates with `blood_alloc(state_size, 8)` and frees with `blood_free` on unmount. Blocks state = 276 bytes; Fruit Merge state = 8,236 bytes.
- **Blocks masks are 5×5, not 3×3.** `bit = dy*5 + dx`; `NUM_SHAPES = 38`, `TOTAL_WEIGHT = 105`. Indices 0..33 are the classic polyominoes (re-encoded into the 5-wide grid); 34 = H4 (`15`, weight 3), 35 = V4 (`33825`, weight 3), 36 = H5 (`31`, weight 2), 37 = V5 (`1082401`, weight 2). `src/games/blocks/engine.ts` `decodeMask`, `tests/helpers/blocks-oracle.ts`, `engine.test.ts` all assume the 5-wide grid.
- **Blocks score/streak/combo semantics are fixed by the spec:** combo = units cleared in one placement (`n ≥ 2`, bonus `50·n·(n−1)`); streak = consecutive scoring placements (bonus `100·(n−1)` for `n ≥ 2`, reset on a non-clearing placement). Cleared cells are unique across overlapping row/column/box units.
- **Blocks hover clamping:** `updateHover` clamps the anchor to `0..(9−height)` / `0..(9−width)` so hovering past an edge shows the ghost at the nearest legal spot (valid = piece colour, blocked = red). Keep `pickAnchor` in `renderer.ts` and `CAMERA` in `tests/helpers/ui.ts` in sync.
- **Blocks deterministic test seeds after the 5×5/38-shape RNG change:** seed 1 (line clear on move 4, gain 194, score 205), seed 40 (streak ×2 on move 5, gain 293), seed 172 (combo ×2 on move 7, gain 459), seed 53 (naive 14-move game over, score 236, bestCombo 1), seed 38 (initial rack has V5 in slot 1 and H5 in slot 2), seed 2 (initial H4), seed 4 (initial V4). Do not reuse old seed numbers (12345/4/362/169) for scenario assertions.
- **Fruit Merge semantics:** 400×560 jar with rounded bottom corners (radius 36; collision is the eroded rounded rectangle, `JAR_CORNER_RADIUS` in `engine.ts`), 8 tiers with radii `[15,20,26,33,41,50,60,72]`, spawn tiers 0..2 only. 120 Hz fixed step; disks have mass ∝ r², rotational inertia `½mr²`, angular state (`spin`, `angle`) exposed as `fruit_spin`/`fruit_angle`, Coulomb rolling contact with floor/walls/pairs, rolling resistance and grounded sleep; merges scale spin by `(r_old/r_new)^4`. `drop` starts a 48-tick cooldown; `FruitMerge.tsx` buffers one pending drop during cooldown. Identical tiers merge on contact into a new fruit one tier up (tier n pays `2^(n−1)·10`); two tier-7 fruit pop for 1000 (event kind 1, does not increment `merges`). Overflow line y=92; fruits older than 0.75 s above it fill `danger` over 300 ticks, then `game_over` freezes the engine. `poll_events` is a batch swap: read getters immediately after it returns a count. Engine `best_tier` includes spawned fruit, so the UI tracks its own `bestMergedTier` from events — keep that for the "Best fruit" badge/ladder.
- **`ffi: Ffi { symbols: [...] }`** admits exports in each `package.blood`. Add new exports to the manifest, TS bridge, and oracle.
- **Baku assets:** tile bottom-centre pivot, board pads top at Y=0, board footprint 6.84, cell pitch 0.66. The 3×3 grouping is **alternating pad grays, not borders**: `BoardPadA` (#3C3749, 45 pads) / `BoardPadB` (#2C2837, 36 pads) checkerboard by box parity; `BoardBrass` is only the outer rim inlay ring — never add internal divider bars. `tests/unit/board-asset.test.ts` parses the shipped GLB to guard this. Don't hand-edit GLBs; change `assets/baku/build_cazh_assets.js`, re-export via `ba` in a fresh session, rerun `node assets/baku/verify_glb.mjs`, restage/rerender previews if the board changed, and update `assets/baku/README.md`.
- **Blood syntax:** top-level `let` is rejected (only `const`), no `as` casts (`.to_u32()`), `@overflow(wrap)` on wrapping arithmetic, strict `blood check`/`blood lint`. `blood test --engine vm` rejects two long Fruit Merge simulation tests; native (default) is the supported runner.
- **Playwright Chromium:** `playwright.config.ts` prefers `$PLAYWRIGHT_CHROMIUM_EXECUTABLE`, then `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`, then Playwright's installed revision. `testMatch` is `**/*.spec.ts` (Vitest files are `*.test.ts`, so no collision). Headless WebGL uses SwiftShader flags.
- **No backend / no analytics.** Best score keys are `cazh:blocks:best` and `cazh:fruit-merge:best`; audio preference is `cazh:sound`.
- **Fruit Merge physics tuning:** 21 live params live in the engine (`cazh_fruit_param_count/get/set/params_reset`); `src/games/fruit-merge/physicsParams.ts` metadata (ids, ranges, defaults) must match `PARAM_*` defaults in `fruit_merge.blood` (checked by Vitest). The dev panel opens at `#/play/fruit-merge?dev=1`; defaults preserve `reset`, `params_reset` restores them. Chosen default feel: gravity 990, solver 12, pair restitution 0.55, pair friction 0.19, wall friction 0.45, floor friction 0.40, static grip 0.77 / slip speed 260, spin/roll damping 0.887/0.898, rest roll speed 7, max speed 700, merge bounce 190 / max speed 720 / max spin 30 — keep `physicsParams.ts`, engine constants, and Blood hardcoded-number tests in sync.
- **Fruit Merge flat look:** `drawFruit` is flat solid-colour with a darker crescent/outline and hard flat shadow — no gradients, highlights or rim light; `cover.css` `.fm-fruit` matches. The jar scene is a borderless rounded pastel sky with a flat sun/clouds (clipped directly to the 36-unit corner radius; no white frame, page glows/halo/gloss strip).
- **Test counts:** Blood **53** (Blocks 21, Fruit Merge 32), Vitest **40**, Playwright **22**. If you add/remove tests, update `README.md`, `docs/architecture.md`, and this line together.
- **UI semantics:** Blocks engine `best_combo` is `max(units cleared in one move)`; the UI shows `×n` only when `>= 2`, otherwise `—`. Dialogs capture the opener, focus `[data-autofocus]`, trap Tab and restore focus; `src/platform/Dialog.tsx` is shared by Fruit Merge, Blocks has an equivalent local `Dialog`.
