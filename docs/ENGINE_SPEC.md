# cazh Blocks engine — ABI & rules

The Blocks game rules live in a pure Blood package at `engine/blocks/` and are compiled to
`public/engines/blocks.wasm` (`wasm32-unknown-unknown`, `--emit cdylib`). The browser never
reimplements rules: it reads state and sends moves through the C ABI below.

## Board & pieces

- Board is 9×9 cells, row-major `row = 0..8`, `col = 0..8`. It is visually grouped as 3×3
  boxes of 3×3 cells. Cell index is `row * 9 + col`.
- A cell is `0` when empty, or a colour id `1..8` when occupied.
- A piece is a fixed polyomino/straight bar that fits inside a 5×5 bounding box. It is stored
  as a 25-bit mask: bit `dy * 5 + dx` (LSB = top-left of the 5×5 grid). Its width/height are the
  bounding box of set bits (1..5). Classic shapes occupy the top-left 3×3 of the grid; the
  4-cell and 5-cell straight bars extend to column/row 3 and 4. Pieces never rotate at runtime.
- A hand/rack has 3 slots (`slot = 0, 1, 2`). Each active slot has a shape id and a colour
  id `1..8`. A used slot is empty (`mask == 0`, `color == 0`) until the whole rack has been
  used, at which point all 3 slots refill.
- The engine guarantees, whenever it refills a rack, that at least one of the new pieces fits
  on the current board if any piece at all could fit. If no piece fits, the game is over.
- Placement input is `(slot, row, col)`: `row,col` is the top-left anchor of the piece's
  bounding box. Placement is valid only when the slot is non-empty, the anchor is in range,
  and every set bit lands on an empty in-bounds cell.
- After a valid placement, find every completed **unit**: a full row (9 cells), a full column
  (9 cells), or a full 3×3 box (9 cells). All cells belonging to at least one completed unit
  are cleared (each cell counted once, even if it lies in an overlapping row + column + box).
  A placement can clear 0 units (no clear) or several units at once (a **combo**).

## Scoring (exact)

Let:

- `placed` = number of cells in the placed piece
- `units` = number of completed units in this move (rows + columns + boxes, counted
  individually even when their cells overlap)
- `cleared` = number of unique cells cleared in this move
- `streak` = consecutive scoring placements including this one. On a scoring placement
  (`units > 0`) it becomes `previous_streak + 1`; on a non-scoring placement it resets to `0`.
  `best_streak` keeps the maximum `streak` ever reached.

Then, for a valid placement:

| component | points |
|---|---:|
| placement bonus | `placed` |
| cleared-cell bonus | `cleared * 10` |
| line/box bonus | `units * 100` |
| combo bonus | `units >= 2 ? 50 * units * (units - 1) : 0` |
| streak bonus | `streak >= 2 ? 100 * (streak - 1) : 0` |

`gain` is the sum of all five components and is added to `score`. Invalid placements return
`0` and must not change any game state (including score, board, rack, streak, last-event data).

Examples:

- Place a dot with no clear: `+1`.
- Clear one row with a dot: `1 + 90 + 100 = 191`.
- Clear a row and a column together with a dot at their intersection: `1 + 170 + 200 + 100 =
  471` (and `streak_bonus` depends on prior streak).
- Second consecutive single-row clear with a 2-cell piece: `2 + 90 + 100 + 0 + 100 = 292`.

## State

One `GameState` value (a flat, fixed-size struct) holds the whole game. It is allocated in
WASM linear memory by the host once (`blood_alloc(state_size, 8)`) and passed to every export
by pointer. No hidden mutable globals. `reset` fully reinitialises a state from two `u32`
seed words; the RNG is deterministic for the same seed (xorshift32 or splitmix is fine).
`rng` must never be zero.

Suggested fields (names can differ; all state must be fixed-size, no heap/Vec):

- board `[u8; 81]`, rack ids `[u8; 3]` (0 empty else shapeId+1), rack colours `[u8; 3]`
- score, streak, best_streak, moves, total_units, best_combo, game_over, rng
- last-event fields: gain, place_bonus, cell_bonus, line_bonus, combo_bonus, streak_bonus,
  units, cleared_count, cleared cells `[u8; 81]`, rows_mask, cols_mask, boxes_mask,
  placed_count, refilled, game_over_now, last_streak, last_slot, last_row, last_col.
  `last_*` fields are zeroed at the start of every `place` call, including invalid ones.

## Shape set

The live engine curates **38 shapes** with total weight **105**, all encoded in the 5-wide grid:

- indices 0..33: the original 3×3 polyomino set — dot, horizontal/vertical dominoes, 3-bars,
  L trominoes, 2×2 square, T/L/J/S/Z tetrominoes, 2×3/3×2 rectangles, plus, U, L/J/P pentominoes,
  three-cell diagonals, and one rare 3×3 square;
- indices 34..37: straight bars added to the drop pool — **horizontal I4** (mask `15`, weight 3),
  **vertical I4** (mask `33825`, weight 3), **horizontal I5** (mask `31`, weight 2), and
  **vertical I5** (mask `1082401`, weight 2).

The 4- and 5-cell bars occupy a full row or column span in one orientation and are placed like
any other piece; they are legal anywhere their span fits inside the 9×9 board on empty cells.
Every shape's bounding box must be computed correctly from its mask. A refill with no fitting
piece should only happen on a full/blocked board after retries.

## Exports

