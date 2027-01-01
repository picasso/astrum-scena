import { execFile } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import {
	access,
	constants,
	mkdir,
	open,
	readFile,
	rename,
	rm,
	unlink,
	writeFile,
} from 'node:fs/promises'
import path from 'node:path'
import { promisify } from 'node:util'

import {
	assertValidRepositoryContent,
	loadSiteSection,
	type Locale,
	serializeMarkdownDocument,
	serializeYamlDocument,
	sourceLegacyId,
} from '@picasso-ai/astrum-scena/migration'
import { format, resolveConfig } from 'prettier'

import type { ContentDecisions } from '../../decisions.ts'
import { printNotices } from '../../decisions-gate.ts'
import type { FullReconciliation } from '../../full-mapping.ts'
import { checkFullCandidate, type FullCandidateCheck } from '../../import-modes.ts'
import type { ImportCandidate, ImportedDocument } from '../../importer.ts'
import { dataFile, type MigrationPaths, migrationPaths, reportFile, sitePath } from '../../paths.ts'
import type { TranslationCounts } from '../../translations.ts'
import { BIN } from '../registry.ts'
import type { CliContext } from '../run.ts'

// `import`: the normalized corpus with the decision contract and the owner's editorial becomes the
// site's `src/content`, an import report and the ownership sidecar, which records the sha256 of every
// file the import owns. The write is one transaction under a lock: staged, swapped in with backups and
// rolled back on failure, and an interrupted run is rolled back by the next one.
//
// Without a sidecar the import bootstraps and refuses to overwrite a file it does not own. Over an
// existing generation it writes only with `--bootstrap` (ADR-0011), never over a file edited since the
// import, and removes the files the decisions no longer import. `--check` writes nothing: it always builds and checks the candidate, and compares it
// byte for byte with the tree only while the tree is still the import's (ADR-0012); with
// `migration.strictImport` a tree that is not fails

const execFileAsync = promisify(execFile)

// the lock, the journal and the staged and backed-up files of a transaction, relative to the site root
export const IMPORT_CACHE_DIR = '.cache/content-import'
const DEFAULT_LEASE_MS = 30_000

export type ProcessIdentity =
	{ state: 'running'; start: string } | { state: 'absent' } | { state: 'unknown' }

// seams for the tests: a short lease, the identity of a lock owner, and a failure or a hard
// interruption after the given number of published files
export type ImportHooks = {
	leaseMs?: number
	inspectProcess?: (pid: number) => Promise<ProcessIdentity>
	failAfter?: number
	interruptAfter?: number
}

// thrown by the `interruptAfter` seam: it leaves the journal and the lock behind, as a crash would
class ImportInterrupted extends Error {}

type Ownership = {
	version: 1
	generation: string
	files: {
		path: string
		sourceKey: string
		sha256: string
	}[]
}

type LockRecord = {
	pid: number
	processStart: string
	startedAt: string
	heartbeatAt: string
	token: string
}

type Journal = {
	version: 1
	lockToken: string
	backupRoot: string
	stageRoot: string
	paths: {
		relativePath: string
		hadOriginal: boolean
	}[]
}

type Workspace = {
	root: string
	paths: MigrationPaths
	cacheRoot: string
	lockPath: string
	journalPath: string
	ownershipPath: string
	hooks: ImportHooks
	out: (line: string) => void
	err: (line: string) => void
}

function sha256(value: string | Buffer): string {
	return createHash('sha256').update(value).digest('hex')
}

async function exists(filePath: string): Promise<boolean> {
	try {
		await access(filePath, constants.F_OK)
		return true
	} catch {
		return false
	}
}

function absoluteOwnedPath(workspace: Workspace, relativePath: string): string {
	const absolute = path.resolve(workspace.root, relativePath)
	if (!absolute.startsWith(`${workspace.root}${path.sep}`)) {
		throw new Error(`Owned path escapes the site root: ${relativePath}`)
	}
	return absolute
}

async function formatArtifact(
	workspace: Workspace,
	relativePath: string,
	content: string,
): Promise<string> {
	const filePath = absoluteOwnedPath(workspace, relativePath)
	return format(content, { ...(await resolveConfig(filePath)), filepath: filePath })
}

async function inspectProcess(pid: number): Promise<ProcessIdentity> {
	try {
		const { stdout } = await execFileAsync('ps', ['-o', 'lstart=', '-p', String(pid)])
		const start = stdout.trim()
		return start ? { state: 'running', start } : { state: 'absent' }
	} catch (error) {
		return (error as { code?: number | string }).code === 1
			? { state: 'absent' }
			: { state: 'unknown' }
	}
}

