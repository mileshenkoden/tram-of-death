import type { Person } from '../core/types';

/** Що рейс пам'ятає між дилемами: рідню, врятованих, переїханих, «аукціони». */
export interface Memory {
  /** Постійні персонажі рейсу: твій брат завжди та сама людина. */
  roster: Record<string, Person>;
  /** Особливий персонаж → номер дилеми, де він був востаннє. */
  lastSeen: Record<string, number>;
  /** Шаблони по черзі. */
  templates: string[];
  /** Особливі персонажі, яких гравець врятував. */
  saved: { person: Person; stop: number }[];
  /** Хто загинув: особливі персонажі і кілька людей з натовпів. */
  killed: { person: Person; stop: number }[];
  /** Аукціон рідні: скільки незнайомців стояло проти і чи врятував. */
  auction: Record<string, { n: number; saved: boolean }[]>;
  /** Особливі персонажі, яких гравець бачив: для «курсу обміну». */
  seen: Record<string, Person>;
}

export function freshMemory(): Memory {
  return { roster: {}, lastSeen: {}, templates: [], saved: [], killed: [], auction: {}, seen: {} };
}
