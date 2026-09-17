import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Package ini kode Node murni (Zod schema), jadi environment "node".
    environment: 'node',
    // Konvensi test: file *.spec.ts di dalam src/ (selaras dengan tsconfig yang
    // meng-exclude src/**/*.spec.ts dari build).
    include: ['src/**/*.spec.ts'],
  },
});
