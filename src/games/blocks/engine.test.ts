import { describe, expect, it } from 'vitest';
import {
  BOARD_CELLS,
  MASK_GRID,
  canPlaceOnBoard,
  decodeMask,
  pieceCellIndexes,
  previewMatches,
  seedFromLocation,
  type RackPiece,
} from './engine';

describe('decodeMask', () => {
  it('uses a 5x5 mask grid', () => {
    expect(MASK_GRID).toBe(5);
    expect(decodeMask(0)).toEqual({ width: 0, height: 0, cells: [] });
  });

  it('decodes a classic 3x3 shape (U pentomino: ### / #.#) in 5-wide encoding', () => {
    // bits: (0,0)=0, (1,0)=1, (2,0)=2, (0,1)=5, (2,1)=7  ->  1+2+4+32+128 = 167
    expect(decodeMask(167)).toEqual({
      width: 3,
      height: 2,
      cells: [
        { dx: 0, dy: 0, bit: 0 },
        { dx: 1, dy: 0, bit: 1 },
        { dx: 2, dy: 0, bit: 2 },
        { dx: 0, dy: 1, bit: 5 },
        { dx: 2, dy: 1, bit: 7 },
      ],
    });
  });

  it('decodes a vertical 3-bar in 5-wide encoding', () => {
    // bits 0, 5, 10 -> 1 + 32 + 1024 = 1057
    expect(decodeMask(1057)).toEqual({
      width: 1,
      height: 3,
      cells: [
        { dx: 0, dy: 0, bit: 0 },
        { dx: 0, dy: 1, bit: 5 },
        { dx: 0, dy: 2, bit: 10 },
      ],
    });
  });

  it('decodes all 9 bits of the full 3x3 square', () => {
    const decoded = decodeMask(7399);
    expect(decoded.width).toBe(3);
    expect(decoded.height).toBe(3);
    expect(decoded.cells).toHaveLength(9);
    expect(decoded.cells.map((cell) => cell.bit)).toEqual([0, 1, 2, 5, 6, 7, 10, 11, 12]);
  });

  it('decodes the 4-cell and 5-cell straight bars in both orientations', () => {
    expect(decodeMask(15)).toMatchObject({ width: 4, height: 1 });
    expect(decodeMask(15).cells.map((cell) => [cell.dx, cell.dy, cell.bit])).toEqual([
      [0, 0, 0],
      [1, 0, 1],
      [2, 0, 2],
      [3, 0, 3],
    ]);

    expect(decodeMask(33825)).toMatchObject({ width: 1, height: 4 });
    expect(decodeMask(33825).cells.map((cell) => [cell.dx, cell.dy, cell.bit])).toEqual([
      [0, 0, 0],
      [0, 1, 5],
      [0, 2, 10],
      [0, 3, 15],
    ]);

    expect(decodeMask(31)).toMatchObject({ width: 5, height: 1 });
    expect(decodeMask(31).cells.map((cell) => cell.bit)).toEqual([0, 1, 2, 3, 4]);

    expect(decodeMask(1082401)).toMatchObject({ width: 1, height: 5 });
    expect(decodeMask(1082401).cells.map((cell) => cell.bit)).toEqual([0, 5, 10, 15, 20]);
  });
});

function pieceFromMask(slot: number, mask: number, color = 1): RackPiece {
  const { width, height, cells } = decodeMask(mask);
  return { slot, mask, color, width, height, cells };
}

describe('canPlaceOnBoard', () => {
  const empty = Array.from({ length: BOARD_CELLS }, () => 0);
  const verticalBar = pieceFromMask(1, 1057);

  it('accepts an empty in-bounds placement', () => {
    expect(canPlaceOnBoard(verticalBar, 0, 0, empty)).toBe(true);
    expect(canPlaceOnBoard(verticalBar, 6, 8, empty)).toBe(true);
  });

  it('rejects hanging off any edge, out-of-range anchors, and non-integers', () => {
    expect(canPlaceOnBoard(verticalBar, 7, 0, empty)).toBe(false);
    expect(canPlaceOnBoard(verticalBar, -1, 0, empty)).toBe(false);
    expect(canPlaceOnBoard(verticalBar, 0, 9, empty)).toBe(false);
    expect(canPlaceOnBoard(verticalBar, 0, 8, empty)).toBe(true);
    expect(canPlaceOnBoard(verticalBar, 0.5, 0, empty)).toBe(false);
    expect(canPlaceOnBoard(verticalBar, Number.NaN, 0, empty)).toBe(false);
  });

  it('fits 4- and 5-cell bars along the far edges but not past them', () => {
    const h4 = pieceFromMask(0, 15);
    const v4 = pieceFromMask(0, 33825);
    const h5 = pieceFromMask(0, 31);
    const v5 = pieceFromMask(0, 1082401);

    expect(canPlaceOnBoard(h4, 8, 5, empty)).toBe(true);
    expect(canPlaceOnBoard(h4, 8, 6, empty)).toBe(false); // 6 + 4 > 9
    expect(canPlaceOnBoard(v4, 5, 8, empty)).toBe(true);
    expect(canPlaceOnBoard(v4, 6, 8, empty)).toBe(false); // 6 + 4 > 9

    expect(canPlaceOnBoard(h5, 0, 4, empty)).toBe(true);
    expect(canPlaceOnBoard(h5, 0, 5, empty)).toBe(false); // 5 + 5 > 9
    expect(canPlaceOnBoard(v5, 4, 8, empty)).toBe(true);
    expect(canPlaceOnBoard(v5, 5, 8, empty)).toBe(false); // 5 + 5 > 9
  });

  it('rejects any overlap with occupied cells', () => {
    const board = empty.slice();
    board[1 * 9 + 2] = 4; // middle cell of a shape anchored at (0, 2)
    expect(canPlaceOnBoard(verticalBar, 0, 2, board)).toBe(false);
    expect(canPlaceOnBoard(verticalBar, 0, 1, board)).toBe(true);

    const longBar = pieceFromMask(0, 31);
    const longBoard = empty.slice();
    longBoard[4 * 9 + 8] = 2;
    expect(canPlaceOnBoard(longBar, 4, 3, longBoard)).toBe(true); // cols 3..7
    expect(canPlaceOnBoard(longBar, 4, 4, longBoard)).toBe(false); // cols 4..8 hits (4,8)
  });
});

