/**
 * Thin, typed bridge to the Blood-compiled Blocks engine (public/engines/blocks.wasm).
 * All game rules, scoring and rack generation live inside the WASM module; this file
 * only marshals state across the C ABI. See docs/ENGINE_SPEC.md.
 */

export const BOARD_SIZE = 9;
export const BOARD_CELLS = 81;
export const RACK_SLOTS = 3;

export interface PieceCell {
  dx: number;
  dy: number;
  /** Cell offset inside the piece's own 5x5 bounding box (dy * 5 + dx). */
  bit: number;
}

export interface RackPiece {
  slot: number;
  /** 25-bit mask over a 5x5 grid, bit = dy * 5 + dx. */
  mask: number;
  /** Colour id 1..8. */
  color: number;
  width: number;
  height: number;
  cells: PieceCell[];
}

export interface GameSnapshot {
  score: number;
  streak: number;
  bestStreak: number;
  moves: number;
  gameOver: boolean;
  totalUnits: number;
  bestCombo: number;
  board: number[];
  rack: Array<RackPiece | null>;
  anyMove: boolean;
}

export interface PlaceOutcome {
  ok: boolean;
  gain: number;
  placeBonus: number;
  cellBonus: number;
  lineBonus: number;
  comboBonus: number;
  streakBonus: number;
  units: number;
  streak: number;
  clearedCount: number;
  clearedCells: number[];
  rowsMask: number;
  colsMask: number;
  boxesMask: number;
  placedCount: number;
  refilled: boolean;
  gameOverNow: boolean;
  gameOver: boolean;
  score: number;
  moves: number;
  bestStreak: number;
  totalUnits: number;
  bestCombo: number;
}

/** Shapes live in a 5x5 mask grid so 4- and 5-cell straight bars fit alongside 3x3 shapes. */
export const MASK_GRID = 5;

/** Decode a 25-bit shape mask into bounding-box dimensions and cells. */
export function decodeMask(mask: number): { width: number; height: number; cells: PieceCell[] } {
  const cells: PieceCell[] = [];
  let width = 0;
  let height = 0;
  for (let dy = 0; dy < MASK_GRID; dy += 1) {
    for (let dx = 0; dx < MASK_GRID; dx += 1) {
      const bit = dy * MASK_GRID + dx;
      if ((mask >> bit) & 1) {
        cells.push({ dx, dy, bit });
        width = Math.max(width, dx + 1);
        height = Math.max(height, dy + 1);
      }
    }
  }
  return { width, height, cells };
}

interface BlocksExports {
  memory: WebAssembly.Memory;
  blood_alloc: (size: number, align: number) => number;
  blood_free: (ptr: number, size: number) => void;
  __wasm_call_ctors?: () => void;
  cazh_blocks_state_size: () => number;
  cazh_blocks_reset: (g: number, seedLo: number, seedHi: number) => void;
  cazh_blocks_place: (g: number, slot: number, row: number, col: number) => number;
  cazh_blocks_cell: (g: number, row: number, col: number) => number;
  cazh_blocks_piece_mask: (g: number, slot: number) => number;
  cazh_blocks_piece_color: (g: number, slot: number) => number;
  cazh_blocks_any_move: (g: number) => number;
  cazh_blocks_game_over: (g: number) => number;
  cazh_blocks_score: (g: number) => number;
  cazh_blocks_streak: (g: number) => number;
  cazh_blocks_best_streak: (g: number) => number;
  cazh_blocks_moves: (g: number) => number;
  cazh_blocks_total_units: (g: number) => number;
  cazh_blocks_best_combo: (g: number) => number;
  cazh_blocks_last_gain: (g: number) => number;
  cazh_blocks_last_place_bonus: (g: number) => number;
  cazh_blocks_last_cell_bonus: (g: number) => number;
  cazh_blocks_last_line_bonus: (g: number) => number;
  cazh_blocks_last_combo_bonus: (g: number) => number;
  cazh_blocks_last_streak_bonus: (g: number) => number;
  cazh_blocks_last_units: (g: number) => number;
  cazh_blocks_last_streak: (g: number) => number;
  cazh_blocks_last_cleared_count: (g: number) => number;
  cazh_blocks_last_cleared_cell: (g: number, index: number) => number;
  cazh_blocks_last_rows_mask: (g: number) => number;
  cazh_blocks_last_cols_mask: (g: number) => number;
  cazh_blocks_last_boxes_mask: (g: number) => number;
  cazh_blocks_last_placed_count: (g: number) => number;
  cazh_blocks_last_refilled: (g: number) => number;
  cazh_blocks_last_game_over: (g: number) => number;
}

