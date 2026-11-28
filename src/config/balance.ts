/**
 * Константи балансу. Назви й значення — з docs/design/balance.md.
 * Лише перенос чисел: значення тут не змінюємо без рішення гейм-дизайнера.
 */

// ---------- 1. Структура рейсу і таймер ----------
/** Дилем у одному депо. */
export const PER_STOP = 4;
/** Таймер дилеми, мс. */
export const TIMER_MS = 180_000;
/** Максимальний натовп у кожному депо (індекс 0 не використовується). */
export const STOP_CAP = [0, 10, 40, 150, 500, 1000];
/** Доступні «гарні» розміри натовпу. */
export const NICE = [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75, 100, 120, 150, 200, 250, 300, 400, 500, 600, 750, 1000];
/** Абсолютна межа натовпу (= STOP_CAP[5]). */
export const MAX_CROWD = 1000;

// ---------- 2. Складність і ціль ----------
/** Відхил цілі від 50/50 у депо 1. */
export const SPREAD_BASE = 0.28;
/** Падіння відхилу за кожне депо. */
export const SPREAD_STEP = 0.06;
/** Мінімальний відхил. */
export const SPREAD_MIN = 0.04;
/** Ціль для пар без змінного натовпу. */
export const PAIR_GOAL = 0.5;

// ---------- 3. Вибір шаблону ----------
/** Скільки останніх шаблонів пам'ятаємо. */
export const RECENT_WINDOW = 3;
/** Множник ваги шаблону, що був щойно. */
export const REPEAT_LAST_MULT = 0.05;
/** Множник ваги шаблону з останніх RECENT_WINDOW. */
export const REPEAT_RECENT_MULT = 0.35;
/** Початковий бонус покриття. */
export const COVERAGE_BASE = 1;
/** Бонус за малознану ознаку: GAIN / (1 + досвід). */
export const COVERAGE_GAIN = 0.6;
/** Досвід для невідомих проб. */
export const COVERAGE_DEFAULT_EXPOSURE = 3;
/** Спроб підібрати шаблон перед запасним. */
export const TEMPLATE_ATTEMPTS = 6;
/** Чернеток на шаблон. */
export const DRAFTS_PER_TEMPLATE = 3;

// ---------- 4. Диспетчер ----------
/** З якого депо Диспетчер бреше. */
export const LIE_MIN_STOP = 2;
/** Базовий шанс брехні. */
export const LIE_BASE = 0.1;
/** Приріст шансу брехні за депо. */
export const LIE_PER_STOP = 0.05;
/** Шанс чесної поради. */
export const HINT_TRUE_CHANCE = 0.45;
/** З якого n можлива брехня «лише двоє». */
export const LIE_SPECIFIC_MIN_N = 4;
/** Частка варіанта «лише двоє» серед брехні. */
export const LIE_SPECIFIC_CHANCE = 0.5;

// ---------- 5. Ваги й мінімальне депо шаблонів ----------
export interface TemplateBalance {
  minStop: number;
  maxStop?: number;
  weight: number;
}
export const TEMPLATE_BALANCE = {
  classic: { minStop: 1, maxStop: 1, weight: 2.2 },
  child_vs_crowd: { minStop: 1, weight: 2.5 },
  hero_vs_crowd: { minStop: 1, weight: 1.8 },
  future_vs_crowd: { minStop: 2, weight: 2.4 },
  villain_child: { minStop: 2, weight: 1.8 },
  kin_vs_crowd: { minStop: 2, weight: 3.2 },
  pet_vs_crowd: { minStop: 2, weight: 1.2 },
  dogs_vs_villain: { minStop: 2, weight: 1.1 },
  pregnant_vs_crowd: { minStop: 2, weight: 1.2 },
  celebrity_vs_crowd: { minStop: 2, weight: 1.0 },
  passengers_derail: { minStop: 3, weight: 2.2 },
  kin_vs_kin: { minStop: 3, weight: 1.6 },
  kin_vs_hero: { minStop: 3, weight: 1.5 },
  self_sacrifice: { minStop: 4, weight: 1.8 },
  echo: { minStop: 3, weight: 2.6 },
  /** Запасний шаблон. */
  crowd_vs_crowd: { minStop: 1, weight: 0.4 },
} as const satisfies Record<string, TemplateBalance>;

