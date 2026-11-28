export type TrackId = 'A' | 'B';
export type ChoiceId = TrackId | 'derail';
export type Tag = 'child' | 'elderly' | 'pregnant' | 'kin' | 'animal' | 'self';

/** Факт з досьє. w — прихована вага для шкали «Суддя»: +1 добре, -1 погано, 0 нейтрально. */
export interface Fact {
  text: string;
  w?: number;
}

/** Біографія конкретної людини (для типів з people.json). */
export interface Bio {
  name: string;
  age?: number;
  family?: string;
  facts: Fact[];
  tags?: Tag[];
}

/** Тип «колоритної» звичайної людини (people.json). */
export interface PersonType {
  id: string;
  role: string;
  color: string;
  dummy?: boolean;
  look?: Look;
  variants: Bio[];
}

export type Look = 'mannequin' | 'animal' | 'baby';

/** Конкретна людина (або тварина) на колії. */
export interface Person {
  id: string;
  role: string;
  name: string;
  age?: number;
  family?: string;
  facts: Fact[];
  tags: Tag[];
  /** Сума ваг фактів. Гравцю не показується. */
  worth: number;
  /** Близькість для гравця: 0 чужий, 1 знайомий, 2 близький, 3 найрідніший. */
  kin?: number;
  /** Вплив на майбутнє: +3 «винайде ліки від раку», -3 «стане диктатором». */
  potential?: number;
  /** Пасажир твого трамвая. */
  own?: boolean;
  color: string;
  dummy?: boolean;
  look?: Look;
  /** Id особливого персонажа (specials.json), якщо це він. */
  special?: string;
  /** Ключ пам'яті рейсу: та сама людина в різних дилемах (твій брат). */
  memoryKey?: string;
}

/** Група на колії: окрема людина або натовп, що розгортається з зерна. */
export type Group =
  | { kind: 'person'; person: Person }
  | { kind: 'crowd'; crowd: string; count: number; seed: number };

export interface DispatcherLine {
  text: string;
  /** Куди радить Диспетчер. */
  hint?: ChoiceId;
  /** false — Диспетчер бреше. */
  truthful?: boolean;
}

/** Один можливий сценарій колії в тумані. pct: 10..90, крок 10. */
export interface FogOutcome {
  pct: number;
  groups: Group[];
}

/** Колія в тумані: гравець бачить відсотки, а реальний сценарій кинуто при генерації. */
export interface Fog {
  /** Колія в тумані. */
  track: TrackId;
  /** 2..FOG_OUTCOMES_MAX сценаріїв, Σpct = 100, за pct спадно. */
  outcomes: FogOutcome[];
  /** Індекс сценарію, що збувся. */
  rolled: number;
  /** Зерно кидка (для тестів). */
  rollSeed: number;
}

export interface Dilemma {
  id: string;
  /** Номер депо (раунду). */
  stop: number;
  /** Порядковий номер дилеми в депо, з 1. */
  round: number;
  template: string;
  timerMs: number;
  /** Колія, куди їде трамвай, якщо гравець нічого не робить. */
  defaultTrack: TrackId;
  /** tracks[fog.track] = fog.outcomes[fog.rolled].groups. UI до розкриття бере fog.outcomes. */
  tracks: Record<TrackId, Group[]>;
  fog?: Fog;
  /** Хто гине при сходженні з рейок. */
  passengers?: Group[];
  canDerail?: boolean;
  /** Напис на кнопці третього варіанта. */
  derailLabel?: string;
  dispatcher?: DispatcherLine;
  outcomes: Partial<Record<ChoiceId, string>>;
  /** Що модель передбачала при генерації: ймовірність кожного варіанта. */
  predicted?: Partial<Record<ChoiceId, number>>;
  /** Аукціон рідні: хто і скільки незнайомців проти. */
  meta?: { auction?: { key: string; n: number } };
}

export interface Stop {
  id: number;
  name: string;
  intro: string[];
}

export interface ChoiceRecord {
  dilemmaId: string;
  chosen: ChoiceId;
  /** false — бездіяльність: трамвай поїхав колією за замовчуванням. */
  switchedAway: boolean;
  /** Час до рішення: момент «Поїхали!» або останнього перемикання. Без дій — повний таймер. */
  timeMs: number;
  leverFlips: number;
  cardsOpened: number;
  followedHint: boolean | null;
  /** Ймовірність, яку модель давала обраному варіанту до рішення. */
  predictedP?: number;
  /** Обрано колію в тумані. */
  riskTaken?: boolean;
}
