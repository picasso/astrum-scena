import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'

import sharp from 'sharp'

import { firstText, type LocalizedValue } from '../language.ts'
import {
	combinedMatchScore,
	createImageSignature,
	filenameSimilarity,
	type ImageSignature,
	signatureSimilarity,
} from '../wordpress/image-match.ts'
import { csv, sha256File, wordpressKey } from './files.ts'

// `masters:match` scores every clean master against the WordPress preview of each photo that
// `normalize --reconciliation` wrote, by file name and by a small grayscale signature, and writes the
// proposed map, the ranked candidates, an HTML review and pair sheets into
// `<reconciliation>/master-matching`. It never writes the master registry

export type LegacyPhotoRow = {
	file: string | null
	legacyId: string
	mimeType: string
	title: { value: LocalizedValue }
	wordpressId: number
}

export type ImageDescriptor = {
	dimensions: string
	path: string
	sha256: string
	signatures: ImageSignature[]
	size: number
}

export type Candidate = {
	combinedScore: number
	master: ImageDescriptor
	nameScore: number
	visualScore: number
}

export type MatchStatus = 'auto-matched' | 'excluded' | 'review' | 'unmatched'

export type Match = {
	candidates: Candidate[]
	legacy: LegacyPhotoRow
	margin: number
	status: MatchStatus
}

export type MatchSummary = {
	autoMatched: number
	excluded: number
	masters: number
	photographyAttachments: number
	review: number
	unassignedAfterAccepted: number
	unmatched: number
	wordpressImageAttachments: number
}

export type MatchOptions = {
	masters: string
	reconciliation: string
	trackedOutput?: string
}

export const MATCHING_DIR = 'master-matching'
export const LEGACY_PHOTOS_FILE = 'legacy-photos.jsonl'
export const PROPOSED_MAP_FILE = 'master-map.proposed.csv'
export const CANDIDATES_FILE = 'candidates.csv'
export const UNASSIGNED_FILE = 'unassigned-masters.txt'

const IMAGE_EXTENSIONS = new Set(['.jpeg', '.jpg'])
const SIGNATURE_SIZE = 32
const TOP_CANDIDATES = 3
const SHEET_PAGE = 12
const MATCHED_JPEG = 'image/jpeg'

const percent = (value: number): string => (value * 100).toFixed(1)

const escapeHtml = (value: string): string =>
	value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')

const previewPath = (reconciliation: string, wordpressId: number): string =>
	path.join(reconciliation, 'previews', `${wordpressKey(wordpressId)}.jpg`)

// the accepted candidate of a match: none for an excluded or unmatched photo
export const acceptedCandidate = (match: Match): Candidate | undefined =>
	match.status === 'unmatched' || match.status === 'excluded' ? undefined : match.candidates[0]

export function scoreCandidate(
	legacy: LegacyPhotoRow,
	preview: ImageDescriptor,
	master: ImageDescriptor,
): Candidate {
	const nameScore = filenameSimilarity(legacy.file ?? '', path.basename(master.path))
	const visualScore = Math.max(
		...preview.signatures.flatMap((previewSignature) =>
			master.signatures.map((masterSignature) =>
				signatureSimilarity(previewSignature, masterSignature),
			),
		),
	)
	return {
		combinedScore: combinedMatchScore(nameScore, visualScore),
		master,
		nameScore,
		visualScore,
	}
}

// candidates come sorted by combined score, best first. When two or more masters share the file
// name, the best candidate stays a proposal, marked review for the owner to confirm whatever the
// images say
export function classifyCandidates(
	candidates: readonly Candidate[],
	isNameAmbiguous = false,
): Pick<Match, 'margin' | 'status'> {
	const [first, second] = candidates
	if (!first) return { margin: 0, status: 'unmatched' }
	const margin = first.combinedScore - (second?.combinedScore ?? 0)
	if (isNameAmbiguous) return { margin, status: 'review' }
	if (
		first.nameScore === 1 ||
		(first.visualScore >= 0.9 && margin >= 0.08) ||
		(first.combinedScore >= 0.85 && margin >= 0.1)
	)
		return { margin, status: 'auto-matched' }
	if (first.combinedScore >= 0.45 || first.visualScore >= 0.55)
		return { margin, status: 'review' }
	return { margin, status: 'unmatched' }
}

