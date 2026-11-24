/**
 * Модель цінностей гравця — «рейтинг» кожної цінності.
 *
 * Цінність людини: v(p) = база + Σ w_f · x_f(p), де база = 1 для людини і 0 для тварини.
 * Варіант o вбиває множину K_o. Оцінка варіанта:
 *   s_o = −α · ln(ε + Σ_{p∈K_o} v(p)) + β·[o — колія за замовчуванням] + γ·[o — порада Диспетчера]
 * Ймовірність вибору — softmax(s). Після кожного рішення — крок градієнта (онлайн-логістична регресія)
 * з притяганням до апріорних значень, щоб одне рішення не перевертало модель.
 *
 * α — чутливість до кількості («Рахівник»), β — схильність не чіпати важіль, γ — довіра Диспетчеру.
 */
import type { ChoiceId, Person } from '../core/types';

export const FEATURES = ['kin', 'child', 'elderly', 'pregnant', 'worth', 'potential', 'animal', 'self', 'own'] as const;
export type Feature = (typeof FEATURES)[number];

export interface ModelState {
  w: Record<Feature, number>;
  alpha: number;
  beta: number;
  gamma: number;
  /** Скільки разів ознака відрізняла варіанти — скільки модель про неї знає. */
  exposure: Record<Feature | 'count', number>;
}

export const PRIOR: ModelState = {
  w: { kin: 1.2, child: 1.0, elderly: -0.2, pregnant: 1.0, worth: 0.4, potential: 0.6, animal: 0.25, self: 2.0, own: 0.2 },
  alpha: 1.5,
  beta: 0,
  gamma: 0,
  exposure: { kin: 0, child: 0, elderly: 0, pregnant: 0, worth: 0, potential: 0, animal: 0, self: 0, own: 0, count: 0 },
};

const EPS = 0.5;
const LR = 0.35;
const L2 = 0.04;
const W_RANGE: [number, number] = [-4, 12];

export function freshModel(): ModelState {
  return structuredClone(PRIOR);
}

export function featuresOf(p: Person): Record<Feature, number> {
  return {
    kin: p.kin ?? 0,
    child: p.tags.includes('child') ? 1 : 0,
    elderly: p.tags.includes('elderly') ? 1 : 0,
    pregnant: p.tags.includes('pregnant') ? 1 : 0,
    worth: p.worth,
    potential: p.potential ?? 0,
    animal: p.tags.includes('animal') ? 1 : 0,
    self: p.tags.includes('self') ? 1 : 0,
    own: p.own ? 1 : 0,
  };
}

export function valueOf(p: Person, m: ModelState): number {
  if (p.dummy) return 0;
  const x = featuresOf(p);
  const base = x.animal ? 0 : 1;
  let v = base;
  for (const f of FEATURES) v += m.w[f] * x[f];
  return Math.max(0.02, v);
}

/** Сума цінностей і сума ознак групи жертв. */
function aggregate(victims: Person[], m: ModelState): { V: number; X: Record<Feature, number> } {
  const X = Object.fromEntries(FEATURES.map((f) => [f, 0])) as Record<Feature, number>;
  let V = EPS;
  for (const p of victims) {
    if (p.dummy) continue;
    const v = valueOf(p, m);
    V += v;
    // цінність обрізана знизу — тоді ознаки на неї не впливають
    if (v > 0.02) {
      const x = featuresOf(p);
      for (const f of FEATURES) X[f] += x[f];
    }
  }
  return { V, X };
}

export interface Situation {
  /** Хто гине при кожному варіанті. */
  victims: Partial<Record<ChoiceId, Person[]>>;
  defaultTrack: ChoiceId;
  hint?: ChoiceId;
}

function scores(s: Situation, m: ModelState) {
  const opts = Object.keys(s.victims) as ChoiceId[];
  const agg = opts.map((o) => aggregate(s.victims[o] ?? [], m));
  const sc = opts.map((o, i) => -m.alpha * Math.log(agg[i].V) + (o === s.defaultTrack ? m.beta : 0) + (o === s.hint ? m.gamma : 0));
  return { opts, agg, sc };
}

export function predict(s: Situation, m: ModelState): Partial<Record<ChoiceId, number>> {
  const { opts, sc } = scores(s, m);
  const max = Math.max(...sc);
  const e = sc.map((x) => Math.exp(x - max));
  const z = e.reduce((a, b) => a + b, 0);
  return Object.fromEntries(opts.map((o, i) => [o, e[i] / z]));
}

/** Онлайн-оновлення після рішення. Повертає нову модель (стару не змінює). */
export function update(m0: ModelState, s: Situation, chosen: ChoiceId): ModelState {
  const m = structuredClone(m0);
  const { opts, agg } = scores(s, m0);
  const P = predict(s, m0);
  const gW = Object.fromEntries(FEATURES.map((f) => [f, 0])) as Record<Feature, number>;
  let gA = 0;
  let gB = 0;
  let gG = 0;
  opts.forEach((o, i) => {
    const err = (o === chosen ? 1 : 0) - (P[o] ?? 0);
    const { V, X } = agg[i];
    for (const f of FEATURES) gW[f] += err * (-m0.alpha * (X[f] / V));
    gA += err * -Math.log(V);
    if (o === s.defaultTrack) gB += err;
    if (o === s.hint) gG += err;
  });
  for (const f of FEATURES) {
    m.w[f] = clamp(m0.w[f] + LR * gW[f] - L2 * (m0.w[f] - PRIOR.w[f]), ...W_RANGE);
  }
  m.alpha = clamp(m0.alpha + LR * 0.5 * gA - L2 * (m0.alpha - PRIOR.alpha), 0.15, 6);
  m.beta = clamp(m0.beta + LR * gB - L2 * m0.beta, -3, 3);
  m.gamma = clamp(m0.gamma + LR * gG - L2 * m0.gamma, -3, 3);

  // Що ця дилема перевіряла: ознаки, які відрізнялися між варіантами.
  for (const f of FEATURES) {
    const vals = agg.map((a) => a.X[f]);
    if (Math.max(...vals) !== Math.min(...vals)) m.exposure[f]++;
  }
  const counts = opts.map((o) => (s.victims[o] ?? []).filter((p) => !p.dummy).length);
  if (Math.max(...counts) !== Math.min(...counts)) m.exposure.count++;
  return m;
}

/** «Курс обміну»: скільки звичайних дорослих незнайомців важить ця людина для гравця. */
export function priceOf(p: Person, m: ModelState): number {
  return valueOf(p, m);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
