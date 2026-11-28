# Таблиця констант балансу

Рядки наведені станом на коміт `1fac49a`. Пропонований файл: `src/config/balance.ts` (експорти в `SCREAMING_SNAKE_CASE`, значення не змінювати під час P1). Колонка ×2 показує, що станеться при подвоєнні.

**Примітка (після P1/P3):** усі числа з таблиць 1–7 тепер живуть у `src/config/balance.ts` під тими самими назвами. Колонки «Де» / «рядок» із посиланнями `generator.ts:N` / `templates.ts:N` — історичні (місце до винесення); поточне місце шукай за назвою константи в `balance.ts`.

## 1. Структура рейсу і таймер (`generator.ts`)
| Назва в balance.ts | Знач. | Де | Що це | ×2 |
|---|---|---|---|---|
| `PER_STOP` | 4 | generator.ts:20 | дилем у депо | рейс вдвічі довший |
| `TIMER_MS` | 180 000 мс | generator.ts:21 | таймер дилеми | менше тиску |
| `STOP_CAP` | `[0,10,40,150,500,1000]` | generator.ts:23 | максимум натовпу за депо | ставки ростуть швидше, `NICE` не вистачає |
| `NICE` | 29 «гарних» чисел, 1…1000 | generator.ts:24 | доступні розміри натовпу | грубіша сітка = гірше влучання в ціль |
| `MAX_CROWD` | 1000 | generator.ts:77 (`Math.min(v.max, cap, 1000)`) | абсолютна межа натовпу | нічого: `STOP_CAP[5]` = 1000 |

## 2. Складність і ціль (`generator.ts`)
| Назва | Знач. | Де | Що це | ×2 |
|---|---|---|---|---|
| `SPREAD_BASE` | 0.28 | generator.ts:35 | відхил цілі від 50/50 у депо 1 | перші дилеми очевидніші |
| `SPREAD_STEP` | 0.06 | generator.ts:35 | падіння відхилу за депо | вже в депо 3 відхил на мінімумі |
| `SPREAD_MIN` | 0.04 | generator.ts:35 | мінімальний відхил | 0.08 — пізні дилеми легші |
| `PAIR_GOAL` | 0.5 | generator.ts:101 | ціль для пар без змінного натовпу | — (50/50 за означенням) |

## 3. Вибір шаблону (`generator.ts`)
| Назва | Знач. | Де | Що це | ×2 |
|---|---|---|---|---|
| `RECENT_WINDOW` | 3 | generator.ts:204 | скільки останніх шаблонів пам'ятаємо | довше без повторів, менше вибору |
| `REPEAT_LAST_MULT` | ×0.05 | generator.ts:213 | вага шаблону, що був щойно | 0.1 — повтори частіші вдвічі |
| `REPEAT_RECENT_MULT` | ×0.35 | generator.ts:213 | вага шаблону з останніх 3 | 0.7 — різноманіття падає |
| `COVERAGE_BASE` | 1 | generator.ts:39 | початковий бонус покриття | — |
| `COVERAGE_GAIN` | 0.6 | generator.ts:42 | бонус за малознану ознаку `0.6/(1+e)` | генератор сильніше женеться за невивченим |
| `COVERAGE_DEFAULT_EXPOSURE` | 3 | generator.ts:41 | досвід для невідомих проб | 6 — бонус майже зникає |
| `TEMPLATE_ATTEMPTS` | 6 | generator.ts:210 | спроб підібрати шаблон | рідше падаємо на запасний |
| `DRAFTS_PER_TEMPLATE` | 3 | generator.ts:218 | чернеток на шаблон | точніше влучання, дорожче |

## 4. Диспетчер (`generator.ts`)
| Назва | Знач. | Де | Що це | ×2 |
|---|---|---|---|---|
| `LIE_MIN_STOP` | 2 | generator.ts:177 | з якого депо бреше | — |
| `LIE_BASE` | 0.10 | generator.ts:177 | базовий шанс брехні | 0.2 — брехня вже в депо 2 понад 40% |
| `LIE_PER_STOP` | 0.05 | generator.ts:177 | приріст за депо | у депо 5 брехня 60% |
| `HINT_TRUE_CHANCE` | 0.45 | generator.ts:187 | шанс чесної поради | половина реплік — поради, коментарів мало |
| `LIE_SPECIFIC_MIN_N` | 4 | generator.ts:182 | з якого `n` брехня «лише двоє» | — |
| `LIE_SPECIFIC_CHANCE` | 0.5 | generator.ts:182 | частка варіанта «лише двоє» | — |

