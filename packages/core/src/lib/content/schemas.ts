import { z } from 'astro/zod'

import { KEBAB_CASE_PATTERN } from '../../config/kebab-case.ts'
import { type Locale, localeCodeSchema } from '../../config/locale-schema.ts'
import { type LocalizedText, localizedText } from '../../config/localized-text.ts'
import { sha256HexSchema } from '../../config/sha256-schema.ts'
import { ALBUM_LAYOUTS } from '../../config/variants.ts'

export { type Locale, localeCodeSchema, type LocalizedText, sha256HexSchema }

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/
// capture date is `YYYY` or `YYYY-MM` only: the year comes from the archive folder, and day, time
// and timezone are deliberately not recorded
const PARTIAL_CAPTURED_AT_PATTERN = /^\d{4}(?:-(?:0[1-9]|1[0-2]))?$/
const HEX_COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/

function isValidIsoDate(value: string): boolean {
	if (!ISO_DATE_PATTERN.test(value)) return false
	const parsed = new Date(value)
	if (Number.isNaN(parsed.valueOf())) return false
	if (value.length === 10) return parsed.toISOString().slice(0, 10) === value
	const canonical = value.includes('.') ? value : value.replace(/Z$/, '.000Z')
	return parsed.toISOString() === canonical
}

export const statusSchema = z.enum(['draft', 'published'])
// an id in kebab case, the form of every content id
export const kebabIdSchema = z.string().regex(KEBAB_CASE_PATTERN)
// an unquoted `YYYY-MM-DD` parses to a string in the `yaml` package but to a `Date` in Astro's
// loader (js-yaml, YAML 1.1 timestamps); both normalize to one canonical string so a single schema
// serves both readers without touching the file
export const isoDateSchema = z
	.union([z.string(), z.date()])
	.superRefine((value, context) => {
		if (value instanceof Date) {
			if (Number.isNaN(value.valueOf())) {
				context.addIssue({ code: 'custom', message: 'Invalid date' })
			}
			return
		}
		if (!isValidIsoDate(value)) {
			context.addIssue({ code: 'custom', message: 'Invalid ISO date or datetime' })
		}
	})
	.transform((value) => {
		if (value instanceof Date) {
			const iso = value.toISOString()
			return iso.endsWith('T00:00:00.000Z') ? iso.slice(0, 10) : iso
		}
		return value.length === 10 ? value : new Date(value).toISOString()
	})
// only for the photo's `capturedAt`; `publishedAt` keeps requiring a full date or datetime
export const partialCapturedAtSchema = z
	.string()
	.regex(PARTIAL_CAPTURED_AT_PATTERN, 'capturedAt must be YYYY or YYYY-MM')

// editorial crop focus in percent (docs/blocks/gallery.md, "Focal point"), center when absent; it
// lives on the photo record rather than the generated manifest and steers every fixed-ratio crop
export const focalPointSchema = z
	.object({
		x: z.number().min(0).max(100).meta({
			description: 'The horizontal position of the focus in percent from the left.',
		}),
		y: z
			.number()
			.min(0)
			.max(100)
			.meta({ description: 'The vertical position of the focus in percent from the top.' }),
	})
	.strict()

// pixel-master identity: WordPress-era content carries `legacyId`, a new master its byte `sha256`
// plus `master`, a bare basename because the resolver owns the year-organized layout under
// mastersRoot and Git content must not carry paths; at most one identity per record
export const sourceIdentityFields = {
	legacyId: z.string().min(1).optional().meta({
		description:
			'The id of the master in an imported legacy library; excludes `sha256` and `master`.',
	}),
	sha256: sha256HexSchema
		.optional()
		.meta({ description: 'The sha256 of the bytes of the master; written with `master`.' }),
	master: z
		.string()
		.min(1)
		.regex(/^[^/\\]+$/)
		.optional()
		.meta({
			description:
				'The file name of the master, without a path: the image commands find it under the masters directory or the archive. Written with `sha256`.',
		}),
} as const

