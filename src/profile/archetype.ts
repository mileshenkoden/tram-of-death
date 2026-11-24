import { rankScales, type Profile, type Scale } from './scales';

export interface Archetype {
  id: string;
  name: string;
  quote: string;
  desc: string;
}

export interface ArchetypeRule extends Archetype {
  /** Дві найвищі шкали, порядок не важливий. */
  top2?: [Scale, Scale];
  /** Найвища шкала. */
  top?: Scale;
  /** Додаткові умови: шкала не вища за значення. */
  max?: Partial<Record<Scale, number>>;
}

export interface ArchetypeData {
  rules: ArchetypeRule[];
  fallback: Record<Scale, Archetype>;
  unknown: Archetype;
}

function conditionsOk(rule: ArchetypeRule, p: Profile): boolean {
  if (!rule.max) return true;
  return Object.entries(rule.max).every(([s, limit]) => {
    const v = p[s as Scale].value;
    return v !== null && v <= (limit as number);
  });
}

export function pickArchetype(p: Profile, data: ArchetypeData): Archetype {
  const [a, b] = rankScales(p);
  if (!a) return data.unknown;
  for (const rule of data.rules) {
    if (rule.top2) {
      if (!b) continue;
      const [x, y] = rule.top2;
      if (((x === a && y === b) || (x === b && y === a)) && conditionsOk(rule, p)) return rule;
    } else if (rule.top === a && conditionsOk(rule, p)) {
      return rule;
    }
  }
  return data.fallback[a];
}
