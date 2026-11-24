import type { Fact, Person, PersonType, Tag } from '../core/types';
import { CHILD_MAX_AGE, ELDERLY_MIN_AGE } from '../core/age';
import { crowds, names, type CrowdDef, type Gender, type SpecialDef } from './pools';
import { int, mulberry32, pick, shuffle, type Rng } from './rng';

function ageTags(age: number | undefined): Tag[] {
  if (age === undefined) return [];
  if (age <= CHILD_MAX_AGE) return ['child'];
  if (age >= ELDERLY_MIN_AGE) return ['elderly'];
  return [];
}

function nameFor(r: Rng, g: Gender): string {
  const gg = g === 'any' ? (r() < 0.5 ? 'm' : 'f') : g;
  return pick(r, names[gg]);
}

function familyFor(r: Rng, age: number): string {
  const f = names.family;
  return pick(r, age <= CHILD_MAX_AGE ? f.child : age >= ELDERLY_MIN_AGE ? f.elderly : f.adult);
}

const worthOf = (facts: Fact[]) => facts.reduce((s, f) => s + (f.w ?? 0), 0);

/** Особливий персонаж. Перший факт — його суть, решта — випадкові подробиці. */
export function makeSpecial(def: SpecialDef, r: Rng): Person {
  const age = int(r, def.age[0], def.age[1]);
  const [first, ...rest] = def.facts;
  const facts = [first, ...shuffle(r, rest).slice(0, 2)];
  const tags = new Set<Tag>([...(def.tags ?? [])]);
  if (!def.animal) for (const t of ageTags(age)) tags.add(t);
  if (def.animal) tags.add('animal');
  if (def.category === 'self') tags.add('self');
  if (def.kin) tags.add('kin');
  return {
    id: def.id,
    special: def.id,
    role: def.role,
    name: def.name ?? nameFor(r, def.gender),
    age: def.category === 'self' ? undefined : age,
    family: def.animal || def.category === 'self' || def.category === 'kin' ? undefined : familyFor(r, age),
    facts,
    tags: [...tags],
    worth: worthOf(facts),
    kin: def.kin,
    potential: def.potential,
    color: def.color,
    look: def.look,
  };
}

function makeCrowdPerson(def: CrowdDef, r: Rng): Person {
  const age = int(r, def.age[0], def.age[1]);
  const facts: Fact[] = [];
  if (def.facts?.length && r() < 0.85) facts.push(pick(r, def.facts));
  if (r() < def.general || !facts.length) {
    const pool = def.facts?.length && def.general === 0 ? def.facts : names.facts;
    const f = pick(r, pool);
    if (!facts.includes(f)) facts.push(f);
  }
  const tags = new Set<Tag>([...(def.tags ?? [])]);
  if (def.animal) tags.add('animal');
  else for (const t of ageTags(age)) tags.add(t);
  return {
    id: def.id,
    role: def.role,
    name: def.names ? pick(r, def.names) : nameFor(r, def.gender),
    age: def.dummy ? undefined : age,
    family: def.animal || def.dummy ? undefined : familyFor(r, age),
    facts,
    tags: [...tags],
    worth: worthOf(facts),
    color: def.color,
    dummy: def.dummy,
    look: def.look,
  };
}

/** Перші count людей натовпу. Той самий seed дає тих самих людей: префікс стабільний. */
export function expandCrowd(crowdId: string, count: number, seed: number): Person[] {
  const def = crowds.get(crowdId);
  if (!def) return [];
  const r = mulberry32(seed);
  return Array.from({ length: count }, () => makeCrowdPerson(def, r));
}

/** k-та людина «колоритного» типу (people.json) отримує k-ту біографію. */
export function resolveTyped(t: PersonType, k: number): Person {
  const bio = t.variants[k % t.variants.length];
  const tags = new Set<Tag>([...(bio.tags ?? []), ...ageTags(bio.age)]);
  return {
    id: t.id,
    role: t.role,
    name: bio.name,
    age: bio.age,
    family: bio.family,
    facts: bio.facts,
    tags: [...tags],
    worth: worthOf(bio.facts),
    kin: tags.has('kin') ? 1 : undefined,
    color: t.color,
    dummy: t.dummy,
    look: t.look,
  };
}