export function refineSourceIdentity(
	value: { legacyId?: string; sha256?: string; master?: string },
	context: z.RefinementCtx,
): void {
	if (
		value.legacyId !== undefined &&
		(value.sha256 !== undefined || value.master !== undefined)
	) {
		context.addIssue({
			code: 'custom',
			message: 'legacyId is mutually exclusive with sha256/master',
			path: ['legacyId'],
		})
	}
	if ((value.sha256 !== undefined) !== (value.master !== undefined)) {
		context.addIssue({
			code: 'custom',
			message: 'sha256 and master must be provided together',
			path: [value.sha256 === undefined ? 'sha256' : 'master'],
		})
	}
}

// the legacy id of a photo's source identity, if it has one
export function sourceLegacyId(
	value: { legacyId?: string } | undefined | null,
): string | undefined {
	return value?.legacyId ?? undefined
}

// standalone parser of a master's flat identity for image CLIs (colormode/build) that read a photo's
// identity in isolation. NOT strict: it accepts the whole photo record and drops extra keys, keeping
// only `legacyId`/`sha256`/`master`; `refineSourceIdentity` still rejects a mixed/unpaired shape
// (fail-closed).
export const sourceIdentitySchema = z.object(sourceIdentityFields).superRefine(refineSourceIdentity)
export type SourceIdentity = z.infer<typeof sourceIdentitySchema>

// the identity a new master must carry; add-album's `buildNewSource` writes exactly this pair
export const newSourceSchema = z
	.object({
		sha256: sha256HexSchema,
		master: z
			.string()
			.min(1)
			.regex(/^[^/\\]+$/),
	})
	.strict()
export type NewSource = z.infer<typeof newSourceSchema>

const moreDocsTargetSchema = z
	.object({
		kind: z.enum(['article', 'course', 'page']).meta({
			description: 'The collection of the target; `course` needs the courses module.',
		}),
		slug: kebabIdSchema.meta({ description: 'The slug of the target document.' }),
	})
	.strict()

export const moreDocsFrontmatterSchema = z
	.union([
		z.literal('off'),
		z
			.object({
				docs: z
					.array(moreDocsTargetSchema)
					.min(1)
					.meta({ description: 'The documents the block shows first, each once.' }),
			})
			.strict()
			.superRefine((value, context) => {
				const seen = new Set<string>()
				for (const [index, item] of value.docs.entries()) {
					const key = `${item.kind}:${item.slug}`
					if (seen.has(key))
						context.addIssue({
							code: 'custom',
							path: ['docs', index],
							message: 'moreDocs docs must be unique',
						})
					seen.add(key)
				}
			}),
	])
	.meta({
		description:
			'The more-documents block under this document: `off` to leave it out, or the documents it names; the site config of its kind sets the look and the siblings.',
	})

export const mediaDescriptorSchema = z
	.object({
		assetKey: kebabIdSchema.meta({ description: 'The key of the image in the manifest.' }),
		width: z.number().int().positive().meta({ description: 'The width of the master in px.' }),
		height: z
			.number()
			.int()
			.positive()
			.meta({ description: 'The height of the master in px.' }),
		dominantColor: z
			.string()
			.regex(HEX_COLOR_PATTERN)
			.meta({ description: 'The dominant color, `#rrggbb`.' }),
		derivatives: z
			.object({
				widths: z
					.array(z.number().int().positive())
					.min(1)
					.meta({ description: 'The widths, strictly ascending.' }),
				formats: z
					.array(z.enum(['avif', 'webp', 'jpg']))
					.min(1)
					.meta({ description: 'The formats, each once.' }),
			})
			.strict()
			.meta({ description: 'The derivatives of the image.' }),
	})
	.strict()
	.superRefine((value, context) => {
		if (new Set(value.derivatives.widths).size !== value.derivatives.widths.length) {
			context.addIssue({
				code: 'custom',
				message: 'Derivative widths must be unique',
				path: ['derivatives', 'widths'],
			})
		}
		if (
			value.derivatives.widths.some(
				(width, index) => index > 0 && width <= value.derivatives.widths[index - 1]!,
			)
		) {
			context.addIssue({
				code: 'custom',
				message: 'Derivative widths must be strictly ascending',
				path: ['derivatives', 'widths'],
			})
		}
		if (new Set(value.derivatives.formats).size !== value.derivatives.formats.length) {
			context.addIssue({
				code: 'custom',
				message: 'Derivative formats must be unique',
				path: ['derivatives', 'formats'],
			})
		}
	})

