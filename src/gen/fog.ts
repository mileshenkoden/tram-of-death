/**
 * Туман: колія, де замість людей — 2–3 сценарії з відсотками (docs/design/fog.md).
 * Накладається на чернетку з натовпом. Кидок реального сценарію — з окремого зерна,
 * тож основна послідовність генерації не зсувається, а рейс відтворюється.
 */
import { FOG_CHANCE_BY_STOP, FOG_SHAPE_UNITS, FOG_FIT_TOL, FOG_MAX_RATIO, FOG_MIN_BEST, FOG_PCT_STEP, NICE } from '../config/balance';
import { expandGroups } from '../core/options';
import type { ChoiceId, FogOutcome, Group, Person, TrackId } from '../core/types';
import { predict, type ModelState, type Situation } from '../model/valueModel';
import { expandCrowd } from './people';
import { mulberry32, seedFor, shuffle, type Rng } from './rng';

export type FogShape = 'tail' | 'coin' | 'ladder';

const SHAPE_UNITS: Record<FogShape, readonly number[]> = FOG_SHAPE_UNITS;
const SHAPES = Object.keys(SHAPE_UNITS) as FogShape[];
/** Номер потоку туману в seedFor: окремий від потоку основної генерації. */
const FOG_STREAM = 0xf06;

/** Окремий потік випадковості туману для дилеми з цим індексом. */
export function fogRngFor(runSeed: number, index: number): Rng {
  return mulberry32(seedFor(seedFor(runSeed, index), FOG_STREAM));
}

/** Чи хоче ця дилема туман (шанс за депо). Споживає перше число потоку. */
export function fogWanted(rng: Rng, stop: number): boolean {
  return rng() < (FOG_CHANCE_BY_STOP[stop] ?? 0);
}

/** Індекс сценарію, що збувся: чесний кидок за відсотками. */
export function rollIndex(pcts: readonly number[], rollSeed: number): number {
  const total = pcts.reduce((a, b) => a + b, 0);
  let t = mulberry32(rollSeed)() * total;
  for (let i = 0; i < pcts.length; i++) {
    t -= pcts[i];
    if (t < 0) return i;
  }
  return pcts.length - 1;
}

export interface FogBuilt {
  outcomes: FogOutcome[];
  rolled: number;
  rollSeed: number;
  /** Люди кожного сценарію (для моделі). */
  persons: Person[][];
  /** |P(колія в тумані) − ціль|. */
  miss: number;
}

export interface FogInput {
  rng: Rng;
  crowd: string;
  crowdSeed: number;
  /** Межі найімовірнішого сценарію (за депо). */
  min: number;
  max: number;
  /** Межа найбільшого сценарію: ним може бути «зал очікування» понад ліміт депо. */
  hiMax: number;
  fixedTrack: TrackId;
  fixedP: Person[];
  otherTrack: TrackId;
  defaultTrack: TrackId;
  model: ModelState;
  goal: number;
}

/** Кількості сценаріїв (від найімовірнішого): lo, [mid], hi. Лише значення з NICE. */
function countsFor(shape: FogShape, lo: number, ratio: number, cap: number): number[] | null {
  const hi = [...NICE].reverse().find((n) => n <= Math.min(lo * ratio, cap));
  if (hi === undefined || hi <= lo) return null;
  if (SHAPE_UNITS[shape].length === 2) return [lo, hi];
  const geo = Math.sqrt(lo * hi);
  const mid = NICE.filter((n) => n > lo && n < hi).sort((a, b) => Math.abs(a - geo) - Math.abs(b - geo))[0];
  return mid === undefined ? null : [lo, mid, hi];
}

function situationFor(inp: FogInput, pcts: number[], persons: Person[][]): Situation {
  const victims: Partial<Record<ChoiceId, Person[]>> = { [inp.fixedTrack]: inp.fixedP, [inp.otherTrack]: persons[0] };
  return {
    victims,
    defaultTrack: inp.defaultTrack,
    fog: { track: inp.otherTrack, outcomes: persons.map((v, i) => ({ p: pcts[i] / 100, victims: v })) },
  };
}

/** Найкращий масштаб для однієї форми: мінімальний промах, або null, якщо жоден не годиться. */
function bestForShape(inp: FogInput, all: Person[], shape: FogShape, ratios: number[]): { counts: number[]; miss: number } | null {
  const pcts = SHAPE_UNITS[shape].map((u) => u * FOG_PCT_STEP);
  const lows = NICE.filter((n) => n >= Math.max(inp.min, FOG_MIN_BEST) && n <= inp.max);
  let best: { counts: number[]; miss: number } | null = null;
  // один масив на кількість: модель кешує агрегати за ідентичністю масиву
  const slices = new Map<number, Person[]>();
  const slice = (n: number): Person[] => slices.get(n) ?? (slices.set(n, all.slice(0, n)).get(n) ?? []);
  for (const ratio of ratios) {
    for (const lo of lows) {
      const counts = countsFor(shape, lo, ratio, inp.hiMax);
      if (!counts) continue;
      const persons = counts.map(slice);
      const P = predict(situationFor(inp, pcts, persons), inp.model);
      const miss = Math.abs((P[inp.otherTrack] ?? 0) - inp.goal);
      if (!best || miss < best.miss - 1e-9) best = { counts, miss };
    }
  }
  return best && best.miss <= FOG_FIT_TOL ? best : null;
}

/** Будує туман для змінної колії; null — не вдалося влучити в ціль (лишається класична дилема). */
export function buildFog(inp: FogInput): FogBuilt | null {
  // розкид сценаріїв: повний FOG_MAX_RATIO або його корінь — для різноманітності
  const all = expandCrowd(inp.crowd, inp.hiMax, inp.crowdSeed);
  const ratios = shuffle(inp.rng, [FOG_MAX_RATIO, Math.sqrt(FOG_MAX_RATIO)]);
  for (const shape of shuffle(inp.rng, SHAPES)) {
    const best = bestForShape(inp, all, shape, ratios);
    if (!best) continue;
    const pcts = SHAPE_UNITS[shape].map((u) => u * FOG_PCT_STEP);
    const groupsOf = (n: number): Group[] => [{ kind: 'crowd', crowd: inp.crowd, count: n, seed: inp.crowdSeed }];
    const outcomes = best.counts.map((n, i) => ({ pct: pcts[i], groups: groupsOf(n) }));
    const rollSeed = Math.floor(inp.rng() * 2 ** 31);
    return {
      outcomes,
      rolled: rollIndex(pcts, rollSeed),
      rollSeed,
      persons: outcomes.map((o) => expandGroups(o.groups)),
      miss: best.miss,
    };
  }
  return null;
}
