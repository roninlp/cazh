/**
 * Metadata for the Fruit Merge physics dev panel.
 *
 * The engine owns the real values (defaults + clamps); this table only supplies ids,
 * labels, slider ranges and display formatting. Order and ids must match PARAM_* in
 * engine/fruit-merge/fruit_merge.blood; `fruit-engine-wasm.test.ts` checks the table
 * against the compiled WASM defaults.
 */

export interface PhysicsParamDef {
  id: number;
  key: string;
  label: string;
  group: 'Motion' | 'Solver' | 'Bounce' | 'Friction' | 'Damping' | 'Limits' | 'Merge';
  min: number;
  max: number;
  step: number;
  /** Default value baked into the engine. */
  defaultValue: number;
  /** Fraction digits for display / copy. */
  digits: number;
  unit?: string;
  hint?: string;
}

export const PHYSICS_PARAMS: PhysicsParamDef[] = [
  {
    id: 0,
    key: 'gravity',
    label: 'Gravity',
    group: 'Motion',
    min: 0,
    max: 5000,
    step: 10,
    defaultValue: 990,
    digits: 0,
    unit: 'u/s²',
  },
  {
    id: 1,
    key: 'solverIters',
    label: 'Solver iterations',
    group: 'Solver',
    min: 1,
    max: 30,
    step: 1,
    defaultValue: 12,
    digits: 0,
    hint: 'More iterations = stiffer, calmer contacts.',
  },
  {
    id: 2,
    key: 'posCorrection',
    label: 'Position correction',
    group: 'Solver',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.75,
    digits: 2,
    hint: 'How aggressively overlaps are pushed apart each pass.',
  },
  {
    id: 3,
    key: 'pairRestitution',
    label: 'Fruit–fruit bounce',
    group: 'Bounce',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.55,
    digits: 2,
  },
  {
    id: 4,
    key: 'wallRestitution',
    label: 'Wall bounce',
    group: 'Bounce',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.34,
    digits: 2,
  },
  {
    id: 5,
    key: 'floorRestitution',
    label: 'Floor bounce',
    group: 'Bounce',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.2,
    digits: 2,
  },
  {
    id: 6,
    key: 'restVelocity',
    label: 'Rest velocity',
    group: 'Bounce',
    min: 0,
    max: 400,
    step: 1,
    defaultValue: 40,
    digits: 0,
    unit: 'u/s',
    hint: 'Impacts slower than this do not bounce.',
  },
  {
    id: 7,
    key: 'pairFriction',
    label: 'Fruit–fruit friction',
    group: 'Friction',
    min: 0,
    max: 2,
    step: 0.01,
    defaultValue: 0.19,
    digits: 2,
  },
  {
    id: 8,
    key: 'wallFriction',
    label: 'Wall friction',
    group: 'Friction',
    min: 0,
    max: 2,
    step: 0.01,
    defaultValue: 0.45,
    digits: 2,
  },
  {
    id: 9,
    key: 'floorFriction',
    label: 'Floor friction',
    group: 'Friction',
    min: 0,
    max: 2,
    step: 0.01,
    defaultValue: 0.4,
    digits: 2,
  },
  {
    id: 10,
    key: 'pairStaticGrip',
    label: 'Pair static grip',
    group: 'Friction',
    min: 0,
    max: 1,
    step: 0.01,
    defaultValue: 0.77,
    digits: 2,
    hint: 'Absorbs slow tangential slip between touching fruit.',
  },
  {
    id: 11,
    key: 'staticSlipSpeed',
    label: 'Static grip speed',
    group: 'Friction',
    min: 0,
    max: 300,
    step: 1,
    defaultValue: 260,
    digits: 0,
    unit: 'u/s',
    hint: 'Slip speeds below this are gripped instead of sliding.',
  },
  {
    id: 12,
    key: 'airDamping',
    label: 'Air damping',
    group: 'Damping',
    min: 0.9,
    max: 1,
    step: 0.0005,
    defaultValue: 0.999,
    digits: 4,
    hint: 'Per-step velocity retention (1 = no drag).',
  },
  {
    id: 13,
    key: 'spinDamping',
    label: 'Spin damping',
    group: 'Damping',
    min: 0.8,
    max: 1,
    step: 0.001,
    defaultValue: 0.887,
    digits: 3,
  },
  {
    id: 14,
    key: 'rollDamping',
    label: 'Floor roll damping',
    group: 'Damping',
    min: 0.8,
    max: 1,
    step: 0.001,
    defaultValue: 0.898,
    digits: 3,
  },
  {
    id: 15,
    key: 'restRollSpeed',
    label: 'Rest roll speed',
    group: 'Damping',
    min: 0,
    max: 100,
    step: 0.5,
    defaultValue: 7,
    digits: 1,
    unit: 'u/s',
    hint: 'Grounded fruit below this speed is snapped to rest.',
  },
  {
    id: 16,
    key: 'maxSpeed',
    label: 'Max speed',
    group: 'Limits',
    min: 100,
    max: 20000,
    step: 50,
    defaultValue: 700,
    digits: 0,
    unit: 'u/s',
  },
  {
    id: 17,
    key: 'maxSpin',
    label: 'Max spin',
    group: 'Limits',
    min: 1,
    max: 500,
    step: 1,
    defaultValue: 80,
    digits: 0,
    unit: 'rad/s',
  },
  {
    id: 18,
    key: 'mergeBounce',
    label: 'Merge bounce',
    group: 'Merge',
    min: 0,
    max: 1000,
    step: 5,
    defaultValue: 190,
    digits: 0,
    unit: 'u/s',
  },
  {
    id: 19,
    key: 'mergeMaxSpeed',
    label: 'Merge max speed',
    group: 'Merge',
    min: 0,
    max: 3000,
    step: 10,
    defaultValue: 720,
    digits: 0,
    unit: 'u/s',
  },
  {
    id: 20,
    key: 'mergeMaxSpin',
    label: 'Merge max spin',
    group: 'Merge',
    min: 0,
    max: 200,
    step: 0.5,
    defaultValue: 30,
    digits: 1,
    unit: 'rad/s',
  },
];

export const PHYSICS_PARAM_COUNT = PHYSICS_PARAMS.length;
export const PHYSICS_DEV_STORAGE_KEY = 'cazh:fruit-merge:physics-dev';

export const PHYSICS_GROUPS = Array.from(new Set(PHYSICS_PARAMS.map((param) => param.group)));

/** True when the URL asks for the physics dev panel (`?dev=1` / `?physics=1`). */
export function isPhysicsDevEnabled(): boolean {
  try {
    const hash = window.location.hash;
    const hashQuery = hash.includes('?') ? hash.slice(hash.indexOf('?') + 1) : '';
    const params = new URLSearchParams(
      hashQuery ? `${hashQuery}&${window.location.search.replace(/^\?/, '')}` : window.location.search,
    );
    const raw = params.get('dev') ?? params.get('physics');
    if (raw === null) return false;
    const value = raw.trim().toLowerCase();
    return value === '' || value === '1' || value === 'true' || value === 'on' || value === 'physics';
  } catch {
    return false;
  }
}

export function formatParamValue(def: PhysicsParamDef, value: number): string {
  const text = value.toFixed(def.digits);
  return def.unit ? `${text} ${def.unit}` : text;
}
