import type { ContentDecisions } from './decisions.ts'
import { serializeLegacyMarkdown } from './importer.ts'
import type { SiteLanguages } from './language.ts'
import type { NormalizedCorpus } from './legacy-corpus.ts'
import { DATA_FILE } from './paths.ts'
import {
	expectedTranslationTargets,
	sanitizedSourceDigest,
	type TranslationEntry,
	type Translations,
	verifyTranslation,
} from './translations.ts'

// side-by-side review packet for the import-only translation overlay: the owner reads the reference
// source, the translated draft and its verification, then approves by editing the translation
// contract. Kept deterministic so the checker can compare it byte for byte

// a text fence shows bodies verbatim so their Markdown cannot break the packet's structure or lint;
// per CommonMark it is longer than any backtick run inside, so a ``` line cannot close it early
function fencedText(value: string): string {
	const body = value.trim()
	if (!body) return '_(пусто)_'
	const longestRun = Math.max(0, ...(body.match(/`+/g) ?? []).map((run) => run.length))
	const fence = '`'.repeat(Math.max(3, longestRun + 1))
	return `${fence}text\n${body}\n${fence}`
}

function renderEntrySection(entry: TranslationEntry, corpus: NormalizedCorpus): string {
	const lines: string[] = []
	lines.push(`### \`${entry.key}\` — ${entry.sourceLegacyId} → ${entry.targetCollection}`)
	lines.push('')

	const source = corpus.articles.find((article) => article.legacyId === entry.sourceLegacyId)
	const approved = entry.review.status === 'approved'
	const statusLabel = approved
		? `approved (owner-review${entry.review.provenance?.note ? `: ${entry.review.provenance.note}` : ''})`
		: 'draft — не approved'
	lines.push(`- Статус: **${statusLabel}**`)

	if (!source) {
		lines.push(`- ⚠️ Источник ${entry.sourceLegacyId} отсутствует в корпусе.`)
		lines.push('')
		return lines.join('\n')
	}

	const sourceCode = entry.sourceLocale.toUpperCase()
	const targetCode = entry.targetLocale.toUpperCase()
	const fresh = sanitizedSourceDigest(source, entry.sourceLocale) === entry.sourceDigest
	lines.push(
		`- Source digest: ${fresh ? 'свеж' : `⚠️ **stale** (${sourceCode}-источник изменился)`}`,
	)

	const referenceTitle = source.title.value[entry.sourceLocale] ?? ''
	const referenceBody = serializeLegacyMarkdown(source.content.value[entry.sourceLocale] ?? '', {
		title: referenceTitle,
	})
	const issues = verifyTranslation(entry, referenceBody)
	const blocking = issues.filter((issue) => issue.severity === 'blocking')
	const advisory = issues.filter((issue) => issue.severity === 'advisory')
	lines.push(
		`- Verification: ${
			blocking.length === 0
				? 'blocking issues отсутствуют'
				: `**${blocking.length} blocking**`
		}${advisory.length > 0 ? `, ${advisory.length} advisory` : ''}`,
	)
	for (const issue of [...blocking, ...advisory]) {
		lines.push(`  - [${issue.severity}] ${issue.field}: ${issue.detail}`)
	}
	lines.push('')

	const { text } = entry
	lines.push(`**${sourceCode} источник**`)
	lines.push('')
	lines.push(`_${referenceTitle.trim() || '(без заголовка)'}_`)
	lines.push('')
	lines.push(fencedText(referenceBody))
	lines.push('')

	lines.push(`**${targetCode} перевод**`)
	lines.push('')
	lines.push(`_${text.title.trim() || '(без заголовка)'}_`)
	if (text.excerpt?.trim()) {
		lines.push('')
		lines.push(`Excerpt: ${text.excerpt.trim()}`)
	}
	lines.push('')
	lines.push(fencedText(text.body))
	lines.push('')

	return lines.join('\n')
}

// `decisions` feed only the reconciliation summary
export function serializeTranslationReview(
	translations: Translations,
	decisions: ContentDecisions,
	corpus: NormalizedCorpus,
	site: SiteLanguages,
): string {
	const entries = [...translations.translations].sort((left, right) =>
		left.key.localeCompare(right.key),
	)
	const articles = entries.filter((entry) => entry.targetCollection === 'articles')
	const courses = entries.filter((entry) => entry.targetCollection === 'courses')
	const approvedCount = entries.filter((entry) => entry.review.status === 'approved').length
	const excluded = decisions.articles.filter((a) => a.translationAction === 'exclude').length
	const notNeeded = decisions.articles.filter((a) => a.translationAction === 'not-needed').length
	const translated = expectedTranslationTargets(decisions).size

	// sources sharing a reference body are legacy duplicates; listing them keeps their translations from
	// being copied mechanically
	const byDigest = new Map<string, string[]>()
	for (const entry of entries) {
		const group = byDigest.get(entry.sourceDigest)
		if (group) group.push(entry.key)
		else byDigest.set(entry.sourceDigest, [entry.key])
	}
	const collisions = [...byDigest.values()].filter((keys) => keys.length > 1)

	const lines: string[] = []
	lines.push(
		'<!-- GENERATED FILE — do not edit. Регенерация: astrum-scena-migrate-wp translations:review. -->',
	)
	lines.push('')
	lines.push(
		`# Review-пакет перевода ${site.locales
			.filter((locale) => locale !== site.referenceLocale)
			.map((locale) => locale.toUpperCase())
			.join(', ')}`,
	)
	lines.push('')
	lines.push(
		`Проекция \`${DATA_FILE.translations}\` из каталога данных миграции и нормализованного корпуса. Не редактируется вручную: правьте переводы в контракте, затем регенерируйте командой \`astrum-scena-migrate-wp translations:review\`. Владелец approve-ит перевод правкой записи в \`${DATA_FILE.translations}\` (\`review.status: approved\`, \`reviewedByOwner: true\`, \`provenance.source: owner-review\`, непустой текст целевой локали); генератор approval не проставляет.`,
	)
	lines.push('')
	lines.push('## Сводка')
	lines.push('')
	lines.push(
		`- Translate-set: **${translated}** (статьи: ${articles.length}, courses: ${courses.length}). Approved: **${approvedCount}**; ожидают: **${translated - approvedCount}**.`,
	)
	lines.push(
		`- Reconciliation: translated ${translated} + excluded ${excluded} + not-needed ${notNeeded} = ${translated + excluded + notNeeded} article sources.`,
	)
	if (collisions.length > 0) {
		lines.push(
			`- ⚠️ Совпадающий ${site.referenceLocale.toUpperCase()}-источник (legacy-дубликаты) — переводы должны быть осознанно разными: ${collisions
				.map((keys) => keys.map((key) => `\`${key}\``).join(' = '))
				.join('; ')}.`,
		)
	}
	lines.push('')

	lines.push('## Статьи')
	lines.push('')
	lines.push(
		'Обычные статьи: перевод сохраняет факты/имена/числа/структуру и авторский тон, без нового маркетинга.',
	)
	lines.push('')
	for (const entry of articles) lines.push(renderEntrySection(entry, corpus))

	lines.push('## Courses (read-only archive)')
	lines.push('')
	lines.push(
		'Course-archive страницы остаются read-only архивом без booking CTA; перевод не добавляет призывов к записи.',
	)
	lines.push('')
	for (const entry of courses) lines.push(renderEntrySection(entry, corpus))

	return `${lines.join('\n').trimEnd()}\n`
}
