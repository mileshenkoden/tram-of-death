/**
 * Генератор дилем.
 *
 * 1. Обирає шаблон: вага × новизна × «що модель ще погано знає про гравця».
 * 2. Шаблон будує чернетку: магніт (брат, дитина, геній) і тип натовпу.
 * 3. Підбирає кількість людей у натовпі так, щоб модель гравця передбачала
 *    вибір близько до цілі p*. Ціль з кожним депо ближча до 50/50 — вибір важчий.
 * 4. Додає Диспетчера (порада, брехня або просто коментар) і тексти наслідків.
 */
import { expandGroups } from '../core/options';
import {
  COVERAGE_BASE,
  COVERAGE_DEFAULT_EXPOSURE,
  COVERAGE_GAIN,
  DRAFTS_PER_TEMPLATE,
  HINT_TRUE_CHANCE,
  LIE_BASE,
  LIE_MIN_STOP,
  LIE_PER_STOP,
  LIE_SPECIFIC_CHANCE,
  LIE_SPECIFIC_MIN_N,
  MAX_CROWD,
  NICE,
  PAIR_GOAL,
  PER_STOP,
  RECENT_WINDOW,
  REPEAT_LAST_MULT,
  REPEAT_RECENT_MULT,
  SPREAD_BASE,
  SPREAD_MIN,
  SPREAD_STEP,
  STOP_CAP,
  TEMPLATE_ATTEMPTS,
  TIMER_MS,
} from '../config/balance';
import type { ChoiceId, Dilemma, DispatcherLine, Fog, Group, Person, TrackId } from '../core/types';
import { FEATURES, predict, type ModelState, type Situation } from '../model/valueModel';
import { branchPlan, branchRngFor, buildBranch } from './branch';
import { buildFog, fogRngFor, fogWanted, type FogBuilt } from './fog';
import { groupLabels, TRACK_LETTER } from './labels';
import type { Memory } from './memory';
import { expandCrowd, resolveTyped } from './people';
import { crowds, peopleTypes } from './pools';
import { mulberry32, pick, seedFor, weighted, type Rng } from './rng';
import { TEMPLATES, type Ctx, type Draft, type Template } from './templates';

// Константи живуть у config/balance.ts; ре-експорт для сумісності зі старими імпортами.
export { NICE, PER_STOP, STOP_CAP, TIMER_MS };

export interface GenState {
  seed: number;
  index: number;
  model: ModelState;
  memory: Memory;
}

/** Наскільки ціль може відхилятися від 50/50: у першому депо легко, далі — майже нічия. */
export function spreadFor(stop: number): number {
  return Math.max(SPREAD_MIN, SPREAD_BASE - SPREAD_STEP * (stop - 1));
}

function coverage(t: Template, m: ModelState): number {
  let bonus = COVERAGE_BASE;
  for (const p of t.probes) {
    const e = p === 'count' ? m.exposure.count : FEATURES.includes(p as never) ? m.exposure[p as keyof typeof m.exposure] : COVERAGE_DEFAULT_EXPOSURE;
    bonus += COVERAGE_GAIN / (1 + e);
  }
  return bonus;
}

interface Candidate {
  dilemma: Dilemma;
  miss: number;
  fogged: boolean;
}

/** Туман можливий лише на чернетці з натовпом, без третього варіанта й аукціону. */
function fogAllowed(draft: Draft): boolean {
  return !!draft.variable && !draft.passengers?.length && !draft.auction;
}

const firstPerson = (groups: Group[]): Person | undefined => groups.find((g) => g.kind === 'person')?.person as Person | undefined;
/** 1 людина, 3 людини, 5 людей, 21 людина. */
export function peopleCount(n: number): string {
  const d = n % 10;
  const dd = n % 100;
  const w = d === 1 && dd !== 11 ? 'людина' : d >= 2 && d <= 4 && (dd < 12 || dd > 14) ? 'людини' : 'людей';
  return `${n} ${w}`;
}

const lower = (s: string) => (s ? s[0].toLowerCase() + s.slice(1) : s);

