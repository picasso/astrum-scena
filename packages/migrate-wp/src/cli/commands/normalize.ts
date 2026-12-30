import { mkdir, readFile, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import { loadSiteSection } from '@picasso-ai/astrum-scena/migration'
import { format as formatPrettier } from 'prettier'
import sharp from 'sharp'

import { firstText, type SiteLanguages } from '../../language.ts'
import { CORPUS_FILE } from '../../legacy-corpus.ts'
import { sha256File } from '../../masters/files.ts'
import { folderTaxonomy } from '../../media.ts'
import { migrationPaths, NORMALIZED_DIR } from '../../paths.ts'
import { languageAdapter, loadSourceConfig } from '../../source-config.ts'
import {
	type NormalizeConfig,
	SOURCE_MANIFEST,
	sourceConfigDigest,
} from '../../source-config-digest.ts'
import { parseSqlZip } from '../../wordpress/mysql-dump.ts'
import {
	type LegacyContent,
	type LegacyPhoto,
	type LegacyTaxonomy,
	type NormalizedWordPress,
	normalizeWordPress,
} from '../../wordpress/normalize.ts'
import { optionPath } from '../option-path.ts'
import type { CliContext } from '../run.ts'

// `normalize`: the raw WordPress export (the SQL zip and the WXR) becomes the normalized legacy
// corpus under `<migration.dataDir>/legacy` and two reports in `<migration.reportsDir>`; both paths
// come from the `migration` section of the site config

export const INVENTORY_REPORT = 'wordpress-inventory.md'
export const QUALITY_REPORT = 'wordpress-quality-report.md'

type Options = {
	bootstrap: boolean
	reconciliation?: string
	sqlZip: string
	tablePrefix?: string
	uploads?: string
	wxr: string
}

const label = (cwd: string, file: string): string =>
	path.relative(cwd, file).split(path.sep).join('/') || '.'

// errata guard (ADR-0011): the normalized JSONL carries hand-made errata edits the raw WordPress
// export lacks, so an existing corpus is never overwritten without an explicit `--bootstrap`
async function assertBootstrapSafe(output: string, bootstrap: boolean, cwd: string): Promise<void> {
	if (bootstrap) return
	const normalizedDirectory = path.join(output, NORMALIZED_DIR)
	const existing: string[] = []
	for (const file of Object.values(CORPUS_FILE)) {
		try {
			if ((await stat(path.join(normalizedDirectory, file))).isFile()) existing.push(file)
		} catch (error) {
			// fail closed: only ENOENT counts as absent, so an unreadable file never permits an overwrite
			if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
		}
	}
	if (existing.length > 0) {
		throw new Error(
			`Refusing to overwrite existing normalized corpus (${existing.join(', ')}) in ${label(cwd, normalizedDirectory)}. ` +
				'This corpus is the canonical source text and is edited by hand via the errata loop (ADR-0011); ' +
				're-normalizing would clobber those edits. Correct the source through the errata procedure instead. ' +
				'If you intentionally want to re-bootstrap from the raw WordPress export, pass --bootstrap.',
		)
	}
}

function jsonLine(value: unknown): string {
	return `${JSON.stringify(value)}\n`
}

async function writeJsonLines(filePath: string, values: unknown[]): Promise<void> {
	await writeFile(filePath, values.map(jsonLine).join(''), 'utf8')
}

async function formatArtifact(content: string, parser: 'json' | 'markdown'): Promise<string> {
	return formatPrettier(content, {
		parser,
		printWidth: 100,
		proseWrap: 'always',
		singleQuote: true,
		useTabs: true,
	})
}

function analyzeWxr(raw: string) {
	const count = (pattern: RegExp) => [...raw.matchAll(pattern)].length
	const grouped = (pattern: RegExp) => {
		const result: Record<string, number> = {}
		for (const match of raw.matchAll(pattern)) {
			const value = match[1] ?? 'unknown'
			result[value] = (result[value] ?? 0) + 1
		}
		return result
	}
	return {
		baseBlogUrl: /<wp:base_blog_url>([^<]+)/.exec(raw)?.[1] ?? null,
		items: count(/<item>/g),
		postTypes: grouped(/<wp:post_type><!\[CDATA\[([^\]]+)/g),
		statuses: grouped(/<wp:status><!\[CDATA\[([^\]]+)/g),
		version: /<wp:wxr_version>([^<]+)/.exec(raw)?.[1] ?? null,
	}
}

function decodeXml(value: string): string {
	// `&amp;` goes last, so a double-encoded entity such as `&amp;lt;` stays literal
	return value
		.replaceAll('&lt;', '<')
		.replaceAll('&gt;', '>')
		.replaceAll('&quot;', '"')
		.replaceAll('&apos;', "'")
		.replaceAll('&amp;', '&')
}

function extractWxrLinks(raw: string): Map<number, string> {
	const links = new Map<number, string>()
	for (const item of raw.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
		const body = item[1] ?? ''
		const id = Number(/<wp:post_id>(\d+)<\/wp:post_id>/.exec(body)?.[1])
		const link = /<link>([^<]+)<\/link>/.exec(body)?.[1]
		if (Number.isInteger(id) && id > 0 && link) links.set(id, decodeXml(link.trim()))
	}
	return links
}

function contentTranslationGaps(values: LegacyContent[]): number {
	return values.filter((value) =>
		[value.title, value.excerpt, value.content].some((field) => field.missing.length > 0),
	).length
}

function taxonomyRows(taxonomies: LegacyTaxonomy[], names: string[]): LegacyTaxonomy[] {
	return taxonomies.filter((taxonomy) => names.includes(taxonomy.taxonomy))
}

const slugList = (slugs: string[]): string =>
	slugs.length > 0 ? slugs.map((slug) => `\`${slug}\``).join(', ') : '—'

function inventoryMarkdown(
	normalized: NormalizedWordPress,
	wxr: ReturnType<typeof analyzeWxr>,
	tableCounts: Record<string, number>,
	source: NormalizeConfig,
): string {
	const taxonomies = Object.entries(
		Object.groupBy(normalized.taxonomies, (taxonomy) => taxonomy.taxonomy),
	)
		.map(([taxonomy, values]) => `| \`${taxonomy}\` | ${values?.length ?? 0} |`)
		.join('\n')
	return `# Инвентаризация WordPress-контента

Сформировано командой \`astrum-scena-migrate-wp normalize\`.

## Источники

- WXR ${wxr.version ?? 'unknown'}: ${wxr.items} элементов, base URL — \`${wxr.baseBlogUrl ?? 'unknown'}\`.
- SQL: ${tableCounts.wp_posts ?? 0} строк \`wp_posts\`, ${tableCounts.wp_postmeta ?? 0} строк
  \`wp_postmeta\`.
- Сырые экспорты находятся вне Git; в репозитории хранится только manifest с размерами и SHA-256.

## Нормализованные сущности

| Сущность | Количество |
| --- | ---: |
| Страницы | ${normalized.pages.length} |
| Статьи и записи | ${normalized.articles.length} |
| Альбомы | ${normalized.albums.length} |
| Изображения-вложения | ${normalized.photos.length} |
| Термины всех таксономий | ${normalized.taxonomies.length} |

Альбомом считается страница — прямой потомок корня альбомов (${slugList(source.roots.albums.map((root) => root.page))}).
Статьями считаются страницы — потомки корня статей (${slugList(source.roots.articles.map((root) => root.page))}), а
также WordPress-записи \`post\`. Корни задаёт конфиг источника миграции. Это промежуточная
классификация, а не итоговая таксономия сайта: её задаёт импорт.

## Таксономии

| WordPress taxonomy | Количество |
| --- | ---: |
${taxonomies}

## WXR-контроль

\`\`\`json
${JSON.stringify({ postTypes: wxr.postTypes, statuses: wxr.statuses }, null, 2)}
\`\`\`
`
}

function qualityMarkdown(
	normalized: NormalizedWordPress,
	localPreviewCount: number | null,
	source: NormalizeConfig,
	site: SiteLanguages,
): string {
	const q = normalized.quality
	const folders = folderTaxonomy(source)
	const dynamicGalleries = [...normalized.albums, ...normalized.articles, ...normalized.pages]
		.flatMap((item) => item.galleries)
		.filter((gallery) => gallery.dynamic).length
	const codes = site.locales.map((locale) => locale.toUpperCase()).join('/')
	const reference = site.referenceLocale.toUpperCase()
	return `# Отчёт о качестве WordPress-источника

## Резюме

- Изображений-вложений: **${normalized.photos.length}**.
- Альбомов: **${normalized.albums.length}**.
- Сущностей с отсутствующим переводом и ${reference} fallback: **${q.missingTranslations.length}**.
- Сущностей с блоками других языков, отброшенными из ${codes}: **${q.foreignLanguageBlocks.length}**.
- Сущностей с текстом опорного языка (${reference}) без явной ${codes}-разметки: **${q.ambiguousNeutralLanguage.length}**.
- Битых ссылок на attachment ID из gallery shortcode: **${q.brokenGalleryAttachmentIds.length}**.
- Битых ссылок на папку медиатеки из gallery shortcode: **${q.brokenGalleryFolderIds.length}**.
- Случайных галерей: **${dynamicGalleries}**, документов с ними: **${q.dynamicGalleries.length}**.
- Битых \`post_parent\`: **${q.brokenParents.length}**.
- Битых term relationships: **${q.brokenTermRelationships.length}**.
- Отсутствующих корней классификации: **${q.missingClassificationRoots.length}**.
- Пропущенных страниц: **${q.skippedPages.length}**.
- Неразобранных \`_wp_attachment_metadata\`: **${q.unparsedAttachmentMetadata.length}**.
- Дублирующихся legacy URL: **${q.duplicateUrls.length}**.
- Дублирующихся attachment file paths: **${q.duplicateAttachmentFiles.length}**.
- Изображений без \`_wp_attached_file\`: **${q.missingAttachmentFiles.length}**.
- Изображений без album/gallery или media-folder связи: **${q.orphanPhotoIds.length}**.
${localPreviewCount === null ? '' : `- Локально найдено источников для превью: **${localPreviewCount}/${normalized.photos.length}**.`}

## Требуют внимания

### Отсутствующие переводы

Недостающая локаль получила текст ${reference}; запись перечисляет такие локали.

${q.missingTranslations.length ? q.missingTranslations.map(({ id, locales }) => `- \`${id}\`: ${locales.join(', ')}`).join('\n') : 'Не обнаружены.'}

### Блоки других языков

Блоки языков кроме ${codes} не попадают ни в один из них: их текст нужно перенести вручную или
отказаться от него.

${q.foreignLanguageBlocks.length ? q.foreignLanguageBlocks.map((id) => `- \`${id}\``).join('\n') : 'Не обнаружены.'}

### Текст опорного языка без явной языковой разметки

Такие поля qTranslate трактует как общие для всех языков. Они не объявлены автоматически
ошибочными, но требуют ручной проверки.

${q.ambiguousNeutralLanguage.length ? q.ambiguousNeutralLanguage.map((id) => `- \`${id}\``).join('\n') : 'Не обнаружены.'}

### Битые gallery attachment ID

${q.brokenGalleryAttachmentIds.length ? q.brokenGalleryAttachmentIds.map((id) => `- \`${id}\``).join('\n') : 'Не обнаружены.'}

### Битые ссылки галерей на папки медиатеки

${folders === undefined ? 'Медиатека не задана в конфиге источника: папки не проверяются.' : q.brokenGalleryFolderIds.length ? q.brokenGalleryFolderIds.map((id) => `- \`${id}\``).join('\n') : 'Не обнаружены.'}

### Динамические галереи

Галерея случайных фото всех папок (\`randset="true"\`) не раскрывается в фото альбома.

${q.dynamicGalleries.length ? q.dynamicGalleries.map((id) => `- \`${id}\``).join('\n') : 'Не обнаружены.'}

### Битые родительские связи

${q.brokenParents.length ? q.brokenParents.map(({ id, parentId }) => `- \`${id}\` → \`${parentId}\``).join('\n') : 'Не обнаружены.'}

### Отсутствующие корни классификации

Если корень отсутствует, страницы с \`post_parent=0\` остаются обычными страницами и не
переклассифицируются автоматически.

${q.missingClassificationRoots.length ? q.missingClassificationRoots.map((slug) => `- \`${slug}\``).join('\n') : 'Не обнаружены.'}

