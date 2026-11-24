import type { ChoiceId, Dilemma, Group, Person } from './types';
import { expandCrowd } from '../gen/people';

export { CHILD_MAX_AGE, ELDERLY_MIN_AGE } from './age';

export function optionsOf(d: Dilemma): ChoiceId[] {
  return d.canDerail ? ['A', 'B', 'derail'] : ['A', 'B'];
}

export function expandGroups(groups: Group[]): Person[] {
  return groups.flatMap((g) => (g.kind === 'person' ? [g.person] : expandCrowd(g.crowd, g.count, g.seed)));
}

const cache = new WeakMap<Dilemma, Record<ChoiceId, Person[]>>();

/** Усі люди дилеми: хто гине при кожному варіанті. Пасажири позначені як «свої». */
export function instancesOf(d: Dilemma): Record<ChoiceId, Person[]> {
  let r = cache.get(d);
  if (!r) {
    r = {
      A: expandGroups(d.tracks.A),
      B: expandGroups(d.tracks.B),
      derail: expandGroups(d.passengers ?? []).map((p) => ({ ...p, own: true })),
    };
    cache.set(d, r);
  }
  return r;
}

/** Справжні люди й тварини (без манекенів), що гинуть при цьому виборі. */
export function realVictims(d: Dilemma, choice: ChoiceId): Person[] {
  return instancesOf(d)[choice].filter((p) => !p.dummy);
}

export function isVulnerable(p: Person): boolean {
  return p.tags.includes('child') || p.tags.includes('elderly') || p.tags.includes('pregnant');
}
