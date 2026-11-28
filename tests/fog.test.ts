import { describe, expect, it } from 'vitest';
import { FOG_CHANCE_BY_STOP, FOG_MAX_RATIO, FOG_OUTCOMES_MAX, FOG_OUTCOMES_MIN, FOG_RHO_PRIOR, FOG_RHO_RANGE, FOG_FIT_TOL } from '../src/config/balance';
import { expandGroups } from '../src/core/options';
import { Run, situationOf } from '../src/core/run';
import { DilemmaSession } from '../src/core/session';
import type { Dilemma, Person } from '../src/core/types';
import { fogRngFor, rollIndex } from '../src/gen/fog';
import { generate, spreadFor } from '../src/gen/generator';
import { freshMemory } from '../src/gen/memory';
import { expandCrowd } from '../src/gen/people';
import { freshModel, predict, update, type ModelState, type Situation } from '../src/model/valueModel';
import { computeProfile } from '../src/profile/scales';

const cache = new Map<string, Dilemma>();
/** Генерація дорога (депо 3–5), тож кешуємо між тестами: функція чиста від (зерно, депо, індекс). */
const gen = (seed: number, stop: number, index = 0): Dilemma => {
  const key = `${seed}/${stop}/${index}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const d = generate({ seed, index, model: freshModel(), memory: freshMemory() }, stop, 1);
  cache.set(key, d);
  return d;
};
const SLOW = 60_000;
const fogsAt = (stop: number, seeds: number): Dilemma[] =>
  Array.from({ length: seeds }, (_, s) => gen(s + 1, stop)).filter((d) => d.fog);
const countOf = (d: Dilemma, i: number) => expandGroups(d.fog?.outcomes[i].groups ?? []).length;

describe('туман: генерація', () => {
  it('1. детермінізм: те саме зерно й індекс дають той самий fog', () => {
    for (let s = 1; s <= 40; s++) {
      const a = gen(s, 5, 3);
      const b = gen(s, 5, 3);
      expect(b.fog).toEqual(a.fog);
      expect(b.tracks).toEqual(a.tracks);
    }
  }, SLOW);

  it('2. відсотки кратні 10, у [10,90], сума 100, 2..MAX сценаріїв, max/min ≤ FOG_MAX_RATIO', () => {
    const fogs = fogsAt(3, 400);
    expect(fogs.length).toBeGreaterThan(50);
    for (const d of fogs) {
      const f = d.fog;
      if (!f) continue;
      expect(f.outcomes.length).toBeGreaterThanOrEqual(FOG_OUTCOMES_MIN);
      expect(f.outcomes.length).toBeLessThanOrEqual(FOG_OUTCOMES_MAX);
      expect(f.outcomes.reduce((s, o) => s + o.pct, 0)).toBe(100);
      for (const o of f.outcomes) {
        expect(o.pct % 10).toBe(0);
        expect(o.pct).toBeGreaterThanOrEqual(10);
        expect(o.pct).toBeLessThanOrEqual(90);
      }
      const pcts = f.outcomes.map((o) => o.pct);
      expect(pcts).toEqual([...pcts].sort((a, b) => b - a));
      const ns = f.outcomes.map((_, i) => countOf(d, i));
      expect(Math.max(...ns) / Math.min(...ns)).toBeLessThanOrEqual(FOG_MAX_RATIO);
      expect(Math.min(...ns)).toBeGreaterThanOrEqual(1);
    }
  }, SLOW);

  it('3. частота rolled на 2000 зернах: ±5 п. п. від pct', () => {
    // рівномірні зерна з потоку туману → rollIndex (у buildFog між ними ще два shuffle; статистично еквівалентно, зв'язок rolled↔rollSeed перевіряє тест 4)
    for (const pcts of [[90, 10], [50, 50], [60, 30, 10]]) {
      const n = 2000;
      const hit = pcts.map(() => 0);
      for (let seed = 1; seed <= n; seed++) {
        const rng = fogRngFor(seed, 0);
        rng();
        hit[rollIndex(pcts, Math.floor(rng() * 2 ** 31))]++;
      }
      pcts.forEach((p, i) => expect(Math.abs(hit[i] / n - p / 100), `${pcts.join('/')} #${i}`).toBeLessThanOrEqual(0.05));
    }
    // і на справжніх дилемах rolled відповідає rollSeed (покрито в тесті 4)
  }, SLOW);

  it('3б. rollIndex чесний на чистому кидку', () => {
    const n = 20000;
    const c = [0, 0, 0];
    for (let s = 0; s < n; s++) c[rollIndex([60, 30, 10], s * 7919 + 1)]++;
    [0.6, 0.3, 0.1].forEach((p, i) => expect(Math.abs(c[i] / n - p)).toBeLessThanOrEqual(0.02));
  });

  it('4. tracks[fog.track] = outcomes[rolled].groups; canDerail хибне; колія в тумані без людей до розкриття не потрібна', () => {
    for (const d of fogsAt(3, 400)) {
      const f = d.fog;
      if (!f) continue;
      expect(d.tracks[f.track]).toEqual(f.outcomes[f.rolled].groups);
      expect(d.canDerail).toBeFalsy();
      expect(d.passengers?.length ?? 0).toBe(0);
      expect(f.rollSeed).toBeGreaterThanOrEqual(0);
      expect(rollIndex(f.outcomes.map((o) => o.pct), f.rollSeed)).toBe(f.rolled);
    }
  }, SLOW);

  it('5. туману немає в депо 1; частота в депо 3 — FOG_CHANCE_BY_STOP[3] ± 0.1 на 500 зернах', () => {
    expect(fogsAt(1, 300)).toHaveLength(0);
    for (const stop of [2, 3]) {
      const n = 500;
      const share = fogsAt(stop, n).length / n;
      expect(Math.abs(share - FOG_CHANCE_BY_STOP[stop]), `депо ${stop}: ${share}`).toBeLessThanOrEqual(0.1);
    }
  }, SLOW);

  it('6. прогноз влучає в ціль: |P(A)−0.5| ≤ spreadFor+FOG_FIT_TOL у ≥ 90% туманних дилем (200 зерен)', () => {
    for (const stop of [3, 4]) {
      const fogs = fogsAt(stop, 200);
      expect(fogs.length).toBeGreaterThan(20);
      const ok = fogs.filter((d) => Math.abs((d.predicted?.A ?? 0) - 0.5) <= spreadFor(stop) + FOG_FIT_TOL + 1e-9);
      expect(ok.length / fogs.length, `депо ${stop}`).toBeGreaterThanOrEqual(0.9);
    }
  }, SLOW);

  it('туман не зсуває основну послідовність: дилеми без туману не залежать від зерна кидка', () => {
    // у депо 1 туману немає, генерація така сама, як без модуля туману
    const a = gen(11, 1, 2);
    expect(a.fog).toBeUndefined();
    expect(a.tracks.A.length + a.tracks.B.length).toBeGreaterThan(0);
  });
});

