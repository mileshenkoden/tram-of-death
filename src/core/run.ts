import { content } from './content';
import { PER_STOP } from '../config/balance';
import { generate } from '../gen/generator';
import { freshMemory, type Memory } from '../gen/memory';
import { freshModel, update, type ModelState, type Situation } from '../model/valueModel';
import { expandGroups, instancesOf, optionsOf, realVictims } from './options';
import { CURRENT_SAVE_VERSION } from './save';
import type { ChoiceRecord, Dilemma } from './types';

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
    r.predictedP = d.predicted?.[r.chosen];
    if (d.fog) r.riskTaken = r.chosen === d.fog.track;
    s.model = update(s.model, situationOf(d), r.chosen);
    this.remember(d, r);
    s.log.push(r);
    s.index++;
  }

  private remember(d: Dilemma, r: ChoiceRecord): void {
    const mem = this.state.memory;
    const inst = instancesOf(d);
    for (const o of optionsOf(d)) {
      for (const p of inst[o]) {
        if (p.dummy || p.tags.includes('self')) continue;
        if (p.special) {
          mem.seen[p.memoryKey ?? p.special] = p;
          (o === r.chosen ? mem.killed : mem.saved).push({ person: p, stop: d.stop });
        }
      }
    }
    // кілька загиблих з натовпу — для «відлуння» в наступних депо
    const crowdDead = inst[r.chosen].filter((p) => !p.special && !p.dummy && !p.tags.includes('animal'));
    for (const p of crowdDead.slice(0, 2)) mem.killed.push({ person: p, stop: d.stop });
    mem.killed = mem.killed.slice(-40);
    mem.saved = mem.saved.slice(-40);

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
      for (const o of optionsOf(d)) {
        const n = realVictims(d, o).length;
        if (o === r.chosen) deaths += n;
        else saved += n;
      }
      if (r.leverFlips >= 2) hesitations++;
    }
    return { deaths, saved, hesitations };
  }
}
