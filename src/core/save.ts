import { SAVE_VERSION, type RunState } from './run';

const KEY = 'tram-smerti-save-v2';

export function loadRun(): RunState | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as RunState;
    if (s.v !== SAVE_VERSION || typeof s.index !== 'number' || !Array.isArray(s.log) || !Array.isArray(s.dilemmas)) return null;
    return s;
  } catch {
    return null;
  }
}

export function saveRun(s: RunState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    /* приватний режим або заблоковане сховище: граємо без збереження */
  }
}

export function clearRun(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* див. вище */
  }
}
