# 🚋 Трамвай смерті / Tram of Death

![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178C6?logo=typescript&logoColor=white)
![Phaser](https://img.shields.io/badge/Phaser-3.90-8E44AD)
![Vite](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Vitest](https://img.shields.io/badge/tests-Vitest-6E9F18?logo=vitest&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-ready-5A0FC8)
![License: MIT](https://img.shields.io/badge/license-MIT-green)

A mobile browser black comedy built on the trolley problem. Every stop brings a new dilemma, and each one is nastier than the last. The game remembers what you value and builds the next dilemma around it.

Мобільна гра в браузері: дилема вагонетки, що ускладнюється з кожною зупинкою. Чорна комедія.

## Features

- **Procedural dilemma generator:** conflict templates, crowds, a "kin auction" and branching tracks, all seeded and deterministic (same seed, same dilemma). See [docs/GENERATOR.md](docs/GENERATOR.md).
- **Player-values model:** 8 scales, archetypes and an exchange rate between values. The generator uses it to raise the stakes against what you actually care about.
- **Fog and branching:** uncertain odds ("fog") and forks with a foresight scale.
- **PWA, no backend:** runs in a phone browser, installable, content lives in JSON.

## Run

```bash
npm install
npm run dev       # dev server, reachable from a phone on the same Wi-Fi
npm test          # Vitest: core, generator, profile
npm run build     # typecheck + production build into dist/
npm run preview   # preview the build
```

## Project structure

- `src/core`: engine-free game logic (dilemma, run, save)
- `src/gen`: dilemma generator (templates, crowds, kin auction)
- `src/model`: player-values model
- `src/profile`: 8 scales, archetypes, exchange rate
- `src/data`: JSON content (characters, crowds, names, depots, archetypes)
- `src/scenes`: Phaser scenes Menu → StopIntro → Ride → Result
- `src/ui`, `src/audio`: graphics and synthesized sound
- `docs/`: [GENERATOR.md](docs/GENERATOR.md), [STATUS.md](docs/STATUS.md), design notes

## License

[MIT](LICENSE) © 2026 mileshenkoden

---

## 🇺🇦 Українською

Мобільна гра в браузері: дилема вагонетки, що ускладнюється з кожною зупинкою. Чорна комедія.

## Команди
- `npm run dev` — dev-сервер (відкривається і з телефона в тій самій Wi-Fi мережі)
- `npm test` — тести ядра і профілю
- `npm run build` — перевірка типів і збірка в `dist/`
- `npm run preview` — локальний перегляд зібраної версії

## Структура
- `src/core` — логіка гри без рушія: дилема, рейс, збереження
- `src/gen` — генератор дилем: шаблони конфліктів, натовпи, аукціон рідні
- `src/model` — модель цінностей гравця, на якій працює генератор
- `src/profile` — 8 шкал, архетипи, курс обміну
- `src/data` — контент у JSON: особливі персонажі, натовпи, імена й факти, депо, архетипи
- `src/scenes` — сцени Phaser: Menu → StopIntro → Ride → Result
- `src/ui`, `src/audio` — графіка і синтезовані звуки

Як працює генерація і як додати персонажа чи конфлікт — `docs/GENERATOR.md`.


## Ліцензія

MIT, див. [LICENSE](LICENSE).
