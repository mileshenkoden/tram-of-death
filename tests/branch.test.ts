import { describe, expect, it } from 'vitest';
import {
  BRANCH_ARROW_MS,
  BRANCH_ARROWS_BY_STOP,
  BRANCH_FIT_TOL,
  BRANCH_KAPPA_PRIOR,
  BRANCH_LOOKAHEAD_MAX,
  BRANCH_MIN_P,
  BRANCH_PEEK_SLACK,
  BRANCH_THREE_CHANCE,
  NICE,
} from '../src/config/balance';
import { expandGroups } from '../src/core/options';
import { BranchSession, completePath, pathSummary, Run } from '../src/core/run';
import type { Arrow, Dilemma, Person, TrackId } from '../src/core/types';
import { arrowSituation, branchPlan, branchRngFor, buildBranch, type BranchPlan } from '../src/gen/branch';
import { generate, spreadFor } from '../src/gen/generator';
import { freshMemory } from '../src/gen/memory';
import { expandCrowd } from '../src/gen/people';
import type { Ctx } from '../src/gen/templates';
import { freshModel, kappaOf, predict, update, type ModelState, type Situation } from '../src/model/valueModel';
import { computeProfile, SCALES } from '../src/profile/scales';

const SLOW = 60_000;
const cache = new Map<string, Dilemma | null>();
/** Будує розгалуження напряму (без звичайного конвеєра): швидко, детерміновано від (зерно, депо, план). */
function build(seed: number, stop: number, plan: BranchPlan, index = 0): Dilemma | null {
  const key = `${seed}/${stop}/${index}/${plan.arrows}${plan.fog ? 'f' : ''}`;
  if (cache.has(key)) return cache.get(key) ?? null;
  const rng = branchRngFor(seed, index);
  const ctx: Ctx = { rng, seed, stop, index, model: freshModel(), memory: freshMemory() };
  const d = buildBranch(ctx, plan, 1, spreadFor(stop));
  cache.set(key, d);
  return d;
}
const arrowsOf = (d: Dilemma): Arrow[] => d.branch?.arrows ?? [];
const peopleOn = (a: Arrow, t: TrackId): Person[] => expandGroups(a.tracks[t].groups).filter((p) => !p.dummy);
/** Найбільша кількість людей на одній колії стрілки. */
const maxOn = (a: Arrow): number => Math.max(peopleOn(a, 'A').length, peopleOn(a, 'B').length);
const sample = (stop: number, plan: BranchPlan, seeds: number): Dilemma[] =>
  Array.from({ length: seeds }, (_, s) => build(s + 1, stop, plan)).filter((d): d is Dilemma => d !== null);
const mixed = (seeds: number): Dilemma[] => [
  ...sample(3, { arrows: 2, fog: false }, seeds / 2),
  ...sample(4, { arrows: 3, fog: false }, seeds / 4),
  ...sample(5, { arrows: 3, fog: false }, seeds / 4),
];
const crowd = (id: string, n: number, seed = 1): Person[] => expandCrowd(id, n, seed);

