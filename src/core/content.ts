import stopsJson from '../data/stops.json';
import archetypesJson from '../data/archetypes.json';
import type { Stop } from './types';
import type { Archetype, ArchetypeData, ArchetypeRule } from '../profile/archetype';
import { filterValid, isNum, isRecord, isStr, isStrArray, optional } from '../config/guards';
import { SCALES, type Scale } from '../profile/scales';
import { crowds, names, peopleTypes, specials } from '../gen/pools';

export const isStop = (x: unknown): x is Stop => isRecord(x) && isNum(x.id) && isStr(x.name) && isStrArray(x.intro);
const isArchetype = (x: unknown): x is Archetype => isRecord(x) && isStr(x.id) && isStr(x.name) && isStr(x.quote) && isStr(x.desc);

const isScale = (x: unknown): x is Scale => SCALES.some((s) => s === x);
const isScalePair = (x: unknown): x is [Scale, Scale] => Array.isArray(x) && x.length === 2 && isScale(x[0]) && isScale(x[1]);
const isMax = (x: unknown): boolean => isRecord(x) && Object.entries(x).every(([k, v]) => isScale(k) && isNum(v));
const isArchetypeRule = (x: unknown): x is ArchetypeRule =>
  isArchetype(x) && isRecord(x) && optional(x.top2, isScalePair) && optional(x.top, isScale) && optional(x.max, isMax);

/** Структура archetypes.json; биті записи відкидаються, а не валять гру. */
export function loadArchetypes(raw: unknown): ArchetypeData {
  const stub: Archetype = { id: 'unknown', name: 'Невідомий', quote: '…', desc: 'Даних замало.' };
  const src = isRecord(raw) ? raw : {};
  if (!isRecord(raw)) console.warn('[дані] archetypes.json: невалідна структура');
  const rules = filterValid('archetypes.json rules', src.rules, isArchetypeRule);
  const unknown = isArchetype(src.unknown) ? src.unknown : stub;
  const fb = isRecord(src.fallback) ? src.fallback : {};
  const pick = (s: Scale): Archetype => {
    const a = fb[s];
    if (isArchetype(a)) return a;
    console.warn(`[дані] archetypes.json fallback.${s}: немає валідного запису, взято запасний`);
    return unknown;
  };
  return {
    rules,
    fallback: { kin: pick('kin'), counter: pick('counter'), inaction: pick('inaction'), sacrifice: pick('sacrifice'), judge: pick('judge'), protector: pick('protector'), decisiveness: pick('decisiveness'), trust: pick('trust'), risk: pick('risk'), foresight: pick('foresight') },
    unknown,
  };
}

export const content = {
  stops: filterValid('stops.json', stopsJson, isStop),
  archetypes: loadArchetypes(archetypesJson),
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