All `@export` names below are part of the public ABI and must exist in the compiled WASM.
`package.blood` may use `ffi: Ffi { symbols: ["cazh_blocks_*"] }` (wildcard admitted).
The host allocates the state with `blood_alloc(cazh_blocks_state_size(), 8)` and passes its
address as the first argument. All scalar arguments/results are `u32` (no BigInt).

State lifecycle:

| export | signature | meaning |
|---|---|---|
| `cazh_blocks_state_size` | `() -> u32` | bytes needed for one state |
| `cazh_blocks_reset` | `(g, seed_lo, seed_hi)` | start a fresh game, clear last-event fields, fill rack, detect game over |
| `cazh_blocks_place` | `(g, slot, row, col) -> u32` | `1` valid placement, `0` rejected |

Board & rack:

| export | signature | meaning |
|---|---|---|
| `cazh_blocks_cell` | `(g, row, col) -> u32` | `0` empty or colour `1..8`; out-of-range -> `0` |
| `cazh_blocks_piece_mask` | `(g, slot) -> u32` | 5×5 bitmask (`bit = dy*5+dx`), `0` if slot empty/invalid |
| `cazh_blocks_piece_color` | `(g, slot) -> u32` | colour `1..8`, `0` if empty/invalid |
| `cazh_blocks_any_move` | `(g) -> u32` | `1` if any remaining rack piece fits somewhere |
| `cazh_blocks_game_over` | `(g) -> u32` | `1` when no remaining rack piece fits |

Totals:

| export | meaning |
|---|---|
| `cazh_blocks_score` | current score |
| `cazh_blocks_streak` | current consecutive-clears streak |
| `cazh_blocks_best_streak` | best streak this game |
| `cazh_blocks_moves` | number of valid placements |
| `cazh_blocks_total_units` | total rows+cols+boxes cleared this game |
| `cazh_blocks_best_combo` | highest `units` in one move this game |

Last-event getters (values from the most recent `place` call; all zero after `reset`):

| export | meaning |
|---|---|
| `cazh_blocks_last_gain` | total points gained |
| `cazh_blocks_last_place_bonus` | placement component |
| `cazh_blocks_last_cell_bonus` | cleared cells × 10 |
| `cazh_blocks_last_line_bonus` | units × 100 |
| `cazh_blocks_last_combo_bonus` | combo component |
| `cazh_blocks_last_streak_bonus` | streak component |
| `cazh_blocks_last_units` | completed units in the move |
| `cazh_blocks_last_streak` | streak after the move |
| `cazh_blocks_last_cleared_count` | unique cells cleared |
| `cazh_blocks_last_cleared_cell` | `(g, index) -> u32`: cell index `0..80`, or `255` if out of range |
| `cazh_blocks_last_rows_mask` | bit `r` set when row `r` cleared |
| `cazh_blocks_last_cols_mask` | bit `c` set when column `c` cleared |
| `cazh_blocks_last_boxes_mask` | bit `boxRow * 3 + boxCol` set when that 3×3 box cleared |
| `cazh_blocks_last_placed_count` | cells placed (piece size) |
| `cazh_blocks_last_refilled` | `1` if the rack was refilled by this move |
| `cazh_blocks_last_game_over` | `1` if the game ended by this move |

All getters must be total for any valid slot/row/col argument; invalid slots return `0`,
out-of-range cleared-cell index returns `255`.

## Tests (must pass with `blood test`)

Write comprehensive sibling tests in Blood covering at least:

1. `reset` yields empty board, three valid non-zero 5×5 masks, colours `1..8`, score 0,
   streak 0, game over 0; same seed -> identical rack, different seeds vary.
2. Valid single placement updates cell, score `+1`, moves, `last_placed_count`; invalid
   placements (empty slot, occupied cell, out of bounds, negative impossible via u32) leave
   score/board/rack unchanged and zero the last-event fields.
3. Row clear, column clear, and 3×3 box clear each clear exactly 9 cells, set the right masks,
   and pay `191` for a dot in an otherwise pre-filled line (details in Scoring).
4. A row+column combo at the intersection pays `471` with `cleared == 17`, `units == 2`,
   combo bonus `100`, streak starts at 1; a triple overlap (row + col + box) counts unique
   cleared cells once and units 3 (combo bonus 300).
5. Streak: two consecutive clears pay a streak bonus of 100 on the second; a non-clearing
   placement resets streak to 0 with no bonus; next clear starts at 1 again; best_streak
   is retained.
6. Rack refill only after all 3 slots have been used; used slots read mask 0 / colour 0;
   a refill always contains a fitting piece when one exists.
7. Game over when no remaining piece fits; board full => game over; `any_move` consistent.
8. Straight bars: all four 4/5-cell bars exist in the shape table, place at legal edges, reject
   anchors that would hang off the board, and clear full rows/columns like any other piece.
9. Determinism and fuzz: for many seeds play a few hundred pseudo-random valid moves through
   the exported `place` (choosing any fitting rack piece and anchor); assert invariants
   (score never decreases, `last_gain` equals components, cells in `0..8`, masks valid,
   `last_cleared_count <= 81`, calls never panic, game terminates cleanly with `game_over`).

## Build

From `engine/blocks/`:

```sh
blood test
blood build blocks.main --target wasm32-unknown-unknown --emit cdylib -o ../../public/engines/blocks.wasm
```

(or from repo root: `bun run engine:build`, which builds every `engine/*` package.)
The final `blood check`, `blood lint`, `blood test` and WASM build must all succeed.
