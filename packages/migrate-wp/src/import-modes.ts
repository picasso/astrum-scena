import {
	type ContentEntry,
	type ContentSnapshot,
	loadReleaseDescriptor,
	validateContentSnapshot,
} from '@picasso-ai/astrum-scena/migration'

import { type ContentDecisions, parseContentDecisions } from './decisions.ts'
import { decisionsFailure, reconcileSiteDecisions } from './decisions-gate.ts'
import {
	type AlbumEditorial,
	buildFullDraftCandidate,
	type FullReconciliation,
	parseAlbumEditorial,
	parsePhotoEditorial,
	type PhotoEditorial,
	reconcileFullCandidate,
} from './full-mapping.ts'
import { assertPublishedMediaCovered, buildActivePhotoRoles } from './image-coverage.ts'
import type { ImportCandidate } from './importer.ts'
import { loadNormalizedCorpus, type NormalizedCorpus } from './legacy-corpus.ts'
import { dataFile, type MigrationPaths } from './paths.ts'
import {
	applyPublicationInput,
	collectPhotoPublishIssues,
	parsePublicationInput,
	PublicationGateError,
	type PublicationInput,
	type PublishGate,
	publishGate,
	runPublishGate,
} from './publication-input.ts'
import {
	type AlbumData,
	albumSchema,
	type ImportSite,
	loadImportSite,
	loadSiteLanguages,
	type PhotoData,
	photoSchema,
	type SiteTaxonomy,
} from './site.ts'
import { loadSourceConfig, type SourceConfig } from './source-config.ts'
import { assertSourceConfigUnchanged } from './source-config-digest.ts'
import { parseTaxonomyAliases, type TaxonomyAliases } from './taxonomy-aliases.ts'
import {
	parseTranslations,
	reconcileTranslations,
	type TranslationCounts,
	translationFailures,
	type Translations,
} from './translations.ts'
import {
	EMPTY_ALBUM_EDITORIAL,
	EMPTY_TRANSLATIONS,
	readOptionalYaml,
	readYaml,
} from './yaml-data.ts'

// the importer reads the normalized corpus with the decision contract and the owner's editorial, and
// builds the whole candidate in memory; nothing here writes

// applies the owner's album editorial, when the publication input has one, on top of the candidate and
// checks the result; pure, the input snapshot is never mutated
export function applyPublicationOverlay(
	candidate: ImportCandidate,
	input: PublicationInput,
	site: ImportSite,
	gate: PublishGate,
): ImportCandidate {
	const overlaid: ImportCandidate = {
		...candidate,
		snapshot: applyPublicationInput(candidate.snapshot, input, site),
	}
	const validation = validateContentSnapshot(
		overlaid.snapshot,
		site.referenceLocale,
		site.locales,
	)
	if (!validation.success) {
		throw new Error(
			`Published content integrity failed:\n${validation.errors
				.map((error) => `${error.path}: ${error.message}`)
				.join('\n')}`,
		)
	}
	const authored = input.album
	if (!authored) return overlaid
	const album = overlaid.snapshot.albums.find((entry) => entry.id === authored.id)
	if (!album) throw new Error(`Overlaid album "${authored.id}" is missing`)
	const members = album.data.photoIds.map((id) => {
		const photo = overlaid.snapshot.photos.find((entry) => entry.id === id)
		if (!photo) throw new Error(`Overlaid album member "${id}" is missing`)
		return photo
	})
	runPublishGate(album, members, gate)
	return overlaid
}