### Пропущенные страницы

Страницы из \`skipPages\` конфига источника не попадают в корпус.

${q.skippedPages.length ? q.skippedPages.map(({ id, slug }) => `- \`${slug}\` (\`${id}\`)`).join('\n') : 'Нет.'}

### Неоднозначности

${folders === undefined ? '' : `- Имена и slug терминов \`${folders}\` сохранены дословно, даже когда не совпадают.\n`}
- Организацию «категория → альбом» задаёт импорт, а не нормализация.
- Сопоставление чистых мастеров ведётся отдельной SHA-картой и не выводится из WordPress-данных
  автоматически.
`
}

async function localPreviewSource(photo: LegacyPhoto, uploadsRoot: string): Promise<string | null> {
	for (const relative of [photo.previewFile, photo.file]) {
		if (!relative) continue
		const candidate = path.join(uploadsRoot, relative)
		try {
			if ((await stat(candidate)).isFile()) return candidate
		} catch {
			// candidate absent
		}
	}
	return null
}

function escapeHtml(value: string): string {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
}

async function generateReconciliation(
	photos: LegacyPhoto[],
	output: string,
	uploadsRoot?: string,
): Promise<number> {
	const previewDirectory = path.join(output, 'previews')
	const sheetDirectory = path.join(output, 'contact-sheets')
	const mastersDirectory = path.join(output, 'masters-found')
	await Promise.all([
		mkdir(previewDirectory, { recursive: true }),
		mkdir(sheetDirectory, { recursive: true }),
		mkdir(mastersDirectory, { recursive: true }),
	])
	const generated: { photo: LegacyPhoto; preview: string }[] = []
	for (const photo of photos) {
		const dropDirectory = path.join(
			mastersDirectory,
			`wp-${String(photo.wordpressId).padStart(6, '0')}`,
		)
		await mkdir(dropDirectory, { recursive: true })
		await writeFile(
			path.join(dropDirectory, 'DROP-MASTER-HERE.txt'),
			`WordPress ID: ${photo.wordpressId}\nНазвание: ${firstText(photo.title.value) || photo.slug}\n\nПоложите в эту папку найденный мастер с любым исходным именем.\n`,
			'utf8',
		)
		const source = uploadsRoot ? await localPreviewSource(photo, uploadsRoot) : null
		if (!source) continue
		const filename = `wp-${String(photo.wordpressId).padStart(6, '0')}.jpg`
		await sharp(source)
			.rotate()
			.resize(320, 240, { fit: 'inside', withoutEnlargement: true })
			.flatten({ background: '#202020' })
			.jpeg({ quality: 82 })
			.toFile(path.join(previewDirectory, filename))
		generated.push({ photo, preview: filename })
	}

	for (let offset = 0; offset < generated.length; offset += 20) {
		const page = generated.slice(offset, offset + 20)
		const width = 4 * 360
		const height = Math.ceil(page.length / 4) * 290
		const composites = await Promise.all(
			page.map(async ({ photo, preview }, index) => {
				const image = await sharp(path.join(previewDirectory, preview))
					.resize(320, 240, { fit: 'contain', background: '#202020' })
					.extend({ bottom: 36, background: '#151515' })
					.composite([
						{
							input: Buffer.from(
								`<svg width="320" height="36"><text x="12" y="25" fill="white" font-family="sans-serif" font-size="18">WP ID ${photo.wordpressId}</text></svg>`,
							),
							top: 240,
							left: 0,
						},
					])
					.jpeg({ quality: 85 })
					.toBuffer()
				return {
					input: image,
					left: (index % 4) * 360 + 20,
					top: Math.floor(index / 4) * 290,
				}
			}),
		)
		await sharp({
			create: { width, height, channels: 3, background: '#0d0d0d' },
		})
			.composite(composites)
			.jpeg({ quality: 88 })
			.toFile(
				path.join(sheetDirectory, `page-${String(offset / 20 + 1).padStart(3, '0')}.jpg`),
			)
	}

	const cards = photos
		.map((photo) => {
			const filename = `wp-${String(photo.wordpressId).padStart(6, '0')}.jpg`
			const hasPreview = generated.some(
				(item) => item.photo.wordpressId === photo.wordpressId,
			)
			const title = firstText(photo.title.value) || photo.slug
			const terms = photo.terms.map((term) => term.name).join(', ')
			return `<article data-search="${escapeHtml(`${photo.wordpressId} ${title} ${photo.file ?? ''} ${terms}`.toLowerCase())}">
