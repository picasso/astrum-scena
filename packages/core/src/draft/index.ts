import type {
	DraftCollectionName,
	DraftEntry,
	DraftKey,
	DraftSettings,
} from '@picasso-ai/astrum-scena/draft'
import { getCollection } from 'astro:content'

import { RESOLVE_HINT, SITE_LOCK_PATH } from '../config/lock.ts'
import { site } from '../config/site.ts'
import { siteRoot } from '../config/site-root.ts'
import { readOptionalYaml, validate } from '../config/yaml-file.ts'
import { draftSiteTexts, mergeDictionaries, moduleKeys } from '../i18n/dictionaries.ts'
import { siteDictionaryPath } from '../i18n/site-dictionary-path.ts'
import { type LocalizedStaticPath, localizedStaticPaths } from '../lib/content/routes.ts'
import type { DraftManifest } from '../modules/manifest.ts'

// the API of a draft's pages, `@picasso-ai/astrum-scena/draft`; its contract is `index.d.ts`, which the
// package's `exports` give as the entry's types

export { default as DraftPage } from './draft-page.astro'

export const draftPaths = (): LocalizedStaticPath<Record<never, string>>[] =>
	localizedStaticPaths(site.content.locales)

export function draftTranslations<Draft extends DraftManifest>(
	draft: Draft,
	locale: string,
): (key: DraftKey<Draft>) => string {
	if (!site.content.locales.includes(locale))
		throw new Error(`draft "${draft.id}": "${locale}" is not a locale of content.locales`)
	const filePath = siteDictionaryPath(locale)
	const raw = readOptionalYaml(siteRoot, filePath)
	const texts = mergeDictionaries(
		[locale],
		{ [locale]: draftSiteTexts(raw, filePath, draft.i18n) },
		{ [locale]: draft.i18n.dictionaries[locale] ?? {} },
		moduleKeys(draft),
	)[locale] as Readonly<Record<string, string>>
	return (key) => texts[key]!
}

// the setup has checked the lock against the drafts, so a missing section is a lock older than the draft
export function draftConfig<Draft extends DraftManifest>(draft: Draft): DraftSettings<Draft> {
	const label = `${SITE_LOCK_PATH}: drafts.${draft.id}`
	if (!site.drafts || !Object.hasOwn(site.drafts, draft.id))
		throw new Error(`${label}: missing; ${RESOLVE_HINT}`)
	return validate(draft.config, site.drafts[draft.id], label) as DraftSettings<Draft>
}

export async function draftEntries<
	Draft extends DraftManifest,
	Collection extends DraftCollectionName<Draft>,
>(draft: Draft, collection: Collection): Promise<DraftEntry<Draft, Collection>[]> {
	if (!Object.hasOwn(draft.collections, collection))
		throw new Error(
			`draft "${draft.id}": no collection "${collection}"; its collections: ${Object.keys(draft.collections).join(', ') || 'none'}`,
		)
	// the content types Astro generates know only the collections of the core and of its modules
	const read = getCollection as unknown as (
		name: string,
	) => Promise<DraftEntry<Draft, Collection>[]>
	return read(collection)
}