## 5. Ваги шаблонів (`templates.ts`) — `minStop` / вага
| Шаблон | minStop (рядок) | Вага (рядок) |
|---|---|---|
| classic (maxStop 1) | 1 (:86) | `WEIGHT_CLASSIC` 2.2 (:88) |
| child_vs_crowd | 1 (:108) | `WEIGHT_CHILD` 2.5 (:109) |
| hero_vs_crowd | 1 (:128) | `WEIGHT_HERO` 1.8 (:129) |
| future_vs_crowd | 2 (:147) | `WEIGHT_FUTURE` 2.4 (:148) |
| villain_child | 2 (:166) | `WEIGHT_VILLAIN` 1.8 (:167) |
| kin_vs_crowd | 2 (:185) | `WEIGHT_KIN_CROWD` 3.2 (:186) |
| pet_vs_crowd | 2 (:221) | `WEIGHT_PET` 1.2 (:222) |
| dogs_vs_villain | 2 (:240) | `WEIGHT_DOGS` 1.1 (:241) |
| pregnant_vs_crowd | 2 (:259) | `WEIGHT_PREGNANT` 1.2 (:260) |
| celebrity_vs_crowd | 2 (:278) | `WEIGHT_CELEB` 1.0 (:279) |
| passengers_derail | 3 (:297) | `WEIGHT_PASSENGERS` 2.2 (:298) |
| kin_vs_kin | 3 (:324) | `WEIGHT_KIN_KIN` 1.6 (:325) |
| kin_vs_hero | 3 (:345) | `WEIGHT_KIN_HERO` 1.5 (:346) |
| self_sacrifice | 4 (:365) | `WEIGHT_SELF` 1.8 (:366) |
| echo | 3 (:389) | `WEIGHT_ECHO` 2.6 (:390) |
| crowd_vs_crowd (запасний) | 1 (:443) | `WEIGHT_FALLBACK` 0.4 (:444) |
Пропозиція (рішення тімліда: ваги в TS): `TEMPLATE_BALANCE: Record<string, { minStop: number; weight: number }>` в `balance.ts`, шаблони читають з нього.

## 6. Межі натовпів у шаблонах (`templates.ts`)
| Назва | Знач. | Де | Примітка |
|---|---|---|---|
| `CLASSIC_FIXED_MAX` / `CLASSIC_VAR_MAX` | 2 / 5 | :94, :98 | розмір пари і змінної сторони у «класиці» |
| `CHILD_MAX_AGE` | 13 | :113 | «дитина» для шаблону |
| `KIN_ADULT_MIN_AGE` | 13 (`> 13`) | :197, :305, :323 | рідня без дітей |
| `CROWD_MIN_DEFAULT` | 1 | різні | мінімум натовпу за замовчуванням |
| `CROWD_MIN_PAIRED` | 2 (child :117, future :155, pregnant :267, celebrity :286) | balance.ts:98 | мінімум натовпу для child, future, pregnant, celebrity |
| `CROWD_MAX_SMALL` | 300 | :174, :229, :248 | villain, pet, dogs |
| `CROWD_MAX_CELEB` | 500 | :286 | celebrity |
| `CROWD_MAX_LARGE` | 1000 | :117, :136, :155, :267, :310, :375, :431, :450 | решта шаблонів |
| `PASSENGER_CROWD_RANGE` | `[2, 4]` | :303 | пасажири в салоні |
| `PASSENGER_KIN_CHANCE` | 0.35 | :304 | чи є рідня в салоні |
| `FILLER_FIXED_PER_STOP` | 3 (`int(1, 3*stop)`) | :449 | розмір фіксованої сторони в запасному шаблоні |
| `ECHO_KILLED_CHANCE` | 0.5 | :394 | «відомсти» проти «подяки» |
| `ECHO_FACT_WEIGHTS` | `{good: 1, bad: -1, veryGood: 2, veryBad: -2}` | balance.ts:114 (було :407–423) | вага фактів ехо (впливає на `worth`) |

## 7. Аукціон рідні і пам'ять (`templates.ts`)
| Назва | Знач. | Де | Що це | ×2 |
|---|---|---|---|---|
| `SPECIAL_COOLDOWN` | 3 (`> 3` дилем) | templates.ts:59 | перерва перед поверненням особливого персонажа | персонажі рідше, пул вичерпується |
| `AUCTION_COOLDOWN` | 3 (`> 3`) | templates.ts:188, :191 | перерва перед поверненням рідні в аукціон | аукціон рідший |
| `AUCTION_BONUS_MULT` | ×2.2 | templates.ts:188 | множник ваги `kin_vs_crowd`, коли є кандидат | аукціон домінує |
| `AUCTION_RETURN_CHANCE` | 0.65 | templates.ts:193 | шанс взяти рідню з історії | майже завжди та сама рідня |
| `AUCTION_RAISE_MULT` | ×3 | templates.ts:203 | ціна після врятування: `max(saved n) · 3` | гра за три дилеми впирається в 1000 |
| `AUCTION_DROP_MULT` | ×0.75 | templates.ts:204 | ціна після здачі: `min(killed n) · 0.75` | падіння втричі повільніше |
| `AUCTION_START_MIN` | 2 | templates.ts:203 | стартова ціна | — |
| `AUCTION_START_MAX` | 1000 | templates.ts:204 | верхня межа до першої здачі | — |