${hasPreview ? `<img src="previews/${filename}" alt="">` : '<div class="missing">Нет превью</div>'}
<h2>WP ID ${photo.wordpressId}</h2><p>${escapeHtml(title)}</p><small>${escapeHtml(photo.file ?? 'нет пути')}</small>
</article>`
		})
		.join('\n')
	const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Поиск мастеров</title>
<style>body{background:#111;color:#eee;font:16px system-ui;margin:24px}input{box-sizing:border-box;font:inherit;padding:12px;width:100%}.grid{display:grid;gap:18px;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));margin-top:24px}article{background:#222;padding:12px}img,.missing{aspect-ratio:4/3;background:#333;display:block;object-fit:contain;width:100%}.missing{align-content:center;text-align:center}h2{font-size:18px;margin:10px 0 4px}p{margin:4px 0}small{overflow-wrap:anywhere}</style>
<h1>Каталог WordPress-фотографий</h1><p>Поиск по ID, названию, legacy-файлу и терминам.</p>
<input id="search" type="search" placeholder="ID, название или файл"><main class="grid">${cards}</main>
<script>const input=document.querySelector('#search');const cards=[...document.querySelectorAll('article')];input.addEventListener('input',()=>{const q=input.value.trim().toLowerCase();for(const card of cards)card.hidden=!card.dataset.search.includes(q)})</script></html>`
	await writeFile(path.join(output, 'catalog.html'), html, 'utf8')
	await writeJsonLines(path.join(output, 'legacy-photos.jsonl'), photos)
	const csv = [
		'legacyId,wordpressId,previewFile,legacyFile,masterPath,masterSha256,status,confidence,notes',
		...photos.map((photo) =>
			[
				photo.legacyId,
				photo.wordpressId,
				`previews/wp-${String(photo.wordpressId).padStart(6, '0')}.jpg`,
				photo.file ?? '',
				'',
				'',
				'pending',
				'',
				'',
			]
				.map((value) => `"${String(value).replaceAll('"', '""')}"`)
				.join(','),
		),
	].join('\n')
	await writeFile(path.join(output, 'master-map.csv'), `${csv}\n`, 'utf8')
	await writeFile(
		path.join(output, 'README.md'),
		`# Сопоставление мастеров\n\nОткройте \`catalog.html\` или contact sheets. Найденный мастер положите с любым исходным именем в папку \`masters-found/wp-NNNNNN/\` соответствующего ID. Затем сопоставление мастеров сформирует по этим папкам проверяемую карту путей и SHA-256. Если один файл подходит нескольким ID, допускается положить копию в обе папки: checksum выявит совпадение.\n`,
		'utf8',
	)
	return generated.length
}

