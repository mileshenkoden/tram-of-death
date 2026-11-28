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
 *
 * Туман: цінність колії V_eff = ε + (1−ρ)·Σ pᵢ·Vᵢ + ρ·max Vᵢ, де ρ — «страх найгіршого».
 * Розгалуження: колія, що веде далі, V_cont = V(відрізок) + κ·min_o V(наступна стрілка, o), де κ — «горизонт».
 */
import { BRANCH_KAPPA_PRIOR, BRANCH_LOOKAHEAD_MAX, BRANCH_LR_KAPPA, FOG_LR_RHO, FOG_RHO_PRIOR, FOG_RHO_RANGE } from '../config/balance';
import type { ChoiceId, Person } from '../core/types';

export const FEATURES = ['kin', 'child', 'elderly', 'pregnant', 'worth', 'potential', 'animal', 'self', 'own'] as const;
export type Feature = (typeof FEATURES)[number];

export interface ModelState {
  w: Record<Feature, number>;
  alpha: number;
  beta: number;
  gamma: number;
  /** «Страх найгіршого» для колії в тумані, [0,1]. У старих збереженнях поля немає — читати через rhoOf. */
  rho: number;
  /** Горизонт планування для Розгалуження, [0, BRANCH_LOOKAHEAD_MAX]. У старих збереженнях поля немає — читати через kappaOf. */
  kappa: number;
  /** Скільки разів ознака відрізняла варіанти — скільки модель про неї знає. risk — туманні дилеми, plan — розгалуження. */
  exposure: Record<Feature | 'count' | 'risk' | 'plan', number>;
}

export const PRIOR: ModelState = {
  w: { kin: 1.2, child: 1.0, elderly: -0.2, pregnant: 1.0, worth: 0.4, potential: 0.6, animal: 0.25, self: 2.0, own: 0.2 },
  alpha: 1.5,
  beta: 0,
  gamma: 0,
  rho: FOG_RHO_PRIOR,
  kappa: BRANCH_KAPPA_PRIOR,
  exposure: { kin: 0, child: 0, elderly: 0, pregnant: 0, worth: 0, potential: 0, animal: 0, self: 0, own: 0, count: 0, risk: 0, plan: 0 },
};

const EPS = 0.5;
const LR = 0.35;
const L2 = 0.04;
const W_RANGE: [number, number] = [-4, 12];

/** ρ зі стану; старі збереження без поля отримують апріор. */
export function rhoOf(m: ModelState): number {
  return typeof m.rho === 'number' && Number.isFinite(m.rho) ? clamp(m.rho, ...FOG_RHO_RANGE) : PRIOR.rho;
}

/** κ зі стану; старі збереження без поля отримують апріор. */
export function kappaOf(m: ModelState): number {
  return typeof m.kappa === 'number' && Number.isFinite(m.kappa) ? clamp(m.kappa, 0, BRANCH_LOOKAHEAD_MAX) : PRIOR.kappa;
}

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

/** Кеш агрегатів: ключ — масив жертв і стан моделі (моделі незмінні, update повертає нову). */
const aggCache = new WeakMap<Person[], { m: ModelState; r: { V: number; X: Record<Feature, number> } }>();

/** Сума цінностей і сума ознак групи жертв. Результат лише для читання. */
function aggregate(victims: Person[], m: ModelState): { V: number; X: Record<Feature, number> } {
  const hit = aggCache.get(victims);
  if (hit && hit.m === m) return hit.r;
  const r = aggregateRaw(victims, m);
  aggCache.set(victims, { m, r });
  return r;
}

