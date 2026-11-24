import stopsJson from '../data/stops.json';
import archetypesJson from '../data/archetypes.json';
import type { Stop } from './types';
import type { ArchetypeData } from '../profile/archetype';
import { SCALES } from '../profile/scales';
import { crowds, names, peopleTypes, specials } from '../gen/pools';

export const content = {
  stops: stopsJson as Stop[],
  archetypes: archetypesJson as unknown as ArchetypeData,
};

/** Перевіряє пули даних. Повертає список помилок; порожній — усе гаразд. */
export function validateContent(): string[] {
  const errors: string[] = [];
  for (const s of specials.values()) {
    if (!s.facts.length) errors.push(`special ${s.id}: порожнє досьє`);
    if (s.age[0] > s.age[1]) errors.push(`special ${s.id}: вік ${s.age}`);
    if (!s.name && s.gender !== 'any' && !names[s.gender]?.length) errors.push(`special ${s.id}: немає імен для ${s.gender}`);
  }
  for (const c of crowds.values()) {
    if (c.general === 0 && !c.facts?.length) errors.push(`crowd ${c.id}: немає фактів`);
  }
  for (const t of peopleTypes.values()) if (!t.variants.length) errors.push(`type ${t.id}: немає біографій`);
  for (const k of ['kin', 'pet', 'future_good', 'future_bad', 'vulnerable', 'hero', 'villain', 'celebrity', 'self'])
    if (![...specials.values()].some((s) => s.category === k)) errors.push(`немає персонажів категорії ${k}`);
  if (content.stops.length < 2) errors.push('замало депо');
  for (const s of SCALES) if (!content.archetypes.fallback[s]) errors.push(`archetypes: немає запасного архетипу для ${s}`);
  return errors;
}
