import {
	attachmentLegacyId,
	type ContentDecisions,
	type DecisionAnchors,
	type DecisionInventory,
	type EntityDecision,
	reconcileDecisions,
	shownPhotoIds,
} from './decisions.ts'
import { DATA_FILE } from './paths.ts'

// pure projection of the decision contract into owner-facing Markdown, free of private paths, master
// hashes and `.env` values. It must be byte-identical on every run: the checker compares the tracked
// file with it and fails on drift

type GroupedEntity = {
	group: string
	decision: EntityDecision & { translationAction?: string }
}

function allEntities(contract: ContentDecisions): GroupedEntity[] {
	return [
		...contract.albums.map((decision) => ({ group: 'album', decision })),
		...contract.attachments.map((decision) => ({ group: 'attachment', decision })),
		...contract.articles.map((decision) => ({ group: 'article', decision })),
		...contract.pages.map((decision) => ({ group: 'page', decision })),
	]
}

function targetLabel(decision: EntityDecision): string {
	if (decision.canonical) return `${decision.canonical.collection}/${decision.canonical.id}`
	return decision.action === 'transform' ? '(dynamic / dropped)' : '—'
}

// the schema already rejects pipes and newlines in free text; this is the second line of defense for
// every cell, including fields the schema does not sanitize
function cell(value: string): string {
	return value.replace(/\|/g, '\\|').replace(/[\r\n]+/g, ' ')
}

function row(cells: string[]): string {
	return `| ${cells.map(cell).join(' | ')} |`
}

// a section of the features a contract may leave unused: without rows it is not there, so the packet
// of such a contract stays as it was
function pushSection(lines: string[], title: string, header: string[], rows: string[][]): void {
	if (rows.length === 0) return
	lines.push(`## ${title}`, '', row(header), row(header.map(() => '---')))
	lines.push(...rows.map(row), '')
}

const anchorCell = (placement: Readonly<Record<string, string | undefined>> = {}): string =>
	Object.entries(placement)
		.map(([locale, anchor]) => `${locale}: «${anchor}»`)
		.join('; ') || '—'

function restoreRows(contract: ContentDecisions): string[][] {
	const shown = shownPhotoIds(contract)
	return contract.documentMedia.flatMap((media) =>
		media.restores.map((restore) => [
			media.legacyId,
			String(restore.legacyAttachmentId),
			shown.get(attachmentLegacyId(restore.legacyAttachmentId)) ?? '—',
			anchorCell(restore.placement),
		]),
	)
}

function randomGalleryRows(contract: ContentDecisions): string[][] {
	return contract.documentMedia.flatMap((media) =>
		media.randomGalleries.map((gallery) => [
			media.legacyId,
			String(gallery.position),
			String(gallery.randomCount),
			anchorCell(gallery.placement),
		]),
	)
}

function duplicateRows(contract: ContentDecisions): string[][] {
	const shown = shownPhotoIds(contract)
	return contract.attachments.flatMap((decision) =>
		decision.duplicateOf === undefined
			? []
			: [[decision.legacyId, decision.duplicateOf, shown.get(decision.legacyId) ?? '—']],
	)
}