// only JPEG attachments are photographs; the best three masters by combined score are kept
export function matchPhoto(
	legacy: LegacyPhotoRow,
	preview: ImageDescriptor | undefined,
	masters: readonly ImageDescriptor[],
): Match {
	if (legacy.mimeType !== MATCHED_JPEG)
		return { candidates: [], legacy, margin: 0, status: 'excluded' }
	if (!preview) throw new Error(`missing preview for WordPress ID ${legacy.wordpressId}`)
	const scored = masters
		.map((master) => scoreCandidate(legacy, preview, master))
		.sort((left, right) => right.combinedScore - left.combinedScore)
	const nameMatches = scored.filter((candidate) => candidate.nameScore === 1).length
	const candidates = scored.slice(0, TOP_CANDIDATES)
	return { candidates, legacy, ...classifyCandidates(candidates, nameMatches > 1) }
}

export function candidatesCsv(matches: readonly Match[]): string {
	return csv([
		[
			'legacyId',
			'wordpressId',
			'legacyFile',
			'rank',
			'masterPath',
			'masterSha256',
			'size',
			'dimensions',
			'nameScore',
			'visualScore',
			'combinedScore',
			'margin',
			'status',
		],
		...matches.flatMap((match) =>
			match.candidates.map((candidate, rank) => [
				match.legacy.legacyId,
				match.legacy.wordpressId,
				path.basename(match.legacy.file ?? ''),
				rank + 1,
				candidate.master.path,
				candidate.master.sha256,
				candidate.master.size,
				candidate.master.dimensions,
				percent(candidate.nameScore),
				percent(candidate.visualScore),
				percent(candidate.combinedScore),
				rank === 0 ? percent(match.margin) : '',
				rank === 0 ? match.status : 'candidate',
			]),
		),
	])
}

export function proposedMapCsv(matches: readonly Match[]): string {
	return csv([
		[
			'legacyId',
			'wordpressId',
			'masterPath',
			'masterSha256',
			'size',
			'dimensions',
			'status',
			'confidence',
			'notes',
		],
		...matches.map((match) => {
			const candidate = acceptedCandidate(match)
			return [
				match.legacy.legacyId,
				match.legacy.wordpressId,
				candidate?.master.path ?? '',
				candidate?.master.sha256 ?? '',
				candidate?.master.size ?? '',
				candidate?.master.dimensions ?? '',
				match.status,
				candidate ? percent(candidate.combinedScore) : '',
				'',
			]
		}),
	])
}

// the JSONL a site may keep under version control: master file names, never the absolute paths
export function trackedRows(matches: readonly Match[]): string {
	return matches
		.map((match) => {
			const candidate = acceptedCandidate(match)
			return `${JSON.stringify({
				confidence: candidate ? Number(percent(candidate.combinedScore)) : null,
				dimensions: candidate?.master.dimensions ?? null,
				legacyFile: match.legacy.file,
				legacyId: match.legacy.legacyId,
				masterFilename: candidate ? path.basename(candidate.master.path) : null,
				masterSha256: candidate?.master.sha256 ?? null,
				size: candidate?.master.size ?? null,
				status: match.status,
				wordpressId: match.legacy.wordpressId,
			})}\n`
		})
		.join('')
}

export function summarizeMatches(
	matches: readonly Match[],
	masters: readonly ImageDescriptor[],
): { summary: MatchSummary; unassigned: ImageDescriptor[] } {
	const matchedHashes = new Set(
		matches
			.filter((match) => match.status === 'auto-matched')
			.map((match) => match.candidates[0]?.master.sha256),
	)
	const unassigned = masters.filter((master) => !matchedHashes.has(master.sha256))
	const counts = Object.groupBy(matches, (match) => match.status)
	return {
		summary: {
			autoMatched: counts['auto-matched']?.length ?? 0,
			excluded: counts.excluded?.length ?? 0,
			masters: masters.length,
			photographyAttachments: matches.filter(
				(match) => match.legacy.mimeType === MATCHED_JPEG,
			).length,
			review: counts.review?.length ?? 0,
			unassignedAfterAccepted: unassigned.length,
			unmatched: counts.unmatched?.length ?? 0,
			wordpressImageAttachments: matches.length,
		},
		unassigned,
	}
}

async function signature(filePath: string, fit: 'cover' | 'fill'): Promise<ImageSignature> {
	const pixels = await sharp(filePath)
		.rotate()
		.resize(SIGNATURE_SIZE, SIGNATURE_SIZE, { fit, position: 'centre' })
		.flatten({ background: '#000' })
		.grayscale()
		.raw()
		.toBuffer()
	return createImageSignature(pixels)
}

// a master gets a second, cropped signature, since a preview may be a crop of it
async function describeImage(filePath: string, master: boolean): Promise<ImageDescriptor> {
	const [metadata, fileStat, fileHash, fillSignature, coverSignature] = await Promise.all([
		sharp(filePath).metadata(),
		stat(filePath),
		sha256File(filePath),
		signature(filePath, 'fill'),
		master ? signature(filePath, 'cover') : null,
	])
	return {
		dimensions: metadata.width && metadata.height ? `${metadata.width}x${metadata.height}` : '',
		path: filePath,
		sha256: fileHash,
		signatures: coverSignature ? [fillSignature, coverSignature] : [fillSignature],
		size: fileStat.size,
	}
}

