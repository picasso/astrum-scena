import { existsSync, readdirSync } from 'node:fs'
import path from 'node:path'

import { z } from 'astro/zod'

import type { Locale } from '../config/locale-schema.ts'
import { assertSchemaVersion, SCHEMA_VERSION_KEY } from '../config/schema-version.ts'
import { readYaml, validate } from '../config/yaml-file.ts'
import type { CoursesUIKey } from '../modules/courses/manifest.ts'
import { DRAFT_PREFIX, type ModuleManifest } from '../modules/manifest.ts'
import { MODULES } from '../modules/registry.ts'
import en from './en.json' with { type: 'json' }
import ru from './ru.json' with { type: 'json' }
import {
	SITE_DICTIONARY_DIR,
	SITE_DICTIONARY_EXTENSION,
	siteDictionaryPath,
} from './site-dictionary-path.ts'

// the UI texts of a site: the core's full dictionary of each locale and those of the enabled modules,
// with the site's partial overrides from `src/i18n/<locale>.yaml` laid over them. A key no source gives
// fails the build for that locale; no locale ever borrows a text from another.

export type CoreUIKey = keyof typeof en
// the name of a language of `content.locales`; the core's dictionaries name the languages they are
// written for, and a site writes the name of any other locale in its own dictionaries
export type LanguageKey = `language.${Locale}`
// a module's keys sit in its namespace (`courses.*`); `t` takes them all, and a build has the texts of
// the enabled modules only
export type UIKey = CoreUIKey | CoursesUIKey
// the name of a language the core has no text for is in the dictionary of every locale of the site, and
// of no other code
export type Dictionary = Readonly<Record<UIKey, string>> &
	Readonly<Partial<Record<LanguageKey, string>>>
export type PartialDictionary = Readonly<Partial<Record<UIKey | LanguageKey, string>>>

type Dictionaries = Readonly<Partial<Record<Locale, PartialDictionary>>>

// the English dictionary declares the core's key set; every other dictionary of the core has the same
// keys
export const UI_KEYS = Object.keys(en) as CoreUIKey[]

// the key of a language's name; every locale of the site has one in each of its dictionaries, so a
// missing name fails the build rather than renders a key or another language's name
export const languageKey = (code: Locale): LanguageKey => `language.${code}`

// the names of the site's languages the core has no text for, which the site writes in its own
// dictionaries
const siteLanguageKeys = (locales: readonly Locale[]): LanguageKey[] =>
	locales.map(languageKey).filter((key) => !(UI_KEYS as readonly string[]).includes(key))

// the locales the core ships texts for; a site locale without one gets every key from the site's own
// dictionary, or fails with the missing keys
export const CORE_DICTIONARIES: Dictionaries = { en, ru }

// a module's key set is every key of its dictionaries, so a key one locale lacks is reported missing
export const moduleKeys = (module: Pick<ModuleManifest, 'i18n'>): UIKey[] =>
	[
		...new Set(
			Object.values(module.i18n.dictionaries).flatMap((texts) => Object.keys(texts ?? {})),
		),
	].sort() as UIKey[]

// every key the given modules add to the core's
export const uiKeys = (modules: readonly ModuleManifest[]): UIKey[] => [
	...UI_KEYS,
	...modules.flatMap(moduleKeys),
]

// the core's dictionaries with those of the given modules, per locale
// a module or draft may bring a locale the core has no dictionary for
export const coreDictionaries = (modules: readonly ModuleManifest[]): Dictionaries =>
	Object.fromEntries(
		[
			...new Set([
				...Object.keys(CORE_DICTIONARIES),
				...modules.flatMap((module) => Object.keys(module.i18n.dictionaries)),
			]),
		].map((locale) => [
			locale,
			Object.assign(
				{},
				CORE_DICTIONARIES[locale],
				...modules.map((module) => module.i18n.dictionaries[locale] ?? {}),
			) as PartialDictionary,
		]),
	)

// the English texts of the core and of every module, which the generated reference quotes as the
// text of each key
export const englishTexts = (): Readonly<Record<string, string | undefined>> =>
	coreDictionaries(MODULES).en ?? {}

// a text a reader can see: whitespace alone would render an empty label
const text = z.string().regex(/\S/, 'expected a non-blank text')

// the site may override the keys of the core and of the given modules, and writes the name of each of
// its locales the core has no text for
export const siteDictionarySchemaFor = (
	modules: readonly ModuleManifest[],
	locales: readonly Locale[] = [],
) =>
	z.strictObject({
		schemaVersion: z.literal(1).meta({
			description:
				'The version of the file format; the core rejects a missing or unsupported one.',
		}),
		...(Object.fromEntries(uiKeys(modules).map((key) => [key, text.optional()])) as Record<
			UIKey,
			z.ZodOptional<typeof text>
		>),
		...Object.fromEntries(
			siteLanguageKeys(locales).map((key) => [
				key,
				text.optional().meta({
					description: `The name of the language \`${key.slice('language.'.length)}\` of \`content.locales\` in the language of this file; required in the dictionary of every locale when the core has no text for it.`,
				}),
			]),
		),
	})

// every key a site may write with all modules enabled, the name of a language the core has no text for
// under the placeholder `<code>`: the `i18n` surface of the API snapshot
export const siteDictionarySchema = siteDictionarySchemaFor(MODULES, ['<code>']).meta({
	description:
		"The site's texts of one locale of `content.locales`, laid over the core's dictionary: only the keys it changes. A key of a module only while the module is enabled. `language.<code>` names a locale of `content.locales` the core has no text for, in every dictionary of the site.",
})

