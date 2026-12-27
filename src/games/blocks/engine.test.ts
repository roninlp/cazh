import { describe, expect, it } from 'vitest';
import {
  BOARD_CELLS,
  canPlaceOnBoard,
  decodeMask,
  pieceCellIndexes,
  seedFromLocation,
  type RackPiece,
} from './engine';

describe('decodeMask', () => {
  it('decodes the empty slot mask', () => {
    expect(decodeMask(0)).toEqual({ width: 0, height: 0, cells: [] });
  });

  it('decodes shapes as 3x3 bounding-box masks (bit = dy * 3 + dx)', () => {
    // U pentomino: ### / #.#
    expect(decodeMask(0b101111)).toEqual({
      width: 3,
      height: 2,
      cells: [
        { dx: 0, dy: 0, bit: 0 },
        { dx: 1, dy: 0, bit: 1 },
        { dx: 2, dy: 0, bit: 2 },
        { dx: 0, dy: 1, bit: 3 },
        { dx: 2, dy: 1, bit: 5 },
      ],
    });
    // Vertical 3-bar: #../#../#..
    expect(decodeMask(0b001001001)).toEqual({
      width: 1,
      height: 3,
      cells: [
        { dx: 0, dy: 0, bit: 0 },
        { dx: 0, dy: 1, bit: 3 },
        { dx: 0, dy: 2, bit: 6 },
      ],
    });
  });

  it('decodes all 9 bits of the full 3x3 square', () => {
    const decoded = decodeMask(0b111111111);
    expect(decoded.width).toBe(3);
    expect(decoded.height).toBe(3);
    expect(decoded.cells).toHaveLength(9);
  });
});

function pieceFromMask(slot: number, mask: number, color = 1): RackPiece {
  const { width, height, cells } = decodeMask(mask);
  return { slot, mask, color, width, height, cells };
}

describe('canPlaceOnBoard', () => {
  const empty = Array.from({ length: BOARD_CELLS }, () => 0);
  const verticalBar = pieceFromMask(1, 0b001001001);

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

  it('rejects any overlap with occupied cells', () => {
    const board = empty.slice();
    board[1 * 9 + 2] = 4; // middle cell of a shape anchored at (0, 2)
    expect(canPlaceOnBoard(verticalBar, 0, 2, board)).toBe(false);
    expect(canPlaceOnBoard(verticalBar, 0, 1, board)).toBe(true);
  });
});

describe('pieceCellIndexes', () => {
  it('returns row-major board indexes relative to the anchor', () => {
    const piece = pieceFromMask(0, 0b101111); // ### / #.#
    expect(pieceCellIndexes(piece, 2, 3)).toEqual([21, 22, 23, 30, 32]);
  });
});

describe('seedFromLocation', () => {
  it('returns undefined when no seed is present', () => {
    expect(seedFromLocation()).toBeUndefined();
  });
});