async function describePreview(
	reconciliation: string,
	legacy: LegacyPhotoRow,
): Promise<ImageDescriptor | undefined> {
	const file = previewPath(reconciliation, legacy.wordpressId)
	try {
		await stat(file)
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined
		throw error
	}
	return describeImage(file, false)
}

async function readLegacyPhotos(reconciliation: string): Promise<LegacyPhotoRow[]> {
	const raw = await readFile(path.join(reconciliation, LEGACY_PHOTOS_FILE), 'utf8')
	return raw
		.split('\n')
		.filter((line) => line.trim() !== '')
		.map((line) => JSON.parse(line) as LegacyPhotoRow)
}

async function listMasters(mastersRoot: string): Promise<string[]> {
	return (await readdir(mastersRoot, { withFileTypes: true }))
		.filter(
			(entry) =>
				entry.isFile() && IMAGE_EXTENSIONS.has(path.extname(entry.name).toLowerCase()),
		)
		.map((entry) => path.join(mastersRoot, entry.name))
		.sort((left, right) => left.localeCompare(right))
}

async function writeCandidatePreviews(
	matches: readonly Match[],
	output: string,
): Promise<Map<string, string>> {
	const directory = path.join(output, 'candidates')
	await mkdir(directory, { recursive: true })
	const names = new Map<string, string>()
	for (const candidate of matches.flatMap((match) => match.candidates)) {
		if (names.has(candidate.master.sha256)) continue
		const filename = `${candidate.master.sha256.slice(0, 12)}.jpg`
		await sharp(candidate.master.path)
			.rotate()
			.resize(360, 260, { fit: 'contain', background: '#171717' })
			.jpeg({ quality: 84 })
			.toFile(path.join(directory, filename))
		names.set(candidate.master.sha256, filename)
	}
	return names
}

async function pairTile(match: Match, reconciliation: string): Promise<Buffer> {
	const candidate = acceptedCandidate(match)
	const [legacyPreview, masterPreview] = await Promise.all([
		sharp(previewPath(reconciliation, match.legacy.wordpressId))
			.resize(190, 140, { fit: 'contain', background: '#202020' })
			.toBuffer(),
		candidate
			? sharp(candidate.master.path)
					.rotate()
					.resize(190, 140, { fit: 'contain', background: '#202020' })
					.toBuffer()
			: sharp({ create: { background: '#451b1b', channels: 3, height: 140, width: 190 } })
					.png()
					.toBuffer(),
	])
	const label = candidate ? path.basename(candidate.master.path) : 'no master'
	return sharp({ create: { background: '#171717', channels: 3, height: 190, width: 420 } })
		.composite([
			{ input: legacyPreview, left: 10, top: 10 },
			{ input: masterPreview, left: 220, top: 10 },
			{
				input: Buffer.from(
					`<svg width="400" height="30"><text x="4" y="20" fill="white" font-family="sans-serif" font-size="14">WP ${match.legacy.wordpressId} → ${escapeHtml(label)}</text></svg>`,
				),
				left: 10,
				top: 155,
			},
		])
		.jpeg({ quality: 86 })
		.toBuffer()
}

// an excluded photo has no preview, so it gets no pair
async function writePairSheets(
	matches: readonly Match[],
	reconciliation: string,
	output: string,
): Promise<void> {
	const sheetRoot = path.join(output, 'pair-sheets')
	// a rerun with fewer photos must not leave the pages of the earlier run behind
	await rm(sheetRoot, { recursive: true, force: true })
	await mkdir(sheetRoot, { recursive: true })
	const paired = matches.filter((match) => match.status !== 'excluded')
	for (let offset = 0; offset < paired.length; offset += SHEET_PAGE) {
		const page = paired.slice(offset, offset + SHEET_PAGE)
		const composites = await Promise.all(
			page.map(async (match, index) => ({
				input: await pairTile(match, reconciliation),
				left: (index % 3) * 440 + 10,
				top: Math.floor(index / 3) * 210 + 10,
			})),
		)
		await sharp({
			create: {
				background: '#0c0c0c',
				channels: 3,
				height: Math.ceil(page.length / 3) * 210 + 10,
				width: 1330,
			},
		})
			.composite(composites)
			.jpeg({ quality: 88 })
			.toFile(
				path.join(
					sheetRoot,
					`page-${String(offset / SHEET_PAGE + 1).padStart(3, '0')}.jpg`,
				),
			)
	}
}

