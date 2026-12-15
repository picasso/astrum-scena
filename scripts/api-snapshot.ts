import { mkdirSync, renameSync, writeFileSync } from 'node:fs'
import path from 'node:path'

import { API_PACKAGES, serializeSurface, snapshotDirArg } from './lib/api-surface.ts'

// writes the consumer API snapshot of the core and of migrate-wp, one JSON file per surface
// (`--update`); without the flag it prints the snapshots. `pnpm check:api-snapshot` fails until the
// committed files match the source.

async function main(): Promise<void> {
	const snapshots = await Promise.all(
		API_PACKAGES.map(async (api) => ({ api, snapshot: await api.extract() })),
	)
	if (!process.argv.includes('--update')) {
		console.log(
			JSON.stringify(
				Object.fromEntries(snapshots.map(({ api, snapshot }) => [api.label, snapshot])),
				null,
				'\t',
			),
		)
		return
	}
	const written: string[] = []
	for (const { api, snapshot } of snapshots) {
		const dir = snapshotDirArg(process.argv.slice(2), api)
		mkdirSync(dir, { recursive: true })
		for (const surface of api.surfaces) {
			const file = path.join(dir, `${surface}.json`)
			writeFileSync(`${file}.tmp`, serializeSurface(snapshot[surface]), 'utf8')
			renameSync(`${file}.tmp`, file)
		}
		written.push(`  ${api.label}: ${path.relative(process.cwd(), dir) || '.'}`)
	}
	console.log(['api:snapshot OK', ...written].join('\n'))
}

await main()
