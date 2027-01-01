import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		name: 'migrate-wp',
		dir: import.meta.dirname,
		include: ['src/**/*.test.ts'],
		// the normalize tests zip the dump, and spawn unzip and node
		testTimeout: 30_000,
	},
})
