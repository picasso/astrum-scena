import { z } from 'astro/zod'

import { localizedLabelSchema } from './localized-label.ts'

const publicImageSchema = z
	.string()
	.regex(/^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+\.(?:avif|jpe?g|png|webp)$/)

export const seoSchema = z
	.object({
		description: localizedLabelSchema.meta({
			description:
				'The meta description of the site in each locale, for a page without one of its own.',
		}),
		socialImage: publicImageSchema.optional().meta({
			description:
				'The default social card image, a path under `public/` served from the root (`/og.jpg`); avif, jpeg, png or webp.',
		}),
	})
	.strict()
	.meta({ description: 'Search and social metadata.' })
