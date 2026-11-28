# Трамвай смерті — інструкції для Claude

Гра: мобільна браузерна чорна комедія на основі дилеми вагонетки. Стек: TypeScript, Phaser 3.90, Vite 7, Vitest. Огляд — `README.md`, стан і беклог — `docs/STATUS.md`, генератор — `docs/GENERATOR.md`.

## Команди
- `npm test` — тести
- `npm run typecheck` — перевірка типів
- `npm run build` — типи + збірка в `dist/`
- `npm run dev` — dev-сервер (доступний з телефона в тій самій Wi-Fi)

## Команда субагентів
Роботу над грою веде команда субагентів. Головна сесія — тімлід: на початку роботи викликай `/tram-lead` (`.claude/skills/tram-lead/SKILL.md`). Субагенти не можуть запускати інших субагентів, тож усіх запускає тімлід.

| Агент | Зона | Ліміт |
|---|---|---|
| `game-designer` | лише `docs/design/` | sonnet, 25 ходів |
| `dev-mechanics` | `src/gen` (крім `pools.ts`), `src/model`, `src/core/types.ts`, `src/core/run.ts`, `tests/` | sonnet, 40 ходів |
| `dev-scenes` | `src/scenes`, `src/ui`, `src/audio` | sonnet, 40 ходів |
| `dev-platform` | `content.ts`, `save.ts`, `pools.ts`, `src/config/`, `main.ts`, `public/`, `vite.config.ts` | sonnet, 35 ходів |
| `reviewer` | лише читає; вердикт PASS або FAIL | sonnet, 20 ходів |

Визначення агентів — `.claude/agents/`, навички — `.claude/skills/`.

## Бюджет токенів
- `.claude/statusline.sh` записує в `.claude/budget.json` відсоток 5-годинного ліміту і контексту.
- `.claude/hooks/budget-guard.sh` бере більший із двох відсотків:
  - 70% — попередження;
  - 80% — блокує `Agent`, `Edit`, `Write` і `Bash`. Дозволено лише записати `docs/sprint-1/HANDOFF.md`.
- Перед кожною хвилею тімлід читає `.claude/budget.json`.
- Якщо роботу зупинено на 80%, наступну сесію починай з `docs/sprint-1/HANDOFF.md`.

## Спринт 1
План, статуси й критерії приймання — `docs/sprint-1.md`. Обсяг: механіки «Туман» і «Розгалуження» плюс технічний борг.

Стан на 2026-11-28: усі 15 задач спринту 1 — done (останній коміт S3). Відкрито: кандидат M3 (збереження шляху стрілок і таймер після анімації) — див. «Рішення» в docs/sprint-1.md; ручна перевірка в браузері ще не проводилась.

P6 (локальний шрифт Rubik): користувач дозволив завантаження з мережі 2026-11-28.

## Правила
- Коміт роби лише після вердикту reviewer PASS. Повідомлення: `feat|fix|refactor(sprint-1): <ID> …`.
- Ядро (`src/core`, `src/gen`, `src/model`) не імпортує Phaser. Випадковість бери лише з `src/gen/rng.ts`.
- Тексти гри й коментарі пиши українською.
