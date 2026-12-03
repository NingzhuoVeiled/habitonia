import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: './e2e',
    timeout: 30_000,
    workers: 1,
    use: {
        baseURL: 'http://127.0.0.1:8787',
        headless: true,
        // 预览模式不需要 SW；挡掉它，避免旧外壳缓存干扰断言
        serviceWorkers: 'block',
        viewport: { width: 430, height: 900 },
    },
    webServer: {
        command: 'node scripts/dev-server.mjs',
        url: 'http://127.0.0.1:8787/web/',
        reuseExistingServer: !process.env.CI,
        timeout: 20_000,
    },
});