const REQUIRED_EXPORTS: Array<keyof BlocksExports> = [
  'blood_alloc',
  'blood_free',
  'cazh_blocks_state_size',
  'cazh_blocks_reset',
  'cazh_blocks_place',
  'cazh_blocks_cell',
  'cazh_blocks_piece_mask',
  'cazh_blocks_piece_color',
  'cazh_blocks_any_move',
  'cazh_blocks_game_over',
  'cazh_blocks_score',
  'cazh_blocks_streak',
  'cazh_blocks_best_streak',
  'cazh_blocks_moves',
  'cazh_blocks_total_units',
  'cazh_blocks_best_combo',
  'cazh_blocks_last_gain',
  'cazh_blocks_last_place_bonus',
  'cazh_blocks_last_cell_bonus',
  'cazh_blocks_last_line_bonus',
  'cazh_blocks_last_combo_bonus',
  'cazh_blocks_last_streak_bonus',
  'cazh_blocks_last_units',
  'cazh_blocks_last_streak',
  'cazh_blocks_last_cleared_count',
  'cazh_blocks_last_cleared_cell',
  'cazh_blocks_last_rows_mask',
  'cazh_blocks_last_cols_mask',
  'cazh_blocks_last_boxes_mask',
  'cazh_blocks_last_placed_count',
  'cazh_blocks_last_refilled',
  'cazh_blocks_last_game_over',
];

const STATE_ALIGN = 8;

export function blocksWasmUrl(): string {
  return new URL(`${import.meta.env.BASE_URL}engines/blocks.wasm`, document.baseURI).href;
}

export class BlocksEngine {
  private readonly wasm: BlocksExports;
  private ptr: number;
  private readonly stateSize: number;
  private disposed = false;

  private constructor(wasm: BlocksExports) {
    this.wasm = wasm;
    this.stateSize = wasm.cazh_blocks_state_size() >>> 0;
    if (!this.stateSize) throw new Error('Blocks engine reported a zero-sized state.');
    this.ptr = wasm.blood_alloc(this.stateSize, STATE_ALIGN) >>> 0;
    if (!this.ptr) throw new Error('Blocks engine could not allocate game state.');
  }