// working-mode publish (ADR-0010, ADR-0012): `status: published` comes from the decisions'
// `publicationIntent`, as it does for documents. A photo keeps its existing `publishedAt` and falls
// back to the batch `activationDate`; editorial fields stay with the overlay applied afterwards. Pure:
// returns a new snapshot
export function applyPublicationIntent(
	snapshot: ContentSnapshot,
	decisions: ContentDecisions,
	activationDate: string | undefined,
	site: ImportSite,
): ContentSnapshot {
	const publishedPhotoIds = new Set<string>()
	for (const decision of decisions.attachments) {
		if (
			decision.action === 'import' &&
			decision.canonical?.collection === 'photos' &&
			decision.publicationIntent === 'published'
		) {
			publishedPhotoIds.add(decision.canonical.id)
		}
	}
	const publishedAlbumIds = new Set<string>()
	for (const decision of decisions.albums) {
		if (
			decision.action === 'import' &&
			decision.canonical?.collection === 'albums' &&
			decision.publicationIntent === 'published'
		) {
			publishedAlbumIds.add(decision.canonical.id)
		}
	}

	const undated = snapshot.photos.filter(
		(photo) =>
			publishedPhotoIds.has(photo.id) &&
			photo.data.status !== 'published' &&
			(photo.data.publishedAt ?? activationDate) === undefined,
	)
	if (undated.length > 0)
		throw new Error(
			`Published photos without a date; set activationDate (YYYY-MM-DD) in publication-input.yaml:\n${undated
				.map(({ id }) => `  - ${id} (src/content/photos/${id}.yaml)`)
				.join('\n')}`,
		)

	const photos: ContentEntry<PhotoData>[] = snapshot.photos.map((photo) => {
		if (!publishedPhotoIds.has(photo.id) || photo.data.status === 'published') return photo
		const publishedAt = photo.data.publishedAt ?? activationDate
		return {
			id: photo.id,
			data: photoSchema(site).parse({
				...photo.data,
				status: 'published',
				...(publishedAt ? { publishedAt } : {}),
			}),
		}
	})

	const albums: ContentEntry<AlbumData>[] = snapshot.albums.map((album) => {
		if (!publishedAlbumIds.has(album.id) || album.data.status === 'published') return album
		return {
			id: album.id,
			data: albumSchema(site).parse({ ...album.data, status: 'published' }),
		}
	})

	return { ...snapshot, albums, photos }
}

// standalone published photos (in no published album) are gated too, otherwise a placeholder or
// untranslated reference text would slip through. Image coverage is a separate gate
function runPublishGateForAllPublished(snapshot: ContentSnapshot, gate: PublishGate): void {
	const photoById = new Map(snapshot.photos.map((photo) => [photo.id, photo]))
	const coveredByAlbum = new Set<string>()
	for (const album of snapshot.albums) {
		if (album.data.status !== 'published') continue
		const members = album.data.photoIds
			.map((id) => photoById.get(id))
			.filter((photo): photo is ContentEntry<PhotoData> => photo !== undefined)
		for (const member of members) coveredByAlbum.add(member.id)
		runPublishGate(album, members, gate)
	}
	const standaloneIssues: string[] = []
	for (const photo of snapshot.photos) {
		if (photo.data.status !== 'published' || coveredByAlbum.has(photo.id)) continue
		collectPhotoPublishIssues(standaloneIssues, photo, gate)
	}
	if (standaloneIssues.length > 0) throw new PublicationGateError(standaloneIssues)
}

type FullInputs = {
	corpus: NormalizedCorpus
	decisions: ContentDecisions
	albumEditorial: AlbumEditorial
	photoEditorial: PhotoEditorial
	taxonomy: TaxonomyAliases
	// it carries `activationDate` and the authored editorial of one album and its photos
	publicationInput: PublicationInput
	// reconcile checks the translate set against it. Approved entries replace the legacy translated text, drafts
	// are ignored
	translations: Translations
	site: ImportSite
	siteTaxonomy: SiteTaxonomy
	source: SourceConfig
}

// what each file of the owner's editorial is when the site has none: a term or a category that needs a
// decision still stops the import
const EMPTY = {
	albumEditorial: EMPTY_ALBUM_EDITORIAL,
	photoEditorial: { version: 1, photos: [] },
	taxonomyAliases: {
		version: 1,
		tagAliases: {},
		tagDrops: [],
		geographicTagDrops: [],
		locationAliases: {},
		locationDrops: [],
	},
	publicationInput: { version: 1 },
	translations: EMPTY_TRANSLATIONS,
}

const readEditorial = (paths: MigrationPaths, name: keyof typeof EMPTY): Promise<unknown> =>
	readOptionalYaml(dataFile(paths, name), EMPTY[name])