describe('pieceCellIndexes', () => {
  it('returns row-major board indexes relative to the anchor', () => {
    const piece = pieceFromMask(0, 167); // ### / #.#
    expect(pieceCellIndexes(piece, 2, 3)).toEqual([21, 22, 23, 30, 32]);
  });

  it('maps a 5-long horizontal bar to five consecutive cells and a vertical bar to five rows', () => {
    expect(pieceCellIndexes(pieceFromMask(0, 31), 4, 4)).toEqual([40, 41, 42, 43, 44]);
    expect(pieceCellIndexes(pieceFromMask(0, 1082401), 4, 8)).toEqual([44, 53, 62, 71, 80]);
  });
});

describe('previewMatches', () => {
  const empty = Array.from({ length: BOARD_CELLS }, () => 0);
  const dot = pieceFromMask(0, 1);

  it('returns no matches for a quiet placement or an invalid one', () => {
    expect(previewMatches(dot, 4, 4, empty)).toEqual({
      rowsMask: 0,
      colsMask: 0,
      boxesMask: 0,
      units: 0,
      cells: [],
    });

    const board = empty.slice();
    board[0] = 3;
    expect(previewMatches(dot, 0, 0, board).units).toBe(0);
  });

  it('detects a completed row', () => {
    const board = empty.slice();
    for (let col = 0; col < 9; col += 1) board[4 * 9 + col] = col === 4 ? 0 : 2;
    expect(previewMatches(dot, 4, 4, board)).toEqual({
      rowsMask: 1 << 4,
      colsMask: 0,
      boxesMask: 0,
      units: 1,
      cells: [36, 37, 38, 39, 40, 41, 42, 43, 44],
    });
  });

  it('detects a completed column', () => {
    const board = empty.slice();
    for (let row = 0; row < 9; row += 1) board[row * 9 + 8] = row === 2 ? 0 : 5;
    const match = previewMatches(dot, 2, 8, board);
    expect(match.rowsMask).toBe(0);
    expect(match.colsMask).toBe(1 << 8);
    expect(match.boxesMask).toBe(0);
    expect(match.units).toBe(1);
    expect(match.cells).toEqual([8, 17, 26, 35, 44, 53, 62, 71, 80]);
  });

  it('detects a completed 3x3 box', () => {
    const board = empty.slice();
    for (let row = 3; row <= 5; row += 1) {
      for (let col = 3; col <= 5; col += 1) {
        if (row === 4 && col === 4) continue;
        board[row * 9 + col] = 6;
      }
    }
    const match = previewMatches(dot, 4, 4, board);
    expect(match.rowsMask).toBe(0);
    expect(match.colsMask).toBe(0);
    expect(match.boxesMask).toBe(1 << 4);
    expect(match.units).toBe(1);
    expect(match.cells).toEqual([30, 31, 32, 39, 40, 41, 48, 49, 50]);
  });

  it('detects every completed unit in a combo', () => {
    const rowCol = empty.slice();
    for (let i = 0; i < 9; i += 1) {
      if (i !== 4) {
        rowCol[4 * 9 + i] = 1;
        rowCol[i * 9 + 4] = 1;
      }
    }
    const cross = previewMatches(dot, 4, 4, rowCol);
    expect(cross.rowsMask).toBe(1 << 4);
    expect(cross.colsMask).toBe(1 << 4);
    expect(cross.boxesMask).toBe(0);
    expect(cross.units).toBe(2);
    expect(cross.cells).toHaveLength(17);

    const triple = rowCol.slice();
    for (let row = 3; row <= 5; row += 1) {
      for (let col = 3; col <= 5; col += 1) {
        if (row !== 4 || col !== 4) triple[row * 9 + col] = 1;
      }
    }
    const all = previewMatches(dot, 4, 4, triple);
    expect(all.rowsMask).toBe(1 << 4);
    expect(all.colsMask).toBe(1 << 4);
    expect(all.boxesMask).toBe(1 << 4);
    expect(all.units).toBe(3);
    expect(all.cells).toHaveLength(21);
  });

  it('highlights two rows completed by one vertical piece', () => {
    const board = empty.slice();
    for (const row of [0, 1]) {
      for (let col = 0; col < 9; col += 1) {
        board[row * 9 + col] = col === 4 ? 0 : 3;
      }
    }
    const verticalDomino = pieceFromMask(0, 33);
    const match = previewMatches(verticalDomino, 0, 4, board);
    expect(match.rowsMask).toBe((1 << 0) | (1 << 1));
    expect(match.units).toBe(2);
    expect(match.cells).toHaveLength(18);
  });
});

describe('seedFromLocation', () => {
  it('returns undefined when no seed is present', () => {
    expect(seedFromLocation()).toBeUndefined();
  });
});