// a key of a module the site has not enabled names the module rather than reading as a typo
const disabledModuleKeyErrors = (
	value: unknown,
	filePath: string,
	enabled: readonly ModuleManifest[],
): string[] => {
	if (value === null || typeof value !== 'object') return []
	const disabled = MODULES.filter((module) => !enabled.some(({ id }) => id === module.id))
	return Object.keys(value).flatMap((key) => {
		const owner = disabled.find((module) => key.startsWith(`${module.i18n.namespace}.`))
		return owner
			? [
					`${filePath}: ${key}: key of module "${owner.id}", which is not enabled in site.yaml (modules.${owner.id})`,
				]
			: []
	})
}

// `draftKeys: 'checked'` leaves the `site-*` keys out: a caller without the drafts (the runtime, which
// cannot import a draft synchronously) reads a file the setup already checked against them
export type DraftKeys = 'parse' | 'checked'

const withoutDraftKeys = (value: unknown): unknown =>
	value !== null && typeof value === 'object' && !Array.isArray(value)
		? Object.fromEntries(Object.entries(value).filter(([key]) => !key.startsWith(DRAFT_PREFIX)))
		: value

export const parseSiteDictionary = (
	raw: unknown,
	filePath: string,
	modules: readonly ModuleManifest[] = MODULES,
	draftKeys: DraftKeys = 'parse',
	locales: readonly Locale[] = [],
): PartialDictionary => {
	const value = draftKeys === 'checked' ? withoutDraftKeys(raw) : raw
	const schema = siteDictionarySchemaFor(modules, locales)
	assertSchemaVersion(value, filePath, schema)
	const disabled = disabledModuleKeyErrors(value, filePath, modules)
	if (disabled.length > 0) throw new Error(disabled.join('\n'))
	const texts: Record<string, unknown> = { ...validate(schema, value, filePath) }
	delete texts[SCHEMA_VERSION_KEY]
	return texts as PartialDictionary
}

// the texts of a draft's namespace in the site's dictionary of a locale (`site-gear.*`), each a key the
// draft declares; the other keys of the file are the core's, a module's or another draft's
export function draftSiteTexts(
	raw: unknown,
	filePath: string,
	i18n: ModuleManifest['i18n'],
): Readonly<Record<string, string>> {
	if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return {}
	const own = Object.fromEntries(
		Object.entries(raw).filter(([key]) => key.startsWith(`${i18n.namespace}.`)),
	)
	const schema = z.strictObject(
		Object.fromEntries(moduleKeys({ i18n }).map((key) => [key, text.optional()])),
	)
	return validate(schema, own, filePath) as Readonly<Record<string, string>>
}

export function mergeDictionaries(
	locales: readonly Locale[],
	site: Readonly<Partial<Record<Locale, PartialDictionary>>>,
	core: Dictionaries = CORE_DICTIONARIES,
	keys: readonly (UIKey | LanguageKey)[] = UI_KEYS,
): Partial<Record<Locale, Dictionary>> {
	const merged = locales.map((locale) => {
		const dictionary = { ...core[locale], ...site[locale] }
		const missing = keys.filter((key) => !dictionary[key])
		return { locale, dictionary: dictionary as Dictionary, missing }
	})
	const errors = merged
		.filter(({ missing }) => missing.length > 0)
		.map(({ locale, missing }) => `i18n (${locale}): missing keys: ${missing.join(', ')}`)
	if (errors.length > 0) throw new Error(errors.join('\n'))
	return Object.fromEntries(merged.map(({ locale, dictionary }) => [locale, dictionary]))
}

// reads the site's dictionaries from the site root it is given: a locale without a file keeps the
// core's texts, and a file for a locale the config does not list is an error rather than dead text
export function loadDictionaries(
	root: string,
	locales: readonly Locale[],
	modules: readonly ModuleManifest[] = [],
	draftKeys: DraftKeys = 'parse',
): Partial<Record<Locale, Dictionary>> {
	const dir = path.resolve(root, SITE_DICTIONARY_DIR)
	// hidden files (`.DS_Store`) are the system's, not the site's
	const files = existsSync(dir) ? readdirSync(dir).filter((name) => !name.startsWith('.')) : []
	const expected = locales.map((locale) => `${locale}${SITE_DICTIONARY_EXTENSION}`)
	const stray = files.filter((name) => !expected.includes(name))
	if (stray.length > 0)
		throw new Error(
			stray
				.map(
					(name) =>
						`${SITE_DICTIONARY_DIR}/${name}: not a dictionary; expected ${locales.map(siteDictionaryPath).join(', ')} for content.locales (${locales.join(', ')})`,
				)
				.join('\n'),
		)
	const site = Object.fromEntries(
		locales
			.filter((locale) => files.includes(`${locale}${SITE_DICTIONARY_EXTENSION}`))
			.map((locale) => {
				const filePath = siteDictionaryPath(locale)
				return [
					locale,
					parseSiteDictionary(
						readYaml(root, filePath),
						filePath,
						modules,
						draftKeys,
						locales,
					),
				]
			}),
	)
	return mergeDictionaries(locales, site, coreDictionaries(modules), [
		...uiKeys(modules),
		...siteLanguageKeys(locales),
	])
}
