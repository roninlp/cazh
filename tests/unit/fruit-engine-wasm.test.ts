import { describe, expect, it } from 'vitest';
import { PHYSICS_PARAMS, PHYSICS_PARAM_COUNT } from '../../src/games/fruit-merge/physicsParams';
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

    // The physics dev-panel metadata matches the engine's live-tunable parameter table.
    expect(first.paramCount()).toBe(PHYSICS_PARAM_COUNT);
    expect(PHYSICS_PARAMS.map((param) => param.id)).toEqual(
      Array.from({ length: PHYSICS_PARAM_COUNT }, (_, index) => index),
    );
    for (const def of PHYSICS_PARAMS) {
      expect(first.getParam(def.id)).toBeCloseTo(def.defaultValue, 4);
    }
    expect(first.setParam(0, 800)).toBe(true);
    expect(first.getParam(0)).toBe(800);
    expect(first.setParam(PHYSICS_PARAM_COUNT, 1)).toBe(false);
    first.resetParams();
    expect(first.getParam(0)).toBe(PHYSICS_PARAMS[0].defaultValue);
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

  it('clamps extreme drop positions and rolls fruit out of the rounded jar corners', async () => {
    const cornerRadius = 36;
    const insideJar = (fruit: { x: number; y: number; radius: number }) => {
      expect(fruit.x).toBeGreaterThanOrEqual(fruit.radius - 0.5);
      expect(fruit.x).toBeLessThanOrEqual(WIDTH - fruit.radius + 0.5);
      expect(fruit.y).toBeLessThanOrEqual(HEIGHT - fruit.radius + 0.5);
      if (fruit.radius < cornerRadius && fruit.y > HEIGHT - cornerRadius) {
        if (fruit.x < cornerRadius) {
          const d = Math.hypot(fruit.x - cornerRadius, fruit.y - (HEIGHT - cornerRadius));
          expect(d).toBeLessThanOrEqual(cornerRadius - fruit.radius + 0.5);
        } else if (fruit.x > WIDTH - cornerRadius) {
          const d = Math.hypot(fruit.x - (WIDTH - cornerRadius), fruit.y - (HEIGHT - cornerRadius));
          expect(d).toBeLessThanOrEqual(cornerRadius - fruit.radius + 0.5);
        }
      }
    };

    const oracle = await FruitOracle.load();
    oracle.reset(1);
    expect(oracle.drop(-500)).toBe(true);
    let snap = oracle.snapshot();
    expect(snap.fruits).toHaveLength(1);
    // Spawn x is clamped to the left wall at the fruit's radius.
    expect(snap.fruits[0].x).toBeCloseTo(snap.fruits[0].radius, 4);
    oracle.step(300);
    snap = oracle.snapshot();
    expect(snap.fruits).toHaveLength(1);
    insideJar(snap.fruits[0]);
    // The rounded corner deflects the wall-dropped fruit back into the jar.
    expect(snap.fruits[0].x).toBeGreaterThan(snap.fruits[0].radius + 40);

    expect(oracle.canDrop()).toBe(true);
    expect(oracle.drop(99999)).toBe(true);
    oracle.step(400);
    snap = oracle.snapshot();
    expect(snap.fruits.length).toBeGreaterThanOrEqual(1);
    for (const fruit of snap.fruits) insideJar(fruit);
  });

  it('overflows into game over when fruit is dumped without merging and then freezes', async () => {
    const oracle = await FruitOracle.load();
    oracle.reset(4);
    // Scatter drops across the width at a steady rhythm; eventually the pile (even with merges)
    // rests above the line long enough to overflow. Rolling fruit finds more merges, so seed 4
    // takes around 400 drops before the jar fills.
    const dropXs = [15, 385, 60, 340, 110, 290, 35, 365, 160, 240, 85, 315];
    let drops = 0;
    for (let i = 0; i < 1200 && !oracle.snapshot().gameOver; i += 1) {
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
