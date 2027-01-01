// the entry point of the WordPress migration package: the config loader, the content schemas and the
// content checks it builds on, and the writer of the master registry. Its graph runs in plain Node, so it never reaches the integration or
// Astro's virtual modules

export {
	addOpenRows,
	type OpenRowPhoto,
	type OpenRows,
	type OpenRowsContext,
} from './cli/photos/open-rows.ts'
export { isMigrationClosed, loadSiteSection } from './config/loader.ts'
export { type Locale } from './config/locale-schema.ts'
export { type LocalizedText, localizedText } from './config/localized-text.ts'
export { SITE_CONFIG_PATH } from './config/lock.ts'
export { SHA256_HEX_PATTERN } from './config/sha256-schema.ts'
export { RECT_MIN_ASPECT } from './lib/blocks/gallery/geometry.ts'
export {
	assertValidRepositoryContent,
	LEGAL_CONTENT_DIR,
	loadTaxonomyConfig,
	serializeMarkdownDocument,
	serializeYamlDocument,
} from './lib/content/files.ts'
export {
	type ContentNotice,
	contentNotices,
	DERIVED_ALBUM_IDS,
	type NoticeContent,
	validateContentSnapshot,
} from './lib/content/integrity.ts'
export {
	extractLegacyLinks,
	type LegacyLinkDiagnostic,
	type LegacyLinkExtraction,
	type LegacyLinkOccurrence,
	type LegacyLinkSourceLocation,
	type LegacyLinkSyntax,
	type ProtectedLegacyLinks,
	protectLegacyLinks,
} from './lib/content/legacy-links.ts'
export { type ContentEntry, type ContentSnapshot } from './lib/content/model.ts'
export {
	albumSchemaFor,
	articleSchema,
	isoDateSchema,
	kebabIdSchema,
	pageSchema,
	partialCapturedAtSchema,
	photoSchemaFor,
	sourceLegacyId,
} from './lib/content/schemas.ts'
export {
	isLegacyRegistryRow,
	type LegacyRegistryRow,
	loadMastersRegistry,
	MASTERS_REGISTRY_PATH,
	type MasterSource,
	masterSourceOf,
	type RegistryRow,
} from './lib/images/masters-registry.ts'
export { loadReleaseDescriptor, type ReleaseDescriptor } from './lib/images/release.ts'
export { hasSurfaceMedia } from './lib/portfolio/surface.ts'