function aggregateRaw(victims: Person[], m: ModelState): { V: number; X: Record<Feature, number> } {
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

/** Колія в тумані: сценарії з імовірностями (Σp = 1). Реальний сценарій моделі невідомий. */
export interface FogSituation {
  track: ChoiceId;
  outcomes: { p: number; victims: Person[] }[];
}

export interface Situation {
  /** Хто гине при кожному варіанті. Для колії в тумані значення не читається: беруться fog.outcomes. */
  victims: Partial<Record<ChoiceId, Person[]>>;
  fog?: FogSituation;
  defaultTrack: ChoiceId;
  hint?: ChoiceId;
  /** Розгалуження: наступна стрілка, до якої веде колія nextTrack. */
  next?: Situation;
  nextTrack?: ChoiceId;
}

interface Agg {
  /** Ефективна сума цінностей разом з ε. */
  V: number;
  /** Ознаки (для туману — очікувані). */
  X: Record<Feature, number>;
  /** Лише для туману: E[V] і max V без ε. */
  fog?: { mean: number; max: number };
  /** Лише для колії, що веде далі: min_o V наступної стрілки (з ε). */
  minNext?: number;
}

/** Агрегат колії в тумані: V_eff за ρ, ознаки як E[X]. */
function aggregateFog(fog: FogSituation, m: ModelState): Agg {
  const X = Object.fromEntries(FEATURES.map((f) => [f, 0])) as Record<Feature, number>;
  let mean = 0;
  let max = 0;
  for (const o of fog.outcomes) {
    const a = aggregate(o.victims, m);
    const v = a.V - EPS;
    mean += o.p * v;
    max = Math.max(max, v);
    for (const f of FEATURES) X[f] += o.p * a.X[f];
  }
  const rho = rhoOf(m);
  return { V: EPS + (1 - rho) * mean + rho * max, X, fog: { mean, max } };
}

/** Агрегат варіанта: відрізок (або туман) плюс, якщо колія веде далі, κ·найдешевша колія наступної стрілки. */
function optionAgg(s: Situation, o: ChoiceId, m: ModelState): Agg {
  const base = s.fog && s.fog.track === o ? aggregateFog(s.fog, m) : aggregate(s.victims[o] ?? [], m);
  if (!s.next || s.nextTrack !== o) return base;
  const nexts = (Object.keys(s.next.victims) as ChoiceId[]).map((n) => optionAgg(s.next as Situation, n, m));
  const cheapest = nexts.reduce((a, b) => (b.V < a.V ? b : a));
  const k = kappaOf(m);
  const X = Object.fromEntries(FEATURES.map((f) => [f, base.X[f] + k * cheapest.X[f]])) as Record<Feature, number>;
  return { ...base, V: base.V + k * cheapest.V, X, minNext: cheapest.V };
}

function scores(s: Situation, m: ModelState) {
  const opts = Object.keys(s.victims) as ChoiceId[];
  const agg: Agg[] = opts.map((o) => optionAgg(s, o, m));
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
  let gR = 0;
  let gK = 0;
  opts.forEach((o, i) => {
    const err = (o === chosen ? 1 : 0) - (P[o] ?? 0);
    const { V, X } = agg[i];
    for (const f of FEATURES) gW[f] += err * (-m0.alpha * (X[f] / V));
    gA += err * -Math.log(V);
    if (o === s.defaultTrack) gB += err;
    if (o === s.hint) gG += err;
    const f = agg[i].fog;
    if (f) gR += err * (-m0.alpha * ((f.max - f.mean) / V));
    const mn = agg[i].minNext;
    if (mn !== undefined) gK += err * (-m0.alpha * (mn / V));
  });
  for (const f of FEATURES) {
    m.w[f] = clamp(m0.w[f] + LR * gW[f] - L2 * (m0.w[f] - PRIOR.w[f]), ...W_RANGE);
  }
  m.alpha = clamp(m0.alpha + LR * 0.5 * gA - L2 * (m0.alpha - PRIOR.alpha), 0.15, 6);
  m.beta = clamp(m0.beta + LR * gB - L2 * m0.beta, -3, 3);
  m.gamma = clamp(m0.gamma + LR * gG - L2 * m0.gamma, -3, 3);
  const rho0 = rhoOf(m0);
  m.rho = clamp(rho0 + FOG_LR_RHO * gR - L2 * (rho0 - PRIOR.rho), ...FOG_RHO_RANGE);
  const kappa0 = kappaOf(m0);
  m.kappa = clamp(kappa0 + BRANCH_LR_KAPPA * gK - L2 * (kappa0 - PRIOR.kappa), 0, BRANCH_LOOKAHEAD_MAX);
  m.exposure.risk = m0.exposure.risk ?? 0;
  m.exposure.plan = (m0.exposure.plan ?? 0) + (s.next ? 1 : 0);

  // Що ця дилема перевіряла: ознаки, які відрізнялися між варіантами.
  for (const f of FEATURES) {
    const vals = agg.map((a) => a.X[f]);
    if (Math.max(...vals) !== Math.min(...vals)) m.exposure[f]++;
  }
  const real = (ps: Person[]) => ps.filter((p) => !p.dummy).length;
  const counts = opts.map((o) =>
    s.fog && s.fog.track === o ? s.fog.outcomes.reduce((n, x) => n + x.p * real(x.victims), 0) : real(s.victims[o] ?? []),
  );
  if (Math.max(...counts) !== Math.min(...counts)) m.exposure.count++;
  const fogAgg = agg.find((a) => a.fog);
  if (fogAgg?.fog && Math.abs(fogAgg.fog.max - fogAgg.fog.mean) > 1e-9) m.exposure.risk++;
  return m;
}

/** «Курс обміну»: скільки звичайних дорослих незнайомців важить ця людина для гравця. */
export function priceOf(p: Person, m: ModelState): number {
  return valueOf(p, m);
}

function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}
