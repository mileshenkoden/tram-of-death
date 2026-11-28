/**
 * Профіль гравця з двох джерел:
 * - цінності (Рахівник, Свої, Захисник, Суддя) — з навченої моделі: це не частка «правильних» відповідей,
 *   а наскільки сильно кожна цінність важить у рішеннях порівняно з середнім гравцем (50);
 * - поведінка (Невтручання, Самопожертва, Довіра, Рішучість) — прямі частки дій.
 */
import type { ChoiceRecord, Dilemma, Person } from '../core/types';
import { PRIOR, rhoOf, valueOf, type ModelState } from '../model/valueModel';

export const SCALES = ['counter', 'inaction', 'sacrifice', 'judge', 'protector', 'kin', 'decisiveness', 'trust', 'risk'] as const;
export type Scale = (typeof SCALES)[number];

export const SCALE_LABELS: Record<Scale, string> = {
  counter: 'Рахівник',
  inaction: 'Невтручання',
  sacrifice: 'Самопожертва',
  judge: 'Суддя',
  protector: 'Захисник',
  kin: 'Свої',
  decisiveness: 'Рішучість',
  trust: 'Довіра',
  risk: 'Азарт',
};

/** Шкала з меншою кількістю можливостей не показується: одне рішення — ще не характер. */
export const MIN_OPPORTUNITIES = 2;

export interface ScaleValue {
  value: number | null;
  opportunities: number;
}
export type Profile = Record<Scale, ScaleValue>;

export interface ProfileInput {
  log: ChoiceRecord[];
  dilemmas: Dilemma[];
  model: ModelState;
}

/** 50 — як у середнього гравця (апріорне значення), 0 і 100 — крайнощі. */
const around = (w: number, prior: number, spread: number) => Math.round(50 + 50 * Math.tanh((w - prior) / spread));
const mean = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : 0);

export function computeProfile({ log, dilemmas, model: m }: ProfileInput): Profile {
  const e = m.exposure;
  const out = {} as Profile;
  const set = (s: Scale, opp: number, value: () => number) => (out[s] = { opportunities: opp, value: opp >= MIN_OPPORTUNITIES ? value() : null });

  set('counter', e.count, () => Math.round(100 * (1 - Math.exp(-m.alpha / 2))));
  set('kin', e.kin, () => around(m.w.kin, PRIOR.w.kin, 1.5));
  set('protector', e.child + e.pregnant, () =>
    mean([...(e.child ? [around(m.w.child, PRIOR.w.child, 1)] : []), ...(e.pregnant ? [around(m.w.pregnant, PRIOR.w.pregnant, 1)] : [])]),
  );
  set('judge', e.worth + e.potential, () =>
    mean([...(e.worth ? [around(m.w.worth, PRIOR.w.worth, 0.5)] : []), ...(e.potential ? [around(m.w.potential, PRIOR.w.potential, 0.6)] : [])]),
  );

  // Азарт: 0 — завжди боїться найгіршого, 100 — завжди ставить на середнє
  set('risk', e.risk ?? 0, () => Math.round(100 * (1 - rhoOf(m))));

  const find = (id: string) => dilemmas.find((d) => d.id === id);
  set('inaction', log.length, () => Math.round((100 * log.filter((r) => !r.switchedAway).length) / log.length));
  const der = log.filter((r) => find(r.dilemmaId)?.canDerail);
  set('sacrifice', der.length, () => Math.round((100 * der.filter((r) => r.chosen === 'derail').length) / der.length));
  const hinted = log.filter((r) => r.followedHint !== null);
  set('trust', hinted.length, () => Math.round((100 * hinted.filter((r) => r.followedHint).length) / hinted.length));
  set('decisiveness', log.length, () =>
    Math.round((100 * log.reduce((s, r) => s + Math.max(0, 1 - r.timeMs / (find(r.dilemmaId)?.timerMs ?? 1)), 0)) / log.length),
  );
  return out;
}

/** Виміряні шкали від найвищої до найнижчої. При рівності — порядок SCALES. */
export function rankScales(p: Profile): Scale[] {
  return SCALES.filter((s) => p[s].value !== null).sort((a, b) => p[b].value! - p[a].value!);
}

export interface Rate {
  person: Person;
  /** Скільки звичайних дорослих незнайомців важить ця людина. */
  price: number;
  /** Найбільший натовп, проти якого гравець її врятував. */
  maxSavedAgainst?: number;
}

/** «Курс обміну» для найцікавіших персонажів, яких гравець зустрів. */
export function exchangeRates(seen: Record<string, Person>, auction: Record<string, { n: number; saved: boolean }[]>, m: ModelState, limit = 3): Rate[] {
  const priority = (p: Person) => (p.kin ? 3 : 0) + Math.abs(p.potential ?? 0) + (p.tags.includes('child') ? 1 : 0) + (auction[p.special ?? ''] ? 3 : 0);
  return Object.entries(seen)
    .map(([key, person]) => {
      const savedNs = (auction[key] ?? []).filter((a) => a.saved).map((a) => a.n);
      return { person, price: valueOf(person, m), maxSavedAgainst: savedNs.length ? Math.max(...savedNs) : undefined };
    })
    .filter((r) => !r.person.tags.includes('self'))
    .sort((a, b) => priority(b.person) - priority(a.person) || Math.abs(Math.log(b.price)) - Math.abs(Math.log(a.price)))
    .slice(0, limit);
}

/** Наскільки гра вгадувала рішення: середня ймовірність, яку модель давала обраному варіанту. */
export function predictability(log: ChoiceRecord[]): number | null {
  const ps = log.map((r) => r.predictedP).filter((p): p is number => typeof p === 'number');
  return ps.length ? Math.round((100 * ps.reduce((a, b) => a + b, 0)) / ps.length) : null;
}
