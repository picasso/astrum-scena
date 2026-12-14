import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		projects: [
			// the gate tests copy the demo and spawn git and node: the 5 s default timed out on a loaded CI runner
			{ test: { name: 'scripts', include: ['scripts/**/*.test.ts'], testTimeout: 30_000 } },
			// the Playwright specs (`*.spec.ts`) run in `pnpm test:e2e`, only their helpers here
			{ test: { name: 'e2e', include: ['e2e/**/*.test.ts'] } },
			'packages/core/vitest.config.ts',
			'packages/core/vitest.no-brand.config.ts',
			'packages/migrate-wp/vitest.config.ts',
		],
	},
})
