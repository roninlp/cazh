import { describe, expect, it } from 'vitest';
import { COVER_PATTERN } from './BlocksCover';

describe('Blocks cover art pattern', () => {
  const rows = COVER_PATTERN.map((row) => [...row].map(Number));
  const cells = rows.flat();

  it('is a 9x9 board of valid colour ids', () => {
    expect(COVER_PATTERN).toHaveLength(9);
    for (const row of COVER_PATTERN) expect(row).toHaveLength(9);
    expect(cells).toHaveLength(81);
    expect(cells.every((id) => Number.isInteger(id) && id >= 0 && id <= 8)).toBe(true);
  });

  it('looks like a real mid-game board: no completed row, column or 3x3 box', () => {
    for (let r = 0; r < 9; r += 1) {
      expect(rows[r].every((id) => id > 0), `row ${r} should not be full`).toBe(false);
    }
    for (let c = 0; c < 9; c += 1) {
      expect(rows.every((row) => row[c] > 0), `column ${c} should not be full`).toBe(false);
    }
    for (let br = 0; br < 3; br += 1) {
      for (let bc = 0; bc < 3; bc += 1) {
        const full = [0, 1, 2].every((dr) =>
          [0, 1, 2].every((dc) => rows[br * 3 + dr][bc * 3 + dc] > 0),
        );
        expect(full, `box ${br},${bc} should not be full`).toBe(false);
      }
    }
  });

  it('uses a lively mix of pieces (at least six colours and 40+ tiles)', () => {
    expect(new Set(cells.filter((id) => id > 0)).size).toBeGreaterThanOrEqual(6);
    expect(cells.filter((id) => id > 0).length).toBeGreaterThanOrEqual(40);
  });
});
