import { readFile } from 'node:fs/promises'

import { parse as parseYaml } from 'yaml'

import { type ContentDecisions, parseContentDecisions } from './decisions.ts'
import { loadNormalizedCorpus, type NormalizedCorpus } from './legacy-corpus.ts'
import { dataFile, type MigrationPaths } from './paths.ts'
import { parseTranslations, type Translations } from './translations.ts'

// the inputs the translation contract is checked and reviewed against, read from the migration data

export type TranslationReviewInputs = {
	translations: Translations
	decisions: ContentDecisions
	corpus: NormalizedCorpus
}

export async function loadTranslationReviewInputs(
	paths: MigrationPaths,
): Promise<TranslationReviewInputs> {
	const [translationsRaw, decisionsRaw, corpus] = await Promise.all([
		readFile(dataFile(paths, 'translations'), 'utf8'),
		readFile(dataFile(paths, 'decisions'), 'utf8'),
		loadNormalizedCorpus(paths.normalized),
	])
	return {
		translations: parseTranslations(parseYaml(translationsRaw)),
		decisions: parseContentDecisions(parseYaml(decisionsRaw)),
		corpus,
	}
}
