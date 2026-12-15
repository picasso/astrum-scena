import path from 'node:path'

import {
	API_PACKAGES,
	coreEnvReads,
	formatChange,
	readSnapshotDir,
	snapshotDirArg,
	snapshotDrift,
	surfaceFile,
	surfaceLabel,
	undeclaredEnv,
} from './lib/api-surface.ts'
import { CORE_SRC } from './lib/site-root.ts'

// always-on gate of the consumer API: the committed snapshots in packages/core/api-snapshot/ and
// packages/migrate-wp/api-snapshot/ must match the source, and every env name the core sources read (under the working directory, like
// the other source gates) must be declared public or internal in src/consumer-env.ts. A site's theme is
// checked against the token list by the integration itself, when the site builds or runs `astro dev`.

const UPDATE = 'Update the snapshot: pnpm api:snapshot.'

async function main(): Promise<void> {
	const problems: string[] = []

	for (const read of undeclaredEnv(coreEnvReads(path.resolve(path.dirname(CORE_SRC)))))
		problems.push(
			`env ${read.name} is read at packages/core/${read.file}:${read.line} but not declared in packages/core/src/consumer-env.ts`,
		)

	for (const api of API_PACKAGES) {
		const dir = snapshotDirArg(process.argv.slice(2), api)
		const drift = snapshotDrift(
			await api.extract(),
			readSnapshotDir(dir, api.surfaces),
			api.surfaces,
		)
		for (const { surface, missing, changes } of drift) {
			const label = surfaceLabel(api, surface)
			const file = path.relative(process.cwd(), path.join(dir, surfaceFile(surface)))
			if (missing) problems.push(`${label}: ${file} is missing. ${UPDATE}`)
			else if (changes.length === 0)
				problems.push(`${label}: ${file} is not in its generated form. ${UPDATE}`)
			else
				problems.push(
					`${label}: ${file} differs from the source. ${UPDATE}`,
					...changes.map((change) => `  ${formatChange(change)}`),
				)
		}
	}

	if (problems.length > 0) {
		console.error('check:api-snapshot FAILED:')
		for (const problem of problems) console.error(`  - ${problem}`)
		process.exitCode = 1
		return
	}
	console.log('check:api-snapshot OK')
}

await main()
