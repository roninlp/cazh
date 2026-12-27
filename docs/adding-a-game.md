# Adding a game to cazh

Every game is a folder under `src/games/<id>/` with an `index.ts` default-exporting a `GameDefinition`. The arcade discovers it automatically — there is no central list to update.

## 1. Scaffold it

```sh
bun run new:game word-hop --title "Word Hop"
bun run engine:build
bun run dev
```

`scripts/new-game.mjs` refuses invalid or duplicate slugs and creates:

```text
src/games/word-hop/
  index.ts        GameDefinition: title, copy, tags, order, bestKey, loadComponent, Cover
  Game.tsx        placeholder playable screen
  Cover.tsx       shelf art for hero / card / mini covers
  game.css        scoped styles
engine/word-hop/
  package.blood
  word_hop_engine.blood   starter Blood engine with one exported function + a test
```

The new game is immediately live at `#/play/word-hop` and appears under “More on the shelf” on the landing page. `order` controls shelf position; the lowest-order live game is the featured hero, and its hero/header/footer copy is derived from the manifest (set the optional `heroLede` for the sentence after “Start with <title>:”, otherwise `description` is used). Edit `index.ts` to set the title, tagline, genre, duration, tags, accent and copy.

## 2. Build the game rules in Blood

Put game state and rules in `engine/<id>/<snake>_engine.blood`. Keep the same shape as Blocks:

- a flat `@repr(C)` state struct (fixed arrays and integers — no `Vec`, `String`, `Box`, or closures);
- `@export("cazh_<snake>_...")` functions taking the host state pointer first and returning `u32` scalars;
- a tiny `main` (the manifest `entry` needs one) that does nothing;
- manifest `ffi: Ffi { symbols: ["cazh_<snake>_*"] }` so the exports are admitted;
- tests in a sibling `*_tests.blood`.

The starter engine:

```blood
namespace word_hop_engine

@export("cazh_word_hop_score")
pub fn score(base: u32) -> u32 {
    base + 1
}

pub fn main() -> u8 {
    0
}

test "starter engine scores a point" {
    assert score(1) == 2
}
```

Run its native tests:

```sh
cd engine/word-hop
blood test --all-reaching
blood check
blood lint
cd ../..
bun run engine:build        # -> public/engines/word-hop.wasm
```

`bun run engine:build` builds every folder under `engine/` whose directory name matches `public/engines/<id>.wasm`. That is why the scaffold names the engine folder after the game slug.

Host state allocation pattern for the browser bridge (see `src/games/blocks/engine.ts` for the full typed example):

```ts
const { instance } = await WebAssembly.instantiate(bytes, {});
const e = instance.exports;
e.__wasm_call_ctors?.();
const size = e.cazh_word_hop_state_size();
const statePtr = e.blood_alloc(size, 8) >>> 0;
// call exports with `statePtr` as the first argument; free with blood_free on unmount
const wasmUrl = new URL(`${import.meta.env.BASE_URL}engines/word-hop.wasm`, document.baseURI).href;
```

Keep all game rules inside WASM. TypeScript should only marshal numbers and hold view/preview helpers (as Blocks does for its ghost).

## 3. Build the screen

`Game.tsx` receives `GameProps`:

```ts
interface GameProps {
  onExit(): void; // return to the arcade shelf
}
```

Import shared UI from `src/platform/` (`Brand`, `ArrowLeft`, `Play`, `Restart`, `SoundToggle`, `formatScore`, `getBest`, `setBest`). Reuse the CSS variables and utility classes in `src/styles/global.css` so the game feels like part of cazh. Keep game-specific CSS in the game folder and namespace class names with the slug.

Good defaults from Blocks worth reusing:

- **Lazy audio** on the first pointer/key event; store a mute flag under a shared key or a game-specific one. `src/games/blocks/audio.ts` shows a dependency-free WebAudio synth.
- **Best score** under `bestKey` from your `GameDefinition` via `getBest` / `setBest`. The landing shelf reads the same key to show a “Your best” pill automatically.
- **Deterministic seeds** (`?seed=12345` in the hash) make bugs reproducible and let tests drive the real UI from an independent WASM oracle.
- **Game over dialog** with final score, best marker, stats, **Play again** (reset in place), and **Back to arcade** (`onExit`).
- **Cancel with Escape**, keyboard selection for any clickable rack/item, and `aria-live` announcements for major state changes.

If your game needs 3D, follow the Blocks pattern: a renderer class owning one canvas/scene, React state held outside Three, and GLB assets in `public/models/` with their Baku source in `assets/baku/<game>/`.

For a 2D game with dimensional polish, see `src/games/fruit-merge/`: its Blood engine owns fixed-step circle physics and merging, while a pure Canvas 2D renderer draws radial-gradient glossy fruit, jar rim, particles and floating scores. It also uses the shared `src/platform/Dialog.tsx` for accessible dialogs and tracks a UI-only “best merged tier” from engine events when the raw engine counter includes spawned fruit.

The scaffolded manifest uses `loadComponent: () => import('./Game').then(...)`, so the game screen is code-split and only downloaded when someone opens it. Small, dependency-free games can alternatively pass an eager `Component` directly. Keep `Cover` lightweight either way, since shelf art is bundled with the landing page.

## 4. Make the shelf art

Your `Cover` component receives `{ variant: 'hero' | 'card' | 'mini' }`:

- `hero` — large art in the landing hero (featured game only; use your strongest visual).
- `card` — art inside the cream featured game card.
- `mini` — compact art in the “More on the shelf” cards.

A cover can be CSS/HTML art (Blocks uses a 9×9 board built from DOM cells), an animated SVG, or a static render from your Baku/BLEND pipeline. Keep it lightweight and decorative (`aria-hidden="true"`); all meaning must also exist in the card copy.

## 5. Test it

- Add unit tests for pure helpers and, if you have a Blood engine, raw-WASM scenarios under `tests/unit/`.
- Add a Playwright spec that loads `/#/play/<id>?seed=...`, plays some moves, checks scoring/HUD against an oracle, and asserts no `pageerror`/`console.error`.
- Run everything from the repo root:

```sh
bun run engine:test
bun run test
bun run typecheck
bun run test:e2e
bun run build
```

### Checklist before calling it shipped

- [ ] `GameDefinition` copy, tags, `order`, `bestKey`, `status: 'live'` set; cover works in all variants it appears in.
- [ ] Rules live in Blood and compile through `bun run engine:build`; native Blood tests pass.
- [ ] Browser bridge calls `blood_free` and releases resources on unmount.
- [ ] Keyboard/touch/mouse paths all work; focus states are visible; dialogs have `aria-modal`, a labelled title, and Escape/backdrop close where appropriate.
- [ ] No console errors or page errors; no horizontal overflow at 390 px and 1440 px.
- [ ] Best score persists and shows on the shelf when you return.
- [ ] Playwright and Vitest suites include the new game and pass.
- [ ] `bun run build` succeeds.
