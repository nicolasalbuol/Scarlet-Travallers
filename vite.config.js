import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import path from 'path'

export default defineConfig({
  logLevel: 'error',
  plugins: [react()],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  // Vitest: só testes de unidade em src/ (os de interface ficam em e2e/, com o Playwright).
  test: { include: ['src/**/*.test.{js,jsx}'] },
});
