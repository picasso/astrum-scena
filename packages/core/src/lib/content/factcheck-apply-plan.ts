import {
	editMarkdownLinkDestination,
	parseErrataNotes,
	replaceProseLiteral,
} from './errata-edit.ts'
import {
	type Factcheck,
	type FactcheckDocument,
	type FactcheckFinding,
	recommendationDigest,
} from './factcheck.ts'
import { extractLegacyLinks } from './legacy-links.ts'
import type { DocumentCollection, ParsedDocumentFile } from './translation-marker.ts'

// what `/factcheck-apply` still has to do, per finding and per locale, read from the files rather
// than inferred from the reference locale: a fix already in the reference file can still be missing
// from a translation, and a note whose finding is no longer accepted must leave every locale even
// when the document has no accepted note left. Pure and read-only; `content factcheck apply-plan`
// prints it and the skill follows it

export type FixEdit = 'link' | 'rename'

// `stop`: neither `raw` nor the replacement is in the reference file, or the edit would fail there
export type FixReferenceState = 'pending' | 'applied' | 'stop'

// `not-reached`: the link never reached the translation; `ask-form`: a name not verbatim there, so
// the owner gives its form for that locale
export type FixTranslationState =
	'mirror' | 'applied' | 'not-reached' | 'ask-form' | 'stop' | 'missing'

export type FixLocaleState<State> = { locale: string; state: State; detail?: string }

export type FixPlan = {
	findingId: string
	edit: FixEdit
	raw: string
	replacement: string
	reference: FixLocaleState<FixReferenceState>
	translations: FixLocaleState<FixTranslationState>[]
}

export type NoteClaimRef = { findingId: string; digest8: string }

export type NoteChange = 'add' | 'replace' | 'drop' | 'keep'

export type NoteLocaleChange = NoteClaimRef & { change: NoteChange }

export type NoteLocalePlan =
	| { locale: string; state: 'missing' }
	| { locale: string; state: 'stop'; detail: string }
	| { locale: string; state: 'ok'; changes: NoteLocaleChange[] }

export type DocumentApplyPlan = {
	key: string
	collection: DocumentCollection | undefined
	fixes: FixPlan[]
	// the region every locale must end with, in ledger order
	expectedNotes: NoteClaimRef[]
	// empty when the document has neither an accepted end note nor a region in any locale
	notes: NoteLocalePlan[]
	// a document with a stop is left out of the run and reported
	stops: string[]
	hasWork: boolean
}

export type ApplyPlanFile = Pick<
	ParsedDocumentFile,
	'collection' | 'translationKey' | 'locale' | 'body'
>

export type ApplyPlanInput = {
	ledger: Factcheck
	referenceLocale: string
	// the site's locales (`content.locales`), the reference one among them
	locales: readonly string[]
	files: readonly ApplyPlanFile[]
}

const DIGEST8_LENGTH = 8

const isAccepted = (finding: FactcheckFinding): boolean => finding.decision.status === 'accepted'

const isFix = (finding: FactcheckFinding): boolean =>
	(finding.recommendation.action === 'fix-in-place' ||
		finding.recommendation.action === 'self-link-rewrite') &&
	finding.recommendation.replacement !== undefined

const editOf = (finding: FactcheckFinding): FixEdit =>
	finding.recommendation.action === 'self-link-rewrite' || finding.kind === 'url'
		? 'link'
		: 'rename'

const hasLinkTo = (body: string, href: string): boolean =>
	extractLegacyLinks(body).occurrences.some((occurrence) => occurrence.rawHref === href)

type Probe = { state: 'raw' | 'replacement' | 'neither' } | { state: 'stop'; detail: string }

function probeLink(body: string, raw: string, replacement: string): Probe {
	if (hasLinkTo(body, raw)) {
		const edit = editMarkdownLinkDestination(body, raw, replacement)
		return edit.ok ? { state: 'raw' } : { state: 'stop', detail: edit.detail }
	}
	return { state: hasLinkTo(body, replacement) ? 'replacement' : 'neither' }
}

