/**
 * Typed C-ABI bridge to the Blood-compiled Fruit Merge engine
 * (`public/engines/fruit-merge.wasm`). Physics, merging, scoring and the spawn
 * queue all live in WASM; this file only marshals numbers.
 */

export const JAR_WIDTH = 400;
export const JAR_HEIGHT = 560;
/** Bottom-corner radius of the jar; the Blood engine collides against the same arc. */
export const JAR_CORNER_RADIUS = 36;
export const OVERFLOW_Y = 92;
export const STEP_SECONDS = 1 / 120;
export const MAX_FRUIT_SLOTS = 96;

export interface FruitBody {
  x: number;
  y: number;
  radius: number;
  tier: number;
  /** Angular velocity in rad/s (positive clockwise on screen). */
  spin: number;
  /** Orientation in radians, wrapped to [-π, π]. */
  angle: number;
}

export interface MergeEvent {
  x: number;
  y: number;
  tier: number;
  /** 0 = merge into a bigger fruit, 1 = two max-tier fruits popped away. */
  kind: number;
}

export interface FruitSnapshot {
  count: number;
  fruits: FruitBody[];
  score: number;
  bestTier: number;
  merges: number;
  gameOver: boolean;
  current: number;
  next: number;
  dropped: number;
  /** 0..1 fill of the overflow timer (game over at 1). */
  danger: number;
  canDrop: boolean;
}

interface FruitExports {
  memory: WebAssembly.Memory;
  blood_alloc: (size: number, align: number) => number;
  blood_free: (ptr: number, size: number) => void;
  __wasm_call_ctors?: () => void;
  cazh_fruit_state_size: () => number;
  cazh_fruit_reset: (g: number, seedLo: number, seedHi: number) => void;
  cazh_fruit_step: (g: number) => void;
  cazh_fruit_drop: (g: number, x: number) => number;
  cazh_fruit_can_drop: (g: number) => number;
  cazh_fruit_count: (g: number) => number;
  cazh_fruit_fruit_x: (g: number, index: number) => number;
  cazh_fruit_fruit_y: (g: number, index: number) => number;
  cazh_fruit_fruit_radius: (g: number, index: number) => number;
  cazh_fruit_fruit_tier: (g: number, index: number) => number;
  cazh_fruit_fruit_spin: (g: number, index: number) => number;
  cazh_fruit_fruit_angle: (g: number, index: number) => number;
  cazh_fruit_score: (g: number) => number;
  cazh_fruit_best_tier: (g: number) => number;
  cazh_fruit_merges: (g: number) => number;
  cazh_fruit_game_over: (g: number) => number;
  cazh_fruit_current: (g: number) => number;
  cazh_fruit_next: (g: number) => number;
  cazh_fruit_dropped: (g: number) => number;
  cazh_fruit_danger: (g: number) => number;
  cazh_fruit_tier_count: () => number;
  cazh_fruit_tier_radius: (g: number, tier: number) => number;
  cazh_fruit_poll_events: (g: number) => number;
  cazh_fruit_event_x: (g: number, index: number) => number;
  cazh_fruit_event_y: (g: number, index: number) => number;
  cazh_fruit_event_tier: (g: number, index: number) => number;
  cazh_fruit_event_kind: (g: number, index: number) => number;
  cazh_fruit_param_count: () => number;
  cazh_fruit_param_get: (g: number, id: number) => number;
  cazh_fruit_param_set: (g: number, id: number, value: number) => number;
  cazh_fruit_params_reset: (g: number) => void;
}

const REQUIRED_EXPORTS: Array<keyof FruitExports> = [
  'blood_alloc',
  'blood_free',
  'cazh_fruit_state_size',
  'cazh_fruit_reset',
  'cazh_fruit_step',
  'cazh_fruit_drop',
  'cazh_fruit_can_drop',
  'cazh_fruit_count',
  'cazh_fruit_fruit_x',
  'cazh_fruit_fruit_y',
  'cazh_fruit_fruit_radius',
  'cazh_fruit_fruit_tier',
  'cazh_fruit_fruit_spin',
  'cazh_fruit_fruit_angle',
  'cazh_fruit_score',
  'cazh_fruit_best_tier',
  'cazh_fruit_merges',
  'cazh_fruit_game_over',
  'cazh_fruit_current',
  'cazh_fruit_next',
  'cazh_fruit_dropped',
  'cazh_fruit_danger',
  'cazh_fruit_tier_count',
  'cazh_fruit_tier_radius',
  'cazh_fruit_poll_events',
  'cazh_fruit_event_x',
  'cazh_fruit_event_y',
  'cazh_fruit_event_tier',
  'cazh_fruit_event_kind',
  'cazh_fruit_param_count',
  'cazh_fruit_param_get',
  'cazh_fruit_param_set',
  'cazh_fruit_params_reset',
];

const STATE_ALIGN = 8;

export function fruitWasmUrl(): string {
  return new URL(`${import.meta.env.BASE_URL}engines/fruit-merge.wasm`, document.baseURI).href;
}

function randomSeed32(): number {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buffer = new Uint32Array(1);
    crypto.getRandomValues(buffer);
    return buffer[0] >>> 0;
  }
  return (Date.now() ^ Math.floor(Math.random() * 0xffffffff)) >>> 0;
}

export function parseSeedFromLocation(): number | undefined {
  try {
    const hash = window.location.hash;
    const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
    const params = new URLSearchParams(
      hashQuery ? `${hashQuery}&${window.location.search.replace(/^\?/, '')}` : window.location.search,
    );
    const raw = params.get('seed');
    if (raw === null || raw.trim() === '') return undefined;
    const seed = Number.parseInt(raw, 10);
    return Number.isFinite(seed) ? seed >>> 0 : undefined;
  } catch {
    return undefined;
  }
}