export async function normalize(context: CliContext): Promise<number> {
	const { cwd, options: given, root } = context
	const resolve = (name: string): string | undefined => optionPath(cwd, given, name)
	const options: Options = {
		bootstrap: given['--bootstrap'] === true,
		reconciliation: resolve('--reconciliation'),
		sqlZip: resolve('--sql-zip')!,
		tablePrefix:
			typeof given['--table-prefix'] === 'string' ? given['--table-prefix'] : undefined,
		uploads: resolve('--uploads'),
		wxr: resolve('--wxr')!,
	}
	const paths = migrationPaths(root)
	// the config and its adapter are checked against the site before the dump is read
	const source: NormalizeConfig = await loadSourceConfig(root, paths)
	const { locales, referenceLocale } = loadSiteSection(root, 'content')
	const site: SiteLanguages = { locales, referenceLocale }
	const adapter = languageAdapter(source, site)
	await assertBootstrapSafe(paths.legacy, options.bootstrap, cwd)
	const [tables, wxrRaw, sqlStat, wxrStat, sqlHash, wxrHash] = await Promise.all([
		parseSqlZip(options.sqlZip, { tablePrefix: options.tablePrefix ?? source.tablePrefix }),
		readFile(options.wxr, 'utf8'),
		stat(options.sqlZip),
		stat(options.wxr),
		sha256File(options.sqlZip),
		sha256File(options.wxr),
	])
	const normalized = normalizeWordPress(tables, { ...source, adapter }, extractWxrLinks(wxrRaw))
	const wxr = analyzeWxr(wxrRaw)
	const normalizedDirectory = path.join(paths.legacy, NORMALIZED_DIR)
	await Promise.all([
		mkdir(normalizedDirectory, { recursive: true }),
		mkdir(paths.reports, { recursive: true }),
	])
	await Promise.all([
		writeJsonLines(path.join(normalizedDirectory, CORPUS_FILE.albums), normalized.albums),
		writeJsonLines(path.join(normalizedDirectory, CORPUS_FILE.articles), normalized.articles),
		writeJsonLines(path.join(normalizedDirectory, CORPUS_FILE.pages), normalized.pages),
		writeJsonLines(path.join(normalizedDirectory, CORPUS_FILE.photos), normalized.photos),
		writeJsonLines(
			path.join(normalizedDirectory, CORPUS_FILE.taxonomies),
			normalized.taxonomies,
		),
		writeJsonLines(
			path.join(normalizedDirectory, 'categories.jsonl'),
			taxonomyRows(normalized.taxonomies, [
				'category',
				...[folderTaxonomy(source)].filter((taxonomy) => taxonomy !== undefined),
			]),
		),
		writeJsonLines(
			path.join(normalizedDirectory, 'tags.jsonl'),
			taxonomyRows(normalized.taxonomies, source.taxonomies.tags),
		),
		writeJsonLines(
			path.join(normalizedDirectory, 'places.jsonl'),
			taxonomyRows(normalized.taxonomies, source.taxonomies.places),
		),
	])
	const localPreviewCount =
		options.reconciliation === undefined
			? null
			: await generateReconciliation(
					normalized.photos,
					options.reconciliation,
					options.uploads,
				)
	const tableCounts = Object.fromEntries(
		Object.entries(tables).map(([table, rows]) => [table, rows.length]),
	)
	await Promise.all([
		formatArtifact(
			`${JSON.stringify(
				{
					sources: [
						{
							filename: path.basename(options.sqlZip),
							kind: 'wordpress-sql-zip',
							sha256: sqlHash,
							size: sqlStat.size,
						},
						{
							filename: path.basename(options.wxr),
							kind: 'wordpress-wxr',
							sha256: wxrHash,
							size: wxrStat.size,
						},
					],
					sourceConfig: sourceConfigDigest(source),
					tableCounts,
					wxr,
				},
				null,
				2,
			)}\n`,
			'json',
		).then((content) => writeFile(path.join(paths.legacy, SOURCE_MANIFEST), content, 'utf8')),
		formatArtifact(inventoryMarkdown(normalized, wxr, tableCounts, source), 'markdown').then(
			(content) => writeFile(path.join(paths.reports, INVENTORY_REPORT), content, 'utf8'),
		),
		formatArtifact(
			qualityMarkdown(normalized, localPreviewCount, source, site),
			'markdown',
		).then((content) => writeFile(path.join(paths.reports, QUALITY_REPORT), content, 'utf8')),
	])
	context.out(
		JSON.stringify(
			{
				albums: normalized.albums.length,
				articles: normalized.articles.length,
				pages: normalized.pages.length,
				photos: normalized.photos.length,
				previewCount: localPreviewCount,
				translationGaps:
					contentTranslationGaps(normalized.albums) +
					contentTranslationGaps(normalized.articles) +
					contentTranslationGaps(normalized.pages),
			},
			null,
			2,
		),
	)
	return 0
}
