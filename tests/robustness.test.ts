import { afterEach, describe, expect, it, vi } from 'vitest';
import { filterValid } from '../src/config/guards';
import { isCrowdDef, isNamePools, isPersonType, isSpecialDef } from '../src/gen/pools';
import { CURRENT_SAVE_VERSION, migrate } from '../src/core/save';
import { isStop, loadArchetypes, validateContent } from '../src/core/content';
import { pickArchetype } from '../src/profile/archetype';
import { computeProfile, SCALES } from '../src/profile/scales';
import { freshModel } from '../src/model/valueModel';
import { Run } from '../src/core/run';
import { DilemmaSession } from '../src/core/session';

afterEach(() => vi.restoreAllMocks());

describe('валідація JSON', () => {
  it('битий запис відкидається з попередженням, решта лишається', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const good = { id: 'a', role: 'r', plural: 'p', gender: 'm', age: [1, 2], color: '#fff', general: 0.5 };
    const out = filterValid('crowds.json', [good, { id: 5 }, null, 'x', { ...good, age: [1] }], isCrowdDef);
    expect(out).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(4);
    expect(warn.mock.calls[0]?.[0]).toContain('crowds.json[1]');
  });

  it('не-масив не валить гру', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(filterValid('x.json', { a: 1 }, isSpecialDef)).toEqual([]);
  });

  it('guards відхиляють порожні та частково заповнені записи', () => {
    expect(isSpecialDef({})).toBe(false);
    expect(isPersonType({ id: 'a', role: 'b', color: 'c', variants: [{ name: 'x' }] })).toBe(false);
    expect(isNamePools({ m: [], f: [] })).toBe(false);
  });
});

describe('міграція збереження', () => {
  function playedRun(): Run {
    const run = Run.fresh(7);
    for (let i = 0; i < 3; i++) {
      const d = run.current();
      if (!d) break;
      const s = new DilemmaSession(d, 0);
      s.select('A', 1000);
      s.lock(2000);
      run.record(s.finish());
    }
    return run;
  }

  it('v2 мігрує в v3 без втрати рейсу', () => {
    const run = playedRun();
    const v2 = JSON.parse(JSON.stringify({ ...run.state, v: 2 }));
    const m = migrate(v2);
    expect(m).not.toBeNull();
    expect(m?.v).toBe(CURRENT_SAVE_VERSION);
    expect(m?.seed).toBe(run.state.seed);
    expect(m?.index).toBe(run.state.index);
    expect(m?.log).toEqual(run.state.log);
    expect(m?.dilemmas).toEqual(run.state.dilemmas);
    expect(m?.model).toEqual(run.state.model);
    expect(m?.memory).toEqual(run.state.memory);
  });

  it('биті та майбутні збереження дають null', () => {
    expect(migrate(null)).toBeNull();
    expect(migrate('x')).toBeNull();
    expect(migrate({ v: 2, seed: 1 })).toBeNull();
    expect(migrate({ v: 99 })).toBeNull();
  });
});

describe('content.ts', () => {
  const arch = { id: 'a', name: 'n', quote: 'q', desc: 'd' };
  const fb = Object.fromEntries(SCALES.map((s) => [s, arch]));

  it('биті правила архетипів відкидаються, гра не падає', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const data = loadArchetypes({
      rules: [{ ...arch, top2: ['kin', 'trust'] }, { ...arch, top2: 5 }, { ...arch, max: { foo: 1 } }, { ...arch, top: 'x' }, { ...arch, top: 'kin', max: { trust: 0.5 } }],
      fallback: fb,
      unknown: arch,
    });
    expect(data.rules).toHaveLength(2);
    expect(warn).toHaveBeenCalledTimes(3);
    expect(() => pickArchetype(computeProfile({ log: [], dilemmas: [], model: freshModel() }), data)).not.toThrow();
  });

  it('битий fallback і сміття замість файлу не валять завантаження', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(loadArchetypes(null).rules).toEqual([]);
    expect(loadArchetypes({ rules: [], fallback: { kin: 1 } }).fallback.kin.id).toBe('unknown');
  });

  it('битий запис stops відкидається', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const out = filterValid('stops.json', [{ id: 1, name: 'a', intro: ['x'] }, { id: 'z' }, { id: 2, name: 'b', intro: [1] }], isStop);
    expect(out).toHaveLength(1);
    expect(warn).toHaveBeenCalledTimes(2);
  });

  it('реальні дані проходять validateContent', () => {
    expect(validateContent()).toEqual([]);
  });
});

describe('run.ts і валідні депо', () => {
  it('TOTAL_STOPS рахує лише валідні записи, а Run.fresh має поточну версію збереження', async () => {
    const { TOTAL_STOPS } = await import('../src/core/run');
    const { content } = await import('../src/core/content');
    expect(TOTAL_STOPS).toBe(content.stops.length);
    expect(Run.fresh(1).state.v).toBe(CURRENT_SAVE_VERSION);
  });

  it('битий запис stops.json не потрапляє в підрахунок', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const ok = { id: 1, name: 'Депо', intro: ['a'] };
    expect(filterValid('stops.json', [ok, { id: 'x' }, null], isStop)).toHaveLength(1);
  });
});