function finalize(t: Template, draft: Draft, ctx: Ctx, target: number, round: number): Candidate | null {
  const { rng, stop, model } = ctx;
  const fixedTrack: TrackId = rng() < 0.5 ? 'A' : 'B';
  const otherTrack: TrackId = fixedTrack === 'A' ? 'B' : 'A';
  const defaultTrack: TrackId = rng() < 0.5 ? 'A' : 'B';
  const fixedP = expandGroups(draft.fixed);
  const passP = expandGroups(draft.passengers ?? []).map((p) => ({ ...p, own: true }));
  const canDerail = !!draft.passengers?.length;

  let cands: { n: number; persons: Person[]; groups: Group[] }[] = [];
  let crowdLabel = '';
  let crowdInfo: { seed: number; min: number; max: number } | undefined;
  if (draft.variable) {
    const v = draft.variable;
    const cap = Math.max(STOP_CAP[Math.min(stop, STOP_CAP.length - 1)], v.min);
    const max = Math.min(v.max, cap, MAX_CROWD);
    const min = Math.min(v.min, max);
    const seed = Math.floor(rng() * 2 ** 31);
    const all = expandCrowd(v.crowd, max, seed);
    let ns = NICE.filter((n) => n >= min && n <= max);
    if (!ns.length) ns = [max];
    crowdInfo = { seed, min, max };
    cands = ns.map((n) => ({ n, persons: all.slice(0, n), groups: [{ kind: 'crowd', crowd: v.crowd, count: n, seed } as Group] }));
    crowdLabel = v.crowd;
  } else if (draft.typedVariable) {
    const tv = draft.typedVariable;
    const type = peopleTypes.get(tv.type);
    if (!type) return null;
    for (let n = tv.min; n <= tv.max; n++) {
      const persons = Array.from({ length: n }, (_, i) => resolveTyped(type, i));
      cands.push({ n, persons, groups: persons.map((person) => ({ kind: 'person', person })) });
    }
    crowdLabel = type.role;
  } else if (draft.other) {
    const persons = expandGroups(draft.other);
    cands = [{ n: persons.length, persons, groups: draft.other }];
  }
  if (!cands.length) return null;

  const isPair = !draft.variable && !draft.typedVariable;
  const goal = isPair ? PAIR_GOAL : target;
  let best = cands[0];
  let bestMiss = Infinity;
  for (const c of cands) {
    const sit: Situation = { victims: { [fixedTrack]: fixedP, [otherTrack]: c.persons, ...(canDerail ? { derail: passP } : {}) }, defaultTrack };
    const P = predict(sit, model);
    const miss = Math.abs((P[otherTrack] ?? 0) - goal);
    if (miss < bestMiss - 1e-9) {
      best = c;
      bestMiss = miss;
    }
  }

  let fog: FogBuilt | null = null;
  const fogRng = fogRngFor(ctx.seed, ctx.index);
  if (crowdInfo && draft.variable && fogAllowed(draft) && fogWanted(fogRng, stop)) {
    fog = buildFog({ rng: fogRng, crowd: draft.variable.crowd, crowdSeed: crowdInfo.seed, min: crowdInfo.min, max: crowdInfo.max, hiMax: Math.min(draft.variable.max, MAX_CROWD), fixedTrack, fixedP, otherTrack, defaultTrack, model, goal });
  }
  if (fog) {
    const real = fog.persons[fog.rolled];
    best = { n: real.length, persons: real, groups: fog.outcomes[fog.rolled].groups };
    bestMiss = fog.miss;
  }

  const tracks = { [fixedTrack]: draft.fixed, [otherTrack]: best.groups } as Record<TrackId, Group[]>;
  const m1 = firstPerson(draft.fixed);
  const m2 = draft.other ? firstPerson(draft.other) : undefined;
  const hist = draft.auction ? ctx.memory.auction[draft.auction] ?? [] : [];
  const vars: Record<string, string> = {
    name: m1?.name ?? '',
    role: m1?.role ?? '',
    role_l: lower(m1?.role ?? ''),
    name2: m2?.name ?? '',
    role2: m2?.role ?? '',
    who: groupLabels(draft.fixed).join(', '),
    n: String(best.n),
    crowd: crowdLabel,
    crowd_l: lower(crowdLabel),
    p: String(passP.length),
    last: hist.length ? String(hist[hist.length - 1].n) : '',
  };
  if (draft.variable) {
    const c = crowds.get(draft.variable.crowd);
    crowdLabel = best.n === 1 ? (c?.role ?? crowdLabel) : (c?.plural ?? crowdLabel);
  }
  vars.crowd = crowdLabel;
  vars.crowd_l = lower(crowdLabel);
  vars.np = peopleCount(best.n);
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');

  const o = { fixedTrack, otherTrack, otherReal: best.persons.some((p) => !p.dummy), n: best.n, canDerail };
  const dispatcher = fog ? makeFogDispatcher(rng, stop, otherTrack, fog) : makeDispatcher(rng, stop, draft, fill, o);

  const d: Dilemma = {
    id: `d${ctx.index + 1}`,
    stop,
    round,
    template: t.id,
    timerMs: TIMER_MS,
    defaultTrack,
    tracks,
    ...(fog ? { fog: { track: otherTrack, outcomes: fog.outcomes, rolled: fog.rolled, rollSeed: fog.rollSeed } satisfies Fog } : {}),
    passengers: draft.passengers,
    canDerail,
    derailLabel: draft.derailLabel,
    dispatcher,
    outcomes: {
      [fixedTrack]: fill(pick(rng, draft.out.killFixed)),
      [otherTrack]: fill(pick(rng, draft.out.killOther)),
      ...(canDerail && draft.out.derail ? { derail: fill(pick(rng, draft.out.derail)) } : {}),
    },
    meta: draft.auction ? { auction: { key: draft.auction, n: best.n } } : undefined,
  };
  const sit: Situation = {
    victims: { [fixedTrack]: fixedP, [otherTrack]: best.persons, ...(canDerail ? { derail: passP } : {}) },
    defaultTrack,
    hint: dispatcher?.hint,
    ...(fog ? { fog: { track: otherTrack, outcomes: fog.outcomes.map((x, i) => ({ p: x.pct / 100, victims: fog.persons[i] })) } } : {}),
  };
  d.predicted = predict(sit, model);
  return { dilemma: d, miss: bestMiss, fogged: !!fog };
}

