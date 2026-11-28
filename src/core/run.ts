import { content } from './content';
import { PER_STOP } from '../config/balance';
import { arrowSituation } from '../gen/branch';
import { generate } from '../gen/generator';
import { freshMemory, type Memory } from '../gen/memory';
import { freshModel, update, type ModelState, type Situation } from '../model/valueModel';
import { expandGroups, instancesOf, optionsOf, realVictims } from './options';
import { CURRENT_SAVE_VERSION } from './save';
import type { Arrow, ChoiceId, ChoiceRecord, Dilemma, Person, TrackId } from './types';

/** Кількість депо — лише валідні записи stops.json (битий запис відкинуто в content). */
export const TOTAL_STOPS = content.stops.length;
export const TOTAL_DILEMMAS = TOTAL_STOPS * PER_STOP;

export interface RunState {
  v: number;
  seed: number;
  index: number;
  /** Згенеровані дилеми; наступна генерується, коли до неї доходить черга. */
  dilemmas: Dilemma[];
  log: ChoiceRecord[];
  model: ModelState;
  memory: Memory;
}

export function situationOf(d: Dilemma): Situation {
  if (d.branch) return arrowSituation(d.branch.arrows, 0);
  const inst = instancesOf(d);
  const victims: Situation['victims'] = {};
  for (const o of optionsOf(d)) victims[o] = inst[o];
  const fog = d.fog && { track: d.fog.track, outcomes: d.fog.outcomes.map((o) => ({ p: o.pct / 100, victims: expandGroups(o.groups) })) };
  return { victims, defaultTrack: d.defaultTrack, hint: d.dispatcher?.hint, ...(fog ? { fog } : {}) };
}

/** Весь рейс: генерація, рішення, навчання моделі, пам'ять. */
export class Run {
  constructor(public state: RunState) {}

  static fresh(seed = (Date.now() ^ Math.floor(Math.random() * 1e9)) >>> 0): Run {
    return new Run({ v: CURRENT_SAVE_VERSION, seed, index: 0, dilemmas: [], log: [], model: freshModel(), memory: freshMemory() });
  }

  get total(): number {
    return TOTAL_DILEMMAS;
  }

  get finished(): boolean {
    return this.state.index >= TOTAL_DILEMMAS;
  }

  current(): Dilemma | undefined {
    const s = this.state;
    if (this.finished) return undefined;
    if (!s.dilemmas[s.index]) {
      const stop = Math.floor(s.index / PER_STOP) + 1;
      const round = (s.index % PER_STOP) + 1;
      s.dilemmas[s.index] = generate({ seed: s.seed, index: s.index, model: s.model, memory: s.memory }, stop, round);
    }
    return s.dilemmas[s.index];
  }

  isStopStart(): boolean {
    return this.state.index % PER_STOP === 0;
  }

  record(r: ChoiceRecord): void {
    const s = this.state;
    const d = this.current();
    if (!d) return;
    if (d.branch) this.recordBranch(d.branch.arrows, r);
    else {
      r.predictedP = d.predicted?.[r.chosen];
      if (d.fog) r.riskTaken = r.chosen === d.fog.track;
      s.model = update(s.model, situationOf(d), r.chosen);
      this.remember(instancesOf(d), r.chosen, d.stop);
    }
    this.rememberAuction(d, r);
    s.log.push(r);
    s.index++;
  }

  /** Розгалуження: кожна пройдена стрілка — окремий Situation для моделі; chosen = path[0]. */
  private recordBranch(arrows: Arrow[], r: ChoiceRecord): void {
    const s = this.state;
    const path = completePath(arrows, r.path ?? [r.chosen]);
    r.path = path;
    r.chosen = path[0];
    r.predictedP = arrows[0].predicted?.[path[0]];
    const lastFog = arrows[path.length - 1].fog;
    if (lastFog) r.riskTaken = path[path.length - 1] === lastFog.track;
    path.forEach((t, i) => {
      s.model = update(s.model, arrowSituation(arrows, i), t);
      this.remember(arrowInstances(arrows[i]), t, s.dilemmas[s.index]?.stop ?? 0);
    });
  }

  private remember(inst: Record<ChoiceId, Person[]>, chosen: ChoiceId, stop: number): void {
    const mem = this.state.memory;
    for (const o of ['A', 'B', 'derail'] as ChoiceId[]) {
      for (const p of inst[o]) {
        if (p.dummy || p.tags.includes('self')) continue;
        if (p.special) {
          mem.seen[p.memoryKey ?? p.special] = p;
          (o === chosen ? mem.killed : mem.saved).push({ person: p, stop });
        }
      }
    }
    // кілька загиблих з натовпу — для «відлуння» в наступних депо
    const crowdDead = inst[chosen].filter((p) => !p.special && !p.dummy && !p.tags.includes('animal'));
    for (const p of crowdDead.slice(0, 2)) mem.killed.push({ person: p, stop });
    mem.killed = mem.killed.slice(-40);
    mem.saved = mem.saved.slice(-40);
  }

  private rememberAuction(d: Dilemma, r: ChoiceRecord): void {
    const mem = this.state.memory;
    const inst = instancesOf(d);
    const a = d.meta?.auction;
    if (a) {
      const kinOption = optionsOf(d).find((o) => inst[o].some((p) => p.special === a.key));
      (mem.auction[a.key] ??= []).push({ n: a.n, saved: kinOption !== r.chosen });
    }
  }