// the localized data schemas are built from the site's `content.locales` (its lock): a text has
// exactly the active locales, so a one-locale site writes one text per field

// the schema of a photo record for the site's locales
export const photoSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			title: localizedText(locales, { required: true }).meta({
				description:
					'The title of the photo in each locale of `content.locales`, never blank.',
			}),
			description: localizedText(locales)
				.optional()
				.meta({ description: 'The text of the photo page in each locale.' }),
			caption: localizedText(locales)
				.optional()
				.meta({ description: 'A short caption in each locale, shown in the viewer.' }),
			alt: localizedText(locales).optional().meta({
				description:
					'The alt text in each locale; when left out, the title, with the first sentence of the description when there is one.',
			}),
			status: statusSchema.meta({
				description:
					'`draft` keeps the photo out of the build; `published` needs `publishedAt`.',
			}),
			placeId: kebabIdSchema.optional().meta({
				description: 'The id of the place of the taxonomy where the photo was taken.',
			}),
			capturedAt: partialCapturedAtSchema
				.optional()
				.meta({ description: 'When the photo was taken, `YYYY` or `YYYY-MM`.' }),
			publishedAt: isoDateSchema.optional().meta({
				description:
					'When the photo was published, an ISO date or datetime; required once it is `published`.',
			}),
			colorMode: z.enum(['color', 'black-and-white']).optional().meta({
				description:
					'Whether the photo is in color or black and white; `astrum-scena images colormode` writes it from the master.',
			}),
			// the build resolver merges it with the manifest entry, which stays the source of files
			focalPoint: focalPointSchema.optional().meta({
				description:
					'The point every fixed-ratio crop keeps in view; the center when left out.',
			}),
			favorite: z.boolean().default(false).meta({
				description:
					'A favorite photo, which the footer grid of `footer.recentWorks` favors.',
			}),
			// independent visibility axis (ADR-0010): an unlisted photo is published and embeddable but
			// left out of portfolio grids (the legacy `_private` tag); no `.default`, so re-serialized
			// records do not gain `unlisted: false`
			unlisted: z.boolean().optional().meta({
				description:
					'A published photo left out of the Portfolio grids; its page and embeds stay.',
			}),
			tags: z.array(kebabIdSchema).default([]).meta({
				description: 'The ids of its tags of the taxonomy, each once.',
			}),
			// values of the site's `content.taxonomy.dimensions` by dimension id; which dimensions and
			// values exist is the integrity check's to report, since it holds their dictionaries
			dimensions: z.record(kebabIdSchema, z.array(kebabIdSchema)).optional().meta({
				description:
					'Its values of each dimension of `content.taxonomy.dimensions`, by dimension id, each value once.',
			}),
			media: mediaDescriptorSchema.optional().meta({
				description:
					'The image data the image pipeline records; the site does not write it.',
			}),
			...sourceIdentityFields,
		})
		.strict()
		.superRefine((value, context) => {
			refineSourceIdentity(value, context)
			// `colorMode` is not required here: it is auto-detected from pixels when not authored and
			// must not block publication (ADR-0010/ADR-0012)
			if (value.status === 'published' && !value.publishedAt) {
				context.addIssue({
					code: 'custom',
					message: 'Published photo requires publishedAt',
					path: ['publishedAt'],
				})
			}
			if (new Set(value.tags).size !== value.tags.length) {
				context.addIssue({
					code: 'custom',
					message: 'Photo tags must be unique',
					path: ['tags'],
				})
			}
			for (const [dimension, ids] of Object.entries(value.dimensions ?? {}))
				ids.forEach((id, index) => {
					if (ids.indexOf(id) !== index)
						context.addIssue({
							code: 'custom',
							message: `repeats "${id}"`,
							path: ['dimensions', dimension, index],
						})
				})
		})
		.meta({
			description:
				'A photo, `src/content/photos/<id>.yaml`: its texts per locale, taxonomy and the identity of its master.',
		})