async function loadFullInputs(root: string, paths: MigrationPaths): Promise<FullInputs> {
	const [
		corpus,
		decisions,
		albumEditorial,
		photoEditorial,
		taxonomy,
		publicationInput,
		translations,
		{ site, taxonomy: siteTaxonomy },
		source,
	] = await Promise.all([
		loadNormalizedCorpus(paths.normalized, loadSiteLanguages(root)),
		readYaml(dataFile(paths, 'decisions')),
		readEditorial(paths, 'albumEditorial'),
		readEditorial(paths, 'photoEditorial'),
		readEditorial(paths, 'taxonomyAliases'),
		readEditorial(paths, 'publicationInput'),
		readEditorial(paths, 'translations'),
		loadImportSite(root),
		loadSourceConfig(root, paths),
	])
	return {
		corpus,
		decisions: parseContentDecisions(decisions, site.locales),
		albumEditorial: parseAlbumEditorial(albumEditorial),
		photoEditorial: parsePhotoEditorial(photoEditorial),
		taxonomy: parseTaxonomyAliases(taxonomy),
		publicationInput: parsePublicationInput(publicationInput, site.locales),
		translations: parseTranslations(translations, site),
		site,
		siteTaxonomy,
		source,
	}
}

export type FullCandidateCheck = {
	candidate: ImportCandidate
	reconciliation: FullReconciliation
	decisions: ContentDecisions
	translationCounts: TranslationCounts
	// what the site is built without, as `decisions:check` names it
	notices: string[]
	referenceLocale: ImportSite['referenceLocale']
}

// builds the whole-corpus candidate deterministically and reconciles it with the decision contract
// without writing anything; `import` materializes the returned candidate
export async function checkFullCandidate(
	root: string,
	paths: MigrationPaths,
): Promise<FullCandidateCheck> {
	const inputs = await loadFullInputs(root, paths)
	// the corpus must follow the current source config, and the contract must hold as decisions:check
	// sees it, before anything is built
	await assertSourceConfigUnchanged(root, paths, inputs.source)
	const { report: decisionReport } = await reconcileSiteDecisions(
		root,
		paths,
		inputs.decisions,
		inputs.source,
	)
	const decisionFailure = decisionsFailure(decisionReport)
	if (decisionFailure) throw new Error(decisionFailure)
	const gate = publishGate(inputs.site, inputs.source.placeholderMarkers)
	// fail-closed before anything is built, so an approved translation can never diverge from the decisions and a
	// stale translation is named before the rest of the inputs are judged
	const translationReport = reconcileTranslations(
		inputs.translations,
		inputs.decisions,
		inputs.corpus,
		inputs.site,
	)
	const translationErrors = translationFailures(translationReport)
	if (translationErrors.length > 0) {
		throw new Error(
			`Translation contract reconciliation failed:\n${translationErrors
				.map((error) => `  - ${error}`)
				.join('\n')}`,
		)
	}
	const draft = buildFullDraftCandidate(inputs, inputs.siteTaxonomy, inputs.site, inputs.source)
	// status comes from publicationIntent first; the overlay then adds only authored editorial,
	// since a status flip there could publish an entity whose intent is draft
	const publishedByIntent: ImportCandidate = {
		...draft,
		snapshot: applyPublicationIntent(
			draft.snapshot,
			inputs.decisions,
			inputs.publicationInput.activationDate,
			inputs.site,
		),
	}
	const candidate = applyPublicationOverlay(
		publishedByIntent,
		inputs.publicationInput,
		inputs.site,
		gate,
	)
	// a published photo without an active image (with all required roles) would render a broken page
	const activePhotoRoles = buildActivePhotoRoles(loadReleaseDescriptor(root).descriptor)
	assertPublishedMediaCovered(candidate.snapshot.photos, activePhotoRoles)
	// albums published by intent have no overlay entry, so they are gated here too
	runPublishGateForAllPublished(candidate.snapshot, gate)
	const reconciliation = reconcileFullCandidate(candidate, inputs.decisions)
	return {
		candidate,
		reconciliation,
		decisions: inputs.decisions,
		translationCounts: translationReport.counts,
		notices: decisionReport.notices,
		referenceLocale: inputs.site.referenceLocale,
	}
}