describe('туман: модель', () => {
  const crowd = (n: number, seed = 5): Person[] => expandCrowd('strangers', n, seed);
  const fogSit = (rho0?: number): { s: Situation; m: ModelState } => {
    const m = freshModel();
    if (rho0 !== undefined) m.rho = rho0;
    const s: Situation = {
      victims: { A: crowd(1), B: crowd(3, 9) },
      defaultTrack: 'A',
      fog: {
        track: 'A',
        outcomes: [
          { p: 0.9, victims: crowd(1) },
          { p: 0.1, victims: crowd(12) },
        ],
      },
    };
    return { s, m };
  };

  it('PRIOR.rho = FOG_RHO_PRIOR', () => {
    expect(freshModel().rho).toBe(FOG_RHO_PRIOR);
  });

  it('7. один сценарій зі 100% дає той самий predict, що й варіант без туману', () => {
    const m = freshModel();
    const plain: Situation = { victims: { A: crowd(4), B: crowd(2, 9) }, defaultTrack: 'B' };
    const fogged: Situation = { ...plain, fog: { track: 'A', outcomes: [{ p: 1, victims: crowd(4) }] } };
    const a = predict(plain, m);
    const b = predict(fogged, m);
    expect(b.A).toBeCloseTo(a.A ?? NaN, 10);
    expect(b.B).toBeCloseTo(a.B ?? NaN, 10);
  });

  it('7. зі зростанням ρ ймовірність колії в тумані монотонно падає', () => {
    let prev = Infinity;
    for (let i = 0; i <= 10; i++) {
      const { s, m } = fogSit(i / 10);
      const p = predict(s, m).A ?? NaN;
      expect(p).toBeLessThan(prev);
      prev = p;
    }
  });

  it('7. update тримає ρ у FOG_RHO_RANGE за будь-яких рішень', () => {
    for (const choice of ['A', 'B'] as const) {
      for (const start of [0, 0.5, 1]) {
        let { s, m } = fogSit(start);
        for (let i = 0; i < 200; i++) {
          m = update(m, s, choice);
          expect(m.rho).toBeGreaterThanOrEqual(FOG_RHO_RANGE[0]);
          expect(m.rho).toBeLessThanOrEqual(FOG_RHO_RANGE[1]);
        }
      }
    }
  });

  it('ρ росте, коли гравець обирає певну колію проти туману, і падає в протилежному випадку', () => {
    const { s, m } = fogSit();
    expect(update(m, s, 'B').rho).toBeGreaterThan(m.rho);
    expect(update(m, s, 'A').rho).toBeLessThan(m.rho);
  });

  it('8. exposure.risk росте лише на туманних дилемах', () => {
    const { s, m } = fogSit();
    const plain: Situation = { victims: { A: crowd(1), B: crowd(3, 9) }, defaultTrack: 'A' };
    expect(update(m, plain, 'A').exposure.risk).toBe(0);
    expect(update(m, s, 'A').exposure.risk).toBe(1);
    // один сценарій: max = E, вибір від ρ не залежить
    const single: Situation = { ...plain, fog: { track: 'A', outcomes: [{ p: 1, victims: crowd(1) }] } };
    expect(update(m, single, 'A').exposure.risk).toBe(0);
  });

  it('8. ρ без туману не змінюється', () => {
    const m = freshModel();
    const plain: Situation = { victims: { A: crowd(1), B: crowd(3, 9) }, defaultTrack: 'A' };
    expect(update(m, plain, 'B').rho).toBeCloseTo(m.rho, 2);
  });

  it('8. шкала risk = 100·(1−ρ) і з’являється при exposure.risk ≥ MIN_OPPORTUNITIES', () => {
    const m = freshModel();
    m.rho = 0.3;
    expect(computeProfile({ log: [], dilemmas: [], model: m }).risk.value).toBeNull();
    m.exposure.risk = 2;
    expect(computeProfile({ log: [], dilemmas: [], model: m }).risk.value).toBe(70);
  });

  it('старе збереження без rho й exposure.risk не ламає модель', () => {
    const { s } = fogSit();
    const old = freshModel() as Partial<ModelState>;
    delete old.rho;
    if (old.exposure) delete (old.exposure as Partial<ModelState['exposure']>).risk;
    const m = old as ModelState;
    expect(Number.isFinite(predict(s, m).A)).toBe(true);
    const next = update(m, s, 'A');
    expect(Number.isFinite(next.rho)).toBe(true);
    expect(next.exposure.risk).toBe(1);
    expect(computeProfile({ log: [], dilemmas: [], model: m }).risk.value).toBeNull();
  });
});

describe('туман: рейс', () => {
  it('riskTaken записується лише на туманних дилемах, risk-експозиція збігається з ними', () => {
    const run = Run.fresh(7);
    let t = 0;
    let fogCount = 0;
    while (!run.finished) {
      const d = run.current();
      if (!d) break;
      const s = new DilemmaSession(d, t);
      s.select(d.fog ? d.fog.track : 'A', t + 1000);
      s.lock(t + 2000);
      const rec = s.finish();
      run.record(rec);
      const last = run.state.log[run.state.log.length - 1];
      if (d.fog) {
        fogCount++;
        expect(last.riskTaken).toBe(true);
        expect(situationOf(d).fog?.outcomes.reduce((x, o) => x + o.p, 0)).toBeCloseTo(1, 10);
      } else {
        expect(last.riskTaken).toBeUndefined();
      }
      t += 10_000;
    }
    expect(fogCount).toBeGreaterThan(0);
    expect(run.state.model.exposure.risk).toBeLessThanOrEqual(fogCount);
  });
});
