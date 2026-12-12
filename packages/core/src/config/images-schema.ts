import { z } from 'astro/zod'

import { type ImageLocation, imageLocationShape, refineImageLocation } from './image-location.ts'
import { KEBAB_CASE_PATTERN } from './kebab-case.ts'
import * as path from './posix-path.ts'
import { RIGHTS_PATH } from './rights.ts'
import { sha256HexSchema } from './sha256-schema.ts'

// the `images` section of the site's `site.yaml`, fail-closed: the schema rejects dangling
// references, duplicate ids, unordered widths and any `.jpg` output format. It has no version of its
// own: the file's schemaVersion covers it. The site's own data (`rights`, `watermark`) is required,
// but for the two rights fields derived from the site's origin; the rest has the core's defaults

const HTTPS_URL_PATTERN = /^https:\/\//

export const IMAGE_FORMATS = ['avif', 'webp'] as const

export type ImageFormat = (typeof IMAGE_FORMATS)[number]

export const WATERMARK_POSITIONS = [
	'center',
	'bottom-right',
	'bottom-left',
	'top-right',
	'top-left',
	'focal-safe',
] as const

export type WatermarkPosition = (typeof WATERMARK_POSITIONS)[number]

// the config may extend this denylist but never drop an entry from it
export const REQUIRED_DENIED_FIELDS = [
	'GPSLatitude',
	'GPSLongitude',
	'GPSPosition',
	'SerialNumber',
	'SerialNumberFormat',
	'OwnerName',
	'CameraOwnerName',
	'LensSerialNumber',
	'InternalSerialNumber',
	// local source paths
	'PreservedFileName',
	'RawFileName',
	'OriginalRawFileName',
	'DocumentAncestors',
	'History',
	// client and editorial notes
	'Instructions',
	'SpecialInstructions',
	'UserComment',
	'XPComment',
] as const

const kebabSchema = z.string().regex(KEBAB_CASE_PATTERN)
const formatSchema = z.enum(IMAGE_FORMATS)
const qualitySchema = z.number().int().min(1).max(100)

// JSON Schema keyword of a field the core derives when the site leaves it out; the lock, which holds
// the effective config, requires it like a defaulted one
export const DERIVED_FROM_KEYWORD = 'x-derived-from'

const derivedFromOrigin = { [DERIVED_FROM_KEYWORD]: 'origin' }

const rightsSchema = z
	.object({
		copyright: z
			.string()
			.min(1)
			.meta({ description: 'The copyright notice embedded in the XMP of every derivative.' }),
		credit: z.string().min(1).meta({ description: 'The credit line of the XMP.' }),
		licensor: z.string().min(1).meta({ description: 'The licensor named in the XMP.' }),
		source: z
			.string()
			.min(1)
			.optional()
			.meta({
				...derivedFromOrigin,
				description:
					'The source of the XMP; the host of `origin` when left out. A written value keeps an old host in the XMP after a move instead of re-encoding the derivatives.',
			}),
		webStatement: z
			.url()
			.regex(HTTPS_URL_PATTERN, 'webStatement must be an https URL')
			.optional()
			.meta({
				...derivedFromOrigin,
				description:
					'The https URL of the rights statement in the XMP; the `/rights/` page of `origin` when left out. An old URL kept after a move must still serve or redirect to the rights page.',
			}),
		imageId: z
			.string()
			.min(1)
			.meta({ description: 'The image id prefix written into the XMP of each derivative.' }),
	})
	.strict()
	.meta({
		description:
			'The rights the image pipeline embeds in the XMP of every derivative; a change changes `configDigest` and so re-encodes the derivatives.',
	})

type ImageRightsInput = z.infer<typeof rightsSchema>

export type ImageRights = Required<ImageRightsInput>

// the XMP of the derivatives names the site's own origin, so a domain is written once; a written
// value overrides the derivation, e.g. to keep the old URL in the XMP after a move instead of
// re-encoding every derivative
export function deriveImageRights(rights: ImageRightsInput, origin: string): ImageRights {
	return {
		...rights,
		source: rights.source ?? new URL(origin).host,
		webStatement: rights.webStatement ?? new URL(RIGHTS_PATH, origin).href,
	}
}

// the required tags plus GPSAltitude, in the order the digest of today's derivatives was taken
const DEFAULT_DENIED_FIELDS = [
	'GPSLatitude',
	'GPSLongitude',
	'GPSPosition',
	'GPSAltitude',
	...REQUIRED_DENIED_FIELDS.slice(3),
]

