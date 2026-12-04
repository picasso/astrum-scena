import { describe, expect, it } from 'vitest'

import { serializeNoteRegion } from './errata-edit.ts'
import {
	type Factcheck,
	type FactcheckDocument,
	type FactcheckFinding,
	recommendationDigest,
} from './factcheck.ts'
import {
	type ApplyPlanFile,
	type DocumentApplyPlan,
	formatApplyPlan,
	planFactcheckApply,
} from './factcheck-apply-plan.ts'

const REFERENCE = 'en'
const TRANSLATION = 'ru'
const LOCALES = [REFERENCE, TRANSLATION]
const KEY = 'alpha'

const OLD_URL = 'https://old.example.com/page'
const NEW_URL = 'https://new.example.com/page'

const ACCEPTED = { status: 'accepted', reviewedByOwner: true } as const
const REJECTED = { status: 'rejected', reviewedByOwner: false } as const

const linkFix: FactcheckFinding = {
	id: 'url-1',
	kind: 'url',
	raw: OLD_URL,
	status: 'moved',
	evidence: 'moved',
	recommendation: { action: 'fix-in-place', replacement: NEW_URL },
	decision: ACCEPTED,
}

const rename: FactcheckFinding = {
	id: 'co-1',
	kind: 'company',
	raw: 'Arcatech',
	status: 'renamed',
	evidence: 'renamed',
	recommendation: { action: 'fix-in-place', replacement: 'Acratech' },
	decision: ACCEPTED,
}

const endNote = (id: string, noteRu: string, decision = ACCEPTED): FactcheckFinding => ({
	id,
	kind: 'url',
	raw: `https://gone.example.com/${id}`,
	status: 'dead',
	evidence: 'gone',
	recommendation: { action: 'end-note', noteRu },
	decision,
})

const digest8 = (finding: FactcheckFinding): string => recommendationDigest(finding).slice(0, 8)

const region = (...notes: { finding: FactcheckFinding; digest?: string; text: string }[]) =>
	serializeNoteRegion(
		notes.map(({ finding, digest, text }) => ({
			findingId: finding.id,
			digest8: digest ?? digest8(finding),
			text,
		})),
	)

const ledgerOf = (findings: FactcheckFinding[]): Factcheck => {
	const document: FactcheckDocument = {
		key: KEY,
		targetCollection: 'articles',
		sourceDigest: 'a'.repeat(64),
		findings,
	}
	return { schemaVersion: 1, documents: [document] }
}

const file = (locale: string, body: string, key = KEY): ApplyPlanFile => ({
	collection: 'articles',
	translationKey: key,
	locale,
	body,
})

function planOf(
	findings: FactcheckFinding[],
	bodies: Record<string, string>,
	ledger = ledgerOf(findings),
): DocumentApplyPlan[] {
	return planFactcheckApply({
		ledger,
		referenceLocale: REFERENCE,
		locales: LOCALES,
		files: Object.entries(bodies).map(([locale, body]) => file(locale, body)),
	})
}

function onlyPlan(findings: FactcheckFinding[], bodies: Record<string, string>) {
	const plans = planOf(findings, bodies)
	expect(plans.map((plan) => plan.key)).toEqual([KEY])
	return plans[0]!
}

