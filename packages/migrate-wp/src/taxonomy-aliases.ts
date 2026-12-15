import { kebabIdSchema } from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

// the corpus-wide normalization of legacy tags and locations. The shapes match the taxonomy fields of
// the import mapping (importer.ts), which parses them again once merged into a mapping

export const taxonomyAliasesSchema = z
	.object({
		version: z.literal(1),
		tagAliases: z.record(z.string(), kebabIdSchema),
		tagDrops: z.array(z.string()),
		geographicTagDrops: z.array(z.string()),
		locationAliases: z.record(z.string(), kebabIdSchema),
		locationDrops: z.array(z.string()),
	})
	.strict()

export type TaxonomyAliases = z.infer<typeof taxonomyAliasesSchema>

export function parseTaxonomyAliases(value: unknown): TaxonomyAliases {
	return taxonomyAliasesSchema.parse(value)
}
