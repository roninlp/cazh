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

  it('reproduces the seed-12345 column clear via the raw ABI', async () => {
    const oracle = await BlocksOracle.load();
    oracle.reset(12345);
    let outcome;
    for (let i = 0; i < 4; i += 1) {
      const move = oracle.chooseBestMove();
      expect(move).not.toBeNull();
      outcome = oracle.play(move!);
      expect(outcome.ok).toBe(true);
    }
    expect(outcome!.units).toBe(1);
    expect(outcome!.cleared).toBe(9);
    expect(outcome!.gain).toBe(193);
    expect(outcome!.score).toBe(204);
    expect(outcome!.streak).toBe(1);
    expect(oracle.moves()).toBe(4);
  });

  it('produces a double-unit combo for seed 362', async () => {
    const oracle = await BlocksOracle.load();
    oracle.reset(362);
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
    expect(combo!.gain).toBe(486);
    expect(oracle.bestCombo()).toBe(2);
  });

  it('ends a naive run for seed 169 after 14 moves with a final score', async () => {
    const oracle = await BlocksOracle.load();
    oracle.reset(169);
    let moves = 0;
    while (!oracle.gameOver() && moves < 100) {
      const move = oracle.firstPlayableMove();
      if (!move) break;
      expect(oracle.play(move).ok).toBe(true);
      moves += 1;
    }
    expect(moves).toBe(14);
    expect(oracle.gameOver()).toBe(true);
    expect(oracle.score()).toBe(434);
  });
});
