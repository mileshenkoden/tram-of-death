/**
 * Розгалуження: ланцюг з 2–3 стрілок (docs/design/branching.md).
 * На кожній стрілці, крім останньої, одна колія — вихід, інша веде далі. Ланцюг будується з кінця,
 * бо ймовірність вибору на стрілці залежить від того, що чекає за нею (V_cont у моделі).
 * Випадковість — з окремого потоку, тож основна послідовність генерації не зсувається.
 */
import {
  BRANCH_ARROW_MS,
  BRANCH_ARROWS_BY_STOP,
  BRANCH_CHANCE_BY_STOP,
  BRANCH_FIT_TOL,
  BRANCH_MIN_P,
  BRANCH_PEEK_SLACK,
  BRANCH_THREE_CHANCE,
  CROWD_MAX_SMALL,
  DRAFTS_PER_TEMPLATE,
  FILLER_FIXED_PER_STOP,
  FOG_BRANCH_CHANCE,
  FOG_BRANCH_MIN_STOP,
  HINT_TRUE_CHANCE,
  LIE_BASE,
  LIE_MIN_STOP,
  LIE_PER_STOP,
  NICE,
  STOP_CAP,
} from '../config/balance';
import { expandGroups } from '../core/options';
import type { Arrow, ArrowTrack, ChoiceId, Dilemma, DispatcherLine, Group, Peek, Person, TrackId } from '../core/types';
import { predict, type ModelState, type Situation } from '../model/valueModel';
import { buildFog, type FogBuilt } from './fog';
import { groupLabels, TRACK_LETTER } from './labels';
import { expandCrowd } from './people';
import { crowds } from './pools';
import { int, mulberry32, pick, seedFor, type Rng } from './rng';
import { takeSpecial, type Ctx } from './templates';

/** Номер потоку розгалуження в seedFor: окремий від основного й від туману. */
const BRANCH_STREAM = 0xb4a;
const CROWD_IDS = ['strangers', 'office', 'tourists', 'students', 'grannies', 'fans', 'volunteers'];
const MAGNETS = ['kin', 'vulnerable', 'hero', 'future_good', 'celebrity', 'pet'] as const;
const LAST_STOP_INDEX = BRANCH_ARROWS_BY_STOP.length - 1;
export const BRANCH_TEMPLATE = 'branch_chain';

export function branchRngFor(runSeed: number, index: number): Rng {
  return mulberry32(seedFor(seedFor(runSeed, index), BRANCH_STREAM));
}

export interface BranchPlan {
  arrows: 2 | 3;
  /** Туман на останній стрілці (лише з депо FOG_BRANCH_MIN_STOP). */
  fog: boolean;
}

/** Чи хоче ця дилема розгалуження, скільки стрілок і чи буде туман. Завжди споживає рівно три числа потоку. */
export function branchPlan(rng: Rng, stop: number): BranchPlan | null {
  const s = Math.min(stop, LAST_STOP_INDEX);
  const [roll, three, fog] = [rng(), rng(), rng()];
  const max = BRANCH_ARROWS_BY_STOP[s] ?? 0;
  if (max < 2 || !(roll < (BRANCH_CHANCE_BY_STOP[s] ?? 0))) return null;
  return { arrows: max >= 3 && three < (BRANCH_THREE_CHANCE[s] ?? 0) ? 3 : 2, fog: stop >= FOG_BRANCH_MIN_STOP && fog < FOG_BRANCH_CHANCE };
}

const realCount = (ps: Person[]): number => ps.filter((p) => !p.dummy).length;
const niceCeil = (n: number): number => NICE.find((x) => x >= n) ?? NICE[NICE.length - 1];

/** Силует наступної стрілки: верхня межа не менша за справжню і не далі за BRANCH_PEEK_SLACK кроків NICE. */
function makePeek(rng: Rng, nextMax: number, crowd: string): Peek {
  const base = NICE.indexOf(niceCeil(nextMax));
  const step = Math.floor(rng() * (BRANCH_PEEK_SLACK + 1));
  const maxCount = NICE[Math.min(NICE.length - 1, base + step)];
  const def = crowds.get(crowd);
  return { maxCount, crowd: def?.plural ?? crowd };
}

/** Що відомо про вже збудовану наступну стрілку. */
interface Tail {
  situation: Situation;
  /** Найбільша кількість людей на одній з колій. */
  maxCount: number;
  crowd: string;
}

interface Piece {
  arrow: Arrow;
  tail: Tail;
}