// written aside and renamed into place, so a crash never leaves a truncated journal that recovery
// cannot parse
async function writeJson(filePath: string, value: unknown): Promise<void> {
	await mkdir(path.dirname(filePath), { recursive: true })
	const temporaryPath = `${filePath}.${randomUUID()}.tmp`
	await writeFile(temporaryPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
	await rename(temporaryPath, filePath)
}

async function acquireLock(workspace: Workspace): Promise<{
	record: LockRecord
	replacedToken?: string
	stopHeartbeat: () => Promise<void>
}> {
	const { lockPath, journalPath } = workspace
	const leaseMs = workspace.hooks.leaseMs ?? DEFAULT_LEASE_MS
	const inspect = workspace.hooks.inspectProcess ?? inspectProcess
	await mkdir(workspace.cacheRoot, { recursive: true })
	let replacedToken: string | undefined
	for (;;) {
		const now = new Date()
		const owner = await inspect(process.pid)
		if (owner.state !== 'running') {
			throw new Error('Cannot determine the current process identity for the import lock')
		}
		const record: LockRecord = {
			pid: process.pid,
			processStart: owner.start,
			startedAt: now.toISOString(),
			heartbeatAt: now.toISOString(),
			token: randomUUID(),
		}
		try {
			const handle = await open(lockPath, 'wx')
			await handle.writeFile(`${JSON.stringify(record)}\n`, 'utf8')
			await handle.close()
			let heartbeatTask = Promise.resolve()
			const timer = setInterval(() => {
				heartbeatTask = heartbeatTask.then(async () => {
					const temporaryPath = `${lockPath}.${record.token}.tmp`
					try {
						const current = JSON.parse(await readFile(lockPath, 'utf8')) as LockRecord
						if (current.token !== record.token) return
						record.heartbeatAt = new Date().toISOString()
						await writeFile(temporaryPath, `${JSON.stringify(record)}\n`, 'utf8')
						await rename(temporaryPath, lockPath)
					} catch {
						await rm(temporaryPath, { force: true })
					}
				})
			}, leaseMs / 3)
			timer.unref()
			return {
				record,
				...(replacedToken ? { replacedToken } : {}),
				stopHeartbeat: async () => {
					clearInterval(timer)
					await heartbeatTask
					if (await exists(journalPath)) return
					if (!(await exists(lockPath))) return
					const current = JSON.parse(await readFile(lockPath, 'utf8')) as LockRecord
					if (current.token === record.token) await unlink(lockPath)
				},
			}
		} catch (error) {
			if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
			const current = JSON.parse(await readFile(lockPath, 'utf8')) as LockRecord
			const leaseAge = Date.now() - Date.parse(current.heartbeatAt)
			if (leaseAge <= leaseMs) {
				throw new Error(`The import lock is active (pid ${current.pid})`)
			}
			const liveOwner = await inspect(current.pid)
			if (liveOwner.state === 'unknown') {
				throw new Error(`Cannot verify the expired import lock owner (pid ${current.pid})`)
			}
			if (liveOwner.state === 'running' && liveOwner.start === current.processStart) {
				throw new Error(`The import lock is active (pid ${current.pid})`)
			}
			const verified = JSON.parse(await readFile(lockPath, 'utf8')) as LockRecord
			if (
				verified.token !== current.token ||
				verified.heartbeatAt !== current.heartbeatAt ||
				Date.now() - Date.parse(verified.heartbeatAt) <= leaseMs
			) {
				continue
			}
			replacedToken = current.token
			try {
				await unlink(lockPath)
			} catch (error) {
				if ((error as NodeJS.ErrnoException).code === 'ENOENT') continue
				throw error
			}
		}
	}
}

async function rollback(workspace: Workspace, journal: Journal): Promise<void> {
	for (const entry of [...journal.paths].reverse()) {
		const target = absoluteOwnedPath(workspace, entry.relativePath)
		const backup = path.join(journal.backupRoot, entry.relativePath)
		const hasBackup = await exists(backup)
		if (entry.hadOriginal && !hasBackup) continue
		if (await exists(target)) await rm(target, { force: true })
		if (entry.hadOriginal && hasBackup) {
			await mkdir(path.dirname(target), { recursive: true })
			await rename(backup, target)
		}
	}
	await rm(journal.stageRoot, { force: true, recursive: true })
	await rm(journal.backupRoot, { force: true, recursive: true })
	await rm(workspace.journalPath, { force: true })
}

async function recoverIfNeeded(
	workspace: Workspace,
	replacedToken: string | undefined,
	currentToken: string,
): Promise<void> {
	if (!(await exists(workspace.journalPath))) return
	const journal = JSON.parse(await readFile(workspace.journalPath, 'utf8')) as Journal
	if (!replacedToken || journal.lockToken !== replacedToken) {
		throw new Error('The transaction journal does not match the recoverable stale lock')
	}
	journal.lockToken = currentToken
	await writeJson(workspace.journalPath, journal)
	await rollback(workspace, journal)
	workspace.out('import: recovered an interrupted transaction')
}

const code = (value: string): string => `\`${value}\``
const codeList = (values: readonly string[]): string => values.map(code).join(', ') || '—'

type ReportInputs = {
	candidate: ImportCandidate
	reconciliation: FullReconciliation
	decisions: ContentDecisions
	translationCounts: TranslationCounts
	referenceLocale: Locale
}

// the import report stays in Russian: it is a document of the site
function reportMarkdown({
	candidate,
	reconciliation,
	decisions,
	translationCounts,
	referenceLocale,
}: ReportInputs): string {
	const rows = candidate.report
		.map(
			(item) =>
				`| \`${item.entity}\` | \`${item.field}\` | ${item.action} | ${item.detail.replaceAll('|', '\\|')} |`,
		)
		.join('\n')
	const { imported } = reconciliation

	const lossCounts = { sanitize: 0, drop: 0 }
	for (const item of candidate.report) {
		if (item.action === 'sanitize') lossCounts.sanitize += 1
		else if (item.action === 'drop') lossCounts.drop += 1
	}

	// until its translation is approved, a published article omits the translated body rather than
	// copy the reference text
	const translationBatch = decisions.articles
		.filter(
			(article) => article.action !== 'exclude' && article.translationAction === 'translate',
		)
		.map((article) => article.canonical?.id)
		.filter((id): id is string => Boolean(id))
		.sort()
	const deferredTranslations = translationCounts.translated - translationCounts.approved

	// pins "exactly the decision-derived documents are published"; every locale of a document shares
	// one status, so the reference-locale file is enough
	const documentStatus = (collection: string) => {
		const published: string[] = []
		const draft: string[] = []
		for (const document of candidate.documents) {
			if (
				document.collection !== collection ||
				document.entry.data.locale !== referenceLocale
			)
				continue
			;(document.entry.data.status === 'published' ? published : draft).push(
				document.entry.data.translationKey,
			)
		}
		return { published: published.sort(), draft: draft.sort() }
	}
	const articleStatus = documentStatus('articles')
	const pageStatus = documentStatus('pages')
	const courseStatus = documentStatus('courses')

	// every legacy media reference is accounted for, so none is lost silently
	const aboutRefs = [
		...(decisions.aboutMedia?.galleries ?? []),
		...(decisions.aboutMedia?.inProse ?? []),
	]
	const aboutBy = (disposition: string): number =>
		aboutRefs.filter((ref) => ref.disposition === disposition).length
	const aboutRestores = aboutRefs
		.filter((ref) => ref.disposition === 'restore')
		.map((ref) => `\`${ref.canonicalPhotoId}\` @${ref.stage ?? 'current-active'} (${ref.ref})`)
	const docMediaBy = (disposition: string): number =>
		decisions.documentMedia.filter((media) => media.disposition === disposition).length
	const inlineDrops = candidate.report.filter(
		(item) => item.field === 'content.images' && item.action === 'drop',
	).length

	const aboutSection = decisions.aboutMedia
		? `About-страница (\`${decisions.aboutMedia.legacyId}\`): **${aboutBy('restore')}** restore, **${aboutBy('defer')}** defer,
**${aboutBy('exclude')}** exclude. Каждый restore стоит в странице блоком \`WrapAround\` перед
блоком с якорем своей локали, и страница пишется как \`.mdx\`; локаль без якоря остаётся без
фото (строка review в таблице):
${aboutRestores.map((entry) => `- ${entry}`).join('\n')}\n\n`
		: ''

	// a contract without the feature keeps the text its report has had
	const rowsOf = (field: string): number =>
		candidate.report.filter((item) => item.field === field).length
	const restored = rowsOf('content.restores')
	const hasRestores = decisions.documentMedia.some((media) => media.restores.length > 0)
	const restoresNote = !hasRestores
		? 'exclude (restore для не-About запрещён контрактом).'
		: `exclude; возвращено в тексты фото: **${restored}**, каждое стоит блоком \`WrapAround\` перед своим
якорем, и документ пишется как \`.mdx\` (строки \`content.restores\`).`
	const duplicates = rowsOf('duplicateOf')
	const missing = decisions.albums.reduce(
		(sum, album) => sum + (album.missingAttachments?.length ?? 0),
		0,
	)
	const photosSection =
		duplicates + missing === 0
			? ''
			: `## Повторы и пропуски фото

- Повторы (\`duplicateOf\`), вместо которых показано основное фото: **${duplicates}**.
- Фото альбомов, которых нет в корпусе (\`missingAttachments\`): **${missing}**.

`

	return `# Отчёт импорта

Отчёт создан детерминированно командой \`${BIN} import\` из decision-контракта, нормализованного
корпуса и owner editorial. Напрямую не редактируется: файл под ownership sidecar.

## Источники (корпус)

- Альбомов: **${decisions.albums.length}**.
- Вложений (attachments): **${decisions.attachments.length}**.
- Статей: **${decisions.articles.length}**.
- Страниц: **${decisions.pages.length}**.

## Сгенерировано

- Альбомов: **${imported.albums}**.
- Фотографий: **${imported.photos}**.
- Статей (translation keys): **${imported.articles}**.
- Страниц (translation keys): **${imported.pages}**.
- Курсов (translation keys): **${imported.courses}**.

## Disposition

- Transform (статья → курс): **${reconciliation.transformed}**.
- Excluded (намеренно вне сайта): **${reconciliation.excluded}**.
- Skipped (формат записи, \`postFormats: skip\`): **${reconciliation.skipped}**.
- Review-заметки (non-blocking): **${reconciliation.review}**.
- Sanitization: presentation-разметка срезана в **${lossCounts.sanitize}** телах; безопасные authored
  links сохранены как Markdown; отброшено полей/тегов (drop): **${lossCounts.drop}**. Пер-сущностные
  детали и link occurrence counts — в таблице «Решения и потери».

## Публикация

Альбомы, фото и документы публикуются по \`publicationIntent\` из decision-контракта; publication input
добавляет авторскую редактуру одного альбома и его фото. Остальное остаётся \`draft\`. Subset gate
гарантирует инвариант \`published media IDs ⊆ активный image descriptor\`.

## Переводы

Translate-set (\`translationAction: translate\`) — **${translationCounts.translated}** источников (статьи + курсы). Owner-approved: **${translationCounts.approved}**; ожидают перевода/approval: **${deferredTranslations}**. Reconciliation: translated ${translationCounts.translated} + excluded ${translationCounts.excluded} + not-needed ${translationCounts.notNeeded} = ${translationCounts.total} article sources. До approval published-документы опускают body перевода, а не копируют текст опорной локали: ${codeList(translationBatch)}.

## Published / draft документы

Опубликованы ровно decision-derived документы (пара локалей несёт единый status).

- Статьи — published: ${codeList(articleStatus.published)}.
- Статьи — draft: ${codeList(articleStatus.draft)}.
- Страницы — published: ${codeList(pageStatus.published)}.
- Страницы — draft: ${codeList(pageStatus.draft)}.
- Курсы — published: ${codeList(courseStatus.published)}.
- Курсы — draft: ${codeList(courseStatus.draft)}.

## Embedded-media reconciliation

${aboutSection}Прочие документы (\`documentMedia\`): **${docMediaBy('defer')}** defer, **${docMediaBy('exclude')}**
${restoresNote}

Инлайн-изображения (\`wp-image\`), снятые из тел документов: **${inlineDrops}**; каждое — строка
\`content.images\` в таблице «Решения и потери»; фото, которое вернул restore, там не значится.

${photosSection}## Решения и потери

| Сущность | Поле | Действие | Деталь |
| --- | --- | --- | --- |
${rows}
`
}

// the importer materializes migrated content only, so every artifact carries a legacy source; a new
// (sha-anchored) master never flows through this path, so a missing source fails closed
function requireLegacyId(source: { legacyId?: string } | undefined, artifactPath: string): string {
	const legacyId = sourceLegacyId(source)
	if (!legacyId) throw new Error(`import artifact "${artifactPath}" has no legacy source`)
	return legacyId
}

// a document with a block of the core is written as MDX; ownership and `--check` take the same path
const documentPath = ({ collection, entry, format }: ImportedDocument): string =>
	`src/content/${collection}/${entry.data.translationKey}.${entry.data.locale}.${format}`

type ReportPaths = { json: string; markdown: string }

function reportPaths(workspace: Workspace): ReportPaths {
	return {
		json: sitePath(workspace.root, dataFile(workspace.paths, 'importReport')),
		markdown: sitePath(workspace.root, reportFile(workspace.paths, 'importReport')),
	}
}

function artifactSourceKeys(
	workspace: Workspace,
	candidate: ImportCandidate,
	referenceLocale: Locale,
): Map<string, string> {
	const result = new Map<string, string>()
	for (const entry of candidate.snapshot.albums) {
		const file = `src/content/albums/${entry.id}.yaml`
		result.set(file, requireLegacyId(entry.data, file))
	}
	for (const entry of candidate.snapshot.photos) {
		const file = `src/content/photos/${entry.id}.yaml`
		result.set(file, requireLegacyId(entry.data, file))
	}
	// `legacyId` is a reference-locale field (ADR-0013) that other locale files lack, so every locale
	// file takes its ownership key from the reference sibling
	const referenceLegacyIdByKey = new Map<string, string>()
	for (const document of candidate.documents) {
		const { collection, entry } = document
		if (entry.data.locale !== referenceLocale) continue
		referenceLegacyIdByKey.set(
			`${collection}:${entry.data.translationKey}`,
			requireLegacyId(entry.data, documentPath(document)),
		)
	}
	for (const document of candidate.documents) {
		const { collection, entry } = document
		const file = documentPath(document)
		const legacyId = referenceLegacyIdByKey.get(`${collection}:${entry.data.translationKey}`)
		if (!legacyId) {
			throw new Error(`import artifact "${file}" has no reference-locale legacy source`)
		}
		result.set(file, `${legacyId}:${entry.data.locale}`)
	}
	const reports = reportPaths(workspace)
	result.set(reports.json, 'report:json')
	result.set(reports.markdown, 'report:markdown')
	return result
}

async function buildArtifacts(
	workspace: Workspace,
	inputs: ReportInputs,
): Promise<Map<string, string>> {
	const { candidate } = inputs
	const artifacts = new Map<string, string>()
	const add = async (relativePath: string, content: string) =>
		artifacts.set(relativePath, await formatArtifact(workspace, relativePath, content))
	for (const entry of candidate.snapshot.albums)
		await add(`src/content/albums/${entry.id}.yaml`, serializeYamlDocument(entry.data))
	for (const entry of candidate.snapshot.photos)
		await add(`src/content/photos/${entry.id}.yaml`, serializeYamlDocument(entry.data))
	for (const document of candidate.documents)
		await add(
			documentPath(document),
			serializeMarkdownDocument(document.entry.data, document.body),
		)
	const reports = reportPaths(workspace)
	await add(reports.json, `${JSON.stringify({ version: 1, items: candidate.report }, null, 2)}\n`)
	await add(reports.markdown, reportMarkdown(inputs))
	return new Map([...artifacts].sort(([left], [right]) => left.localeCompare(right)))
}

function buildOwnership(
	artifacts: Map<string, string>,
	sourceKeys: Map<string, string>,
): Ownership {
	const files = [...artifacts].map(([relativePath, content]) => {
		const sourceKey = sourceKeys.get(relativePath)
		if (!sourceKey) throw new Error(`Missing canonical source key for ${relativePath}`)
		return { path: relativePath, sourceKey, sha256: sha256(content) }
	})
	return {
		version: 1,
		generation: sha256(JSON.stringify(files)),
		files,
	}
}

async function readOwnership(
	workspace: Workspace,
): Promise<{ bytes: string; value: Ownership } | undefined> {
	if (!(await exists(workspace.ownershipPath))) return undefined
	const bytes = await readFile(workspace.ownershipPath, 'utf8')
	return { bytes, value: JSON.parse(bytes) as Ownership }
}

async function formatOwnership(workspace: Workspace, ownership: Ownership): Promise<string> {
	return formatArtifact(
		workspace,
		sitePath(workspace.root, workspace.ownershipPath),
		`${JSON.stringify(ownership, null, 2)}\n`,
	)
}

// the owned files that differ from the sha256 the sidecar recorded, a missing one included
async function editedOwnedFiles(workspace: Workspace, ownership: Ownership): Promise<string[]> {
	const edited: string[] = []
	for (const file of ownership.files) {
		const target = absoluteOwnedPath(workspace, file.path)
		if (!(await exists(target)) || sha256(await readFile(target)) !== file.sha256)
			edited.push(file.path)
	}
	return edited
}

async function assertOwnedFilesUnchanged(
	workspace: Workspace,
	ownership: Ownership,
): Promise<void> {
	for (const file of ownership.files) {
		const target = absoluteOwnedPath(workspace, file.path)
		if (!(await exists(target))) {
			throw new Error(`Importer-owned file is missing: ${file.path}`)
		}
		if (sha256(await readFile(target)) !== file.sha256) {
			throw new Error(
				`Manual drift detected in importer-owned file: ${file.path}; the site is in working mode (ADR-0012), so the import does not overwrite it`,
			)
		}
	}
}

async function bootstrapPreflight(
	workspace: Workspace,
	artifacts: Map<string, string>,
): Promise<void> {
	for (const relativePath of artifacts.keys()) {
		if (await exists(absoluteOwnedPath(workspace, relativePath))) {
			throw new Error(`Refusing to bootstrap over unowned file: ${relativePath}`)
		}
	}
}

// a re-import whose decisions changed the set of files: the new ones join the ownership and the ones no
// decision keeps go, all of them untouched since the import. Returns the ones to remove
async function replacePreflight(
	workspace: Workspace,
	current: Ownership,
	desired: Ownership,
): Promise<string[]> {
	const owned = new Map(current.files.map((file) => [file.path, file.sourceKey]))
	const desiredPaths = new Set(desired.files.map((file) => file.path))
	for (const file of desired.files) {
		const sourceKey = owned.get(file.path)
		if (sourceKey === undefined) {
			if (await exists(absoluteOwnedPath(workspace, file.path)))
				throw new Error(`Refusing to import over an unowned file: ${file.path}`)
		} else if (sourceKey !== file.sourceKey)
			throw new Error(
				`${file.path} belongs to ${sourceKey}, and the decisions give it to ${file.sourceKey}; choose another ID`,
			)
	}
	await assertOwnedFilesUnchanged(workspace, current)
	return [...owned.keys()].filter((relativePath) => !desiredPaths.has(relativePath))
}

// a re-import that may only add the files the listed source keys own
async function expandPreflight(
	workspace: Workspace,
	current: Ownership,
	artifacts: Map<string, string>,
	desiredOwnership: Ownership,
	sourceKeys: Map<string, string>,
	expansionSourceKeys: string[],
): Promise<void> {
	const unknownKeys = expansionSourceKeys
		.filter((key) => ![...sourceKeys.values()].includes(key))
		.sort()
	if (unknownKeys.length > 0) {
		throw new Error(
			`Expansion source keys are absent from the import mapping: ${unknownKeys.join(', ')}`,
		)
	}
	const expansionPaths = [...sourceKeys]
		.filter(([, key]) => expansionSourceKeys.includes(key))
		.map(([relativePath]) => relativePath)
		.sort()
	const desiredPaths = new Set(artifacts.keys())
	const currentPaths = current.files.map((file) => file.path)
	const currentPathSet = new Set(currentPaths)
	// expanding keys that are already owned is an error, not a no-op
	if (expansionPaths.every((relativePath) => currentPathSet.has(relativePath))) {
		throw new Error(
			`Ownership expansion not needed: ${expansionSourceKeys.slice().sort().join(', ')} already owned`,
		)
	}
	for (const relativePath of currentPaths) {
		if (!desiredPaths.has(relativePath)) {
			throw new Error(`Ownership expansion must not remove owned path: ${relativePath}`)
		}
	}
	const added = [...desiredPaths]
		.filter((relativePath) => !currentPathSet.has(relativePath))
		.sort()
	if (JSON.stringify(added) !== JSON.stringify(expansionPaths)) {
		throw new Error(
			`Ownership expansion added unexpected paths: expected ${JSON.stringify(expansionPaths)}, got ${JSON.stringify(added)}`,
		)
	}
	const desiredSourceKeyByPath = new Map(
		desiredOwnership.files.map((file) => [file.path, file.sourceKey]),
	)
	for (const file of current.files) {
		if (desiredSourceKeyByPath.get(file.path) !== file.sourceKey) {
			throw new Error(`Ownership expansion must not reassign the source key of ${file.path}`)
		}
	}
	await assertOwnedFilesUnchanged(workspace, current)
	// never overwrite a file the importer does not own
	for (const relativePath of expansionPaths) {
		if (await exists(absoluteOwnedPath(workspace, relativePath))) {
			throw new Error(`Refusing to expand over an existing target file: ${relativePath}`)
		}
	}
}

async function assertNoTransaction(workspace: Workspace, when: string): Promise<void> {
	if ((await exists(workspace.lockPath)) || (await exists(workspace.journalPath))) {
		throw new Error(`The import lock or journal exists ${when}; run ${BIN} import to recover`)
	}
}

async function compareProjection(
	workspace: Workspace,
	artifacts: Map<string, string>,
	ownership: Ownership,
	before: { bytes: string },
): Promise<void> {
	const firstRead = new Map<string, string>()
	for (const [relativePath, expected] of artifacts) {
		const target = absoluteOwnedPath(workspace, relativePath)
		if (!(await exists(target)))
			throw new Error(`Importer-owned file is missing: ${relativePath}`)
		const current = await readFile(target, 'utf8')
		if (current !== expected) throw new Error(`Generated content drift: ${relativePath}`)
		firstRead.set(relativePath, current)
	}
	if (before.bytes !== (await formatOwnership(workspace, ownership))) {
		throw new Error('Import ownership sidecar drift')
	}
	await assertNoTransaction(workspace, 'after the comparison')
	const after = await readOwnership(workspace)
	if (!after || after.bytes !== before.bytes)
		throw new Error('The import generation changed during --check')
	for (const [relativePath, expected] of firstRead) {
		const current = await readFile(absoluteOwnedPath(workspace, relativePath), 'utf8')
		if (current !== expected)
			throw new Error(`An import artifact changed during --check: ${relativePath}`)
	}
}

async function publish(
	workspace: Workspace,
	artifacts: Map<string, string>,
	removed: readonly string[],
	ownership: Ownership,
	lockToken: string,
	referenceLocale: Locale,
): Promise<void> {
	const token = randomUUID()
	const stageRoot = path.join(workspace.cacheRoot, 'staging', token)
	const backupRoot = path.join(workspace.cacheRoot, 'backups', token)
	const sidecar = await formatOwnership(workspace, ownership)
	const allArtifacts = new Map([
		...artifacts,
		[sitePath(workspace.root, workspace.ownershipPath), sidecar],
	])
	for (const [relativePath, content] of allArtifacts) {
		const stagePath = path.join(stageRoot, relativePath)
		await mkdir(path.dirname(stagePath), { recursive: true })
		await writeFile(stagePath, content, 'utf8')
	}
	const journal: Journal = {
		version: 1,
		lockToken,
		backupRoot,
		stageRoot,
		paths: await Promise.all(
			[...allArtifacts.keys(), ...removed].map(async (relativePath) => ({
				relativePath,
				hadOriginal: await exists(absoluteOwnedPath(workspace, relativePath)),
			})),
		),
	}
	await writeJson(workspace.journalPath, journal)
	try {
		let publishedCount = 0
		for (const entry of journal.paths) {
			const target = absoluteOwnedPath(workspace, entry.relativePath)
			const staged = path.join(stageRoot, entry.relativePath)
			if (entry.hadOriginal) {
				const backup = path.join(backupRoot, entry.relativePath)
				await mkdir(path.dirname(backup), { recursive: true })
				await rename(target, backup)
			}
			if (allArtifacts.has(entry.relativePath)) {
				await mkdir(path.dirname(target), { recursive: true })
				await rename(staged, target)
			}
			publishedCount += 1
			if (workspace.hooks.interruptAfter === publishedCount)
				throw new ImportInterrupted(`Interrupted after ${publishedCount} files`)
			if (workspace.hooks.failAfter === publishedCount)
				throw new Error(`Injected publish failure after ${publishedCount} files`)
		}
		await assertValidRepositoryContent(workspace.root, referenceLocale)
		// removing the journal commits the generation; nothing after it may roll back
		await rm(workspace.journalPath, { force: true })
	} catch (error) {
		if (!(error instanceof ImportInterrupted)) await rollback(workspace, journal)
		throw error
	}
	await rm(stageRoot, { force: true, recursive: true })
	await rm(backupRoot, { force: true, recursive: true })
	workspace.out(`import: published generation ${ownership.generation}`)
	if (removed.length > 0)
		workspace.out(
			`import: removed ${removed.length} file(s) the decisions no longer import: ${removed.join(', ')}`,
		)
}

// comma-separated source keys; a key itself never holds a comma
function parseExpandOwnership(value: string | true | undefined): string[] {
	if (value === undefined) return []
	const keys = String(value).split(',')
	if (keys.some((key) => !key.trim())) {
		throw new Error('--expand-ownership needs a comma-separated list of source keys')
	}
	const duplicates = keys.filter((key, index) => keys.indexOf(key) !== index)
	if (duplicates.length > 0) {
		throw new Error(
			`--expand-ownership received duplicate source keys: ${[...new Set(duplicates)].sort().join(', ')}`,
		)
	}
	return keys
}

async function project(
	workspace: Workspace,
	check: FullCandidateCheck,
): Promise<{
	artifacts: Map<string, string>
	sourceKeys: Map<string, string>
	ownership: Ownership
}> {
	const artifacts = await buildArtifacts(workspace, check)
	const sourceKeys = artifactSourceKeys(workspace, check.candidate, check.referenceLocale)
	return { artifacts, sourceKeys, ownership: buildOwnership(artifacts, sourceKeys) }
}

// read-only, so it takes no lock: reconciliation and the coverage gate run inside
// `checkFullCandidate`, then the tree and the sidecar are compared with the projection while the tree
// is still the import's
async function runCheck(workspace: Workspace): Promise<number> {
	// first, so a broken input never hides an interrupted transaction from the closure's check
	await assertNoTransaction(workspace, 'before --check')
	const check = await checkFullCandidate(workspace.root, workspace.paths)
	const { artifacts, ownership } = await project(workspace, check)
	await assertNoTransaction(workspace, 'before --check')
	const before = await readOwnership(workspace)
	if (!before) throw new Error(`The import ownership sidecar is missing; run ${BIN} import`)
	const edited = await editedOwnedFiles(workspace, before.value)
	const { imported } = check.reconciliation
	const summary = `imported albums=${imported.albums} photos=${imported.photos} articles=${imported.articles} pages=${imported.pages} courses=${imported.courses}; transformed=${check.reconciliation.transformed} excluded=${check.reconciliation.excluded} skipped=${check.reconciliation.skipped} review=${check.reconciliation.review}`
	if (edited.length > 0 && loadSiteSection(workspace.root, 'migration')?.strictImport === true)
		throw new Error(
			`${edited.length} imported file(s) are edited or missing, and migration.strictImport of site.yaml keeps them as the import wrote them: ${edited.join(', ')}; restore them and change the migration data instead, or remove the key to edit the content by hand`,
		)
	if (edited.length > 0) {
		workspace.out(
			`import check: PASS (inputs and candidate; ${summary}). src/content is in working mode (ADR-0012): ${edited.length} owned file(s) edited since the import, such as ${edited[0]}, so the projection is not compared`,
		)
		printNotices(workspace.err, 'import', check.notices)
		return 0
	}
	await compareProjection(workspace, artifacts, ownership, before)
	workspace.out(`import check: PASS (${artifacts.size} artifacts; ${summary})`)
	printNotices(workspace.err, 'import', check.notices)
	return 0
}

async function runWrite(
	workspace: Workspace,
	options: { bootstrap: boolean; expandOwnership: string[] },
): Promise<number> {
	// everything is built inside the lock and after `recoverIfNeeded`: an interrupted transaction is
	// rolled back first, restoring the owned files and the sidecar the build then reads
	const lock = await acquireLock(workspace)
	try {
		await recoverIfNeeded(workspace, lock.replacedToken, lock.record.token)
		const current = await readOwnership(workspace)
		if (current && !options.bootstrap) {
			throw new Error(
				`Refusing to re-import over the existing import generation (${sitePath(workspace.root, workspace.ownershipPath)}). ` +
					'The imported content may already carry corrections (ADR-0011); pass --bootstrap to re-import on purpose.',
			)
		}
		const check = await checkFullCandidate(workspace.root, workspace.paths)
		const { artifacts, sourceKeys, ownership } = await project(workspace, check)
		let removed: string[] = []
		if (!current) {
			if (options.expandOwnership.length > 0)
				throw new Error('Ownership expansion requires an existing import generation')
			await bootstrapPreflight(workspace, artifacts)
		} else {
			// the reconciliation already pins the artifact set to the decisions, so a re-import follows
			// them; with listed keys it may only add their files
			if (options.expandOwnership.length > 0)
				await expandPreflight(
					workspace,
					current.value,
					artifacts,
					ownership,
					sourceKeys,
					options.expandOwnership,
				)
			else removed = await replacePreflight(workspace, current.value, ownership)
		}
		await publish(
			workspace,
			artifacts,
			removed,
			ownership,
			lock.record.token,
			check.referenceLocale,
		)
		printNotices(workspace.err, 'import', check.notices)
		return 0
	} finally {
		await lock.stopHeartbeat()
	}
}

function workspaceOf(context: CliContext, hooks: ImportHooks): Workspace {
	const { root } = context
	const paths = migrationPaths(root)
	const cacheRoot = path.join(root, IMPORT_CACHE_DIR)
	return {
		root,
		paths,
		cacheRoot,
		lockPath: path.join(cacheRoot, 'lock'),
		journalPath: path.join(cacheRoot, 'journal.json'),
		ownershipPath: dataFile(paths, 'ownership'),
		hooks,
		out: context.out,
		err: context.err,
	}
}

// whether a run left its lock or journal behind, so a transaction may still need a rollback
export async function hasImportTransaction(context: CliContext): Promise<boolean> {
	const { lockPath, journalPath } = workspaceOf(context, {})
	return (await exists(lockPath)) || (await exists(journalPath))
}

// takes the lock as a run would, rolls back an interrupted transaction and publishes nothing: all
// `import` still does once the site closed its migration phase. Returns whether a journal was rolled
// back; without one only an expired lock is removed
export async function rollbackImport(
	context: CliContext,
	hooks: ImportHooks = {},
): Promise<boolean> {
	const workspace = workspaceOf(context, hooks)
	const lock = await acquireLock(workspace)
	try {
		const journal = await exists(workspace.journalPath)
		await recoverIfNeeded(workspace, lock.replacedToken, lock.record.token)
		return journal
	} finally {
		await lock.stopHeartbeat()
	}
}

export async function runImport(context: CliContext, hooks: ImportHooks = {}): Promise<number> {
	const { options } = context
	const workspace = workspaceOf(context, hooks)
	const bootstrap = options['--bootstrap'] === true
	const expandOwnership = parseExpandOwnership(options['--expand-ownership'])
	if (options['--check'] === true) {
		if (bootstrap || expandOwnership.length > 0)
			throw new Error(
				'--check writes nothing, so it takes no --bootstrap or --expand-ownership',
			)
		return runCheck(workspace)
	}
	return runWrite(workspace, { bootstrap, expandOwnership })
}

export const importContent = (context: CliContext): Promise<number> => runImport(context)