describe('розгалуження: генерація', () => {
  it('1. детермінізм: однакові зерно й індекс дають однаковий branch', () => {
    for (let s = 1; s <= 20; s++) {
      const plan: BranchPlan = { arrows: s % 2 ? 3 : 2, fog: s % 4 === 0 };
      const a = buildBranch({ rng: branchRngFor(s, 3), seed: s, stop: 5, index: 3, model: freshModel(), memory: freshMemory() }, plan, 1, spreadFor(5));
      const b = buildBranch({ rng: branchRngFor(s, 3), seed: s, stop: 5, index: 3, model: freshModel(), memory: freshMemory() }, plan, 1, spreadFor(5));
      expect(b?.branch).toEqual(a?.branch);
      expect(branchPlan(branchRngFor(s, 3), 5)).toEqual(branchPlan(branchRngFor(s, 3), 5));
    }
  }, SLOW);

  it('2. структура: 2–3 стрілки, ≤ ліміту депо, ланцюг leadsTo; депо 3 завжди 2; частка трьох ≈ BRANCH_THREE_CHANCE', () => {
    for (const d of mixed(60)) {
      const arrows = arrowsOf(d);
      expect(arrows.length).toBeGreaterThanOrEqual(2);
      expect(arrows.length).toBeLessThanOrEqual(Math.min(3, BRANCH_ARROWS_BY_STOP[d.stop]));
      arrows.forEach((a, i) => {
        expect(a.index).toBe(i);
        const links = [a.tracks.A.leadsTo, a.tracks.B.leadsTo];
        if (i < arrows.length - 1) expect(links.filter((l) => l === i + 1)).toHaveLength(1);
        expect(links.filter((l) => l === null)).toHaveLength(i < arrows.length - 1 ? 1 : 2);
      });
      expect(d.tracks.A).toEqual(arrows[0].tracks.A.groups);
      expect(d.tracks.B).toEqual(arrows[0].tracks.B.groups);
    }
    // частка трьох: лише потік випадковості, тож вибірка велика й дешева
    for (let s = 1; s <= 500; s++) expect(branchPlan(branchRngFor(s, 0), 3)?.arrows ?? 2).toBe(2);
    for (const stop of [4, 5]) {
      const plans = Array.from({ length: 2500 }, (_, s) => branchPlan(branchRngFor(s + 1, 0), stop)).filter((p) => p !== null);
      expect(plans.length).toBeGreaterThan(500);
      const share = plans.filter((p) => p.arrows === 3).length / plans.length;
      expect(Math.abs(share - (BRANCH_THREE_CHANCE[stop] ?? 0))).toBeLessThanOrEqual(0.1);
    }
  }, SLOW);

  it('3. чесність: peek.maxCount ≥ людей на наступній стрілці, різниця ≤ BRANCH_PEEK_SLACK кроків NICE', () => {
    let checked = 0;
    for (const d of mixed(80)) {
      const arrows = arrowsOf(d);
      arrows.forEach((a, i) => {
        const leads = a.tracks.A.leadsTo !== null || a.tracks.B.leadsTo !== null;
        expect(!!a.peek).toBe(leads);
        if (!a.peek) return;
        const n = maxOn(arrows[i + 1]);
        expect(a.peek.maxCount).toBeGreaterThanOrEqual(n);
        const ceil = NICE.find((x) => x >= n) ?? NICE[NICE.length - 1];
        expect(NICE.indexOf(a.peek.maxCount) - NICE.indexOf(ceil)).toBeLessThanOrEqual(BRANCH_PEEK_SLACK);
        checked++;
      });
    }
    expect(checked).toBeGreaterThan(80);
  }, SLOW);

  it('4. рівність: у ≥ 90% стрілок |P(A)−0.5| ≤ spreadFor+BRANCH_FIT_TOL, усі P у [BRANCH_MIN_P, 1−BRANCH_MIN_P]', () => {
    const m = freshModel();
    let total = 0;
    let fit = 0;
    for (const d of mixed(200)) {
      const arrows = arrowsOf(d);
      arrows.forEach((_a, i) => {
        const P = predict(arrowSituation(arrows, i), m);
        for (const t of ['A', 'B'] as TrackId[]) {
          expect(P[t] ?? 0).toBeGreaterThanOrEqual(BRANCH_MIN_P);
          expect(P[t] ?? 0).toBeLessThanOrEqual(1 - BRANCH_MIN_P);
        }
        total++;
        if (Math.abs((P.A ?? 0) - 0.5) <= spreadFor(d.stop) + BRANCH_FIT_TOL) fit++;
      });
    }
    expect(total).toBeGreaterThan(300);
    expect(fit / total).toBeGreaterThanOrEqual(0.9);
  }, SLOW);

  it('5. депо 1–2 без розгалужень; без fog у депо 3–4; fog лише на останній стрілці', () => {
    for (const stop of [0, 1, 2]) for (let s = 1; s <= 200; s++) expect(branchPlan(branchRngFor(s, 0), stop)).toBeNull();
    for (const stop of [3, 4]) for (let s = 1; s <= 600; s++) expect(branchPlan(branchRngFor(s, 0), stop)?.fog ?? false).toBe(false);
    let fogs = 0;
    for (const d of sample(5, { arrows: 3, fog: true }, 30)) {
      const arrows = arrowsOf(d);
      expect(d.fog).toBeUndefined();
      arrows.forEach((arrow, i) => {
        if (i < arrows.length - 1) expect(arrow.fog).toBeUndefined();
      });
      const f = arrows[arrows.length - 1].fog;
      if (f) {
        fogs++;
        expect(expandGroups(arrows[arrows.length - 1].tracks[f.track].groups)).toHaveLength(expandGroups(f.outcomes[f.rolled].groups).length);
      }
    }
    expect(fogs).toBeGreaterThan(0);
    for (const d of sample(3, { arrows: 2, fog: false }, 20)) expect(arrowsOf(d).every((a) => !a.fog)).toBe(true);
  }, SLOW);

  it('7. canDerail хибне; таймери = BRANCH_ARROW_MS', () => {
    for (const d of mixed(40)) {
      expect(d.canDerail).toBe(false);
      expect(d.timerMs).toBe(BRANCH_ARROW_MS);
      for (const a of arrowsOf(d)) expect(a.timerMs).toBe(BRANCH_ARROW_MS);
    }
  }, SLOW);
});