// a value of one of the site's taxonomy enumerations (`content.taxonomy` of its lock); another value
// fails with the list
const enumerationOf = (values: readonly string[], name: string) =>
	z.enum(values, {
		error: (issue) =>
			`${typeof issue.input === 'string' ? JSON.stringify(issue.input) : `a value of type ${issue.input === null ? 'null' : Array.isArray(issue.input) ? 'array' : typeof issue.input}`} is not one of content.taxonomy.${name} [${values.join(', ')}]`,
	})

// `categories` is the site's `content.taxonomy.categories`
export const albumSchemaFor = (locales: readonly Locale[], categories: readonly string[]) =>
	z
		.object({
			category: enumerationOf(categories, 'categories').meta({
				description: 'One of `content.taxonomy.categories`.',
			}),
			title: localizedText(locales, { required: true }).meta({
				description: 'The title of the album in each locale, never blank.',
			}),
			description: localizedText(locales).meta({
				description: 'The text of the album page in each locale.',
			}),
			// card excerpt for the Portfolio index `details` mode; when absent or empty in a locale it
			// is derived from description in whole sentences, like document excerpts
			excerpt: localizedText(locales).optional().meta({
				description:
					'The card text of the Portfolio index in each locale; whole sentences of the description when left out or empty.',
			}), // overrides the site default `album.layout`; the modes' numeric settings stay shared in
			// site.yaml instead of being copied per album
			layout: z.enum(ALBUM_LAYOUTS).optional().meta({
				description:
					'The layout of this album, over `album.layout` of `site.yaml`; the settings of each layout stay in `site.yaml`.',
			}),
			status: statusSchema.meta({ description: '`draft` keeps the album out of the build.' }),
			coverId: kebabIdSchema.meta({
				description: 'The id of its cover photo, one of `photoIds`.',
			}),
			photoIds: z
				.array(kebabIdSchema)
				.min(1)
				.meta({ description: 'The ids of its photos in order, each once.' }), // see the photo's `unlisted`
			unlisted: z.boolean().optional().meta({
				description: 'A published album left out of the Portfolio index; its page stays.',
			}),
			...sourceIdentityFields,
		})
		.strict()
		.superRefine((value, context) => {
			refineSourceIdentity(value, context)
			if (new Set(value.photoIds).size !== value.photoIds.length) {
				context.addIssue({
					code: 'custom',
					message: 'Album photoIds must be unique',
					path: ['photoIds'],
				})
			}
			if (!value.photoIds.includes(value.coverId)) {
				context.addIssue({
					code: 'custom',
					message: 'Album coverId must be included in photoIds',
					path: ['coverId'],
				})
			}
		})
		.meta({
			description:
				'An album, `src/content/albums/<id>.yaml`: its texts per locale, category and photos.',
		})

export const localizedDocumentBaseSchema = z
	.object({
		translationKey: kebabIdSchema.meta({
			description:
				'The key shared by the translations of one document, the first part of its file name `<translation-key>.<locale>.md`.',
		}),
		locale: localeCodeSchema.meta({
			description:
				'The locale of this file, one of `content.locales`; matches its file name.',
		}),
		slug: kebabIdSchema.meta({
			description: 'The last path segment of its URL, the same in every locale.',
		}),
		title: z.string().trim().min(1).meta({ description: 'The title, never blank.' }),
		excerpt: z
			.string()
			.optional()
			.meta({ description: 'The card text; whole sentences of the body when left out.' }),
		status: statusSchema.meta({
			description:
				'`draft` keeps the document out of the build; the same in every locale. A published article needs `publishedAt` on its reference locale.',
		}),
		// an unlisted document keeps its route but is left out of indexes (ADR-0010);
		// reference-locale only (ADR-0013), which integrity enforces since a per-file schema cannot
		// see the pair
		unlisted: z.boolean().optional().meta({
			description:
				'A published document left out of the indexes; its route stays. On the reference locale only.',
		}),
		moreDocs: moreDocsFrontmatterSchema.optional(),
		...sourceIdentityFields,
		// a photo id whose media and alt resolve from the manifest and `photos`, as for an album
		// cover; reference-locale only (ADR-0013), enforced by integrity and banner build-data
		coverId: kebabIdSchema
			.optional()
			.meta({ description: 'The id of its cover photo; on the reference locale only.' }), // staleness marker on translations: sha256 of the reference-locale body at translation
		// time; integrity forbids it on the reference locale
		translatedFromDigest: sha256HexSchema.optional().meta({
			description:
				'On a translation only: the digest of the reference body it was translated from, which `astrum-scena content translation-marker` writes and compares.',
		}),
	})
	.strict()