  static async load(url: string = blocksWasmUrl()): Promise<BlocksEngine> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(`Could not load the Blocks engine (${response.status} ${response.statusText}).`);
    }
    const bytes = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const exports = instance.exports as unknown as BlocksExports;
    if (typeof exports.__wasm_call_ctors === 'function') exports.__wasm_call_ctors();
    const missing = REQUIRED_EXPORTS.filter((name) => typeof exports[name] !== 'function');
    if (missing.length) {
      throw new Error(`Blocks engine is missing exports: ${missing.join(', ')}`);
    }
    return new BlocksEngine(exports);
  }

  private u32(value: number): number {
    return value >>> 0;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wasm.blood_free(this.ptr, this.stateSize);
    this.ptr = 0;
  }

  /** Seed a new game. Omit for a random seed; pass the same number for a replayable game. */
  reset(seed?: number): void {
    const seedLo = (seed ?? randomSeed32()) >>> 0;
    // Spread a single user seed across both words so neighbouring seeds diverge.
    const mixed = Math.imul(seedLo ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35;
    const seedHi = (seed === undefined ? randomSeed32() : mixed) >>> 0;
    this.wasm.cazh_blocks_reset(this.ptr, seedLo, seedHi);
  }

  board(): number[] {
    const w = this.wasm;
    const board: number[] = new Array(BOARD_CELLS);
    for (let row = 0; row < BOARD_SIZE; row += 1) {
      for (let col = 0; col < BOARD_SIZE; col += 1) {
        board[row * BOARD_SIZE + col] = w.cazh_blocks_cell(this.ptr, row, col) >>> 0;
      }
    }
    return board;
  }

  rack(): Array<RackPiece | null> {
    const w = this.wasm;
    const rack: Array<RackPiece | null> = [];
    for (let slot = 0; slot < RACK_SLOTS; slot += 1) {
      const mask = w.cazh_blocks_piece_mask(this.ptr, slot) >>> 0;
      if (!mask) {
        rack.push(null);
        continue;
      }
      const color = w.cazh_blocks_piece_color(this.ptr, slot) >>> 0;
      const { width, height, cells } = decodeMask(mask);
      rack.push({ slot, mask, color, width, height, cells });
    }
    return rack;
  }

  snapshot(): GameSnapshot {
    const w = this.wasm;
    return {
      score: w.cazh_blocks_score(this.ptr) >>> 0,
      streak: w.cazh_blocks_streak(this.ptr) >>> 0,
      bestStreak: w.cazh_blocks_best_streak(this.ptr) >>> 0,
      moves: w.cazh_blocks_moves(this.ptr) >>> 0,
      gameOver: (w.cazh_blocks_game_over(this.ptr) >>> 0) === 1,
      totalUnits: w.cazh_blocks_total_units(this.ptr) >>> 0,
      bestCombo: w.cazh_blocks_best_combo(this.ptr) >>> 0,
      board: this.board(),
      rack: this.rack(),
      anyMove: (w.cazh_blocks_any_move(this.ptr) >>> 0) === 1,
    };
  }

  place(slot: number, row: number, col: number): PlaceOutcome {
    const w = this.wasm;
    const ok = (w.cazh_blocks_place(this.ptr, slot, row, col) >>> 0) === 1;
    if (!ok) {
      return {
        ok: false,
        gain: 0,
        placeBonus: 0,
        cellBonus: 0,
        lineBonus: 0,
        comboBonus: 0,
        streakBonus: 0,
        units: 0,
        streak: 0,
        clearedCount: 0,
        clearedCells: [],
        rowsMask: 0,
        colsMask: 0,
        boxesMask: 0,
        placedCount: 0,
        refilled: false,
        gameOverNow: false,
        gameOver: (w.cazh_blocks_game_over(this.ptr) >>> 0) === 1,
        score: w.cazh_blocks_score(this.ptr) >>> 0,
        moves: w.cazh_blocks_moves(this.ptr) >>> 0,
        bestStreak: w.cazh_blocks_best_streak(this.ptr) >>> 0,
        totalUnits: w.cazh_blocks_total_units(this.ptr) >>> 0,
        bestCombo: w.cazh_blocks_best_combo(this.ptr) >>> 0,
      };
    }

    const clearedCount = w.cazh_blocks_last_cleared_count(this.ptr) >>> 0;
    const clearedCells: number[] = [];
    for (let i = 0; i < clearedCount; i += 1) {
      clearedCells.push(w.cazh_blocks_last_cleared_cell(this.ptr, i) >>> 0);
    }

    return {
      ok: true,
      gain: w.cazh_blocks_last_gain(this.ptr) >>> 0,
      placeBonus: w.cazh_blocks_last_place_bonus(this.ptr) >>> 0,
      cellBonus: w.cazh_blocks_last_cell_bonus(this.ptr) >>> 0,
      lineBonus: w.cazh_blocks_last_line_bonus(this.ptr) >>> 0,
      comboBonus: w.cazh_blocks_last_combo_bonus(this.ptr) >>> 0,
      streakBonus: w.cazh_blocks_last_streak_bonus(this.ptr) >>> 0,
      units: w.cazh_blocks_last_units(this.ptr) >>> 0,
      streak: w.cazh_blocks_last_streak(this.ptr) >>> 0,
      clearedCount,
      clearedCells,
      rowsMask: w.cazh_blocks_last_rows_mask(this.ptr) >>> 0,
      colsMask: w.cazh_blocks_last_cols_mask(this.ptr) >>> 0,
      boxesMask: w.cazh_blocks_last_boxes_mask(this.ptr) >>> 0,
      placedCount: w.cazh_blocks_last_placed_count(this.ptr) >>> 0,
      refilled: (w.cazh_blocks_last_refilled(this.ptr) >>> 0) === 1,
      gameOverNow: (w.cazh_blocks_last_game_over(this.ptr) >>> 0) === 1,
      gameOver: (w.cazh_blocks_game_over(this.ptr) >>> 0) === 1,
      score: w.cazh_blocks_score(this.ptr) >>> 0,
      moves: w.cazh_blocks_moves(this.ptr) >>> 0,
      bestStreak: w.cazh_blocks_best_streak(this.ptr) >>> 0,
      totalUnits: w.cazh_blocks_total_units(this.ptr) >>> 0,
      bestCombo: w.cazh_blocks_best_combo(this.ptr) >>> 0,
    };
  }
}

function randomSeed32(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] >>> 0;
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