// a replacement that contains `raw` (`Acme` → `Acme Corp`) keeps `raw` in the text once applied, so
// `raw` counts only outside the replacement's occurrences
function probeRename(body: string, raw: string, replacement: string): Probe {
	const outside = replacement.includes(raw) ? body.split(replacement).join('\u0000') : body
	const edit = replaceProseLiteral(outside, raw, replacement)
	if (edit.ok) return { state: 'raw' }
	if (edit.reason === 'unsafe-replacement') return { state: 'stop', detail: edit.detail }
	return {
		state: replaceProseLiteral(body, replacement, replacement).ok ? 'replacement' : 'neither',
	}
}

function referenceState(
	probe: Probe,
	finding: FactcheckFinding,
): Omit<FixLocaleState<FixReferenceState>, 'locale'> {
	switch (probe.state) {
		case 'raw':
			return { state: 'pending' }
		case 'replacement':
			return { state: 'applied' }
		case 'neither':
			return {
				state: 'stop',
				detail: `neither "${finding.raw}" nor its replacement is in the text`,
			}
		case 'stop':
			return { state: 'stop', detail: probe.detail }
	}
}

function translationState(
	probe: Probe,
	edit: FixEdit,
): Omit<FixLocaleState<FixTranslationState>, 'locale'> {
	switch (probe.state) {
		case 'raw':
			return { state: 'mirror' }
		case 'replacement':
			return { state: 'applied' }
		case 'neither':
			return { state: edit === 'link' ? 'not-reached' : 'ask-form' }
		case 'stop':
			return { state: 'stop', detail: probe.detail }
	}
}

function planFix(
	finding: FactcheckFinding,
	bodies: ReadonlyMap<string, string>,
	referenceLocale: string,
	translations: readonly string[],
): FixPlan {
	const edit = editOf(finding)
	const replacement = finding.recommendation.replacement!
	const probe = (body: string): Probe =>
		edit === 'link'
			? probeLink(body, finding.raw, replacement)
			: probeRename(body, finding.raw, replacement)
	const referenceBody = bodies.get(referenceLocale)
	return {
		findingId: finding.id,
		edit,
		raw: finding.raw,
		replacement,
		reference:
			referenceBody === undefined
				? { locale: referenceLocale, state: 'stop', detail: 'no file in this locale' }
				: { locale: referenceLocale, ...referenceState(probe(referenceBody), finding) },
		translations: translations.map((locale) => {
			const body = bodies.get(locale)
			return body === undefined
				? { locale, state: 'missing' }
				: { locale, ...translationState(probe(body), edit) }
		}),
	}
}

function planLocaleNotes(
	locale: string,
	body: string | undefined,
	expected: readonly NoteClaimRef[],
): NoteLocalePlan {
	if (body === undefined) return { locale, state: 'missing' }
	const parsed = parseErrataNotes(body)
	if (!parsed.ok) return { locale, state: 'stop', detail: parsed.detail }
	const present = new Map(parsed.notes.map((note) => [note.findingId, note.digest8]))
	const wanted = new Set(expected.map((note) => note.findingId))
	const changes: NoteLocaleChange[] = expected.map((note) => {
		const digest8 = present.get(note.findingId)
		const change: NoteChange =
			digest8 === undefined ? 'add' : digest8 === note.digest8 ? 'keep' : 'replace'
		return { ...note, change }
	})
	for (const note of parsed.notes)
		if (!wanted.has(note.findingId))
			changes.push({ findingId: note.findingId, digest8: note.digest8, change: 'drop' })
	return { locale, state: 'ok', changes }
}

const hasRegion = (plan: NoteLocalePlan): boolean =>
	plan.state === 'stop' || (plan.state === 'ok' && plan.changes.some((c) => c.change !== 'add'))

