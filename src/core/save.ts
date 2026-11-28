import { arrayOf, isNum, isRecord, isStr, isStrArray } from '../config/guards';
import { BRANCH_KAPPA_PRIOR, FOG_RHO_PRIOR } from '../config/balance';
import type { Memory } from '../gen/memory';
import type { ModelState } from '../model/valueModel';
import type { RunState } from './run';
import type { ChoiceRecord, Dilemma } from './types';

/** Поточна версія формату збереження. */
export const CURRENT_SAVE_VERSION = 3;
const KEY = 'tram-smerti-save-v3';
/** Старі ключі: читаються й мігруються, а не викидаються. */
const LEGACY_KEYS = ['tram-smerti-save-v2'];

/** Кожен крок піднімає форму на одну версію. Невалідне — null. */
type Step = (raw: Record<string, unknown>) => Record<string, unknown> | null;

const STEPS: Record<number, Step> = {
  // v2 → v3: структура та сама; v3 додає поля нових механік, яких у v2 бути не може.
  2: (raw) => ({ ...raw, v: 3 }),
};

const isDilemma = (x: unknown): x is Dilemma =>
  isRecord(x) && isStr(x.id) && isNum(x.stop) && isNum(x.round) && isStr(x.template) && isNum(x.timerMs) && isRecord(x.tracks);
const isChoiceRecord = (x: unknown): x is ChoiceRecord => isRecord(x) && isStr(x.dilemmaId) && isStr(x.chosen) && isNum(x.timeMs);
const isModel = (x: unknown): x is ModelState =>
  isRecord(x) && isRecord(x.w) && isNum(x.alpha) && isNum(x.beta) && isNum(x.gamma) && isRecord(x.exposure);
const isMemory = (x: unknown): x is Memory =>
  isRecord(x) && isRecord(x.roster) && isRecord(x.lastSeen) && isStrArray(x.templates) && Array.isArray(x.saved) &&
  Array.isArray(x.killed) && isRecord(x.auction) && isRecord(x.seen);

/** Доповнює модель полями «Туману», яких немає в старих збереженнях (v2, v3 до M1). */
function withModelDefaults(m: ModelState): ModelState {
  const risk = isNum(m.exposure.risk) ? m.exposure.risk : 0;
  const plan = isNum(m.exposure.plan) ? m.exposure.plan : 0;
  return { ...m, rho: isNum(m.rho) ? m.rho : FOG_RHO_PRIOR, kappa: isNum(m.kappa) ? m.kappa : BRANCH_KAPPA_PRIOR, exposure: { ...m.exposure, risk, plan } };
}

/** Збирає RunState з уже піднятого до поточної версії запису; битий — null. */
function toRunState(x: Record<string, unknown>): RunState | null {
  const { seed, index, dilemmas, log, model, memory } = x;
  if (x.v !== CURRENT_SAVE_VERSION || !isNum(seed) || !isNum(index)) return null;
  if (!arrayOf(isDilemma)(dilemmas) || !arrayOf(isChoiceRecord)(log) || !isModel(model) || !isMemory(memory)) return null;
  return { v: CURRENT_SAVE_VERSION, seed, index, dilemmas, log, model: withModelDefaults(model), memory };
}

/** Приводить довільне збереження до поточної версії. Невідомий або битий формат — null. */
export function migrate(raw: unknown): RunState | null {
  if (!isRecord(raw)) return null;
  let cur: Record<string, unknown> = raw;
  while (isNum(cur.v) && cur.v < CURRENT_SAVE_VERSION) {
    const step = STEPS[cur.v];
    if (!step) return null;
    const next = step(cur);
    if (!next) return null;
    cur = next;
  }
  return toRunState(cur);
}

function readKey(key: string): RunState | null {
  const raw = localStorage.getItem(key);
  if (!raw) return null;
  try {
    return migrate(JSON.parse(raw));
  } catch {
    return null;
  }
}

export function loadRun(): RunState | null {
  try {
    const cur = readKey(KEY);
    if (cur) return cur;
    for (const k of LEGACY_KEYS) {
      const old = readKey(k);
      if (old) {
        saveRun(old);
        localStorage.removeItem(k);
        return old;
      }
    }
  } catch {
    /* сховище недоступне */
  }
  return null;
}

export function saveRun(s: RunState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...s, v: CURRENT_SAVE_VERSION }));
  } catch {
    /* приватний режим або заблоковане сховище: граємо без збереження */
  }
}

export function clearRun(): void {
  try {
    localStorage.removeItem(KEY);
    for (const k of LEGACY_KEYS) localStorage.removeItem(k);
  } catch {
    /* див. вище */
  }
}
