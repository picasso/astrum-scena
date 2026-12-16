import type { Locale } from '@picasso-ai/astrum-scena/migration'
import { z } from 'astro/zod'

// errata log: an auditable journal of deliberate edits to the reference text of the normalized legacy
// corpus. The import contract does not forbid such edits — it detects them (generated-content drift,
// stale translation digest) and demands re-derivation. The log gives the edits a procedure and
// provenance: every row records what changed and why, so the canonical source changes in a controlled
// way (ADR-0011). Re-bootstrap only: the procedure belongs to the migration, never to working mode
// (ADR-0012).
//
// The exact "before → after" text is not duplicated here: it lives in the git diff of the corpus. The
// log keeps only the disposition (docLegacyId, field, edit kind, one-line summary, date), so it never
// diverges from the diff or becomes a second copy of the content

// only the reference locale is corrected, since the translations derive from it. The set covers every
// localized field of the normalized corpus: documents, photos and taxonomy terms (`name`)
const errataFieldSchema = z.enum([
	'title',
	'excerpt',
	'content',
	'caption',
	'description',
	'alt',
	'name',
])

// what triggered the edit; `deadnote` is the author's end note on what changed, `deletion` cuts a
// stray fragment out of the text
const errataKindSchema = z.enum(['typo', 'factcheck', 'linkfix', 'deadnote', 'deletion'])

const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

// the round trip rejects shape-valid but impossible dates such as 2026-13-45
function isValidYmd(value: string): boolean {
	if (!ISO_DATE_PATTERN.test(value)) return false
	const parsed = new Date(`${value}T00:00:00.000Z`)
	return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === value
}

// one line without pipes, so a row can sit in a Markdown table cell
const summaryTextSchema = z
	.string()
	.refine((value) => value.trim().length > 0, 'must not be empty or whitespace-only')
	.refine((value) => !/[\n\r|]/.test(value), 'must not contain a newline or pipe character')

const errataEntrySchemaFor = (referenceLocale: Locale) =>
	z
		.object({
			date: z.string().refine(isValidYmd, 'date must be a real YYYY-MM-DD date'),
			// the legacy id exactly as in the normalized corpus (such as wp:article:12), or a
			// taxonomy term id written as a string; an audit key only, never reconciled, since the log is
			// historical
			docLegacyId: z.string().refine((value) => value.trim().length > 0, 'must not be empty'),
			locale: z.literal(referenceLocale, {
				error: `locale must be the site's reference locale "${referenceLocale}"`,
			}),
			field: errataFieldSchema,
			kind: errataKindSchema,
			summary: summaryTextSchema,
			note: summaryTextSchema.optional(),
		})
		.strict()

export const errataSchemaFor = (referenceLocale: Locale) =>
	z
		.object({
			version: z.literal(1),
			corrections: z.array(errataEntrySchemaFor(referenceLocale)),
		})
		.strict()

export type Errata = z.infer<ReturnType<typeof errataSchemaFor>>
export type ErrataEntry = Errata['corrections'][number]

export function parseErrata(value: unknown, referenceLocale: Locale): Errata {
	return errataSchemaFor(referenceLocale).parse(value)
}

// every problem of the log, one per line with its path, so a single run lists them all
export function errataIssues(value: unknown, referenceLocale: Locale): string[] {
	const result = errataSchemaFor(referenceLocale).safeParse(value)
	if (result.success) return []
	return result.error.issues.map(
		(issue) => `${issue.path.length > 0 ? issue.path.join('.') : '(root)'}: ${issue.message}`,
	)
}