describe('planFactcheckApply fixes', () => {
	it('marks the translation for the mirror when only the reference file is fixed', () => {
		const plan = onlyPlan([linkFix], {
			en: `See [the page](${NEW_URL}).`,
			ru: `См. [страницу](${OLD_URL}).`,
		})
		expect(plan.fixes).toEqual([
			{
				findingId: linkFix.id,
				edit: 'link',
				raw: OLD_URL,
				replacement: NEW_URL,
				reference: { locale: REFERENCE, state: 'applied' },
				translations: [{ locale: TRANSLATION, state: 'mirror' }],
			},
		])
		expect(plan.hasWork).toBe(true)
		expect(plan.stops).toEqual([])
	})

	it('plans the reference edit and the mirror before any is applied', () => {
		const plan = onlyPlan([linkFix], {
			en: `See [the page](${OLD_URL}).`,
			ru: `См. [страницу](${OLD_URL}).`,
		})
		expect(plan.fixes[0]!.reference.state).toBe('pending')
		expect(plan.fixes[0]!.translations[0]!.state).toBe('mirror')
	})

	it('has nothing to do once every locale carries the replacement', () => {
		const plan = onlyPlan([linkFix], {
			en: `See [the page](${NEW_URL}).`,
			ru: `См. [страницу](<${NEW_URL}>).`,
		})
		expect(plan.fixes[0]!.reference.state).toBe('applied')
		expect(plan.fixes[0]!.translations[0]!.state).toBe('applied')
		expect(plan.hasWork).toBe(false)
		expect(formatApplyPlan([plan])[0]).toBe(`${KEY} (articles): done`)
	})

	it('stops the document when the reference file has neither raw nor the replacement', () => {
		const plan = onlyPlan([linkFix], { en: 'Edited by hand.', ru: 'Правка.' })
		expect(plan.fixes[0]!.reference.state).toBe('stop')
		expect(plan.fixes[0]!.translations[0]!.state).toBe('not-reached')
		expect(plan.stops).toEqual([
			`fix ${linkFix.id} ${REFERENCE}: neither "${OLD_URL}" nor its replacement is in the text`,
		])
	})

	it('stops on a link the edit cannot place, naming the reason', () => {
		const plan = onlyPlan([linkFix], {
			en: `[a](${OLD_URL}) and [b](${OLD_URL})`,
			ru: `[a](${OLD_URL})`,
		})
		expect(plan.fixes[0]!.reference).toEqual({
			locale: REFERENCE,
			state: 'stop',
			detail: `2 markdown links resolve to "${OLD_URL}"`,
		})
	})

	it('asks for the form of a name not verbatim in the translation', () => {
		const plan = onlyPlan([rename], { en: 'A head by Acratech.', ru: 'Головка от Аркатек.' })
		expect(plan.fixes[0]!.edit).toBe('rename')
		expect(plan.fixes[0]!.reference.state).toBe('applied')
		expect(plan.fixes[0]!.translations[0]!.state).toBe('ask-form')
	})

	it('counts a rename whose replacement contains raw as applied once it is in the text', () => {
		const longer: FactcheckFinding = {
			...rename,
			raw: 'Acme',
			recommendation: { action: 'fix-in-place', replacement: 'Acme Corp' },
		}
		const plan = onlyPlan([longer], { en: 'Made by Acme Corp.', ru: 'Сделано Acme.' })
		expect(plan.fixes[0]!.reference.state).toBe('applied')
		expect(plan.fixes[0]!.translations[0]!.state).toBe('mirror')
	})

	it('marks a missing translation file and leaves undecided findings out', () => {
		const open: FactcheckFinding = { ...linkFix, decision: { ...REJECTED, status: 'open' } }
		expect(planOf([open], { en: `[a](${OLD_URL})` })).toEqual([])
		const plan = onlyPlan([linkFix], { en: `[a](${OLD_URL})` })
		expect(plan.fixes[0]!.translations).toEqual([{ locale: TRANSLATION, state: 'missing' }])
	})
})

