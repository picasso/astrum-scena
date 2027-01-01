import { addOpenRows, MASTERS_REGISTRY_PATH } from '@picasso-ai/astrum-scena/migration'

import { loadDecisionsContract } from '../../content-decisions-io.ts'
import { loadNormalizedCorpus } from '../../legacy-corpus.ts'
import { DATA_FILE, migrationPaths } from '../../paths.ts'
import { loadSiteLanguages } from '../../site.ts'
import type { CliContext } from '../run.ts'

// `photos:list` lists the photos the contract imports in the master registry of the site, before the
// masters are looked for and before the import: the core's `photos identify` then hands them to the
// matching tool. The core writes the registry; a row that is there already stays as it is

export async function photosList(context: CliContext): Promise<number> {
	const { root, out, err } = context
	const paths = migrationPaths(root)
	const site = loadSiteLanguages(root)
	const [contract, corpus] = await Promise.all([
		loadDecisionsContract(paths, site.locales).catch((error: unknown) => {
			throw new Error(
				`the decision contract (${DATA_FILE.decisions}) does not parse: ${(error as Error).message}`,
				{ cause: error },
			)
		}),
		loadNormalizedCorpus(paths.normalized, site),
	])
	const imported = new Set(
		contract.attachments
			.filter((decision) => decision.action === 'import')
			.map((decision) => decision.legacyId),
	)
	const { added, kept, withoutFallback } = await addOpenRows(
		context,
		corpus.photos.filter((photo) => imported.has(photo.legacyId)),
	)
	out(`photos:list OK: ${MASTERS_REGISTRY_PATH}`)
	out(`  rows added: ${added}, already there: ${kept}`)
	if (withoutFallback.length > 0)
		err(
			`photos:list WARN: these rows have no fallback copy. Put the file under that path into the directory of the fallback copies, delete the row from ${MASTERS_REGISTRY_PATH} and run photos:list again; for a photo without a usable path, write the path of its copy into \`fallback\` of the row:\n${withoutFallback
				.map(({ legacyId, reason }) => `  - ${legacyId}: ${reason}`)
				.join('\n')}`,
		)
	return 0
}
