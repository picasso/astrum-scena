import { createHash } from 'node:crypto'

import type { ImageConfig } from '../../../config/images-schema.ts'
import { loadSiteSection } from '../../../config/loader.ts'
import { canonicalStringify } from '../canonical.ts'

// the schema is a section of site-schema.ts in config/, which lib depends on and never the reverse
export * from '../../../config/images-schema.ts'

// the only reader of the site's image config, a slice of the site.yaml tree; the site root is an
// argument, never cwd
export function loadImageConfig(siteRoot: string): ImageConfig {
	return loadSiteSection(siteRoot, 'images')
}

// the digest hashes a projection the core defines, not the config's shape, so moving or renaming a
// field or adding one outside the projection keeps every derivative. Changing the projection's
// fields or layout changes every digest: it needs a new IMAGE_DIGEST_VERSION, a breaking release
// and an entry in UPGRADING.md. Version 2 projects only the fields encoding reads, so a field that
// changes no byte of a derivative (where the derivatives are served) never makes a release stale.
export const IMAGE_DIGEST_VERSION = 2

// a leaf is `true` for the config value of the same key or a number written as is; an array holds
// the projection of each element
type DigestProjection = { readonly [key: string]: DigestProjectionNode }
type DigestProjectionNode = true | number | DigestProjection | readonly [DigestProjection]

export const IMAGE_DIGEST_PROJECTION = {
	formats: true,
	ladder: {
		widths: true,
		native: { enabled: true, maxLongSide: true },
		quality: [{ upTo: true, avif: true, webp: true }],
	},
	rights: {
		copyright: true,
		credit: true,
		licensor: true,
		source: true,
		webStatement: true,
		imageId: true,
	},
	privacy: { deniedFields: true },
	watermark: {
		aboveWidth: true,
		assets: [{ id: true, file: true, sha256: true }],
		profile: {
			id: true,
			assetId: true,
			scale: true,
			minPx: true,
			maxPx: true,
			position: true,
			inset: true,
			opacity: true,
		},
	},
} as const satisfies DigestProjection

// config fields that never reach the digest; each is listed by its dotted path, `[]` for an
// array element
export const IMAGE_DIGEST_EXCLUDED_FIELDS: readonly string[] = [
	'publicOrigin',
	'publicPath',
]

// frozen: the projection of version 1, the bytes of the whole parsed `config/images.yaml` with its
// `version: 2`, written out so a later projection never changes it. Only `images activate --redigest`
// reads it, to move a descriptor cut under version 1 to the current digest; it goes once no site
// needs that move
const LEGACY_V1 = {
	version: 2,
	publicOrigin: true,
	publicPath: true,
	formats: true,
	ladder: {
		widths: true,
		native: { enabled: true, maxLongSide: true },
		quality: [{ upTo: true, avif: true, webp: true }],
	},
	rights: {
		copyright: true,
		credit: true,
		licensor: true,
		source: true,
		webStatement: true,
		imageId: true,
	},
	privacy: { deniedFields: true },
	watermark: {
		aboveWidth: true,
		assets: [{ id: true, file: true, sha256: true }],
		profile: {
			id: true,
			assetId: true,
			scale: true,
			minPx: true,
			maxPx: true,
			position: true,
			inset: true,
			opacity: true,
		},
	},
} as const satisfies DigestProjection

// version 1 also hashed a section the config no longer has; its default stands in for it
const LEGACY_V1_ARCHIVE = { ignoreDirs: [] }

function project(source: Record<string, unknown>, projection: DigestProjection) {
	const result: Record<string, unknown> = {}
	for (const [key, node] of Object.entries(projection)) {
		if (typeof node === 'number') {
			result[key] = node
			continue
		}
		const value = source[key]
		if (value === undefined) continue
		if (node === true) result[key] = value
		else if (Array.isArray(node))
			result[key] = (value as Record<string, unknown>[]).map((item) => project(item, node[0]))
		else result[key] = project(value as Record<string, unknown>, node as DigestProjection)
	}
	return result
}

export function projectImageConfigDigest(config: ImageConfig): Record<string, unknown> {
	return project(config, IMAGE_DIGEST_PROJECTION)
}

const digestOf = (projected: Record<string, unknown>) =>
	createHash('sha256').update(canonicalStringify(projected)).digest('hex')

// canonical serialization keeps the digest independent of key order
export function computeConfigDigest(config: ImageConfig): string {
	return digestOf(projectImageConfigDigest(config))
}

// the version 1 digest of the same config; never a current digest, only the proof `--redigest`
// needs that a descriptor was cut from this config before the projection changed
export function computeLegacyV1Digest(config: ImageConfig): string {
	return digestOf({ ...project(config, LEGACY_V1), archive: LEGACY_V1_ARCHIVE })
}
