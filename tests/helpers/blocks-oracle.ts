/**
 * Test-only oracle for Blocks. It loads the same compiled WASM engine directly in Node so
 * browser tests can pick deterministic moves and assert every HUD value against the ABI.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface OraclePiece {
  slot: number;
  mask: number;
  color: number;
  width: number;
  height: number;
  cells: Array<[number, number]>;
}

export interface OracleMove {
  slot: number;
  row: number;
  col: number;
  w: number;
  h: number;
}

export interface OracleOutcome {
  ok: boolean;
  score: number;
  moves: number;
  units: number;
  streak: number;
  bestStreak: number;
  gain: number;
  cleared: number;
  refilled: boolean;
  gameOver: boolean;
}

type RawExport = WebAssembly.Memory | ((...args: number[]) => number);

const WASM_PATH = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'public', 'engines', 'blocks.wasm');

function decodeMask(mask: number): { width: number; height: number; cells: Array<[number, number]> } {
  const cells: Array<[number, number]> = [];
  let width = 0;
  let height = 0;
  // Engine shapes use a 5x5 mask grid (bit = dy * 5 + dx).
  for (let dy = 0; dy < 5; dy += 1) {
    for (let dx = 0; dx < 5; dx += 1) {
      if ((mask >> (dy * 5 + dx)) & 1) {
        cells.push([dx, dy]);
        width = Math.max(width, dx + 1);
        height = Math.max(height, dy + 1);
      }
    }
  }
  return { width, height, cells };
}

export class BlocksOracle {
  private readonly raw: Record<string, RawExport>;
  private readonly ptr: number;
  private readonly stateSize: number;

  private constructor(raw: Record<string, RawExport>) {
    this.raw = raw;
    this.stateSize = this.call('cazh_blocks_state_size');
    this.ptr = this.call('blood_alloc', this.stateSize, 8);
  }

  static async load(): Promise<BlocksOracle> {
    const bytes = readFileSync(WASM_PATH);
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const raw = instance.exports as unknown as Record<string, RawExport>;
    return new BlocksOracle(raw);
  }

  private call(name: string, ...args: number[]): number {
    const fn = this.raw[name];
    if (typeof fn !== 'function') throw new Error(`Oracle missing WASM export ${name}`);
    return fn(...args) >>> 0;
  }

  /** Mirrors BlocksEngine.reset(seed) in src/games/blocks/engine.ts. */
  reset(seed: number): void {
    const seedLo = seed >>> 0;
    const mixed = Math.imul(seedLo ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35;
    this.call('cazh_blocks_reset', this.ptr, seedLo, mixed >>> 0);
  }

  board(): number[] {
    const cells: number[] = [];
    for (let row = 0; row < 9; row += 1) {
      for (let col = 0; col < 9; col += 1) {
        cells.push(this.call('cazh_blocks_cell', this.ptr, row, col));
      }
    }
    return cells;
  }

  rack(): Array<OraclePiece | null> {
    const result: Array<OraclePiece | null> = [];
    for (let slot = 0; slot < 3; slot += 1) {
      const mask = this.call('cazh_blocks_piece_mask', this.ptr, slot);
      if (!mask) {
        result.push(null);
        continue;
      }
      const { width, height, cells } = decodeMask(mask);
      result.push({
        slot,
        mask,
        color: this.call('cazh_blocks_piece_color', this.ptr, slot),
        width,
        height,
        cells,
      });
    }
    return result;
  }

  score(): number {
    return this.call('cazh_blocks_score', this.ptr);
  }

  moves(): number {
    return this.call('cazh_blocks_moves', this.ptr);
  }

  streak(): number {
    return this.call('cazh_blocks_streak', this.ptr);
  }

  bestStreak(): number {
    return this.call('cazh_blocks_best_streak', this.ptr);
  }

  gameOver(): boolean {
    return this.call('cazh_blocks_game_over', this.ptr) === 1;
  }

  place(move: OracleMove): boolean {
    return this.call('cazh_blocks_place', this.ptr, move.slot, move.row, move.col) === 1;
  }

  play(move: OracleMove): OracleOutcome {
    const ok = this.place(move);
    return {
      ok,
      score: this.score(),
      moves: this.moves(),
      units: ok ? this.call('cazh_blocks_last_units', this.ptr) : 0,
      streak: ok ? this.call('cazh_blocks_last_streak', this.ptr) : 0,
      bestStreak: ok ? this.call('cazh_blocks_best_streak', this.ptr) : 0,
      gain: ok ? this.call('cazh_blocks_last_gain', this.ptr) : 0,
      cleared: ok ? this.call('cazh_blocks_last_cleared_count', this.ptr) : 0,
      refilled: ok ? this.call('cazh_blocks_last_refilled', this.ptr) === 1 : false,
      gameOver: this.gameOver(),
    };
  }

  totalUnits(): number {
    return this.call('cazh_blocks_total_units', this.ptr);
  }

  bestCombo(): number {
    return this.call('cazh_blocks_best_combo', this.ptr);
  }

  /** First legal move in slot → row → col order (a deliberately naive player). */
  firstPlayableMove(): OracleMove | null {
    const board = this.board();
    for (const piece of this.rack()) {
      if (!piece) continue;
      for (let row = 0; row <= 9 - piece.height; row += 1) {
        for (let col = 0; col <= 9 - piece.width; col += 1) {
          const fits = piece.cells.every(([dx, dy]) => board[(row + dy) * 9 + (col + dx)] === 0);
          if (fits) return { slot: piece.slot, row, col, w: piece.width, h: piece.height };
        }
      }
    }
    return null;
  }

  /**
   * Deterministic greedy player used by gameplay tests: prefers immediate clears, then
   * near-complete rows/columns/boxes, then keeping the board open. Mirrors the oracle
   * used to choose test seeds.
   */
  chooseBestMove(): OracleMove | null {
    const board = this.board();
    let best: { move: OracleMove; value: number } | null = null;

    for (const piece of this.rack()) {
      if (!piece) continue;
      for (let row = 0; row <= 9 - piece.height; row += 1) {
        for (let col = 0; col <= 9 - piece.width; col += 1) {
          const placed = piece.cells.map(([dx, dy]) => [row + dy, col + dx] as [number, number]);
          if (placed.some(([r, c]) => board[r * 9 + c] !== 0)) continue;
          const next = board.slice();
          for (const [r, c] of placed) next[r * 9 + c] = 1;

          let units = 0;
          const cleared = new Set<number>();
          for (let r = 0; r < 9; r += 1) {
            if (next.slice(r * 9, r * 9 + 9).every(Boolean)) {
              units += 1;
              for (let c = 0; c < 9; c += 1) cleared.add(r * 9 + c);
            }
          }
          for (let c = 0; c < 9; c += 1) {
            let full = true;
            for (let r = 0; r < 9; r += 1) {
              if (!next[r * 9 + c]) {
                full = false;
                break;
              }
            }
            if (full) {
              units += 1;
              for (let r = 0; r < 9; r += 1) cleared.add(r * 9 + c);
            }
          }
          for (let br = 0; br < 3; br += 1) {
            for (let bc = 0; bc < 3; bc += 1) {
              let full = true;
              for (let dr = 0; dr < 3 && full; dr += 1) {
                for (let dc = 0; dc < 3; dc += 1) {
                  if (!next[(br * 3 + dr) * 9 + bc * 3 + dc]) {
                    full = false;
                    break;
                  }
                }
              }
              if (full) {
                units += 1;
                for (let dr = 0; dr < 3; dr += 1) {
                  for (let dc = 0; dc < 3; dc += 1) cleared.add((br * 3 + dr) * 9 + bc * 3 + dc);
                }
              }
            }
          }

          let near = 0;
          const scoreLine = (count: number) => {
            if (count >= 6 && count < 9) near += count - 5;
          };
          for (let r = 0; r < 9; r += 1) scoreLine(next.slice(r * 9, r * 9 + 9).filter(Boolean).length);
          for (let c = 0; c < 9; c += 1) {
            let n = 0;
            for (let r = 0; r < 9; r += 1) if (next[r * 9 + c]) n += 1;
            scoreLine(n);
          }
          for (let br = 0; br < 3; br += 1) {
            for (let bc = 0; bc < 3; bc += 1) {
              let n = 0;
              for (let dr = 0; dr < 3; dr += 1) {
                for (let dc = 0; dc < 3; dc += 1) if (next[(br * 3 + dr) * 9 + bc * 3 + dc]) n += 1;
              }
              scoreLine(n);
            }
          }
          const empty = next.filter((cell) => !cell).length;
          const value =
            units * 100000 + cleared.size * 1000 + near * 20 - empty * 2 + piece.cells.length * 1.5;
          if (!best || value > best.value) {
            best = {
              value,
              move: { slot: piece.slot, row, col, w: piece.width, h: piece.height },
            };
          }
        }
      }
    }
    return best?.move ?? null;
  }
}