function fixedSide(ctx: Ctx): Group {
  const sp = takeSpecial(ctx, pick(ctx.rng, MAGNETS));
  if (sp) return { kind: 'person', person: sp };
  return { kind: 'crowd', crowd: pick(ctx.rng, CROWD_IDS), count: int(ctx.rng, 1, FILLER_FIXED_PER_STOP * ctx.stop), seed: Math.floor(ctx.rng() * 2 ** 31) };
}

interface Fit {
  n: number;
  miss: number;
}

/** Кількість у натовпі, що найближча до цілі, з P у [BRANCH_MIN_P, 1−BRANCH_MIN_P]. */
function fitCount(sitFor: (n: number) => Situation, varTrack: TrackId, ns: number[], goal: number, model: ModelState): Fit | null {
  let best: Fit | null = null;
  for (const n of ns) {
    const p = predict(sitFor(n), model)[varTrack] ?? 0;
    if (p < BRANCH_MIN_P || p > 1 - BRANCH_MIN_P) continue;
    const miss = Math.abs(p - goal);
    if (!best || miss < best.miss - 1e-9) best = { n, miss };
  }
  return best;
}

interface Layout {
  fixedTrack: TrackId;
  varTrack: TrackId;
  /** Колія, що веде далі (лише не на останній стрілці). */
  contTrack?: TrackId;
  defaultTrack: TrackId;
}

function layoutFor(rng: Rng, last: boolean): Layout {
  const fixedTrack: TrackId = rng() < 0.5 ? 'A' : 'B';
  const varTrack: TrackId = fixedTrack === 'A' ? 'B' : 'A';
  const defaultTrack: TrackId = rng() < 0.5 ? 'A' : 'B';
  const contTrack = last ? undefined : rng() < 0.5 ? fixedTrack : varTrack;
  return { fixedTrack, varTrack, contTrack, defaultTrack };
}

function dispatcherFor(rng: Rng, stop: number, index: number, lay: Layout, varReal: boolean): DispatcherLine {
  const lieChance = stop >= LIE_MIN_STOP ? LIE_BASE + LIE_PER_STOP * stop : 0;
  const r = rng();
  if (r < lieChance && (lay.contTrack || varReal)) {
    if (lay.contTrack) return { text: 'Далі порожньо. Я бачу з камери. Їдь, не думай.', hint: lay.contTrack, truthful: false };
    return { text: `На колії ${TRACK_LETTER[lay.varTrack]} самі манекени з бутіка. Сміливо туди.`, hint: lay.varTrack, truthful: false };
  }
  if (r < lieChance + HINT_TRUE_CHANCE) {
    const hint: TrackId = rng() < 0.5 ? 'A' : 'B';
    return { text: `Я б обрав колію ${TRACK_LETTER[hint]}. Але я ж не ти.`, hint, truthful: true };
  }
  const text = index === 0 ? 'Перша стрілка, сьомий. За нею є ще одна. Яка саме, побачиш на місці.' : `Стрілка ${index + 1}, сьомий. Назад дороги нема.`;
  return { text };
}