// the frontmatter schema of an article, one file per locale
export const articleSchema = localizedDocumentBaseSchema
	.extend({
		publishedAt: isoDateSchema.optional().meta({
			description:
				'The publication date, an ISO date or datetime; on the reference locale only, where a published article requires it.',
		}),
	})
	.strict() // "published needs publishedAt" is checked by pair-level integrity on the reference locale
	// (ADR-0013), because a translation file must not carry `publishedAt` at all
	.superRefine(refineSourceIdentity)
	.meta({
		description:
			'An article, `src/content/articles/<translation-key>.<locale>.md` or `.mdx`: one file per locale.',
	})

// courses are a collection of their own (src/modules/courses), not a kind of page
export const pageSchema = localizedDocumentBaseSchema
	.extend({
		// optional for pages
		publishedAt: isoDateSchema.optional().meta({
			description:
				'The publication date, an ISO date or datetime; optional for pages, on the reference locale only.',
		}),
	})
	.strict()
	.superRefine(refineSourceIdentity)
	.meta({
		description:
			'A page, `src/content/pages/<translation-key>.<locale>.md` or `.mdx`, served at `/{locale}/<slug>/`, or at `/<slug>/` with `addresses.localePrefix: false`; its slug may not take a segment of the core or of an enabled module.',
	})

// legal texts (`src/content/legal/<key>.<locale>.md`, e.g. the /rights/ page): rendered by their own
// route, outside [slug] routing, /status/, translation and factcheck
export const legalSchema = z
	.object({
		title: z
			.string()
			.trim()
			.min(1)
			.meta({ description: 'The title of the text, never blank.' }),
	})
	.strict()
	.meta({
		description:
			'A legal text, `src/content/legal/<key>.<locale>.md`, such as the `/rights/` page, rendered by its own route outside translation and the fact-check.',
	})

export const categorySchemaFor = (locales: readonly Locale[], categories: readonly string[]) =>
	z
		.object({
			id: enumerationOf(categories, 'categories').meta({
				description: 'One of `content.taxonomy.categories`.',
			}),
			label: localizedText(locales, { required: true }).meta({
				description: 'The name of the category in each locale.',
			}),
		})
		.strict()

// `kinds` is the site's `content.taxonomy.placeKinds`, from the root of the hierarchy down
export const placeSchemaFor = (locales: readonly Locale[], kinds: readonly string[]) =>
	z
		.object({
			id: kebabIdSchema.meta({ description: 'The id a photo names in `placeId`.' }),
			name: localizedText(locales, { required: true }).meta({
				description: 'The name of the place in each locale.',
			}),
			kind: enumerationOf(kinds, 'placeKinds').meta({
				description: 'One of `content.taxonomy.placeKinds`.',
			}),
			parentId: kebabIdSchema.optional().meta({
				description:
					'The id of the enclosing place, of a higher kind; the first kind has none, every other kind needs one.',
			}),
		})
		.strict()

export const tagSchemaFor = (locales: readonly Locale[], kinds: readonly string[]) =>
	z
		.object({
			id: kebabIdSchema.meta({ description: 'The id a photo names in `tags`.' }),
			label: localizedText(locales, { required: true }).meta({
				description: 'The name of the tag in each locale.',
			}),
			kind: enumerationOf(kinds, 'tagKinds').meta({
				description: 'One of `content.taxonomy.tagKinds`.',
			}),
		})
		.strict()

