import { defineConfig } from 'vitest/config'

export default defineConfig({
	test: {
		name: 'migrate-wp',
		dir: import.meta.dirname,
		include: ['src/**/*.test.ts'],
		// the normalize tests zip the dump, spawn unzip and node and cut previews with sharp
		testTimeout: 30_000,
	},
})
