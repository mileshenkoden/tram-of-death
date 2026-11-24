import specialsJson from '../data/specials.json';
import crowdsJson from '../data/crowds.json';
import namesJson from '../data/names.json';
import peopleJson from '../data/people.json';
import type { Fact, Look, PersonType, Tag } from '../core/types';

export type Category = 'kin' | 'pet' | 'future_good' | 'future_bad' | 'vulnerable' | 'hero' | 'villain' | 'celebrity' | 'self';
export type Gender = 'm' | 'f' | 'any';

/** Особливий персонаж: рідня, геній, лиходій, тварина, ти сам. */
export interface SpecialDef {
  id: string;
  category: Category;
  role: string;
  gender: Gender;
  name?: string;
  age: [number, number];
  kin?: number;
  potential?: number;
  animal?: boolean;
  tags?: Tag[];
  /** Та сама людина протягом усього рейсу (твій брат завжди Андрій). */
  recurring?: boolean;
  minStop: number;
  color: string;
  look?: Look;
  /** Перший факт показується завжди, з решти — до двох випадкових. */
  facts: Fact[];
}

/** Натовп: тип звичайних людей, що генеруються з зерна. */
export interface CrowdDef {
  id: string;
  role: string;
  plural: string;
  gender: Gender;
  age: [number, number];
  color: string;
  /** Ймовірність додати факт із загального пулу. */
  general: number;
  facts?: Fact[];
  tags?: Tag[];
  animal?: boolean;
  dummy?: boolean;
  look?: Look;
  names?: string[];
}

export interface NamePools {
  m: string[];
  f: string[];
  family: { child: string[]; adult: string[]; elderly: string[] };
  facts: Fact[];
}

export const specials = new Map((specialsJson as unknown as SpecialDef[]).map((s) => [s.id, s]));
export const crowds = new Map((crowdsJson as unknown as CrowdDef[]).map((c) => [c.id, c]));
export const names = namesJson as unknown as NamePools;
export const peopleTypes = new Map((peopleJson as unknown as PersonType[]).map((p) => [p.id, p]));

export function specialsOf(cat: Category | Category[]): SpecialDef[] {
  const cats = Array.isArray(cat) ? cat : [cat];
  return [...specials.values()].filter((s) => cats.includes(s.category));
}
