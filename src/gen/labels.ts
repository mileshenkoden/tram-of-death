import type { Group } from '../core/types';
import { crowds } from './pools';

/** Підписи для колії: «Твій брат Андрій», «Бабусі ×40», «Ремонтник колій ×3». */
export function groupLabels(groups: Group[]): string[] {
  const out: string[] = [];
  const typed = new Map<string, number>();
  for (const g of groups) {
    if (g.kind === 'crowd') {
      const c = crowds.get(g.crowd);
      out.push(g.count === 1 ? (c?.role ?? g.crowd) : `${c?.plural ?? g.crowd} ×${g.count}`);
    } else if (g.person.special) {
      out.push(g.person.role === g.person.name ? g.person.role : `${g.person.role} ${g.person.name}`);
    } else {
      typed.set(g.person.role, (typed.get(g.person.role) ?? 0) + 1);
    }
  }
  for (const [role, n] of typed) out.push(n > 1 ? `${role} ×${n}` : role);
  return out;
}

export const TRACK_LETTER = { A: 'А', B: 'Б', derail: 'сходження' } as const;