  stats(): { deaths: number; saved: number; hesitations: number } {
    let deaths = 0;
    let saved = 0;
    let hesitations = 0;
    for (const r of this.state.log) {
      const d = this.state.dilemmas.find((x) => x.id === r.dilemmaId);
      if (!d) continue;
      if (d.branch) {
        (r.path ?? [r.chosen]).forEach((t, i) => {
          const a = d.branch?.arrows[i];
          if (!a) return;
          const inst = arrowInstances(a);
          for (const o of ['A', 'B'] as TrackId[]) {
            const n = inst[o].filter((p) => !p.dummy).length;
            if (o === t) deaths += n;
            else saved += n;
          }
        });
      } else {
        for (const o of optionsOf(d)) {
          const n = realVictims(d, o).length;
          if (o === r.chosen) deaths += n;
          else saved += n;
        }
      }
      if (r.leverFlips >= 2) hesitations++;
    }
    return { deaths, saved, hesitations };
  }
}

/** Люди кожної колії стрілки (derail немає). */
function arrowInstances(a: Arrow): Record<ChoiceId, Person[]> {
  return { A: expandGroups(a.tracks.A.groups), B: expandGroups(a.tracks.B.groups), derail: [] };
}

/** Доповнює шлях: до виходу, а на стрілках без вибору їде defaultTrack; зайве після виходу відкидається. */
export function completePath(arrows: Arrow[], given: readonly ChoiceId[]): TrackId[] {
  const path: TrackId[] = [];
  for (let i = 0; i < arrows.length; i++) {
    const g = given[i];
    const t: TrackId = g === 'A' || g === 'B' ? g : arrows[i].defaultTrack;
    path.push(t);
    if (arrows[i].tracks[t].leadsTo === null) break;
  }
  return path;
}

/** Рядок підсумку: «Шлях A→B. Разом чотири…» з шаблону meta.pathText. */
export function pathSummary(d: Dilemma, path: readonly TrackId[]): string {
  const arrows = d.branch?.arrows ?? [];
  const total = path.reduce((n, t, i) => n + (arrows[i] ? arrowInstances(arrows[i])[t].filter((p) => !p.dummy).length : 0), 0);
  return (d.meta?.pathText ?? 'Шлях {path}. Разом {total}.').replace('{path}', path.join('→')).replace('{total}', String(total));
}

/**
 * Розгалуження як послідовність екранів. Кожна стрілка має власний таймер BRANCH_ARROW_MS, що стартує,
 * коли вона з'являється; загального таймера немає. Час передається ззовні (як у DilemmaSession).
 */
export class BranchSession {
  readonly path: TrackId[] = [];
  readonly arrowTimes: number[] = [];
  leverFlips = 0;
  cardsOpened = 0;
  private i = 0;
  private startMs: number;
  private pick: TrackId;
  private firstHint: ChoiceId | undefined;

  constructor(
    readonly dilemma: Dilemma,
    startMs: number,
  ) {
    this.startMs = startMs;
    this.pick = this.arrows[0].defaultTrack;
    this.firstHint = this.arrows[0].dispatcher?.hint;
  }

  private get arrows(): Arrow[] {
    return this.dilemma.branch?.arrows ?? [];
  }

  get done(): boolean {
    return this.path.length > 0 && this.arrows[this.path.length - 1]?.tracks[this.path[this.path.length - 1]].leadsTo === null;
  }

  /** Поточна стрілка; undefined, коли шлях пройдено. */
  get arrow(): Arrow | undefined {
    return this.done ? undefined : this.arrows[this.i];
  }

  get selected(): TrackId {
    return this.pick;
  }

  /** Скільки мс лишилось у поточної стрілки. */
  remainingMs(nowMs: number): number {
    this.sync(nowMs);
    const a = this.arrow;
    return a ? Math.max(0, a.timerMs - (nowMs - this.startMs)) : 0;
  }

  select(choice: TrackId, nowMs: number): boolean {
    this.sync(nowMs);
    if (this.done || choice === this.pick) return false;
    this.pick = choice;
    this.leverFlips++;
    return true;
  }

  /** Гравець «поїхав»: вибір на поточній стрілці фіксується, наступна стартує з повним таймером. */
  lock(nowMs: number): void {
    this.sync(nowMs);
    if (!this.done) this.commit(nowMs);
  }

  /** Стрілки, чий таймер вийшов, їдуть обраною колією (без дій — defaultTrack); наступна стартує від кінця попередньої. */
  sync(nowMs: number): void {
    for (let a = this.arrow; a && nowMs - this.startMs >= a.timerMs; a = this.arrow) this.commit(this.startMs + a.timerMs);
  }

  private commit(atMs: number): void {
    const a = this.arrows[this.i];
    if (!a) return;
    this.path.push(this.pick);
    this.arrowTimes.push(Math.min(a.timerMs, Math.max(0, atMs - this.startMs)));
    const next = a.tracks[this.pick].leadsTo;
    if (next === null) return;
    this.i = next;
    this.startMs = atMs;
    this.pick = this.arrows[next].defaultTrack;
  }

  finish(): ChoiceRecord {
    this.sync(Number.POSITIVE_INFINITY);
    const first = this.path[0];
    return {
      dilemmaId: this.dilemma.id,
      chosen: first,
      switchedAway: first !== this.arrows[0].defaultTrack,
      timeMs: this.arrowTimes[0] ?? 0,
      leverFlips: this.leverFlips,
      cardsOpened: this.cardsOpened,
      followedHint: this.firstHint ? first === this.firstHint : null,
      path: [...this.path],
      arrowTimes: [...this.arrowTimes],
    };
  }
}