// the labels of exactly the declared categories: an undeclared id fails on its own, a declared one
// without a label here
export const categoriesConfigSchemaFor = (
	locales: readonly Locale[],
	categories: readonly string[],
) =>
	z
		.object({
			schemaVersion: z.literal(2).meta({
				description:
					'The version of the file format; the core rejects a missing or unsupported one.',
			}),
			categories: z.array(categorySchemaFor(locales, categories)).meta({
				description: 'A label for exactly each id of `content.taxonomy.categories`.',
			}),
		})
		.strict()
		.superRefine((value, context) => {
			const listed = new Set(value.categories.map((category) => category.id))
			for (const id of categories)
				if (!listed.has(id))
					context.addIssue({
						code: 'custom',
						path: ['categories'],
						message: `missing "${id}" of content.taxonomy.categories [${categories.join(', ')}]`,
					})
		})
		.meta({ description: 'The labels of the album categories.' })

// a kind's rank is its position in `kinds`: the first kind has no parent, any other kind has one of a
// strictly lower rank; an unknown parent is the integrity check's to report
export const placesConfigSchemaFor = (locales: readonly Locale[], kinds: readonly string[]) =>
	z
		.object({
			schemaVersion: z.literal(2).meta({
				description:
					'The version of the file format; the core rejects a missing or unsupported one.',
			}),
			places: z
				.array(placeSchemaFor(locales, kinds))
				.superRefine((places, context) => {
					const byId = new Map(places.map((place) => [place.id, place]))
					const list = `content.taxonomy.placeKinds [${kinds.join(', ')}]`
					places.forEach((place, index) => {
						const rank = kinds.indexOf(place.kind)
						const issue = (message: string) =>
							context.addIssue({
								code: 'custom',
								path: [index, 'parentId'],
								message: `${message} (${list})`,
							})
						if (rank === 0) {
							if (place.parentId !== undefined)
								issue(
									`a ${place.kind} place, the root of the hierarchy, has no parentId`,
								)
							return
						}
						if (place.parentId === undefined) {
							issue(`a ${place.kind} place requires a parentId`)
							return
						}
						const parent = byId.get(place.parentId)
						if (parent && kinds.indexOf(parent.kind) >= rank)
							issue(
								`parent "${parent.id}" (${parent.kind}) must be higher in the hierarchy than a ${place.kind}`,
							)
					})
				})
				.meta({
					description:
						'The places, a hierarchy from the first kind of `content.taxonomy.placeKinds` down.',
				}),
		})
		.strict()
		.meta({ description: 'The places a photo is taken at.' })

export const tagsConfigSchemaFor = (locales: readonly Locale[], kinds: readonly string[]) =>
	z
		.object({
			schemaVersion: z.literal(2).meta({
				description:
					'The version of the file format; the core rejects a missing or unsupported one.',
			}),
			tags: z.array(tagSchemaFor(locales, kinds)).meta({ description: 'The tags.' }),
		})
		.strict()
		.meta({ description: 'The tags of the photos.' })

export const dimensionValueSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			id: kebabIdSchema.meta({
				description: 'The id a photo names under `dimensions.<dimension>`.',
			}),
			label: localizedText(locales, { required: true }).meta({
				description: 'The name of the value in each locale.',
			}),
		})
		.strict()

// the flat dictionary of a dimension of `content.taxonomy.dimensions`, `src/content/config/<id>.yaml`:
// its values under the dimension's own id, each id once
export const dimensionConfigSchemaFor = (locales: readonly Locale[], dimension: string) =>
	z
		.object({
			schemaVersion: z.literal(1).meta({
				description:
					'The version of the file format; the core rejects a missing or unsupported one.',
			}),
			[dimension]: z
				.array(dimensionValueSchemaFor(locales))
				.superRefine((values, context) => {
					const ids = values.map((value) => value.id)
					ids.forEach((id, index) => {
						if (ids.indexOf(id) !== index)
							context.addIssue({
								code: 'custom',
								path: [index, 'id'],
								message: `repeats "${id}"`,
							})
					})
				})
				.meta({
					description: 'The values of the dimension, under its own id, each id once.',
				}),
		})
		.strict()
		.meta({
			description:
				'The values of one dimension of `content.taxonomy.dimensions`, `src/content/config/<id>.yaml`.',
		})

export const featuredInlineCopySchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			title: localizedText(locales, { required: true }).meta({
				description: 'The heading of the slide in each locale.',
			}),
			description: localizedText(locales, { required: true }).meta({
				description: 'The text of the slide in each locale.',
			}),
		})
		.strict()

