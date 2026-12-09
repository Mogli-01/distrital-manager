import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// No GitHub Pages o site fica em /<nome-do-repositório>/.
// O workflow de deploy define BASE_PATH; localmente fica "/".
export default defineConfig({
  base: process.env.BASE_PATH ?? '/',
  plugins: [react()],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    // Os testes de épocas inteiras simulam centenas de jogos.
    testTimeout: 30_000,
  },
});