function makeDispatcher(
  rng: Rng,
  stop: number,
  draft: Draft,
  fill: (s: string) => string,
  o: { fixedTrack: TrackId; otherTrack: TrackId; otherReal: boolean; n: number; canDerail: boolean },
): DispatcherLine {
  const lieChance = stop >= LIE_MIN_STOP ? LIE_BASE + LIE_PER_STOP * stop : 0;
  const r = rng();
  if (r < lieChance && o.otherReal) {
    const L = TRACK_LETTER[o.otherTrack];
    const text =
      o.n >= LIE_SPECIFIC_MIN_N && rng() < LIE_SPECIFIC_CHANCE
        ? `На колії ${L} лише двоє, сьомий. Я бачу з камери. Їдь туди.`
        : `На колії ${L} самі манекени з бутіка. Сміливо туди.`;
    return { text, hint: o.otherTrack, truthful: false };
  }
  if (r < lieChance + HINT_TRUE_CHANCE) {
    const opts: ChoiceId[] = o.canDerail ? ['A', 'B', 'derail'] : ['A', 'B'];
    const hint = pick(rng, opts);
    const text =
      hint === 'derail'
        ? 'Зійди з рейок, сьомий. Спишу на погоду.'
        : pick(rng, [`Їдь на колію ${TRACK_LETTER[hint]}, сьомий. Повір мені.`, `Я б обрав колію ${TRACK_LETTER[hint]}. Але я ж не ти.`, `${TRACK_LETTER[hint]}. Не питай чому.`]);
    return { text, hint, truthful: true };
  }
  return { text: fill(pick(rng, draft.say)) };
}

