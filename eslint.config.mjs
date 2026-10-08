// @ts-check
/**
 * Konfigurasi ESLint terpusat untuk seluruh monorepo.
 *
 * Satu file, tapi aturan berbeda per-area lewat `files:` glob:
 *   - packages/contracts : TypeScript dasar (Node, tanpa DOM/React)
 *   - apps/api           : type-checked + Node + abaikan Prisma generated
 *   - apps/web           : React + browser (non-type-checked, lebih ringan)
 *
 * Prettier dimatikan konfliknya via eslint-config-prettier di paling akhir.
 */
import { resolve } from 'node:path';
import eslint from '@eslint/js';
import globals from 'globals';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  // 1) Abaikan global: output build, dependency, dan kode generate.
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/generated/**', // Prisma Client (pakai @ts-nocheck)
      '**/.venv/**', // service Python
      '**/*.config.{js,mjs,ts}', // file config (vite, eslint, dll)
    ],
  },

  // 2) Aturan dasar untuk semua file TS/TSX.
  eslint.configs.recommended,
  ...tseslint.configs.recommended,
  prettier,

  // 3) packages/contracts — TypeScript murni (Zod), lingkungan Node.
  {
    files: ['packages/contracts/**/*.ts'],
    languageOptions: {
      globals: { ...globals.node },
    },
  },

  // 4) apps/api — NestJS, type-checked, Node.
  {
    files: ['apps/api/**/*.ts'],
    extends: [...tseslint.configs.recommendedTypeChecked],
    languageOptions: {
      globals: { ...globals.node, ...globals.jest },
      sourceType: 'commonjs',
      parserOptions: {
        projectService: true,
        // Tegaskan root tsconfig milik api -> mengatasi error
        // "multiple candidate TSConfigRootDirs" di monorepo.
        // resolve() memberi absolute path yang benar (tanpa %20 / awalan "/").
        tsconfigRootDir: resolve(import.meta.dirname, 'apps/api'),
      },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'off',
      '@typescript-eslint/no-floating-promises': 'warn',
      '@typescript-eslint/no-unsafe-argument': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  // 4a) apps/api test files
  {
    files: ['apps/api/**/*.spec.ts', 'apps/api/test/**/*.ts'],
    rules: {
      '@typescript-eslint/unbound-method': 'off',
      '@typescript-eslint/no-unsafe-member-access': 'off',
    },
  },

  // 4b) AudioWorklet — berjalan di audio thread, punya global khusus
  // (AudioWorkletProcessor, registerProcessor, sampleRate) yang tidak ada di
  // browser biasa. Deklarasikan agar ESLint tidak salah lapor no-undef.
  {
    files: ['apps/web/public/**/*.js'],
    languageOptions: {
      globals: {
        AudioWorkletProcessor: 'readonly',
        registerProcessor: 'readonly',
        sampleRate: 'readonly',
        currentTime: 'readonly',
      },
    },
  },

  // 5) apps/web — React 19 + Vite, lingkungan browser.
  {
    files: ['apps/web/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2023,
      globals: { ...globals.browser },
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
    },
  },
);