/** Один пробний варіант стрілки: магніт, натовп, розкладка, кількість під ціль. */
function tryArrow(ctx: Ctx, plan: BranchPlan, index: number, last: boolean, spread: number, next: Tail | undefined): Piece | null {
  const { rng, stop, model } = ctx;
  const lay = layoutFor(rng, last);
  const fixed = fixedSide(ctx);
  const fixedP = expandGroups([fixed]);
  const crowd = pick(rng, CROWD_IDS);
  const crowdSeed = Math.floor(rng() * 2 ** 31);
  const cap = Math.min(STOP_CAP[Math.min(stop, STOP_CAP.length - 1)], CROWD_MAX_SMALL);
  const all = expandCrowd(crowd, cap, crowdSeed);
  const goal = 0.5 + (rng() * 2 - 1) * spread;
  const link = last || !next || !lay.contTrack ? {} : { next: next.situation, nextTrack: lay.contTrack };
  const sitFor = (victims: Person[]): Situation => ({ victims: { [lay.fixedTrack]: fixedP, [lay.varTrack]: victims }, defaultTrack: lay.defaultTrack, ...link });
  const slices = new Map<number, Person[]>();
  const slice = (n: number): Person[] => slices.get(n) ?? (slices.set(n, all.slice(0, n)).get(n) ?? []);
  const fit = fitCount((n) => sitFor(slice(n)), lay.varTrack, NICE.filter((n) => n <= cap), goal, model);
  if (!fit || fit.miss > BRANCH_FIT_TOL) return null;

  let varGroups: Group[] = [{ kind: 'crowd', crowd, count: fit.n, seed: crowdSeed }];
  let fog: FogBuilt | null = null;
  if (last && plan.fog) {
    fog = buildFog({ rng, crowd, crowdSeed, min: 1, max: cap, hiMax: cap, fixedTrack: lay.fixedTrack, fixedP, otherTrack: lay.varTrack, defaultTrack: lay.defaultTrack, model, goal });
    if (fog) varGroups = fog.outcomes[fog.rolled].groups;
  }
  const varP = fog ? fog.persons[fog.rolled] : slice(fit.n);
  const tracks = { [lay.fixedTrack]: { groups: [fixed], leadsTo: null }, [lay.varTrack]: { groups: varGroups, leadsTo: null } } as Record<TrackId, ArrowTrack>;
  if (lay.contTrack) tracks[lay.contTrack].leadsTo = index + 1;

  const dispatcher = dispatcherFor(rng, stop, index, lay, (fog ? Math.max(...fog.persons.map(realCount)) : realCount(varP)) > 0);
  const sit: Situation = fog
    ? { ...sitFor(varP), fog: { track: lay.varTrack, outcomes: fog.outcomes.map((o, i) => ({ p: o.pct / 100, victims: fog.persons[i] })) }, hint: dispatcher.hint }
    : { ...sitFor(varP), hint: dispatcher.hint };
  const fogMax = fog ? Math.max(...fog.persons.map(realCount)) : realCount(varP);
  const arrow: Arrow = {
    index,
    tracks,
    defaultTrack: lay.defaultTrack,
    timerMs: BRANCH_ARROW_MS,
    dispatcher,
    predicted: predict(sit, model),
    outcomes: Object.fromEntries((['A', 'B'] as TrackId[]).map((t) => [t, fog && t === lay.varTrack ? 'Трамвай іде в туман. Що там було, видно лише після.' : outcomeText(tracks[t])])),
    ...(next && lay.contTrack ? { peek: makePeek(rng, next.maxCount, next.crowd) } : {}),
    ...(fog ? { fog: { track: lay.varTrack, outcomes: fog.outcomes, rolled: fog.rolled, rollSeed: fog.rollSeed } } : {}),
  };
  const maxCount = Math.max(fogMax, realCount(fixedP));
  return { arrow, tail: { situation: sit, maxCount, crowd } };
}

function outcomeText(t: ArrowTrack): string {
  const who = groupLabels(t.groups).join(', ');
  return t.leadsTo === null ? `${who}. Трамвай зупиняється.` : `${who}. Трамвай їде далі.`;
}

/** Будує дилему-розгалуження або повертає null (тоді лишається звичайна дилема). */
export function buildBranch(ctx: Ctx, plan: BranchPlan, round: number, spread: number): Dilemma | null {
  const arrows: Arrow[] = [];
  let tail: Tail | undefined;
  for (let i = plan.arrows - 1; i >= 0; i--) {
    let piece: Piece | null = null;
    for (let k = 0; k < DRAFTS_PER_TEMPLATE && !piece; k++) piece = tryArrow(ctx, plan, i, i === plan.arrows - 1, spread, tail);
    if (!piece) return null;
    arrows.unshift(piece.arrow);
    tail = piece.tail;
  }
  const first = arrows[0];
  const pass: Record<TrackId, Group[]> = { A: first.tracks.A.groups, B: first.tracks.B.groups };
  return {
    id: `d${ctx.index + 1}`,
    stop: ctx.stop,
    round,
    template: BRANCH_TEMPLATE,
    timerMs: BRANCH_ARROW_MS,
    defaultTrack: first.defaultTrack,
    tracks: pass,
    canDerail: false,
    dispatcher: first.dispatcher,
    outcomes: first.outcomes ?? {},
    predicted: first.predicted,
    branch: { arrows },
    meta: { pathText: 'Шлях {path}. Разом {total}. Диспетчер закрив звіт і пішов обідати.' },
  };
}

/** Ситуація для моделі: стрілка i з усім ланцюгом за нею. Для дилеми без розгалуження — одна ситуація. */
export function arrowSituation(arrows: Arrow[], i: number): Situation {
  const a = arrows[i];
  const victims: Situation['victims'] = {};
  const contTrack = (['A', 'B'] as TrackId[]).find((t) => a.tracks[t].leadsTo !== null);
  for (const t of ['A', 'B'] as TrackId[]) victims[t] = expandGroups(a.tracks[t].groups);
  const fog = a.fog && { track: a.fog.track as ChoiceId, outcomes: a.fog.outcomes.map((o) => ({ p: o.pct / 100, victims: expandGroups(o.groups) })) };
  return {
    victims,
    defaultTrack: a.defaultTrack,
    hint: a.dispatcher?.hint,
    ...(fog ? { fog } : {}),
    ...(contTrack && arrows[i + 1] ? { next: arrowSituation(arrows, i + 1), nextTrack: contTrack } : {}),
  };
}