export class FruitMergeEngine {
  private readonly wasm: FruitExports;
  private readonly ptr: number;
  private readonly stateSize: number;
  private disposed = false;
  /** Radius per tier, read once from the engine (index = tier). */
  readonly tierRadii: number[];
  readonly tierCount: number;

  private constructor(wasm: FruitExports) {
    this.wasm = wasm;
    this.stateSize = wasm.cazh_fruit_state_size() >>> 0;
    if (!this.stateSize) throw new Error('Fruit Merge engine reported a zero-sized state.');
    this.ptr = wasm.blood_alloc(this.stateSize, STATE_ALIGN) >>> 0;
    if (!this.ptr) throw new Error('Fruit Merge engine could not allocate state.');
    this.tierCount = wasm.cazh_fruit_tier_count() >>> 0;
    this.tierRadii = [];
    for (let tier = 0; tier < this.tierCount; tier += 1) {
      this.tierRadii.push(wasm.cazh_fruit_tier_radius(this.ptr, tier));
    }
  }

  static async load(url: string = fruitWasmUrl()): Promise<FruitMergeEngine> {
    const response = await fetch(url);
    if (!response.ok) {
      throw new Error(
        `Could not load the Fruit Merge engine (${response.status} ${response.statusText}).`,
      );
    }
    const bytes = await response.arrayBuffer();
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const exports = instance.exports as unknown as FruitExports;
    if (typeof exports.__wasm_call_ctors === 'function') exports.__wasm_call_ctors();
    const missing = REQUIRED_EXPORTS.filter((name) => typeof exports[name] !== 'function');
    if (missing.length) throw new Error(`Fruit Merge engine is missing exports: ${missing.join(', ')}`);
    return new FruitMergeEngine(exports);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.wasm.blood_free(this.ptr, this.stateSize);
  }

  reset(seed?: number): void {
    const seedLo = (seed ?? randomSeed32()) >>> 0;
    const mixed = Math.imul(seedLo ^ 0x9e3779b9, 0x85ebca6b) ^ 0xc2b2ae35;
    const seedHi = (seed === undefined ? randomSeed32() : mixed) >>> 0;
    this.wasm.cazh_fruit_reset(this.ptr, seedLo, seedHi);
  }

  step(): void {
    this.wasm.cazh_fruit_step(this.ptr);
  }

  /** Drop the current fruit at x (clamped by the engine). Returns true if it dropped. */
  drop(x: number): boolean {
    return (this.wasm.cazh_fruit_drop(this.ptr, x) >>> 0) === 1;
  }

  canDrop(): boolean {
    return (this.wasm.cazh_fruit_can_drop(this.ptr) >>> 0) === 1;
  }

  currentTier(): number {
    return this.wasm.cazh_fruit_current(this.ptr) >>> 0;
  }

  /** Number of live-tunable physics parameters exposed by the engine. */
  paramCount(): number {
    return this.wasm.cazh_fruit_param_count() >>> 0;
  }

  getParam(id: number): number {
    return this.wasm.cazh_fruit_param_get(this.ptr, id);
  }

  /** Set one physics parameter live (clamped by the engine). Returns false for bad ids/values. */
  setParam(id: number, value: number): boolean {
    return (this.wasm.cazh_fruit_param_set(this.ptr, id, value) >>> 0) === 1;
  }

  resetParams(): void {
    this.wasm.cazh_fruit_params_reset(this.ptr);
  }

  pollEvents(): MergeEvent[] {
    const count = this.wasm.cazh_fruit_poll_events(this.ptr) >>> 0;
    const events: MergeEvent[] = [];
    for (let i = 0; i < count; i += 1) {
      events.push({
        x: this.wasm.cazh_fruit_event_x(this.ptr, i),
        y: this.wasm.cazh_fruit_event_y(this.ptr, i),
        tier: this.wasm.cazh_fruit_event_tier(this.ptr, i) >>> 0,
        kind: this.wasm.cazh_fruit_event_kind(this.ptr, i) >>> 0,
      });
    }
    return events;
  }

  snapshot(): FruitSnapshot {
    const w = this.wasm;
    const count = w.cazh_fruit_count(this.ptr) >>> 0;
    const fruits: FruitBody[] = new Array(count);
    for (let i = 0; i < count; i += 1) {
      fruits[i] = {
        x: w.cazh_fruit_fruit_x(this.ptr, i),
        y: w.cazh_fruit_fruit_y(this.ptr, i),
        radius: w.cazh_fruit_fruit_radius(this.ptr, i),
        tier: w.cazh_fruit_fruit_tier(this.ptr, i) >>> 0,
        spin: w.cazh_fruit_fruit_spin(this.ptr, i),
        angle: w.cazh_fruit_fruit_angle(this.ptr, i),
      };
    }
    return {
      count,
      fruits,
      score: w.cazh_fruit_score(this.ptr) >>> 0,
      bestTier: w.cazh_fruit_best_tier(this.ptr) >>> 0,
      merges: w.cazh_fruit_merges(this.ptr) >>> 0,
      gameOver: (w.cazh_fruit_game_over(this.ptr) >>> 0) === 1,
      current: w.cazh_fruit_current(this.ptr) >>> 0,
      next: w.cazh_fruit_next(this.ptr) >>> 0,
      dropped: w.cazh_fruit_dropped(this.ptr) >>> 0,
      danger: Math.min(1, Math.max(0, w.cazh_fruit_danger(this.ptr))),
      canDrop: (w.cazh_fruit_can_drop(this.ptr) >>> 0) === 1,
    };
  }
}