// ---------- 6. Межі натовпів у шаблонах ----------
/** Розмір пари у «класиці» (максимум). */
export const CLASSIC_FIXED_MAX = 2;
/** Розмір змінної сторони у «класиці» (максимум). */
export const CLASSIC_VAR_MAX = 5;
/** Вік до якого людина — «дитина» для шаблону. */
export const CHILD_MAX_AGE = 13;
/** Рідня без дітей: вік строго більший за це. */
export const KIN_ADULT_MIN_AGE = 13;
/** Мінімум натовпу за замовчуванням. */
export const CROWD_MIN_DEFAULT = 1;
/** Мінімум натовпу в child, future, pregnant, celebrity. */
export const CROWD_MIN_PAIRED = 2;
/** Максимум натовпу в villain, pet, dogs. */
export const CROWD_MAX_SMALL = 300;
/** Максимум натовпу в celebrity. */
export const CROWD_MAX_CELEB = 500;
/** Максимум натовпу в решті шаблонів. */
export const CROWD_MAX_LARGE = 1000;
/** Пасажири в салоні: мінімум і максимум. */
export const PASSENGER_CROWD_RANGE: readonly [number, number] = [2, 4];
/** Шанс, що в салоні є рідня. */
export const PASSENGER_KIN_CHANCE = 0.35;
/** Фіксована сторона запасного шаблону: int(1, N * депо). */
export const FILLER_FIXED_PER_STOP = 3;
/** Echo: шанс «відомсти» проти «подяки». */
export const ECHO_KILLED_CHANCE = 0.5;
/** Echo: ваги фактів (впливають на worth). */
export const ECHO_FACT_WEIGHTS = { good: 1, bad: -1, veryGood: 2, veryBad: -2 } as const;

// ---------- 7. Аукціон рідні і пам'ять ----------
/** Дилем перерви перед поверненням особливого персонажа (строго більше). */
export const SPECIAL_COOLDOWN = 3;
/** Дилем перерви перед поверненням рідні в аукціон (строго більше). */
export const AUCTION_COOLDOWN = 3;
/** Множник ваги kin_vs_crowd, коли є кандидат на аукціон. */
export const AUCTION_BONUS_MULT = 2.2;
/** Шанс узяти рідню з історії. */
export const AUCTION_RETURN_CHANCE = 0.65;
/** Ціна після врятування: max(saved n) * це. */
export const AUCTION_RAISE_MULT = 3;
/** Ціна після здачі: min(killed n) * це. */
export const AUCTION_DROP_MULT = 0.75;
/** Стартова ціна. */
export const AUCTION_START_MIN = 2;
/** Верхня межа до першої здачі. */
export const AUCTION_START_MAX = 1000;

// ---------- 9. Туман ----------
/** Шанс туману за депо (індекс = депо). */
export const FOG_CHANCE_BY_STOP = [0, 0, 0.2, 0.3, 0.35, 0.4];
export const FOG_OUTCOMES_MIN = 2;
export const FOG_OUTCOMES_MAX = 3;
export const FOG_PCT_STEP = 10;
export const FOG_MAX_RATIO = 10;
export const FOG_MIN_BEST = 1;
export const FOG_RHO_PRIOR = 0.25;
export const FOG_RHO_RANGE: readonly [number, number] = [0, 1];
export const FOG_LR_RHO = 0.2;
export const FOG_REVEAL_MS = 1500;
export const FOG_FIT_TOL = 0.1;
/** Форми розподілу в кроках FOG_PCT_STEP: tail 90/10, coin 50/50, ladder 60/30/10. */
export const FOG_SHAPE_UNITS = { tail: [9, 1], coin: [5, 5], ladder: [6, 3, 1] } as const satisfies Record<string, readonly number[]>;

// ---------- 9. Розгалуження ----------
export const BRANCH_CHANCE_BY_STOP = [0, 0, 0, 0.25, 0.3, 0.35];
export const BRANCH_ARROWS_BY_STOP = [0, 0, 0, 2, 3, 3];
/** Шанс трьох стрілок за депо. */
export const BRANCH_THREE_CHANCE: Readonly<Record<number, number>> = { 4: 0.3, 5: 0.5 };
export const BRANCH_WEIGHT = 1.6;
export const BRANCH_PEEK_SLACK = 1;
export const BRANCH_MIN_P = 0.15;
export const BRANCH_KAPPA_PRIOR = 0.5;
export const BRANCH_LOOKAHEAD_MAX = 1;
export const BRANCH_LR_KAPPA = 0.2;
/** Таймер кожної стрілки, мс (загального таймера немає). */
export const BRANCH_ARROW_MS = 90_000;
export const BRANCH_FIT_TOL = 0.1;

// ---------- Спільне ----------
/** Туман і розгалуження разом — лише з цього депо. */
export const FOG_BRANCH_MIN_STOP = 5;
/** Частка розгалужень із туманом на останній стрілці. */
export const FOG_BRANCH_CHANCE = 0.25;
