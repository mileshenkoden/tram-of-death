/** Дрібні type guards і фільтр записів JSON — без залежностей. */

export type Guard<T> = (x: unknown) => x is T;

export const isRecord = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
export const isStr = (x: unknown): x is string => typeof x === 'string';
export const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
export const isStrArray = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);
export const isRange = (x: unknown): x is [number, number] => Array.isArray(x) && x.length === 2 && isNum(x[0]) && isNum(x[1]);
export const optional = (x: unknown, g: (v: unknown) => boolean): boolean => x === undefined || g(x);
export const arrayOf =
  <T>(g: Guard<T>) =>
  (x: unknown): x is T[] =>
    Array.isArray(x) && x.every(g);

/**
 * Лишає лише валідні записи. Невалідні відкидає з console.warn (файл + індекс),
 * гра продовжує працювати. Якщо вхід не масив — повертає [].
 */
export function filterValid<T>(file: string, raw: unknown, guard: Guard<T>): T[] {
  if (!Array.isArray(raw)) {
    console.warn(`[дані] ${file}: очікувався масив`);
    return [];
  }
  const out: T[] = [];
  raw.forEach((item: unknown, i) => {
    if (guard(item)) out.push(item);
    else console.warn(`[дані] ${file}[${i}]: запис відкинуто (невалідний)`);
  });
  return out;
}