describe('planFactcheckApply end notes', () => {
	const first = endNote('url-a', 'The first page is gone.')
	const second = endNote('url-b', 'The second page is gone.')

	it('drops a note whose decision became rejected in every locale, with no accepted note left', () => {
		const rejected = { ...first, decision: REJECTED }
		const plan = onlyPlan([rejected], {
			en: `Body.\n\n${region({ finding: first, text: 'The first page is gone.' })}\n`,
			ru: `Тело.\n\n${region({ finding: first, text: 'Первой страницы больше нет.' })}\n`,
		})
		expect(plan.expectedNotes).toEqual([])
		const drop = { findingId: first.id, digest8: digest8(first), change: 'drop' }
		expect(plan.notes).toEqual([
			{ locale: REFERENCE, state: 'ok', changes: [drop] },
			{ locale: TRANSLATION, state: 'ok', changes: [drop] },
		])
		expect(plan.hasWork).toBe(true)
		expect(formatApplyPlan([plan])).toEqual([
			`${KEY} (articles): work`,
			`  note ${first.id}:${digest8(first)} en=drop ru=drop`,
		])
	})

	it('adds, keeps and replaces notes against the current recommendations', () => {
		const changed = {
			...first,
			recommendation: { action: 'end-note' as const, noteRu: 'Changed.' },
		}
		const plan = onlyPlan([changed, second], {
			en: `Body.\n\n${region({ finding: first, text: 'Old.' })}\n`,
			ru: `Тело.\n\n${region({ finding: first, text: 'Старое.' }, { finding: second, text: 'Второе.' })}\n`,
		})
		expect(plan.expectedNotes).toEqual([
			{ findingId: first.id, digest8: digest8(changed) },
			{ findingId: second.id, digest8: digest8(second) },
		])
		const changes = (locale: string) =>
			plan.notes.flatMap((note) =>
				note.locale === locale && note.state === 'ok'
					? note.changes.map((change) => change.change)
					: [],
			)
		expect(changes(REFERENCE)).toEqual(['replace', 'add'])
		expect(changes(TRANSLATION)).toEqual(['replace', 'keep'])
		expect(formatApplyPlan([plan])).toEqual([
			`${KEY} (articles): work`,
			`  note ${first.id}:${digest8(changed)} en=replace ru=replace`,
			`  note ${second.id}:${digest8(second)} en=add ru=keep`,
		])
	})

	it('prints a row per stale claim when locales hold different digests of a dropped note', () => {
		const rejected = { ...first, decision: REJECTED }
		const stale = '0123abcd'
		const plan = onlyPlan([rejected], {
			en: `Body.\n\n${region({ finding: first, text: 'Gone.' })}\n`,
			ru: `Тело.\n\n${region({ finding: first, digest: stale, text: 'Нет.' })}\n`,
		})
		expect(formatApplyPlan([plan])).toEqual([
			`${KEY} (articles): work`,
			`  note ${first.id}:${digest8(first)} en=drop ru=none`,
			`  note ${first.id}:${stale} en=none ru=drop`,
		])
	})

	it('has nothing to do when every locale already ends with the expected region', () => {
		const plan = onlyPlan([first], {
			en: `Body.\n\n${region({ finding: first, text: 'Gone.' })}\n`,
			ru: `Тело.\n\n${region({ finding: first, text: 'Нет.' })}\n`,
		})
		expect(plan.hasWork).toBe(false)
		expect(plan.notes.every((note) => note.state === 'ok')).toBe(true)
	})

	it('stops on a broken region with the detail of the parser', () => {
		const plan = onlyPlan([first], {
			en: `Body.\n\n:::note{claim="${first.id}:${digest8(first)}"}\nUnclosed.\n`,
			ru: 'Тело.',
		})
		expect(plan.notes[0]).toMatchObject({ locale: REFERENCE, state: 'stop' })
		expect(plan.stops).toEqual([`notes ${REFERENCE}: unclosed :::note directive (offset 7)`])
	})

	it('stops on an accepted end note of a document missing a locale', () => {
		const plan = onlyPlan([first], { en: 'Body.' })
		expect(plan.stops).toEqual([`notes ${TRANSLATION}: no file for the accepted end notes`])
	})

	it('stops on a region of a document outside the ledger', () => {
		const plans = planFactcheckApply({
			ledger: { schemaVersion: 1, documents: [] },
			referenceLocale: REFERENCE,
			locales: LOCALES,
			files: [
				file(REFERENCE, `Body.\n\n${region({ finding: first, text: 'Gone.' })}\n`, 'beta'),
				file(REFERENCE, 'No region.', 'gamma'),
			],
		})
		expect(plans.map((plan) => [plan.key, plan.stops])).toEqual([
			['beta', ['not in the ledger; run astrum-scena content factcheck extract']],
		])
	})
})
