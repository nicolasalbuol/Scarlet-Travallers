import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'
import path from 'path'

// Em produção a Vercel executa a função. Em dev e preview ela roda no processo Node do Vite.
function registerCallEndpoint(server) {
  const env = loadEnv(server.config.mode, server.config.envDir, ['VITE_SUPABASE_', 'VITE_LIVEKIT_', 'LIVEKIT_API_'])
  for (const [name, value] of Object.entries(env)) process.env[name] ??= value
  server.middlewares.use('/api/livekit/token', async (request, response, next) => {
    try {
      const { default: issueToken } = await import('./api/livekit/token.js')
      await issueToken(request, response)
    } catch (error) {
      next(error)
    }
  })
}

export default defineConfig({
  logLevel: 'error',
  plugins: [react(), {
    name: 'scarlet-table-call',
    configureServer: registerCallEndpoint,
    configurePreviewServer: registerCallEndpoint,
  }],
  resolve: {
    alias: { '@': path.resolve(import.meta.dirname, './src') },
  },
  // Vitest: só testes de unidade em src/ (os de interface ficam em e2e/, com o Playwright).
  test: { include: ['src/**/*.test.{js,jsx}'] },
});
