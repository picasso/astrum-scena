import { z } from 'astro/zod'

// the migration source config, `<migration.dataDir>/source.yaml`: what migrate-wp must know of the
// WordPress source of one site. Only the importer reads it, so it is migration data of the site, not a
// section of its site.yaml. A key left out turns its feature off instead of guessing: without `media` no
// photo joins an album through a media folder and none is private, without an anchor nothing is checked
// against it, without `placeholderMarkers` only the generic markers are searched, and without
// `postFormats` a post of any format but `standard` fails the import.
// The module imports zod alone, so the repository's API snapshot reads it as source

const legacyIdSchema = z
	.string()
	.regex(/^wp:[a-z_-]+:\d+$/, 'must be a legacy id such as wp:attachment:12')

const albumRootSchema = z
	.object({
		// the slug of the page whose child pages are albums
		page: z.string().min(1),
		// a category of the site that its albums take unless album-editorial.yaml names another
		category: z.string().min(1).optional(),
	})
	.strict()

const articleRootSchema = z.object({ page: z.string().min(1) }).strict()

const regexSchema = z.string().refine((value) => {
	try {
		new RegExp(value, 'i')
		return true
	} catch {
		return false
	}
}, 'must be a valid regular expression')

export const sourceConfigSchema = z
	.object({
		version: z.literal(1),
		tablePrefix: z
			.string()
			.regex(/^\w+$/, 'must hold letters, digits and underscores only')
			.default('wp_'),
		language: z.object({ adapter: z.enum(['qtranslate', 'monolingual']) }).strict(),
		roots: z
			.object({
				albums: z.array(albumRootSchema).default([]),
				articles: z.array(articleRootSchema).default([]),
			})
			.strict()
			.default({ albums: [], articles: [] }),
		// slugs of pages left out of the corpus
		skipPages: z.array(z.string().min(1)).default([]),
		taxonomies: z
			.object({
				// the WordPress taxonomies whose terms are tags and places of the site
				tags: z.array(z.string().min(1)).default([]),
				places: z.array(z.string().min(1)).default([]),
				// a WordPress taxonomy for each dimension of the site, by dimension id
				dimensions: z.record(z.string(), z.string().min(1)).default({}),
			})
			.strict()
			.default({ tags: [], places: [], dimensions: {} }),
		media: z
			.object({
				// the media library plugin: it knows the folder taxonomy, the private rule and the
				// gallery syntax of its folders
				adapter: z.enum(['zu-media', 'wp-media-folder']),
				// the WordPress taxonomy of the folders, when it is not the plugin's own
				taxonomy: z.string().min(1).optional(),
				// a folder whose name matches it (case-insensitive) holds unlisted photos
				privatePattern: regexSchema.optional(),
				// the child folders of a private folder are private too
				inheritPrivacy: z.boolean().optional(),
			})
			.strict()
			.optional(),
		// what each WordPress post format becomes: an article, or skipped and listed in the import
		// report; `standard` is always an article
		postFormats: z
			.record(
				z
					.string()
					.regex(/^[a-z0-9_-]+$/, 'must be the slug of a post format such as video'),
				z.enum(['article', 'skip']),
			)
			.refine(
				(formats) => formats.standard !== 'skip',
				'standard is always an article and cannot be skipped',
			)
			.default({}),
		anchors: z
			.object({
				// the service watermark attachment, which must stay excluded
				watermark: legacyIdSchema.optional(),
				// the dynamic album, which must stay a transform
				dynamicAlbum: legacyIdSchema.optional(),
				// the About page, whose embedded media the decision contract lists
				about: legacyIdSchema.optional(),
			})
			.strict()
			.default({}),
		// texts that mark unfinished copy in the source, searched case-insensitively before publishing
		placeholderMarkers: z.array(z.string().min(1)).default([]),
	})
	.strict()

export type SourceConfig = z.infer<typeof sourceConfigSchema>
export type SourceAnchors = SourceConfig['anchors']
export type MediaConfig = NonNullable<SourceConfig['media']>
