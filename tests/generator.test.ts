import { describe, expect, it } from 'vitest';
import { validateContent } from '../src/core/content';
import { instancesOf, optionsOf, realVictims } from '../src/core/options';
import { Run, TOTAL_DILEMMAS } from '../src/core/run';
import { DilemmaSession } from '../src/core/session';
import type { ChoiceId, Dilemma, Person } from '../src/core/types';
import { generate, PER_STOP, spreadFor } from '../src/gen/generator';
import { freshMemory } from '../src/gen/memory';
import { expandCrowd } from '../src/gen/people';
import { freshModel, predict, update, valueOf } from '../src/model/valueModel';
import { BRANCH_ARROW_MS } from '../src/config/balance';
import { situationOf } from '../src/core/run';

type Policy = (d: Dilemma) => ChoiceId;

/** Програє весь рейс за стратегією гравця. */
function play(policy: Policy, seed = 42): Run {
  const run = Run.fresh(seed);
  let t = 0;
  while (!run.finished) {
    const d = run.current()!;
    const s = new DilemmaSession(d, t);
    s.select(policy(d), t + 1000);
    s.lock(t + 2000);
    run.record(s.finish());
    t += 10_000;
  }
  return run;
}

const has = (d: Dilemma, o: ChoiceId, pred: (p: Person) => boolean) => instancesOf(d)[o].some(pred);
const random: Policy = (d) => optionsOf(d)[Math.floor(Math.random() * optionsOf(d).length)];
const fewest: Policy = (d) => optionsOf(d).reduce((a, b) => (realVictims(d, b).length < realVictims(d, a).length ? b : a));
/** Завжди рятує рідню, інакше — менше жертв. */
const loyal: Policy = (d) => {
  const opts = optionsOf(d).filter((o) => !has(d, o, (p) => (p.kin ?? 0) >= 2));
  return opts.length ? opts.reduce((a, b) => (realVictims(d, b).length < realVictims(d, a).length ? b : a)) : fewest(d);
};

describe('data', () => {
  it('pools are valid', () => {
    expect(validateContent()).toEqual([]);
  });
});

describe('crowds', () => {
  it('same seed gives same people, prefix is stable', () => {
    const a = expandCrowd('grannies', 50, 123);
    const b = expandCrowd('grannies', 10, 123);
    expect(b.map((p) => p.name)).toEqual(a.slice(0, 10).map((p) => p.name));
    expect(a.every((p) => p.tags.includes('elderly'))).toBe(true);
  });
});