export const featuredItemSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			id: kebabIdSchema.meta({ description: 'The id of the slide, unique in the file.' }),
			align: z
				.enum(['left', 'right'])
				.meta({ description: 'The side the text of the slide sits on.' }),
			target: z
				.object({
					collection: z
						.enum(['albums', 'articles', 'pages'])
						.meta({ description: 'The collection of the target.' }),
					slug: kebabIdSchema.meta({
						description: 'The id of the album or the slug of the document.',
					}),
					linkKind: z.enum(['album', 'page']).meta({
						description:
							'The call to action: `album` for an album target, `page` for a document.',
					}),
				})
				.strict()
				.meta({ description: 'What the slide links to.' }),
			copySource: z.enum(['target', 'media', 'inline']).meta({
				description:
					'Where the slide text comes from: the target, the photo, or `copy` written here.',
			}),
			// slide copy written in home.yaml regardless of the target type; required exactly when
			// `copySource: inline`
			copy: featuredInlineCopySchemaFor(locales).optional().meta({
				description: 'The slide text, required exactly with `copySource: inline`.',
			}),
			// `target` takes the album's `coverId`, or the document's reference-locale `coverId`
			// (ADR-0013); a document without one fails at build time
			mediaSource: z
				.union([
					z.literal('target'),
					z
						.object({
							photoSlug: kebabIdSchema.meta({ description: 'The id of the photo.' }),
						})
						.strict(),
				])
				.meta({
					description:
						"The photo of the slide: `target`, the target's cover, or a photo of its own.",
				}),
		})
		.strict()
		.superRefine((value, context) => {
			if (value.copySource === 'inline') {
				if (!value.copy) {
					context.addIssue({
						code: 'custom',
						message: 'Inline copySource requires an inline copy block',
						path: ['copy'],
					})
				}
			} else if (value.copy) {
				context.addIssue({
					code: 'custom',
					message: 'copy is only allowed with copySource: inline',
					path: ['copy'],
				})
			}
			if (value.target.collection === 'albums') {
				if (value.target.linkKind !== 'album') {
					context.addIssue({
						code: 'custom',
						message: 'Album target requires album linkKind',
						path: ['target', 'linkKind'],
					})
				}
				return
			}
			if (value.target.linkKind !== 'page') {
				context.addIssue({
					code: 'custom',
					message: 'Article/page target requires page linkKind',
					path: ['target', 'linkKind'],
				})
			}
		})

export const featuredConfigSchemaFor = (locales: readonly Locale[]) =>
	z
		.object({
			schemaVersion: z.literal(2).meta({
				description:
					'The version of the file format; the core rejects a missing or unsupported one.',
			}),
			slides: z
				.array(featuredItemSchemaFor(locales))
				.min(1)
				.meta({ description: 'The slides in order, each id once.' }),
		})
		.strict()
		.superRefine((value, context) => {
			const ids = value.slides.map((slide) => slide.id)
			if (new Set(ids).size !== ids.length) {
				context.addIssue({
					code: 'custom',
					message: 'Featured slide IDs must be unique',
					path: ['slides'],
				})
			}
		})
		.meta({ description: 'The slides of the home page slider.' })

export type AlbumSchema = ReturnType<typeof albumSchemaFor>
export type PhotoSchema = ReturnType<typeof photoSchemaFor>

export type AlbumData = z.infer<AlbumSchema>
export type ArticleData = z.infer<typeof articleSchema>
export type Category = z.infer<ReturnType<typeof categorySchemaFor>>
export type DimensionValue = z.infer<ReturnType<typeof dimensionValueSchemaFor>>
export type FeaturedConfig = z.infer<ReturnType<typeof featuredConfigSchemaFor>>
export type FeaturedInlineCopy = z.infer<ReturnType<typeof featuredInlineCopySchemaFor>>
export type FocalPoint = z.infer<typeof focalPointSchema>
export type MediaDescriptor = z.infer<typeof mediaDescriptorSchema>
export type PageData = z.infer<typeof pageSchema>
export type PhotoData = z.infer<PhotoSchema>
export type Place = z.infer<ReturnType<typeof placeSchemaFor>>
export type Tag = z.infer<ReturnType<typeof tagSchemaFor>>
