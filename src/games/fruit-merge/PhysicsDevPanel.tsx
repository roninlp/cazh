import { useMemo, useState, type CSSProperties } from 'react';
import { Close } from '../../platform/icons';
import type { FruitMergeEngine } from './engine';
import {
  PHYSICS_DEV_STORAGE_KEY,
  PHYSICS_GROUPS,
  PHYSICS_PARAMS,
  formatParamValue,
  type PhysicsParamDef,
} from './physicsParams';

interface PhysicsDevPanelProps {
  engine: FruitMergeEngine;
  autoDrop: boolean;
  onToggleAutoDrop: () => void;
  onResetJar: () => void;
  onClose: () => void;
}

function defaultsMap(): Record<number, number> {
  const values: Record<number, number> = {};
  for (const def of PHYSICS_PARAMS) values[def.id] = def.defaultValue;
  return values;
}

function clampValue(def: PhysicsParamDef, raw: number): number {
  if (!Number.isFinite(raw)) return def.defaultValue;
  return Math.min(def.max, Math.max(def.min, raw));
}

function persistValues(values: Record<number, number>): void {
  try {
    const payload: Record<string, number> = {};
    for (const def of PHYSICS_PARAMS) {
      const value = values[def.id] ?? def.defaultValue;
      payload[def.key] = Number(value.toFixed(Math.max(def.digits, 4)));
    }
    window.localStorage.setItem(PHYSICS_DEV_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Storage can be unavailable (private mode); tuning still works live.
  }
}

function loadInitialValues(engine: FruitMergeEngine): Record<number, number> {
  let saved: Record<string, unknown> | null = null;
  try {
    const raw = window.localStorage.getItem(PHYSICS_DEV_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        saved = parsed as Record<string, unknown>;
      }
    }
  } catch {
    saved = null;
  }
  const values: Record<number, number> = {};
  for (const def of PHYSICS_PARAMS) {
    let value = def.defaultValue;
    if (saved && typeof saved[def.key] === 'number') {
      value = clampValue(def, saved[def.key] as number);
    }
    engine.setParam(def.id, value);
    values[def.id] = engine.getParam(def.id);
  }
  return values;
}

export function PhysicsDevPanel({
  engine,
  autoDrop,
  onToggleAutoDrop,
  onResetJar,
  onClose,
}: PhysicsDevPanelProps) {
  const [values, setValues] = useState<Record<number, number>>(() => loadInitialValues(engine));
  const [status, setStatus] = useState('');

  const grouped = useMemo(
    () =>
      PHYSICS_GROUPS.map((group) => ({
        group,
        params: PHYSICS_PARAMS.filter((param) => param.group === group),
      })),
    [],
  );

  const changedCount = PHYSICS_PARAMS.filter(
    (def) => Math.abs((values[def.id] ?? def.defaultValue) - def.defaultValue) > 1e-5,
  ).length;

  const updateParam = (def: PhysicsParamDef, raw: number) => {
    const clamped = clampValue(def, raw);
    engine.setParam(def.id, clamped);
    const actual = engine.getParam(def.id);
    setValues((previous) => {
      const next = { ...previous, [def.id]: actual };
      persistValues(next);
      return next;
    });
    setStatus('');
  };

  const resetDefaults = () => {
    engine.resetParams();
    const next = defaultsMap();
    for (const def of PHYSICS_PARAMS) next[def.id] = engine.getParam(def.id);
    setValues(next);
    try {
      window.localStorage.removeItem(PHYSICS_DEV_STORAGE_KEY);
    } catch {
      // Ignore unavailable storage.
    }
    setStatus('Defaults restored');
  };

  const copyValues = async () => {
    const payload: Record<string, number> = {};
    for (const def of PHYSICS_PARAMS) {
      const value = values[def.id] ?? def.defaultValue;
      payload[def.key] = Number(value.toFixed(Math.max(def.digits, 4)));
    }
    const text = JSON.stringify(payload, null, 2);
    try {
      await navigator.clipboard.writeText(text);
      setStatus(changedCount > 0 ? `Copied ${changedCount} changed value(s)` : 'Copied default values');
    } catch {
      setStatus('Clipboard unavailable');
    }
  };

  return (
    <aside className="physics-panel" aria-label="Physics dev tool">
      <header className="physics-panel__head">
        <div>
          <p className="eyebrow">Dev tool · live</p>
          <h2>Physics lab</h2>
        </div>
        <button
          type="button"
          className="physics-panel__close"
          onClick={onClose}
          aria-label="Close physics panel"
        >
          <Close size={18} />
        </button>
      </header>

      <p className="physics-panel__intro">
        Changes apply immediately to the running jar. Tune until it feels right, then copy the
        values (or just tell me the ones you like).
      </p>

      <div className="physics-panel__actions">
        <button type="button" className="physics-btn" onClick={onResetJar}>
          Reset jar
        </button>
        <button
          type="button"
          className={`physics-btn ${autoDrop ? 'is-active' : ''}`}
          onClick={onToggleAutoDrop}
          aria-pressed={autoDrop}
        >
          {autoDrop ? 'Stop auto-drop' : 'Auto-drop'}
        </button>
        <button type="button" className="physics-btn" onClick={resetDefaults}>
          Defaults
        </button>
        <button type="button" className="physics-btn" onClick={() => void copyValues()}>
          Copy values
        </button>
      </div>

      <div className="physics-panel__scroll">
        {grouped.map(({ group, params }) => (
          <section className="physics-group" key={group} aria-label={`${group} parameters`}>
            <h3>{group}</h3>
            {params.map((def) => {
              const value = values[def.id] ?? def.defaultValue;
              const changed = Math.abs(value - def.defaultValue) > 1e-5;
              const pct = ((value - def.min) / (def.max - def.min)) * 100;
              return (
                <label className={`physics-row ${changed ? 'is-changed' : ''}`} key={def.key}>
                  <span className="physics-row__head">
                    <span className="physics-row__label">{def.label}</span>
                    <output className="physics-row__value">{formatParamValue(def, value)}</output>
                  </span>
                  <input
                    type="range"
                    min={def.min}
                    max={def.max}
                    step={def.step}
                    value={value}
                    aria-label={def.label}
                    style={{ '--fill': `${Math.max(0, Math.min(100, pct))}%` } as CSSProperties}
                    onChange={(event) => updateParam(def, Number(event.currentTarget.value))}
                  />
                  {def.hint && <small className="physics-row__hint">{def.hint}</small>}
                </label>
              );
            })}
          </section>
        ))}
      </div>

      <footer className="physics-panel__foot">
        <span>{changedCount > 0 ? `${changedCount} changed from default` : 'All defaults'}</span>
        {status && <span className="physics-panel__status">{status}</span>}
      </footer>
    </aside>
  );
}
