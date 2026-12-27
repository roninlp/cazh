import { describe, expect, it } from 'vitest';
import { BlocksOracle } from '../helpers/blocks-oracle';

describe('Blocks WASM engine (public/engines/blocks.wasm)', () => {
  it('boots with a deterministic three-piece rack for a seed', async () => {
    const first = await BlocksOracle.load();
    first.reset(12345);
    const rack = first.rack();
    expect(rack).toHaveLength(3);
    expect(rack.every((piece) => piece && piece.mask > 0 && piece.color >= 1 && piece.color <= 8)).toBe(true);
    expect(first.board().every((cell) => cell === 0)).toBe(true);
    expect(first.score()).toBe(0);
    expect(first.gameOver()).toBe(false);

    const second = await BlocksOracle.load();
    second.reset(12345);
    expect(second.rack()).toEqual(rack);
  });

  it('reproduces the seed-1 line clear via the raw ABI', async () => {
    const oracle = await BlocksOracle.load();
    oracle.reset(1);
    let outcome;
    for (let i = 0; i < 4; i += 1) {
      const move = oracle.chooseBestMove();
      expect(move).not.toBeNull();
      outcome = oracle.play(move!);
      expect(outcome.ok).toBe(true);
    }
    expect(outcome!.units).toBe(1);
    expect(outcome!.cleared).toBe(9);
    expect(outcome!.gain).toBe(194);
    expect(outcome!.score).toBe(205);
    expect(outcome!.streak).toBe(1);
    expect(oracle.moves()).toBe(4);
  });

  it('includes 4- and 5-cell straight bars in the live shape pool', async () => {
    const oracle = await BlocksOracle.load();
    // Seed 38 opens with a vertical 5-bar (slot 1) and a horizontal 5-bar (slot 2).
    oracle.reset(38);
    const masks = oracle.rack().map((piece) => piece?.mask ?? 0);
    expect(masks[1]).toBe(1082401); // vertical I5
    expect(masks[2]).toBe(31); // horizontal I5

    const h5 = oracle.rack()[2]!;
    expect(h5.width).toBe(5);
    expect(h5.height).toBe(1);
    expect(oracle.play({ slot: 2, row: 8, col: 4, w: 5, h: 1 }).ok).toBe(true);

    const v5 = oracle.rack()[1]!;
    expect(v5.width).toBe(1);
    expect(v5.height).toBe(5);
    expect(oracle.play({ slot: 1, row: 4, col: 0, w: 1, h: 5 }).ok).toBe(true);
    // Both five-bars pay their 5 placed cells and nothing else.
    expect(oracle.score()).toBe(10);

    // Seed 2 opens with a horizontal 4-bar in slot 1; seed 4 with a vertical 4-bar.
    oracle.reset(2);
    expect(oracle.rack()[1]?.mask).toBe(15);
    oracle.reset(4);
    expect(oracle.rack()[1]?.mask).toBe(33825);
  });

  it('produces a double-unit combo for seed 172', async () => {
    const oracle = await BlocksOracle.load();
    oracle.reset(172);
    let combo = null;
    for (let i = 0; i < 9; i += 1) {
      const move = oracle.chooseBestMove();
      if (!move) break;
      const outcome = oracle.play(move);
      if (outcome.units >= 2) {
        combo = outcome;
        break;
      }
    }
    expect(combo).not.toBeNull();
    expect(combo!.units).toBe(2);
    expect(combo!.gain).toBe(459);
    expect(oracle.bestCombo()).toBe(2);
  });

  it('ends a naive run for seed 53 after 14 moves with a final score', async () => {
    const oracle = await BlocksOracle.load();
    oracle.reset(53);
    let moves = 0;
    while (!oracle.gameOver() && moves < 100) {
      const move = oracle.firstPlayableMove();
      if (!move) break;
      expect(oracle.play(move).ok).toBe(true);
      moves += 1;
    }
    expect(moves).toBe(14);
    expect(oracle.gameOver()).toBe(true);
    expect(oracle.score()).toBe(236);
  });
});