const privacySchema = z
	.object({
		// a written list replaces the default whole, so it repeats the required tags
		deniedFields: z
			.array(z.string().min(1))
			.min(1)
			.default(() => [...DEFAULT_DENIED_FIELDS])
			.meta({
				description:
					'The metadata tags stripped from every derivative: GPS, serial numbers, owner names, local paths and editorial notes. A written list replaces the default whole and must keep every required tag.',
			}),
	})
	.strict()
	.superRefine((value, context) => {
		const present = new Set(value.deniedFields)
		for (const required of REQUIRED_DENIED_FIELDS) {
			if (!present.has(required)) {
				context.addIssue({
					code: 'custom',
					message: `privacy.deniedFields must include required tag "${required}"`,
					path: ['deniedFields'],
				})
			}
		}
	})
	.prefault({})
	.meta({ description: 'What the derivatives must not carry.' })

const watermarkAssetSchema = z
	.object({
		id: kebabSchema.meta({
			description: 'The id of the mark, which `watermark.profile.assetId` names.',
		}),
		file: z
			.string()
			.min(1)
			.refine(
				(value) => !path.isAbsolute(value),
				'Watermark file path must be relative to the site root',
			)
			.refine(
				(value) => !value.split(/[\\/]/).includes('..'),
				'Watermark file path must not contain ".." segments',
			)
			.meta({ description: 'The image of the mark, a path relative to the site root.' }),
		sha256: sha256HexSchema.meta({
			description: 'The sha256 of the file, so a changed mark is seen.',
		}),
	})
	.strict()

// reading the external year-organized archive, where a folder gives a master its year
const archiveSchema = z
	.object({
		// directory names matched at any depth under the archive root: a copy inside one never
		// decides the year, which keeps non-authoritative export and cache folders out. Each entry
		// is a single name with no separators or surrounding spaces, or it would never match
		ignoreDirs: z
			.array(
				z
					.string()
					.min(1)
					.refine(
						(name) =>
							name === name.trim() &&
							!name.includes('/') &&
							!name.includes('\\') &&
							name !== '.' &&
							name !== '..',
						{
							message:
								'archive.ignoreDirs entries must be a single directory name (no path separators, no surrounding whitespace, not "." or "..")',
						},
					),
			)
			.default([])
			.meta({
				description:
					'Directory names, matched at any depth under the archive, whose copies never decide the year of a master, such as export and cache folders.',
			}),
	})
	.strict()
	.default({ ignoreDirs: [] })
	.meta({ description: 'How the image commands read the year-organized archive of masters.' })

const ladderQualitySchema = z
	.object({
		upTo: z.number().int().positive().optional().meta({
			description:
				'The largest width in px the band applies to; the last band leaves it out and takes every wider derivative.',
		}),
		avif: qualitySchema.meta({ description: 'The AVIF quality of the band, 1 to 100.' }),
		webp: qualitySchema.meta({ description: 'The WebP quality of the band, 1 to 100.' }),
	})
	.strict()

const ladderSchema = z
	.object({
		widths: z
			.array(z.number().int().positive())
			.min(1)
			.default(() => [200, 400, 800, 1200, 1600])
			.meta({ description: 'The widths of the derivatives in px, strictly ascending.' }),
		native: z
			.object({
				enabled: z.boolean().default(true).meta({
					description: 'Whether a photo also gets a derivative at its native size.',
				}),
				maxLongSide: z.number().int().positive().default(2000).meta({
					description:
						'The cap in px of the long side of the native derivative; at least the largest width.',
				}),
			})
			.strict()
			.prefault({})
			.meta({ description: 'The derivative at the native size of the master.' }),
		quality: z
			.array(ladderQualitySchema)
			.min(1)
			.default(() => [
				{ upTo: 800, avif: 50, webp: 72 },
				{ avif: 55, webp: 78 },
			])
			.meta({
				description:
					'The encoding quality by width: bands with ascending `upTo`, the last one without it.',
			}),
	})
	.strict()
	.prefault({})
	.meta({ description: 'The width ladder of the derivatives.' })

const ladderWatermarkProfileSchema = z
	.object({
		// the manifest records `none` for an unmarked derivative
		id: kebabSchema
			.refine(
				(value) => value !== 'none',
				'watermark profile id "none" is reserved for unmarked derivatives',
			)
			.meta({
				description:
					'The id of the profile the manifest records for a marked derivative; `none` is reserved for an unmarked one.',
			}),
		assetId: kebabSchema.meta({ description: 'The `id` of the mark in `watermark.assets`.' }),
		scale: z.number().gt(0).lte(1).meta({
			description: 'The width of the mark as a share of the derivative, above 0 up to 1.',
		}),
		minPx: z
			.number()
			.int()
			.positive()
			.meta({ description: 'The smallest width of the mark in px.' }),
		maxPx: z
			.number()
			.int()
			.positive()
			.meta({ description: 'The largest width of the mark in px; at least `minPx`.' }),
		position: z.enum(WATERMARK_POSITIONS).meta({
			description:
				'Where the mark sits; `focal-safe` keeps it off the focal point of the photo.',
		}),
		inset: z
			.number()
			.int()
			.min(0)
			.meta({ description: 'The distance of the mark from the edges in px.' }),
		// composeWatermark scales the mark's alpha by a byte, so an opacity that rounds to 0 hides it
		opacity: z
			.number()
			.max(1)
			.refine(
				(value) => Math.round(value * 255) >= 1,
				'watermark opacity must leave the mark visible',
			)
			.meta({
				description:
					'The opacity of the mark, up to 1; one that rounds to an invisible mark fails.',
			}),
	})
	.strict()
	.meta({ description: 'How the mark is placed on a derivative.' })

