---
name: ts-robustness-pwa
description: Практики надійності TypeScript і PWA для «Трамвая смерті»: валідація JSON під час роботи, без `!`, міграції localStorage, версіонування service worker, офлайн-шрифти, конфіг балансу.
---
# Надійність і PWA

## Валідація даних (костиль 1)
- Замість `as unknown as` — власні type guards без нових залежностей: `function isPerson(x: unknown): x is PersonType`. Перевіряй обов'язкові поля і типи.
- Місця: `src/gen/pools.ts:56-59`, `src/core/content.ts:10`, `src/core/run.ts:9` (останнє — через ЗАПИТ до dev-mechanics).
- Невалідний запис: відкинь його, `console.warn` з назвою файлу та індексом; гра продовжує працювати. Тест у `tests/` на битий запис.

## Без `!` (костиль 2)
- Заміни на явну перевірку з fallback або ранній вихід. Ніколи не ховай помилку мовчки, якщо без даних сцена не має сенсу: тоді кидай `Error` з повідомленням.

## Конфіг балансу (костиль 9)
- `src/config/balance.ts`: `export const BALANCE = { ... } as const` з коментарем біля кожного числа (що робить). Назви — з таблиці гейм-дизайнера `docs/design/balance.md`.
- Значення не змінюй: лише перенос. Тести мають пройти без змін.

## Збереження (костиль 7)
- Формат з полем `version`. `migrate(raw: unknown): RunState | null` з ланцюжком `v2→v3→...`. Ключ `tram-smerti-save-v2` читається і мігрується, а не викидається.
- Тест: старе збереження v2 → валідний поточний стан.

## Service worker (костиль 8)
- Назва кешу з версії збірки (Vite `define` з `package.json` version + хеш часу збірки, або генерація `sw.js` під час build).
- `index.html` і навігація: network-first з fallback на кеш. Хешовані `assets/*`: cache-first. На `activate` видаляй старі кеші.

## Шрифт (костиль 3)
- Rubik локально в `public/fonts/` (woff2, кирилиця + латиниця), `@font-face` з `font-display: swap`, прибрати Google Fonts. Ліцензія OFL — збережи файл ліцензії.
- Завантажити шрифт можна лише з дозволу тімліда (мережевий доступ).

## Перевірка
`npm test`, `npm run typecheck`, `npm run build`; для SW — перевір у `dist/sw.js`, що назва кешу містить версію.