/** Read an optional `?seed=123` from the page URL or hash query, for replayable QA games. */
export function seedFromLocation(): number | undefined {
  try {
    const hash = window.location.hash;
    const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
    const params = new URLSearchParams(hashQuery ? `${hashQuery}&${window.location.search.replace(/^\?/, '')}` : window.location.search);
    const raw = params.get('seed');
    if (raw === null || raw.trim() === '') return undefined;
    const seed = Number.parseInt(raw, 10);
    return Number.isFinite(seed) ? seed >>> 0 : undefined;
  } catch {
    return undefined;
  }
}

/** Pure helper mirroring the spec's placement validity rule, used only for ghost previews. */
export function canPlaceOnBoard(
  piece: RackPiece,
  row: number,
  col: number,
  board: ArrayLike<number>,
): boolean {
  if (!Number.isInteger(row) || !Number.isInteger(col)) return false;
  for (const cell of piece.cells) {
    const r = row + cell.dy;
    const c = col + cell.dx;
    if (r < 0 || r >= BOARD_SIZE || c < 0 || c >= BOARD_SIZE) return false;
    if (board[r * BOARD_SIZE + c] !== 0) return false;
  }
  return true;
}

/** Cell indexes a piece would cover when anchored at (row, col). */
export function pieceCellIndexes(piece: RackPiece, row: number, col: number): number[] {
  return piece.cells.map((cell) => (row + cell.dy) * BOARD_SIZE + (col + cell.dx));
}

export interface MatchPreview {
  rowsMask: number;
  colsMask: number;
  boxesMask: number;
  /** Completed rows + columns + 3×3 boxes. */
  units: number;
  /** Unique board cells belonging to at least one completed unit. */
  cells: number[];
}

/**
 * Preview-only helper: predicts which units a placement would complete, so the board can
 * highlight matching rows/columns/boxes under the ghost. The Blood engine remains the
 * authority once the piece is actually placed.
 */
export function previewMatches(
  piece: RackPiece,
  row: number,
  col: number,
  board: ArrayLike<number>,
): MatchPreview {
  const empty: MatchPreview = { rowsMask: 0, colsMask: 0, boxesMask: 0, units: 0, cells: [] };
  if (!canPlaceOnBoard(piece, row, col, board)) return empty;

  const filled = new Uint8Array(BOARD_CELLS);
  for (let i = 0; i < BOARD_CELLS; i += 1) filled[i] = board[i] ? 1 : 0;
  for (const index of pieceCellIndexes(piece, row, col)) filled[index] = 1;

  let rowsMask = 0;
  let colsMask = 0;
  let boxesMask = 0;
  let units = 0;

  for (let r = 0; r < BOARD_SIZE; r += 1) {
    let full = true;
    for (let c = 0; c < BOARD_SIZE; c += 1) {
      if (!filled[r * BOARD_SIZE + c]) {
        full = false;
        break;
      }
    }
    if (full) {
      rowsMask |= 1 << r;
      units += 1;
    }
  }

  for (let c = 0; c < BOARD_SIZE; c += 1) {
    let full = true;
    for (let r = 0; r < BOARD_SIZE; r += 1) {
      if (!filled[r * BOARD_SIZE + c]) {
        full = false;
        break;
      }
    }
    if (full) {
      colsMask |= 1 << c;
      units += 1;
    }
  }

  for (let br = 0; br < 3; br += 1) {
    for (let bc = 0; bc < 3; bc += 1) {
      let full = true;
      for (let dr = 0; dr < 3 && full; dr += 1) {
        for (let dc = 0; dc < 3; dc += 1) {
          if (!filled[(br * 3 + dr) * BOARD_SIZE + bc * 3 + dc]) {
            full = false;
            break;
          }
        }
      }
      if (full) {
        boxesMask |= 1 << (br * 3 + bc);
        units += 1;
      }
    }
  }

  if (!units) return empty;

  const cells: number[] = [];
  for (let index = 0; index < BOARD_CELLS; index += 1) {
    if (!filled[index]) continue;
    const r = (index / BOARD_SIZE) | 0;
    const c = index % BOARD_SIZE;
    const box = ((r / 3) | 0) * 3 + ((c / 3) | 0);
    if (((rowsMask >> r) & 1) || ((colsMask >> c) & 1) || ((boxesMask >> box) & 1)) {
      cells.push(index);
    }
  }

  return { rowsMask, colsMask, boxesMask, units, cells };
}
