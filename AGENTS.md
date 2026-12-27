# cazh — working notes for agents

cazh is a static React/Vite arcade whose game rules are written in **Blood** and compiled to WebAssembly; 3D assets are authored with **Baku**. Read `README.md` first, then `docs/architecture.md` and `docs/adding-a-game.md` as needed.

## Commands

```sh
bun install
bun run dev              # engine build + Vite on http://127.0.0.1:4173
bun run engine:build     # Blood -> public/engines/<id>.wasm
bun run engine:test      # native Blood tests for every engine
bun run test             # Vitest unit/WASM tests
bun run test:e2e         # Playwright (uses cached Chromium or PLAYWRIGHT_CHROMIUM_EXECUTABLE)
bun run typecheck
bun run build
bun run verify           # engine tests + unit + typecheck + e2e + production build
```

## Map

- `src/platform/` — shell only: registry auto-discovery, shelf, routing, Brand/icons, storage.
- `src/games/blocks/` — Blocks UI, WASM bridge (`engine.ts`), Three renderer (`renderer.ts`), WebAudio (`audio.ts`), cover art, tests.
- `engine/blocks/` — authoritative rules/state/scoring/exports. See `docs/ENGINE_SPEC.md`.
- `assets/baku/` — `.blend` source, Psychoscript rebuild scripts, verification and previews. See `assets/baku/README.md`.
- `public/models/` — Baku-exported GLBs loaded by `renderer.ts`.
- `tests/` — Playwright specs + helpers (`helpers/blocks-oracle.ts`, `helpers/ui.ts`) and Vitest unit tests.
- `scripts/` — engine build/test and `new-game.mjs` scaffolding.

## Invariants and traps

- **Rules live in Blood, not TypeScript.** `src/games/blocks/engine.ts` only marshals the C ABI. If you change rules or scoring, update `docs/ENGINE_SPEC.md`, `engine/blocks/`, UI copy (right rail + help dialog), and tests together.
- **State is host-owned.** The WASM module has no mutable globals. The host allocates with `blood_alloc(cazh_blocks_state_size(), 8)` and frees with `blood_free` on unmount. All exports are `u32` scalars.
- **Score/streak/combo semantics are fixed by the spec:** combo = units cleared in one placement (`n ≥ 2`, bonus `50·n·(n−1)`); streak = consecutive scoring placements (bonus `100·(n−1)` for `n ≥ 2`, reset on a non-clearing placement). Cleared cells are unique across overlapping row/column/box units.
- **`ffi: Ffi { symbols: ["cazh_blocks_*"] }`** in `engine/blocks/package.blood` admits the exported symbols. Add new exports there and in the TS bridge + oracle.
- **Camera/pick constants are mirrored** between `src/games/blocks/renderer.ts` (`resize`, `pickAnchor`) and `tests/helpers/ui.ts` (`CAMERA`). Change both together or browser tests will click the wrong cells.
- **E2E oracle sync:** `tests/helpers/blocks-oracle.ts` mirrors `engine.reset(seed)` seed mixing and the raw ABI. Tests use deterministic seeds: 12345 (single column clear on move 4, score 204), 4 (streak on move 7), 362 (combo on move 5, gain 486), 169 (first-valid-playable ends in 14 moves, score 434).
- **Baku assets:** tile bottom-centre pivot, board pads top at Y=0, board footprint 6.84, cell pitch 0.66. The 3×3 grouping is **alternating pad grays, not borders**: `BoardPadA` (#3C3749, 45 pads) / `BoardPadB` (#2C2837, 36 pads) checkerboard by box parity; `BoardBrass` is only the outer rim inlay ring — never add internal divider bars. `tests/unit/board-asset.test.ts` parses the shipped GLB to guard this. Don't hand-edit GLBs; change `assets/baku/build_cazh_assets.js` and re-export via `ba` (fresh session), rerun `node assets/baku/verify_glb.mjs`, restage/rerender previews if the board changed, and update `assets/baku/README.md`.
- **Blood syntax:** top-level `let` is rejected (only `const`), no `as` casts (`.to_u32()`), `@overflow(wrap)` on wrapping arithmetic, strict `blood check`/`blood lint`.
- **Playwright Chromium:** `playwright.config.ts` prefers `$PLAYWRIGHT_CHROMIUM_EXECUTABLE`, then `~/.cache/ms-playwright/chromium-1248/chrome-linux64/chrome`, then Playwright's installed revision. Headless WebGL uses SwiftShader flags. Vite dev server takes ~15 s to boot on this machine; `reuseExistingServer: true` is set.
- **No backend / no analytics.** Best score keys are `cazh:<game>:best`; audio preference is `cazh:sound`.
- **Test counts:** Blood 18, Vitest 21, Playwright 15. If you add/remove tests, update `README.md`, `docs/architecture.md`, and this line together.
- **UI semantics vs engine fields:** `best_combo` in the engine is `max(units cleared in one move)`; the UI only shows a combo badge (`×n`) when `bestCombo >= 2`, otherwise `—`. Focus handling for dialogs lives in `Dialog` (capture opener → `[data-autofocus]` → trap Tab → restore opener). The board stage is focusable and handles keyboard placement.
