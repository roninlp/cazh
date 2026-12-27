const memory = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return memory.get(key) ?? null;
  }
}

function writeRaw(key: string, value: string): void {
  memory.set(key, value);
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Private mode or blocked storage: the in-memory copy still works for this session.
  }
}

export function getBest(bestKey: string): number {
  const raw = readRaw(bestKey);
  if (!raw) return 0;
  const value = Number.parseInt(raw, 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
}

export function setBest(bestKey: string, score: number): void {
  writeRaw(bestKey, String(Math.max(0, Math.floor(score))));
}

const SOUND_KEY = 'cazh:sound';

export function getSoundEnabled(): boolean {
  return readRaw(SOUND_KEY) !== 'off';
}

export function setSoundEnabled(enabled: boolean): void {
  writeRaw(SOUND_KEY, enabled ? 'on' : 'off');
}

const numberFormatter = new Intl.NumberFormat('en-US');

export function formatScore(value: number): string {
  return numberFormatter.format(Math.max(0, Math.round(value)));
}