function reviewHtml(matches: readonly Match[], previewNames: ReadonlyMap<string, string>): string {
	const cards = matches
		.map((match) => {
			const preview = `../previews/${wordpressKey(match.legacy.wordpressId)}.jpg`
			const title =
				firstText(match.legacy.title.value) || path.basename(match.legacy.file ?? '')
			const candidates = match.candidates
				.map(
					(
						candidate,
						index,
					) => `<figure><img src="candidates/${previewNames.get(candidate.master.sha256)}" alt=""><figcaption>
${index + 1}. ${escapeHtml(path.basename(candidate.master.path))}<br>
score ${percent(candidate.combinedScore)} · visual ${percent(candidate.visualScore)} · name ${percent(candidate.nameScore)}
</figcaption></figure>`,
				)
				.join('')
			return `<article class="${match.status}"><header><img src="${preview}" alt=""><div>
<h2>WP ID ${match.legacy.wordpressId} · ${escapeHtml(title)}</h2>
<p>${escapeHtml(path.basename(match.legacy.file ?? ''))}</p>
<strong>${match.status} · margin ${percent(match.margin)}</strong></div></header>
<section>${candidates}</section></article>`
		})
		.join('\n')
	return `<!doctype html><html lang="ru"><meta charset="utf-8"><title>Сопоставление мастеров</title>
<style>body{background:#101010;color:#eee;font:15px system-ui;margin:24px}nav{display:flex;gap:16px;position:sticky;top:0;background:#101010;padding:12px 0}button{font:inherit;padding:8px 12px}article{border:2px solid #555;margin:20px 0;padding:16px}article.auto-matched{border-color:#39844a}article.review{border-color:#b98a31}article.unmatched{border-color:#a33}article.excluded{border-color:#777}header{display:flex;gap:16px}header img{height:150px;width:150px;object-fit:contain;background:#222}h2{margin:0 0 8px}section{display:grid;gap:14px;grid-template-columns:repeat(3,minmax(0,1fr));margin-top:16px}figure{margin:0;background:#202020;padding:10px}figure img{height:220px;object-fit:contain;width:100%}figcaption{overflow-wrap:anywhere}article[hidden]{display:none}</style>
<h1>Сопоставление WordPress-превью с чистыми мастерами</h1>
<p>Зелёные пары однозначны по имени или изображению. Жёлтые требуют ручной проверки, красные не имеют надёжного кандидата.</p>
<nav><button data-filter="all">Все</button><button data-filter="auto-matched">Auto-matched</button><button data-filter="review">Review</button><button data-filter="unmatched">Unmatched</button><button data-filter="excluded">Excluded</button></nav>
<main>${cards}</main><script>for(const button of document.querySelectorAll('button'))button.addEventListener('click',()=>{for(const card of document.querySelectorAll('article'))card.hidden=button.dataset.filter!=='all'&&!card.classList.contains(button.dataset.filter)})</script></html>`
}

export async function matchMasters(options: MatchOptions): Promise<MatchSummary> {
	const { reconciliation } = options
	const [legacyPhotos, masterPaths] = await Promise.all([
		readLegacyPhotos(reconciliation),
		listMasters(options.masters),
	])
	const masters = await Promise.all(masterPaths.map((file) => describeImage(file, true)))
	const previews = new Map(
		await Promise.all(
			legacyPhotos
				.filter((legacy) => legacy.mimeType === MATCHED_JPEG)
				.map(
					async (legacy) =>
						[
							legacy.wordpressId,
							await describePreview(reconciliation, legacy),
						] as const,
				),
		),
	)
	const matches = legacyPhotos.map((legacy) =>
		matchPhoto(legacy, previews.get(legacy.wordpressId), masters),
	)

	const output = path.join(reconciliation, MATCHING_DIR)
	await mkdir(output, { recursive: true })
	const previewNames = await writeCandidatePreviews(matches, output)
	const { summary, unassigned } = summarizeMatches(matches, masters)
	await Promise.all([
		writeFile(path.join(output, CANDIDATES_FILE), candidatesCsv(matches), 'utf8'),
		writeFile(path.join(output, PROPOSED_MAP_FILE), proposedMapCsv(matches), 'utf8'),
		writeFile(path.join(output, 'index.html'), reviewHtml(matches, previewNames), 'utf8'),
		writeFile(
			path.join(output, UNASSIGNED_FILE),
			`${unassigned.map((master) => master.path).join('\n')}\n`,
			'utf8',
		),
		writePairSheets(matches, reconciliation, output),
	])
	if (options.trackedOutput) {
		await mkdir(path.dirname(options.trackedOutput), { recursive: true })
		await writeFile(options.trackedOutput, trackedRows(matches), 'utf8')
	}
	return summary
}