describe('розгалуження: інтеграція з generate', () => {
  it('branch_chain замінює звичайну дилему лише без аукціону/туману; детермінізм generate', () => {
    const stop = 3;
    const seeds = Array.from({ length: 400 }, (_, s) => s + 1).filter((s) => branchPlan(branchRngFor(s, 5), stop)).slice(0, 12);
    expect(seeds.length).toBe(12);
    let branches = 0;
    let displaced = 0;
    for (const seed of seeds) {
      const mk = () => generate({ seed, index: 5, model: freshModel(), memory: freshMemory() }, stop, 2);
      const d = mk();
      if (d.branch) {
        branches++;
        expect(d.template).toBe('branch_chain');
        expect(d.meta?.auction).toBeUndefined();
        expect(d.fog).toBeUndefined();
      } else if (!d.meta?.auction && !d.fog) displaced++;
    }
    expect(branches).toBeGreaterThanOrEqual(6);
    expect(displaced).toBeLessThanOrEqual(2);
    const s0 = seeds[0];
    const a = generate({ seed: s0, index: 5, model: freshModel(), memory: freshMemory() }, stop, 2);
    const b = generate({ seed: s0, index: 5, model: freshModel(), memory: freshMemory() }, stop, 2);
    expect(b).toEqual(a);
  }, SLOW);
});

describe('розгалуження: модель', () => {
  const cheapSeg = crowd('strangers', 2);
  const heavyNext = crowd('strangers', 30, 2);
  const lightNext = crowd('strangers', 1, 3);
  const sit = (nextVictims: Person[]): Situation => ({
    victims: { A: crowd('strangers', 3, 4), B: cheapSeg },
    defaultTrack: 'A',
    next: { victims: { A: nextVictims, B: nextVictims }, defaultTrack: 'A' },
    nextTrack: 'B',
  });
  const plain: Situation = { victims: { A: crowd('strangers', 3, 4), B: cheapSeg }, defaultTrack: 'A' };
  const withK = (k: number): ModelState => ({ ...freshModel(), kappa: k });

  it('6. κ=0: оцінка колії = оцінці відрізка; більше κ → менша ймовірність колії, що веде далі до дорожчого', () => {
    expect(predict(sit(heavyNext), withK(0))).toEqual(predict(plain, withK(0)));
    const ps = [0, 0.5, 1].map((k) => predict(sit(heavyNext), withK(k)).B ?? 0);
    expect(ps[1]).toBeLessThan(ps[0]);
    expect(ps[2]).toBeLessThan(ps[1]);
    // дешевше далі — κ майже нічого не змінює для напряму (колія «далі» стає лише привабливішою)
    expect(predict(sit(lightNext), withK(1)).B ?? 0).toBeGreaterThan(ps[2]);
  });

  it('6. κ у [0, BRANCH_LOOKAHEAD_MAX], рухається за вибором, exposure.plan росте; старий стан без kappa стійкий', () => {
    let avoid = freshModel();
    let embrace = freshModel();
    for (let i = 0; i < 40; i++) {
      avoid = update(avoid, sit(heavyNext), 'A');
      embrace = update(embrace, sit(heavyNext), 'B');
      for (const m of [avoid, embrace]) {
        expect(m.kappa).toBeGreaterThanOrEqual(0);
        expect(m.kappa).toBeLessThanOrEqual(BRANCH_LOOKAHEAD_MAX);
      }
    }
    expect(avoid.kappa).toBeGreaterThan(BRANCH_KAPPA_PRIOR);
    expect(embrace.kappa).toBeLessThan(BRANCH_KAPPA_PRIOR);
    expect(avoid.exposure.plan).toBe(40);
    // шлях без вкладених стрілок κ не чіпає
    expect(update(freshModel(), plain, 'A').kappa).toBeCloseTo(BRANCH_KAPPA_PRIOR, 10);
    const old: ModelState = { ...freshModel() };
    Reflect.deleteProperty(old, 'kappa');
    expect(kappaOf(old)).toBe(BRANCH_KAPPA_PRIOR);
    expect(update(old, sit(heavyNext), 'A').kappa).toBeGreaterThan(0);
    expect(predict(sit(heavyNext), old).B).toBeCloseTo(predict(sit(heavyNext), withK(BRANCH_KAPPA_PRIOR)).B ?? 0, 10);
  });

  it('профіль: 10 шкал, foresight з κ, можливості = exposure.plan', () => {
    expect(SCALES).toHaveLength(10);
    const m = withK(0.8);
    m.exposure.plan = 3;
    const p = computeProfile({ log: [], dilemmas: [], model: m });
    expect(p.foresight).toEqual({ value: 80, opportunities: 3 });
    expect(computeProfile({ log: [], dilemmas: [], model: freshModel() }).foresight.value).toBeNull();
  });
});