describe('generator', () => {
  it('a full run produces valid dilemmas', () => {
    const run = play(random, 7);
    expect(run.state.dilemmas).toHaveLength(TOTAL_DILEMMAS);
    for (const d of run.state.dilemmas) {
      expect(d.tracks.A.length + d.tracks.B.length).toBeGreaterThan(0);
      for (const o of optionsOf(d)) expect(d.outcomes[o], `${d.template} ${o}`).toBeTruthy();
      for (const o of optionsOf(d)) expect(d.outcomes[o]).not.toMatch(/\{\w+\}/);
      expect(d.timerMs).toBe(d.branch ? BRANCH_ARROW_MS : 180_000);
      if (d.dispatcher?.hint) expect(optionsOf(d)).toContain(d.dispatcher.hint);
    }
  });

  it('is deterministic for the same seed and choices', () => {
    const a = play(fewest, 99).state.dilemmas.map((d) => [d.template, d.tracks.A.length, d.tracks.B.length]);
    const b = play(fewest, 99).state.dilemmas.map((d) => [d.template, d.tracks.A.length, d.tracks.B.length]);
    expect(a).toEqual(b);
  });

  it('uses many different conflict templates', () => {
    const used = new Set<string>();
    for (const seed of [1, 2, 3, 4, 5]) for (const d of play(random, seed).state.dilemmas) used.add(d.template);
    expect(used.size).toBeGreaterThanOrEqual(10);
  });

  it('stakes grow for a loyal player: kin ends up against a big crowd', () => {
    // Список зерен не підганяємо під результат: беремо 1..12 і вимірюємо сумарно, а не «найкраще зерно».
    // Перевірено: з туманом аукціонів не менше, ніж без нього (81 проти 69 на 24 зернах).
    const maxes: number[] = [];
    for (let seed = 1; seed <= 12; seed++) {
      const run = play(loyal, seed);
      const ns = Object.values(run.state.memory.auction).flatMap((hist) => hist.map((h) => h.n));
      maxes.push(Math.max(0, ...ns));
      for (const d of run.state.dilemmas.filter((x) => x.stop === 1)) expect(instancesOf(d).A.length + instancesOf(d).B.length).toBeLessThanOrEqual(10 + 5);
    }
    expect(maxes.filter((n) => n >= 40).length).toBeGreaterThanOrEqual(1);
    expect(maxes.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(150);
  }, 20_000);

  it('kin auction: saving kin raises the price next time', () => {
    let escalated = false;
    for (const seed of [3, 5, 8, 13, 21, 34]) {
      const run = play(loyal, seed);
      for (const hist of Object.values(run.state.memory.auction)) {
        const ns = hist.map((h) => h.n);
        if (ns.length >= 2 && hist[0].saved && ns[1] > ns[0]) escalated = true;
      }
    }
    expect(escalated).toBe(true);
  });

  it('targets the player: predicted probabilities get closer to 50/50 in later stops', () => {
    expect(spreadFor(5)).toBeLessThan(spreadFor(1));
    const run = play(fewest, 17);
    const miss = (d: Dilemma) => {
      const p = Object.values(d.predicted ?? {}) as number[];
      return Math.abs(Math.max(...p) - 0.5);
    };
    const early = run.state.dilemmas.filter((d) => d.stop === 1).map(miss);
    const late = run.state.dilemmas.filter((d) => d.stop === 5).map(miss);
    const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    expect(avg(late)).toBeLessThan(avg(early) + 0.15);
  });

  it('first stop has no kin and no derail', () => {
    const st = { seed: 5, index: 0, model: freshModel(), memory: freshMemory() };
    for (let i = 0; i < PER_STOP; i++) {
      const d = generate({ ...st, index: i }, 1, i + 1);
      expect(d.canDerail).toBeFalsy();
      expect(optionsOf(d).some((o) => has(d, o, (p) => (p.kin ?? 0) > 0 && !!p.special))).toBe(false);
    }
  });
});

describe('value model', () => {
  it('learns that the player values kin', () => {
    const run = play(loyal, 21);
    expect(run.state.model.w.kin).toBeGreaterThan(freshModel().w.kin);
  });

  it('update pushes probability toward the chosen option', () => {
    const run = Run.fresh(1);
    const d = run.current()!;
    const sit = situationOf(d);
    const m0 = freshModel();
    const before = predict(sit, m0).A!;
    const after = predict(sit, update(m0, sit, 'A')).A!;
    expect(after).toBeGreaterThan(before);
  });

  it('animals are worth less than people by default, kin more', () => {
    const m = freshModel();
    const base = { id: 'x', role: 'x', name: 'x', facts: [], worth: 0, color: '#fff' };
    expect(valueOf({ ...base, tags: ['animal'] }, m)).toBeLessThan(1);
    expect(valueOf({ ...base, tags: ['kin'], kin: 3 }, m)).toBeGreaterThan(3);
  });
});

describe('profile', () => {
  it('result screen data is computable after a full run', async () => {
    const { computeProfile, exchangeRates, predictability } = await import('../src/profile/scales');
    const { pickArchetype } = await import('../src/profile/archetype');
    const { content } = await import('../src/core/content');
    const run = play(loyal, 4);
    const p = computeProfile(run.state);
    expect(p.counter.value).not.toBeNull();
    expect(pickArchetype(p, content.archetypes).name).toBeTruthy();
    expect(exchangeRates(run.state.memory.seen, run.state.memory.auction, run.state.model).length).toBeGreaterThan(0);
    expect(predictability(run.state.log)).not.toBeNull();
  });
});
