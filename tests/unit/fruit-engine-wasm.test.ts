import { describe, expect, it } from 'vitest';
import { FruitOracle } from '../helpers/fruit-oracle';

const WIDTH = 400;
const HEIGHT = 560;
const ORACLE_TIERS = [15, 20, 26, 33, 41, 50, 60, 72];

describe('Fruit Merge WASM engine (public/engines/fruit-merge.wasm)', () => {
  it('boots with the eight expected tiers and a deterministic two-fruit queue', async () => {
    const first = await FruitOracle.load();
    first.reset(2);
    expect(first.tierRadii).toEqual(ORACLE_TIERS);
    const snap = first.snapshot();
    expect(snap.fruits).toEqual([]);
    expect(snap.score).toBe(0);
    expect(snap.merges).toBe(0);
    expect(snap.gameOver).toBe(false);
    expect(snap.canDrop).toBe(true);
    expect(snap.current).toBe(0);
    expect(snap.next).toBe(0);

    const second = await FruitOracle.load();
    second.reset(2);
    expect(second.snapshot().current).toBe(snap.current);
    expect(second.snapshot().next).toBe(snap.next);
  });

  it('drops, respects the 0.4 s cooldown, merges two cherries into a strawberry (+10) and emits an event', async () => {
    const oracle = await FruitOracle.load();
    oracle.reset(2);

    expect(oracle.drop(200)).toBe(true);
    expect(oracle.canDrop()).toBe(false);
    expect(oracle.drop(200)).toBe(false); // cooldown blocks a second drop
    oracle.step(47);
    expect(oracle.canDrop()).toBe(false); // 47 ticks < 48
    oracle.step(1);
    expect(oracle.canDrop()).toBe(true);

    expect(oracle.drop(200)).toBe(true);
    const { events, ticks } = oracle.stepUntilEvents(400);
    expect(ticks).toBeGreaterThan(0);
    expect(events).toHaveLength(1);
    expect(events[0].tier).toBe(1); // Strawberry
    expect(events[0].kind).toBe(0); // normal merge, not a max-tier pop
    expect(events[0].x).toBeCloseTo(200, 0);
    expect(oracle.pollEvents()).toEqual([]); // reading cleared the batch

    const snap = oracle.snapshot();
    expect(snap.score).toBe(10);
    expect(snap.merges).toBe(1);
    expect(snap.dropped).toBe(2);
    expect(snap.count).toBe(1);
    expect(snap.bestTier).toBe(1);
    expect(snap.fruits[0].tier).toBe(1);
    expect(snap.fruits[0].radius).toBe(20);
    expect(snap.fruits[0].y).toBeLessThanOrEqual(HEIGHT - 20 + 0.5);

    // Replaying the same seed and drops produces the same state.
    const replay = await FruitOracle.load();
    replay.reset(2);
    expect(replay.dropAndWaitReady(200)).toBe(48);
    replay.drop(200);
    replay.step(ticks);
    replay.pollEvents();
    const again = replay.snapshot();
    expect(again.score).toBe(snap.score);
    expect(again.fruits[0].x).toBeCloseTo(snap.fruits[0].x, 4);
    expect(again.fruits[0].y).toBeCloseTo(snap.fruits[0].y, 4);
  });

  it('clamps extreme drop positions to the jar walls and never lets fruit escape', async () => {
    const oracle = await FruitOracle.load();
    oracle.reset(1);
    expect(oracle.drop(-500)).toBe(true);
    oracle.step(300);
    let snap = oracle.snapshot();
    expect(snap.fruits).toHaveLength(1);
    expect(snap.fruits[0].x).toBeCloseTo(snap.fruits[0].radius, 1);
    expect(snap.fruits[0].y).toBeLessThanOrEqual(HEIGHT - snap.fruits[0].radius + 0.5);

    expect(oracle.canDrop()).toBe(true);
    expect(oracle.drop(99999)).toBe(true);
    oracle.step(360);
    snap = oracle.snapshot();
    expect(snap.fruits.length).toBeGreaterThanOrEqual(1);
    for (const fruit of snap.fruits) {
      expect(fruit.x).toBeGreaterThanOrEqual(fruit.radius - 0.5);
      expect(fruit.x).toBeLessThanOrEqual(WIDTH - fruit.radius + 0.5);
      expect(fruit.y).toBeLessThanOrEqual(HEIGHT - fruit.radius + 0.5);
    }
    const rightmost = Math.max(...snap.fruits.map((fruit) => fruit.x + fruit.radius));
    expect(rightmost).toBeCloseTo(WIDTH, 0);
  });

  it('overflows into game over when fruit is dumped without merging and then freezes', async () => {
    const oracle = await FruitOracle.load();
    oracle.reset(3);
    // Scatter drops across the width at a steady rhythm; eventually the pile (even with merges)
    // rests above the line long enough to overflow. Rolling fruit finds more merges, so seed 3
    // takes around 900 drops before the jar fills.
    const dropXs = [15, 385, 60, 340, 110, 290, 35, 365, 160, 240, 85, 315];
    let drops = 0;
    for (let i = 0; i < 1100 && !oracle.snapshot().gameOver; i += 1) {
      let wait = 0;
      while (!oracle.canDrop() && wait < 400) {
        oracle.step();
        wait += 1;
      }
      if (oracle.snapshot().gameOver) break;
      expect(oracle.drop(dropXs[i % dropXs.length])).toBe(true);
      drops += 1;
      oracle.step(55);
    }
    const snap = oracle.snapshot();
    expect(snap.gameOver).toBe(true);
    expect(snap.danger).toBe(1);
    expect(drops).toBeGreaterThan(20);
    expect(snap.merges).toBeGreaterThan(0);
    expect(oracle.drop(200)).toBe(false);

    // Step is frozen after game over.
    const before = JSON.stringify(snap.fruits);
    oracle.step(120);
    expect(JSON.stringify(oracle.snapshot().fruits)).toBe(before);
  });
});