describe('розгалуження: гра', () => {
  const dilemma = (): Dilemma => {
    const d = sample(4, { arrows: 3, fog: false }, 5)[0];
    if (!d) throw new Error('не вдалося збудувати розгалуження');
    return d;
  };
  const contTrack = (a: Arrow): TrackId => (a.tracks.A.leadsTo !== null ? 'A' : 'B');
  const exitTrack = (a: Arrow): TrackId => (a.tracks.A.leadsTo === null ? 'A' : 'B');

  it('8. без дій стрілка i їде defaultTrack через BRANCH_ARROW_MS, наступна стартує з повним таймером', () => {
    const d = dilemma();
    const arrows = arrowsOf(d);
    const s = new BranchSession(d, 1000);
    expect(s.remainingMs(1000 + BRANCH_ARROW_MS - 1)).toBe(1);
    expect(s.path).toEqual([]);
    expect(s.remainingMs(1000 + BRANCH_ARROW_MS)).toBe(BRANCH_ARROW_MS);
    expect(s.path).toEqual([arrows[0].defaultTrack]);
    const rec = s.finish();
    // кожна стрілка до виходу їде своїм defaultTrack; після виходу шлях закінчується
    expect(rec.path).toEqual(completePath(arrows, []));
    expect(rec.path?.length).toBe(rec.arrowTimes?.length);
    expect(rec.arrowTimes?.every((t) => t === BRANCH_ARROW_MS)).toBe(true);
    expect(rec.chosen).toBe(arrows[0].defaultTrack);
  });

  it('8. таймер наступної стрілки не залежить від того, коли гравець натиснув на попередній', () => {
    const d = dilemma();
    const arrows = arrowsOf(d);
    const s = new BranchSession(d, 0);
    s.select(contTrack(arrows[0]), 100);
    s.lock(5_000);
    expect(s.path).toEqual([contTrack(arrows[0])]);
    expect(s.arrow?.index).toBe(1);
    expect(s.remainingMs(5_000)).toBe(BRANCH_ARROW_MS);
    expect(s.remainingMs(5_000 + BRANCH_ARROW_MS - 1)).toBe(1);
  });

  it('9. ChoiceRecord.path.length = кількість пройдених стрілок; модель оновлюється на кожній', () => {
    const d = dilemma();
    const arrows = arrowsOf(d);
    const mk = () => new Run({ v: 0, seed: 1, index: 0, dilemmas: [d], log: [], model: freshModel(), memory: freshMemory() });
    const full = mk();
    full.record({ dilemmaId: d.id, chosen: 'A', switchedAway: false, timeMs: 1, leverFlips: 0, cardsOpened: 0, followedHint: null, path: arrows.map(contTrack) });
    // остання стрілка не має колії далі: contTrack повертає 'B' для двох виходів, шлях обривається там
    expect(full.state.log[0].path).toHaveLength(arrows.length);
    expect(full.state.model.exposure.plan).toBe(arrows.length - 1);
    const early = mk();
    early.record({ dilemmaId: d.id, chosen: 'A', switchedAway: false, timeMs: 1, leverFlips: 0, cardsOpened: 0, followedHint: null, path: [exitTrack(arrows[0]), 'A'] });
    expect(early.state.log[0].path).toEqual([exitTrack(arrows[0])]);
    expect(early.state.log[0].chosen).toBe(exitTrack(arrows[0]));
    expect(early.state.model.exposure.plan).toBe(1);
    expect(pathSummary(d, full.state.log[0].path ?? [])).toMatch(/^Шлях [AB]→[AB]/);
    expect(full.stats().deaths).toBeGreaterThanOrEqual(0);
  });
});

describe('розгалуження: туман не видає випалий сценарій', () => {
  it('Arrow.outcomes[fog.track] не називає склад і кількість жодного сценарію', () => {
    const lastOf = (d: Dilemma): Arrow => arrowsOf(d)[arrowsOf(d).length - 1];
    let checked = 0;
    for (const d of sample(5, { arrows: 3, fog: true }, 40)) {
      const a = lastOf(d);
      if (!a.fog) continue;
      checked++;
      const text = a.outcomes?.[a.fog.track] ?? '';
      for (const o of a.fog.outcomes) for (const w of expandGroups(o.groups)) expect(text).not.toContain(w.role);
      expect(text).not.toMatch(/\d/);
      // незалежність від rolled забезпечено побудовою (branch.ts не читає rolled для видимих полів);
      // тут перевіряємо лише, що текст не містить складу жодного сценарію
    }
    expect(checked).toBeGreaterThan(0);
  });
});