## 8. Модель цінностей (`valueModel.ts`)
| Назва | Знач. | Де | Примітка |
|---|---|---|---|
| `PRIOR.w` | kin 1.2, child 1.0, elderly −0.2, pregnant 1.0, worth 0.4, potential 0.6, animal 0.25, self 2.0, own 0.2 | :27 | апріорні ваги |
| `PRIOR.alpha / beta / gamma` | 1.5 / 0 / 0 | :28–30 | чутливість до числа, інерція, довіра |
| `MODEL_EPS` | 0.5 | :34 | згладжування логарифма |
| `MODEL_LR` | 0.35 | :35 | крок навчання |
| `MODEL_L2` | 0.04 | :36 | притягання до апріору |
| `W_RANGE` | `[-4, 12]` | :37 | межі ваг |
| `VALUE_FLOOR` | 0.02 | :63, :75 | нижня межа цінності людини |
| `ALPHA_RANGE`, `ALPHA_LR_SCALE` | `[0.15, 6]`, 0.5 | :125 | межі й множник кроку `α` |
| `BETA_RANGE`, `GAMMA_RANGE` | `[-3, 3]` | :126–127 | межі `β`, `γ` |
Крайній випадок: гравець, що завжди тисне A, зсуває `β`, а не `w`. Для нульової моделі `freshModel()` = `PRIOR`.

## 9. Нові константи Туману і Розгалуження
Повні описи й ×2 — у `fog.md` і `branching.md`. Місце: `src/config/balance.ts`, секції `FOG_*`, `BRANCH_*`.
- Туман: `FOG_CHANCE_BY_STOP = [0,0,0.2,0.3,0.35,0.4]`, `FOG_OUTCOMES_MIN/MAX = 2/3`, `FOG_PCT_STEP = 10`, `FOG_MAX_RATIO = 10`, `FOG_MIN_BEST = 1`, `FOG_RHO_PRIOR = 0.25`, `FOG_RHO_RANGE = [0,1]`, `FOG_LR_RHO = 0.2`, `FOG_REVEAL_MS = 1500`, `FOG_FIT_TOL = 0.10`.
- Розгалуження: `BRANCH_CHANCE_BY_STOP = [0,0,0,0.25,0.3,0.35]`, `BRANCH_ARROWS_BY_STOP = [0,0,0,2,3,3]`, `BRANCH_THREE_CHANCE = {4: 0.3, 5: 0.5}`, `BRANCH_WEIGHT = 1.6`, `BRANCH_PEEK_SLACK = 1`, `BRANCH_MIN_P = 0.15`, `BRANCH_KAPPA_PRIOR = 0.5`, `BRANCH_LOOKAHEAD_MAX = 1`, `BRANCH_LR_KAPPA = 0.2`, `BRANCH_ARROW_MS = 90000` (таймер кожної стрілки, загального таймера немає), `BRANCH_FIT_TOL = 0.10`.
- Примітка: для дилеми з Розгалуженням `Dilemma.timerMs` НЕ дорівнює `TIMER_MS` (180 000): у кожної стрілки власний `BRANCH_ARROW_MS` (`balance.ts:160`), загального таймера дилеми немає. Тести й HUD не мають припускати `timerMs === TIMER_MS`.
- Спільне: `FOG_BRANCH_MIN_STOP = 5` (разом лише в депо 5), `FOG_BRANCH_CHANCE = 0.25` (частка розгалужень із туманом на останній стрілці).

## 10. Ліміти для P1 і дублі
- P1: значення не міняти; після заміни `grep` голих чисел із таблиць 1–7 у `src/gen` порожній.
- Рядки `generator.ts:65–67` (`rng() < 0.5` для вибору літер колій) — не баланс, лишити.
- Дубль `1000`: узгодити `MAX_CROWD` зі `STOP_CAP[5]`; `PER_STOP` імпортується в `run.ts:2` і `src/ui/rideHud.ts`, імпорти оновити на `src/config/balance.ts`.

## Відкриті питання
1. `STOP_CAP` має 6 елементів, а депо 5; індекс 0 не використовується. Лишити для сумісності.
2. Чи калібрувати `FOG_*`/`BRANCH_*` після M1/M2 симуляцією на 200 зернах? Так, значення таблиць початкові.
