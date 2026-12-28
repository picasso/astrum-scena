import type { z } from 'astro/zod'

import type { DraftManifest } from '../modules/manifest.ts'

// the contract of `@picasso-ai/astrum-scena/draft`, the API of a draft's pages, written out so the API
// snapshot reads these types rather than the implementation's (`index.ts`, which Vite compiles). Every
// type follows from the draft's manifest, the default export of its `draft.ts`: the keys of its
// dictionaries, the output of its `config` and of the schema of each of its collections

// a key of the draft's dictionaries
export type DraftKey<Draft extends DraftManifest> = {
	[Locale in keyof Draft['i18n']['dictionaries']]: keyof NonNullable<
		Draft['i18n']['dictionaries'][Locale]
	>
}[keyof Draft['i18n']['dictionaries']] &
	string

// the draft's section `drafts.<id>` of site.yaml, with the defaults of its schema
export type DraftSettings<Draft extends DraftManifest> = z.output<Draft['config']>

// the name of a collection of the draft
export type DraftCollectionName<Draft extends DraftManifest> = keyof Draft['collections'] & string

// an entry of a collection of the draft: the id the collection's loader gives it (its `slug`, the path
// of its file below the collection's directory without the extension, or its localized id) and its
// data as the collection's schema outputs it
export type DraftEntry<
	Draft extends DraftManifest,
	Collection extends DraftCollectionName<Draft>,
> = { id: string; data: z.output<Draft['collections'][Collection]['schema']> }

// the props of a route of the draft's pages under `[locale]`
export type DraftRouteProps = { locale: string }

// a static path of a route under `[locale]`: one per locale of `content.locales`. The parameter is
// undefined on a site without the locale prefix (`addresses.localePrefix`), so a page reads its locale
// from `Astro.props`
export type DraftPath = { params: { locale: string | undefined }; props: DraftRouteProps }

// the props of `DraftPage`
export type DraftPageProps = {
	// the draft the page belongs to, the default export of its `draft.ts`
	draft: DraftManifest
	// the `<title>` of the page
	title: string
	// the page's single H1, in the text hero above its content
	heading: string
	// the meta description; without it the site's `seo.description`
	description?: string
	// the tier of the width ladder of `layout`; `standard` by default
	width?: 'prose' | 'medium' | 'standard' | 'gallery'
}

// the page in the site's shell: header and menu, footer, `<title>`, the canonical URL and the language
// alternates, the heading in a text hero and the page's content in its slot. The alternates swap the
// locale prefix of the page's path, so every locale must serve the same path below its prefix; a
// one-locale site has none
export declare const DraftPage: (props: DraftPageProps) => astroHTML.JSX.Element

// the `getStaticPaths` of a page under `pages/[locale]/<segment>/`
export declare function draftPaths(): DraftPath[]

// the texts of the draft in a locale of `content.locales`: its dictionary, with the keys of its
// namespace the site's `src/i18n/<locale>.yaml` gives laid over it; a key no source gives fails
export declare function draftTranslations<Draft extends DraftManifest>(
	draft: Draft,
	locale: string,
): (key: DraftKey<Draft>) => string

// the draft's section `drafts.<id>` as the lock holds it, parsed by the draft's schema
export declare function draftConfig<Draft extends DraftManifest>(draft: Draft): DraftSettings<Draft>

// the entries of a collection of the draft, in the order the content layer gives them
export declare function draftEntries<
	Draft extends DraftManifest,
	Collection extends DraftCollectionName<Draft>,
>(draft: Draft, collection: Collection): Promise<DraftEntry<Draft, Collection>[]>
