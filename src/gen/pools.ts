import specialsJson from '../data/specials.json';
import crowdsJson from '../data/crowds.json';
import namesJson from '../data/names.json';
import peopleJson from '../data/people.json';
import type { Bio, Fact, Look, PersonType, Tag } from '../core/types';
import { arrayOf, filterValid, isNum, isRange, isRecord, isStr, isStrArray, optional } from '../config/guards';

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

const CATEGORIES: readonly string[] = ['kin', 'pet', 'future_good', 'future_bad', 'vulnerable', 'hero', 'villain', 'celebrity', 'self'];
const GENDERS: readonly string[] = ['m', 'f', 'any'];

const isFact = (x: unknown): x is Fact => isRecord(x) && isStr(x.text) && optional(x.w, isNum);
const isFactArray = arrayOf(isFact);
const isBio = (x: unknown): x is Bio => isRecord(x) && isStr(x.name) && optional(x.age, isNum) && optional(x.family, isStr) && isFactArray(x.facts);

/** У JSON у тварин немає gender: це 'any'. */
type RawSpecial = Omit<SpecialDef, 'gender'> & { gender?: Gender };

export const isSpecialDef = (x: unknown): x is RawSpecial =>
  isRecord(x) && isStr(x.id) && isStr(x.category) && CATEGORIES.includes(x.category) && isStr(x.role) &&
  optional(x.gender, (g): g is string => isStr(g) && GENDERS.includes(g)) && isRange(x.age) && isNum(x.minStop) && isStr(x.color) &&
  isFactArray(x.facts) && optional(x.name, isStr) && optional(x.kin, isNum) && optional(x.potential, isNum) && optional(x.tags, isStrArray);

export const isCrowdDef = (x: unknown): x is CrowdDef =>
  isRecord(x) && isStr(x.id) && isStr(x.role) && isStr(x.plural) && isStr(x.gender) && GENDERS.includes(x.gender) &&
  isRange(x.age) && isStr(x.color) && isNum(x.general) && optional(x.facts, isFactArray) && optional(x.tags, isStrArray) &&
  optional(x.names, isStrArray);

export const isPersonType = (x: unknown): x is PersonType =>
  isRecord(x) && isStr(x.id) && isStr(x.role) && isStr(x.color) && arrayOf(isBio)(x.variants);

export const isNamePools = (x: unknown): x is NamePools =>
  isRecord(x) && isStrArray(x.m) && isStrArray(x.f) && isFactArray(x.facts) && isRecord(x.family) &&
  isStrArray(x.family.child) && isStrArray(x.family.adult) && isStrArray(x.family.elderly);

function loadNames(raw: unknown): NamePools {
  if (isNamePools(raw)) return raw;
  console.warn('[дані] names.json: невалідна структура, використано порожні пули');
  return { m: [], f: [], family: { child: [], adult: [], elderly: [] }, facts: [] };
}

export const specials = new Map(filterValid('specials.json', specialsJson, isSpecialDef).map((s): [string, SpecialDef] => [s.id, { ...s, gender: s.gender ?? 'any' }]));
export const crowds = new Map(filterValid('crowds.json', crowdsJson, isCrowdDef).map((c) => [c.id, c]));
export const names = loadNames(namesJson);
export const peopleTypes = new Map(filterValid('people.json', peopleJson, isPersonType).map((p) => [p.id, p]));

export function specialsOf(cat: Category | Category[]): SpecialDef[] {
  const cats = Array.isArray(cat) ? cat : [cat];
  return [...specials.values()].filter((s) => cats.includes(s.category));
}
