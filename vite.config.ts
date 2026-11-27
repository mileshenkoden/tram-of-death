import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vitest/config';
import pkg from './package.json';

/** Версія збірки: версія пакета + час збірки. Змінюється при кожному build. */
const BUILD_VERSION = `${pkg.version}-${Date.now().toString(36)}`;

/** Підставляє версію збірки в dist/sw.js, щоб кожен деплой мав власний кеш. */
function swVersion(): Plugin {
  return {
    name: 'sw-version',
    apply: 'build',
    closeBundle() {
      const file = './dist/sw.js';
      if (!existsSync(file)) return;
      writeFileSync(file, readFileSync(file, 'utf8').replaceAll('__BUILD_VERSION__', BUILD_VERSION));
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [swVersion()],
  build: { chunkSizeWarningLimit: 2000 },
  test: { include: ['tests/**/*.test.ts'] },
});
