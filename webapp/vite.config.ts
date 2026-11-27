// Сборка Mini App: base /app/ — бот раздаёт webapp/dist по этому пути.
// В разработке API и фото проксируются на публичный сервер бота (node bot.mjs --webapp, порт 8806).
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const backend = 'http://localhost:8806';

export default defineConfig({
  base: '/app/',
  plugins: [react()],
  server: {
    port: 5175,
    strictPort: true,
    proxy: {
      '/api': { target: backend, changeOrigin: true },
      '/app/photos': { target: backend, changeOrigin: true },
    },
  },
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    target: 'es2020',
    sourcemap: false,
    emptyOutDir: true,
  },
  test: {
    environment: 'jsdom',
    include: ['src/**/*.test.{ts,tsx}'],
    setupFiles: ['src/test/setup.ts'],
  },
});
