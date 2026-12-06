import { defineConfig } from '@playwright/test';

export default defineConfig({
	testDir: 'tests',
	testMatch: '*.spec.ts',
	outputDir: 'node_modules/.cache/playwright-results',
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: { baseURL: 'http://localhost:4321' },
	webServer: {
		command: 'bun run dev',
		url: 'http://localhost:4321/playground',
		reuseExistingServer: !process.env.CI,
		timeout: 120_000
	}
});