export function serializeDecisionsReview(
	contract: ContentDecisions,
	inventory: DecisionInventory,
	anchors: DecisionAnchors = {},
): string {
	const report = reconcileDecisions(contract, inventory, anchors)
	const entities = allEntities(contract)
	const lines: string[] = []

	lines.push(
		'<!-- GENERATED FILE — do not edit. Регенерация: astrum-scena-migrate-wp decisions:review. -->',
	)
	lines.push('')
	lines.push('# Review-пакет редакционных решений')
	lines.push('')
	lines.push(
		`Проекция \`${DATA_FILE.decisions}\` из каталога данных миграции. Показывает, что уже ` +
			'подтверждено, что отложено и какие поля ждут решения владельца. Импорт запускается только ' +
			'после подтверждения всех blocking-полей.',
	)
	lines.push('')

	// --- Counts -------------------------------------------------------------
	lines.push('## Покрытие (exact-set)')
	lines.push('')
	lines.push(row(['Группа', 'В контракте', 'В корпусе']))
	lines.push(row(['---', '---', '---']))
	lines.push(row(['albums', String(report.counts.albums), String(inventory.albums.length)]))
	lines.push(
		row([
			'attachments',
			String(report.counts.attachments),
			String(inventory.attachments.length),
		]),
	)
	lines.push(row(['articles', String(report.counts.articles), String(inventory.articles.length)]))
	lines.push(row(['pages', String(report.counts.pages), String(inventory.pages.length)]))
	lines.push('')
	lines.push(row(['Метрика', 'Значение']))
	lines.push(row(['---', '---']))
	lines.push(row(['master matches', String(report.counts.masterMatched)]))
	lines.push(row(['extra masters (defer)', String(report.counts.extraMasters)]))
	lines.push(row(['import', String(report.counts.imported)]))
	lines.push(row(['published intent', String(report.counts.published)]))
	lines.push(row(['exclude', String(report.counts.excluded)]))
	lines.push(row(['deferred (revisit)', String(report.counts.deferred)]))
	lines.push(row(['translation batch', String(report.counts.translationBatch)]))
	lines.push('')

	// --- Blocking -----------------------------------------------------------
	lines.push('## Blocking — требует решения владельца')
	lines.push('')
	if (report.blocking.length === 0) {
		lines.push(
			'Нет открытых blocking-полей. Все disposition разрешены (import/transform/exclude/defer).',
		)
	} else {
		for (const item of report.blocking) lines.push(`- ${item}`)
	}
	lines.push('')

	// --- Already approved ---------------------------------------------------
	lines.push('## Уже подтверждено (published / current-active)')
	lines.push('')
	lines.push(row(['Legacy ID', 'Действие', 'Canonical', 'Provenance']))
	lines.push(row(['---', '---', '---', '---']))
	for (const { decision } of entities) {
		if (decision.publicationIntent !== 'published') continue
		lines.push(
			row([
				decision.legacyId,
				decision.action,
				targetLabel(decision),
				decision.provenance?.source ?? '—',
			]),
		)
	}
	lines.push('')
	lines.push('**Owner decisions**')
	lines.push('')
	lines.push(`- published subset: ${formatIdList(contract.ownerDecisions.publishedSubset)}`)
	lines.push(`- favorites: ${formatIdList(contract.ownerDecisions.favorites)}`)
	lines.push(
		`- hero slides: ${contract.ownerDecisions.heroSlides.status} — ${contract.ownerDecisions.heroSlides.reason}`,
	)
	lines.push(`- provenance: ${contract.ownerDecisions.provenance.source}`)
	lines.push('')

	// --- Non-blocking / deferred -------------------------------------------
	lines.push('## Отложено (non-blocking, revisit)')
	lines.push('')
	const deferred = entities.filter((entry) => entry.decision.revisit !== undefined)
	if (deferred.length === 0) {
		lines.push('Нет отложенных сущностей.')
	} else {
		lines.push(row(['Legacy ID', 'Группа', 'Действие', 'Revisit', 'Причина']))
		lines.push(row(['---', '---', '---', '---', '---']))
		for (const { group, decision } of deferred) {
			lines.push(
				row([
					decision.legacyId,
					group,
					decision.action,
					decision.revisit ?? '',
					decision.reason,
				]),
			)
		}
	}
	lines.push('')

	// --- Full disposition ---------------------------------------------------
	lines.push('## Полный реестр disposition')
	lines.push('')
	lines.push(row(['Legacy ID', 'Группа', 'Действие', 'Canonical', 'Intent', 'Stage', 'Причина']))
	lines.push(row(['---', '---', '---', '---', '---', '---', '---']))
	for (const { group, decision } of entities) {
		lines.push(
			row([
				decision.legacyId,
				group,
				decision.action,
				targetLabel(decision),
				decision.publicationIntent,
				decision.publicationStage ?? '—',
				decision.reason,
			]),
		)
	}
	lines.push('')

	// --- Translation batch --------------------------------------------------
	lines.push('## Translation batch')
	lines.push('')
	const batch = contract.articles.filter(
		(article) => article.action !== 'exclude' && article.translationAction === 'translate',
	)
	if (batch.length === 0) {
		lines.push('Пустой батч.')
	} else {
		lines.push(row(['Legacy ID', 'Canonical', 'translationAction']))
		lines.push(row(['---', '---', '---']))
		for (const article of batch) {
			lines.push(row([article.legacyId, targetLabel(article), article.translationAction]))
		}
	}
	lines.push('')

	// --- About embedded media ----------------------------------------------
	const about = contract.aboutMedia
	if (about) {
		lines.push(`## About embedded media (\`${about.legacyId}\`)`)
		lines.push('')
		lines.push(row(['Ссылка', 'Тип', 'Disposition', 'Canonical', 'Причина']))
		lines.push(row(['---', '---', '---', '---', '---']))
		for (const ref of about.galleries) {
			lines.push(
				row([ref.ref, 'gallery', ref.disposition, ref.canonicalPhotoId ?? '—', ref.reason]),
			)
		}
		for (const ref of about.inProse) {
			const target = ref.canonicalPhotoId
				? `${ref.canonicalPhotoId} (${ref.stage ?? 'current-active'})`
				: '—'
			lines.push(row([ref.ref, 'in-prose', ref.disposition, target, ref.reason]))
		}
		lines.push('')
	}

	// --- Document embedded media -------------------------------------------
	lines.push('## Embedded media остальных документов')
	lines.push('')
	lines.push(
		row([
			'Legacy ID',
			'Disposition',
			'Gallery attachment IDs',
			'In-prose attachment IDs',
			'Причина',
		]),
	)
	lines.push(row(['---', '---', '---', '---', '---']))
	for (const media of contract.documentMedia) {
		lines.push(
			row([
				media.legacyId,
				media.disposition,
				media.galleryAttachmentIds?.join(', ') ?? '—',
				media.inProseAttachmentIds?.join(', ') ?? '—',
				media.reason,
			]),
		)
	}
	lines.push('')

	pushSection(
		lines,
		'Фото, возвращённые в тексты',
		['Legacy ID', 'Вложение', 'Фото', 'Место (по локалям)'],
		restoreRows(contract),
	)
	pushSection(
		lines,
		'Случайные галереи, возвращённые в тексты',
		['Legacy ID', 'Номер галереи', 'Фото за раз', 'Место (по локалям)'],
		randomGalleryRows(contract),
	)
	pushSection(
		lines,
		'Повторы фото',
		['Повтор', 'Показывается вместо него', 'Фото'],
		duplicateRows(contract),
	)
	pushSection(
		lines,
		'Фото, которых нет в корпусе',
		['Альбом', 'Пропущенные вложения'],
		contract.albums.flatMap((album) =>
			album.missingAttachments ? [[album.legacyId, album.missingAttachments.join(', ')]] : [],
		),
	)

	return `${lines.join('\n')}\n`
}

function formatIdList(ids: string[]): string {
	return ids.length === 0 ? '— (none)' : ids.join(', ')
}
