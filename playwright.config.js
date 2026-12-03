import { defineConfig, devices } from "@playwright/test";

// Testes de interface. O Supabase é simulado dentro de cada teste (e2e/supabase-mock.js):
// nenhum teste fala com o banco de verdade nem usa contas reais.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  // O servidor de desenvolvimento compila cada página na primeira visita: dá folga para isso.
  workers: 3,
  timeout: 60_000,
  expect: { timeout: 15_000 },
  reporter: "list",
  use: { baseURL: "http://localhost:5179", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    command: "npx vite --port 5179 --strictPort",
    url: "http://localhost:5179",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