// derivatives are served by the site itself unless the config names an external origin; the default
// path depends on whether an origin is written, which a field default cannot see. The literal stays
// inside the function: the API snapshot fingerprints a transform by its source
function withDefaultLocation<T extends ImageLocation>(value: T): T {
	return value.publicOrigin === undefined && value.publicPath === undefined
		? { ...value, publicPath: '/media' }
		: value
}

export const imageConfigSchema = z
	.object({
		...imageLocationShape,
		formats: z
			.array(formatSchema)
			.min(1)
			.default((): ImageFormat[] => ['avif', 'webp'])
			.meta({
				description:
					'The output formats of the derivatives, each once; JPEG is never an output.',
			}),
		ladder: ladderSchema,
		rights: rightsSchema,
		privacy: privacySchema,
		watermark: z
			.object({
				aboveWidth: z.number().int().positive().meta({
					description:
						'Only a derivative wider than this many px gets the mark; some width of the ladder must exceed it.',
				}),
				assets: z
					.array(watermarkAssetSchema)
					.min(1)
					.meta({ description: 'The marks; exactly one, the one the profile names.' }),
				profile: ladderWatermarkProfileSchema,
			})
			.strict()
			.meta({ description: 'The watermark of the larger derivatives.' }),
		archive: archiveSchema,
	})
	.strict()
	.transform(withDefaultLocation)
	.superRefine(refineImageLocation)
	.superRefine((value, context) => {
		const { widths, native, quality } = value.ladder
		if (new Set(value.formats).size !== value.formats.length) {
			context.addIssue({
				code: 'custom',
				message: 'formats must be unique',
				path: ['formats'],
			})
		}
		for (let index = 1; index < widths.length; index += 1) {
			if (widths[index]! <= widths[index - 1]!) {
				context.addIssue({
					code: 'custom',
					message: 'ladder.widths must be strictly ascending and unique',
					path: ['ladder', 'widths'],
				})
				break
			}
		}
		if (native.maxLongSide < widths[widths.length - 1]!) {
			context.addIssue({
				code: 'custom',
				message: 'ladder.native.maxLongSide must cover the largest width',
				path: ['ladder', 'native', 'maxLongSide'],
			})
		}
		for (let index = 0; index < quality.length; index += 1) {
			const band = quality[index]!
			if (index === quality.length - 1 ? band.upTo !== undefined : band.upTo === undefined) {
				context.addIssue({
					code: 'custom',
					message: 'only the final quality band must omit upTo',
					path: ['ladder', 'quality', index, 'upTo'],
				})
			}
			if (index > 0 && band.upTo !== undefined && band.upTo <= quality[index - 1]!.upTo!) {
				context.addIssue({
					code: 'custom',
					message: 'quality bands must be strictly ascending',
					path: ['ladder', 'quality', index, 'upTo'],
				})
			}
		}
		const assetIds = value.watermark.assets.map((asset) => asset.id)
		if (
			new Set(assetIds).size !== assetIds.length ||
			assetIds.length !== 1 ||
			assetIds[0] !== value.watermark.profile.assetId
		) {
			context.addIssue({
				code: 'custom',
				message: 'watermark must have exactly one referenced asset',
				path: ['watermark', 'assets'],
			})
		}
		if (value.watermark.profile.maxPx < value.watermark.profile.minPx) {
			context.addIssue({
				code: 'custom',
				message: 'watermark.profile.maxPx must be >= minPx',
				path: ['watermark', 'profile', 'maxPx'],
			})
		}
		if (
			Math.max(...widths, ...(native.enabled ? [native.maxLongSide] : [])) <=
			value.watermark.aboveWidth
		) {
			context.addIssue({
				code: 'custom',
				message: 'watermark threshold is unreachable',
				path: ['watermark', 'aboveWidth'],
			})
		}
	})
	.meta({
		description:
			'The image pipeline: the formats, widths and quality of the derivatives, where they are served from, and the rights, privacy and watermark of each. Every field the encoding reads enters `configDigest`, so changing one re-encodes the derivatives.',
	})

// the effective config, its rights derived (the root of siteSchema derives them from `origin`)
export type ImageConfig = Omit<z.infer<typeof imageConfigSchema>, 'rights'> & {
	rights: ImageRights
}
