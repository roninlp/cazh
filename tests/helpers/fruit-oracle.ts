/** Test-only raw-WASM oracle for Fruit Merge, mirroring the frontend bridge. */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

type RawExport = WebAssembly.Memory | ((...args: number[]) => number);

export interface FruitOracleEvent {
  x: number;
  y: number;
  tier: number;
  kind: number;
}

export interface FruitOracleSnapshot {
  count: number;
  fruits: Array<{ x: number; y: number; radius: number; tier: number; spin: number; angle: number }>;
  score: number;
  bestTier: number;
  merges: number;
  gameOver: boolean;
  current: number;
  next: number;
  dropped: number;
  canDrop: boolean;
  danger: number;
}

const WASM_PATH = join(
  dirname(fileURLToPath(import.meta.url)),
  '..',
  '..',
  'public',
  'engines',
  'fruit-merge.wasm',
);

export class FruitOracle {
  private readonly raw: Record<string, RawExport>;
  private readonly ptr: number;
  readonly tierRadii: number[];

  private constructor(raw: Record<string, RawExport>) {
    this.raw = raw;
    this.ptr = this.call('blood_alloc', this.call('cazh_fruit_state_size'), 8);
    this.tierRadii = [];
    for (let tier = 0; tier < this.call('cazh_fruit_tier_count'); tier += 1) {
      this.tierRadii.push(this.num('cazh_fruit_tier_radius', this.ptr, tier));
    }
  }

  static async load(): Promise<FruitOracle> {
    const bytes = readFileSync(WASM_PATH);
    const { instance } = await WebAssembly.instantiate(bytes, {});
    return new FruitOracle(instance.exports as unknown as Record<string, RawExport>);
  }

  private call(name: string, ...args: number[]): number {
    const fn = this.raw[name];
    if (typeof fn !== 'function') throw new Error(`Fruit oracle missing WASM export ${name}`);
    return fn(...args) >>> 0;
  }

  private num(name: string, ...args: number[]): number {
    const fn = this.raw[name];
    if (typeof fn !== 'function') throw new Error(`Fruit oracle missing WASM export ${name}`);
    return fn(...args);
  }

  paramCount(): number {
    return this.call('cazh_fruit_param_count');
  }

  getParam(id: number): number {
    return this.num('cazh_fruit_param_get', this.ptr, id);
  }

  setParam(id: number, value: number): boolean {
    return this.call('cazh_fruit_param_set', this.ptr, id, value) === 1;
  }

  resetParams(): void {
    this.call('cazh_fruit_params_reset', this.ptr);
  }

  /** Mirrors FruitMergeEngine.reset(seed): seedLo + mixed seedHi. */
  reset(seed: number): void {
    const seedLo = seed >>> 0;
    const mixed = Math.imul(seedLo ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35;
    this.call('cazh_fruit_reset', this.ptr, seedLo, mixed >>> 0);
  }

  step(steps = 1): void {
    for (let i = 0; i < steps; i += 1) this.call('cazh_fruit_step', this.ptr);
  }

  drop(x: number): boolean {
    return this.call('cazh_fruit_drop', this.ptr, x) === 1;
  }

  canDrop(): boolean {
    return this.call('cazh_fruit_can_drop', this.ptr) === 1;
  }

  /** Drop x, then advance ticks until the cooldown is over. Returns ticks waited. */
  dropAndWaitReady(x: number, maxTicks = 400): number {
    if (!this.drop(x)) throw new Error('Fruit oracle drop was rejected');
    let ticks = 0;
    while (!this.canDrop() && ticks < maxTicks) {
      this.step();
      ticks += 1;
    }
    return ticks;
  }

  pollEvents(): FruitOracleEvent[] {
    const count = this.call('cazh_fruit_poll_events', this.ptr);
    const events: FruitOracleEvent[] = [];
    for (let i = 0; i < count; i += 1) {
      events.push({
        x: this.num('cazh_fruit_event_x', this.ptr, i),
        y: this.num('cazh_fruit_event_y', this.ptr, i),
        tier: this.call('cazh_fruit_event_tier', this.ptr, i),
        kind: this.call('cazh_fruit_event_kind', this.ptr, i),
      });
    }
    return events;
  }

  snapshot(): FruitOracleSnapshot {
    const count = this.call('cazh_fruit_count', this.ptr);
    const fruits = [];
    for (let i = 0; i < count; i += 1) {
      fruits.push({
        x: this.num('cazh_fruit_fruit_x', this.ptr, i),
        y: this.num('cazh_fruit_fruit_y', this.ptr, i),
        radius: this.num('cazh_fruit_fruit_radius', this.ptr, i),
        tier: this.call('cazh_fruit_fruit_tier', this.ptr, i),
        spin: this.num('cazh_fruit_fruit_spin', this.ptr, i),
        angle: this.num('cazh_fruit_fruit_angle', this.ptr, i),
      });
    }
    return {
      count,
      fruits,
      score: this.call('cazh_fruit_score', this.ptr),
      bestTier: this.call('cazh_fruit_best_tier', this.ptr),
      merges: this.call('cazh_fruit_merges', this.ptr),
      gameOver: this.call('cazh_fruit_game_over', this.ptr) === 1,
      current: this.call('cazh_fruit_current', this.ptr),
      next: this.call('cazh_fruit_next', this.ptr),
      dropped: this.call('cazh_fruit_dropped', this.ptr),
      canDrop: this.canDrop(),
      danger: this.num('cazh_fruit_danger', this.ptr),
    };
  }

  /** Run steps until a merge event appears or maxTicks is exceeded. */
  stepUntilEvents(maxTicks = 400): { events: FruitOracleEvent[]; ticks: number } {
    for (let ticks = 1; ticks <= maxTicks; ticks += 1) {
      this.step();
      const events = this.pollEvents();
      if (events.length) return { events, ticks };
    }
    return { events: [], ticks: maxTicks };
  }
}