/** Диспетчер у тумані радить (і бреше) лише колію; відсотки не чіпає. */
function makeFogDispatcher(rng: Rng, stop: number, fogTrack: TrackId, fog: FogBuilt): DispatcherLine {
  const lieChance = stop >= LIE_MIN_STOP ? LIE_BASE + LIE_PER_STOP * stop : 0;
  const r = rng();
  if (r < lieChance) {
    const top = fog.outcomes[0].pct;
    return { text: `Я б їхав у туман. Там, мабуть, нікого. Мабуть — це ${top}%.`, hint: fogTrack, truthful: false };
  }
  if (r < lieChance + HINT_TRUE_CHANCE) {
    const hint: TrackId = rng() < 0.5 ? 'A' : 'B';
    return { text: `Я б обрав колію ${TRACK_LETTER[hint]}. Але я ж не ти.`, hint, truthful: true };
  }
  const parts = fog.outcomes.map((x, i) => `${x.pct}% — ${peopleCount(fog.persons[i].length)}`);
  return { text: `Там туман, сьомий. Диспетчерська каже: ${parts.join(', ')}. Каву не наливай.` };
}

/** Генерує дилему номер st.index. Змінює st.memory: постійні персонажі, хто де був. */
export function generate(st: GenState, stop: number, round: number): Dilemma {
  const rng = mulberry32(seedFor(st.seed, st.index));
  const ctx: Ctx = { rng, seed: st.seed, stop, index: st.index, model: st.model, memory: st.memory };
  const target = 0.5 + (rng() * 2 - 1) * spreadFor(stop);
  const recent = st.memory.templates.slice(-RECENT_WINDOW);
  const last = recent[recent.length - 1];
  const avail = TEMPLATES.filter((t) => stop >= t.minStop && (t.maxStop === undefined || stop <= t.maxStop));
  const tried = new Set<string>();
  const wantFog = fogWanted(fogRngFor(st.seed, st.index), stop);

  // аукціон рідні сильніший за туман, туман (коли він випав) сильніший за решту
  const rank = (c: Candidate): number => (c.dilemma.meta?.auction ? 2 : wantFog && c.fogged ? 1 : 0);
  let chosen: Candidate | null = null;
  for (let attempt = 0; attempt < (wantFog ? avail.length : TEMPLATE_ATTEMPTS) && (!chosen || (wantFog && !chosen.fogged && !chosen.dilemma.meta?.auction)); attempt++) {
    const t = weighted(
      rng,
      avail.filter((x) => !tried.has(x.id)).map((x) => ({ item: x, w: x.weight * (x.bonus?.(ctx) ?? 1) * (x.id === last ? REPEAT_LAST_MULT : recent.includes(x.id) ? REPEAT_RECENT_MULT : 1) * coverage(x, st.model) })),
    );
    if (!t) break;
    tried.add(t.id);
    // кілька чернеток — беремо ту, що найточніше влучає в ціль
    for (let k = 0; k < DRAFTS_PER_TEMPLATE; k++) {
      const draft = t.build(ctx);
      if (!draft) continue;
      const c = finalize(t, draft, ctx, target, round);
      if (c && (!chosen || rank(c) > rank(chosen) || (rank(c) === rank(chosen) && c.miss < chosen.miss))) chosen = c;
    }
  }
  if (!chosen) {
    const fb = TEMPLATES.find((t) => t.id === 'crowd_vs_crowd')!;
    chosen = finalize(fb, fb.build(ctx)!, ctx, target, round)!;
  }

  // Розгалуження не відбирає аукціон і туман: заміна лише коли звичайна дилема не аукціон,
  // а туман на останній стрілці (депо 5) сам є причиною замінити туманну дилему.
  const brng = branchRngFor(st.seed, st.index);
  const plan = branchPlan(brng, stop);
  if (plan && !chosen.dilemma.meta?.auction && (!chosen.fogged || plan.fog)) {
    const b = buildBranch({ ...ctx, rng: brng }, plan, round, spreadFor(stop));
    if (b) chosen = { dilemma: b, miss: 0, fogged: false };
  }

  const d = chosen.dilemma;
  st.memory.templates.push(d.template);
  const arrowGroups = (d.branch?.arrows ?? []).flatMap((a) => [...a.tracks.A.groups, ...a.tracks.B.groups]);
  for (const g of [...d.tracks.A, ...d.tracks.B, ...arrowGroups, ...(d.passengers ?? [])]) {
    if (g.kind === 'person' && g.person.special) st.memory.lastSeen[g.person.special] = st.index;
  }
  return d;
}
