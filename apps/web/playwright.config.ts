import { defineConfig } from '@playwright/test';

const port = Number(process.env.PORT ?? 4321);

export default defineConfig({
	testDir: 'tests',
	testMatch: '*.spec.ts',
	outputDir: 'node_modules/.cache/playwright-results',
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: { baseURL: `http://localhost:${port}` },
	webServer: {
		command: `bun run dev --port ${port}`,
		url: `http://localhost:${port}/playground`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