function planDocument(
	key: string,
	document: FactcheckDocument | undefined,
	files: readonly ApplyPlanFile[],
	referenceLocale: string,
	translations: readonly string[],
): DocumentApplyPlan {
	const bodies = new Map(files.map((file) => [file.locale as string, file.body]))
	const collection =
		files.find((file) => file.locale === referenceLocale)?.collection ?? files[0]?.collection
	const accepted = (document?.findings ?? []).filter(isAccepted)
	const fixes = accepted
		.filter(isFix)
		.map((finding) => planFix(finding, bodies, referenceLocale, translations))
	const expectedNotes = accepted
		.filter((finding) => finding.recommendation.action === 'end-note')
		.map((finding) => ({
			findingId: finding.id,
			digest8: recommendationDigest(finding).slice(0, DIGEST8_LENGTH),
		}))
	const localeNotes = [referenceLocale, ...translations].map((locale) =>
		planLocaleNotes(locale, bodies.get(locale), expectedNotes),
	)
	const notes = expectedNotes.length > 0 || localeNotes.some(hasRegion) ? localeNotes : []

	const stops: string[] = []
	if (!document && notes.length > 0)
		stops.push('not in the ledger; run astrum-scena content factcheck extract')
	for (const fix of fixes) {
		if (fix.reference.state === 'stop')
			stops.push(`fix ${fix.findingId} ${fix.reference.locale}: ${fix.reference.detail}`)
		for (const translation of fix.translations)
			if (translation.state === 'stop')
				stops.push(`fix ${fix.findingId} ${translation.locale}: ${translation.detail}`)
	}
	for (const plan of notes) {
		if (plan.state === 'stop') stops.push(`notes ${plan.locale}: ${plan.detail}`)
		if (plan.state === 'missing' && expectedNotes.length > 0)
			stops.push(`notes ${plan.locale}: no file for the accepted end notes`)
	}

	const hasWork =
		fixes.some(
			(fix) =>
				fix.reference.state === 'pending' ||
				fix.translations.some((t) => t.state === 'mirror' || t.state === 'ask-form'),
		) ||
		notes.some((plan) => plan.state === 'ok' && plan.changes.some((c) => c.change !== 'keep'))
	return { key, collection, fixes, expectedNotes, notes, stops, hasWork }
}

// the ledger's documents with an accepted fix, an accepted end note or a region in any locale, then
// the documents outside the ledger that carry a region; in key order
export function planFactcheckApply(input: ApplyPlanInput): DocumentApplyPlan[] {
	const { ledger, referenceLocale, locales } = input
	const translations = locales.filter((locale) => locale !== referenceLocale)
	const filesByKey = new Map<string, ApplyPlanFile[]>()
	for (const file of input.files) {
		if (!locales.includes(file.locale)) continue
		filesByKey.set(file.translationKey, [...(filesByKey.get(file.translationKey) ?? []), file])
	}
	const documents = new Map(ledger.documents.map((document) => [document.key, document]))
	const keys = [...new Set([...documents.keys(), ...filesByKey.keys()])].sort()
	return keys
		.map((key) =>
			planDocument(
				key,
				documents.get(key),
				filesByKey.get(key) ?? [],
				referenceLocale,
				translations,
			),
		)
		.filter((plan) => plan.fixes.length > 0 || plan.notes.length > 0 || plan.stops.length > 0)
}

const statusOf = (plan: DocumentApplyPlan): string =>
	plan.stops.length > 0 ? 'stop' : plan.hasWork ? 'work' : 'done'

const sameClaim = (left: NoteClaimRef, right: NoteClaimRef): boolean =>
	left.findingId === right.findingId && left.digest8 === right.digest8

// a row per claim: locales may hold different stale digests of one dropped finding
function noteLines(plan: DocumentApplyPlan): string[] {
	const claims: NoteClaimRef[] = [...plan.expectedNotes]
	for (const locale of plan.notes)
		if (locale.state === 'ok')
			for (const change of locale.changes)
				if (change.change === 'drop' && !claims.some((claim) => sameClaim(claim, change)))
					claims.push({ findingId: change.findingId, digest8: change.digest8 })
	return claims.map((claim) => {
		const cells = plan.notes.map((locale) => {
			if (locale.state !== 'ok') return `${locale.locale}=${locale.state}`
			const change = locale.changes.find((c) => sameClaim(c, claim))
			return `${locale.locale}=${change?.change ?? 'none'}`
		})
		return `  note ${claim.findingId}:${claim.digest8} ${cells.join(' ')}`
	})
}

// one line per document, fix, note and stop, stable for the skill to read
export function formatApplyPlan(plans: readonly DocumentApplyPlan[]): string[] {
	return plans.flatMap((plan) => [
		`${plan.key} (${plan.collection ?? 'no file'}): ${statusOf(plan)}`,
		...plan.fixes.map((fix) => {
			const cells = [fix.reference, ...fix.translations].map(
				(locale) => `${locale.locale}=${locale.state}`,
			)
			return `  fix ${fix.findingId} ${fix.edit} ${cells.join(' ')}`
		}),
		...noteLines(plan),
		...plan.stops.map((stop) => `  stop: ${stop}`),
	])
}
