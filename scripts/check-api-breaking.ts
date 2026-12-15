import { readFileSync } from 'node:fs'

import {
	API_PACKAGES,
	compareSnapshots,
	formatChange,
	parseSnapshot,
	readSnapshotDir,
	readSnapshotTexts,
	snapshotDirArg,
	unannouncedBreaking,
	unloggedChanges,
	unnamedBreaking,
} from './lib/api-surface.ts'
import { flagValue, git } from './lib/cli.ts'
import {
	removedEntries,
	sectionHeadings,
	sharedVersionErrors,
	shippedFiles,
	UNRELEASED,
	unreleasedPackageErrors,
	UPGRADING_FILE,
	versionBumpErrors,
} from './lib/upgrading.ts'

// PR gate: compares the committed API snapshots of the core and of migrate-wp with those at the merge
// base with `--base <ref>` (`origin/main` by default). Any change needs an entry under
// `## [Unreleased]` of CHANGELOG.md (or of the section of the repository version this branch bumps
// to) that the merge base does not have; one entry covers them all. Every breaking change must also be
// named in a `**Breaking:**` entry there and in an entry under `## [Unreleased]` of UPGRADING.md (or of
// the section of the version this branch bumps the core to); both files serve both packages. A surface
// the merge base has no snapshot of is new, not changed. A changed npm version of the core must follow
// the version policy against UPGRADING.md; a change to a file a published package ships (its `files`,
// plus what npm always packs) must bump that package's npm version too, inside a story or not; and the
// published packages share one version.

const CORE_DIR = 'packages/core'
const CORE_PACKAGE = `${CORE_DIR}/package.json`
const REPO_PACKAGE = 'package.json'

// the packages released to npm; one marked `private` is not
const PUBLISHED = [
	{ label: 'core', dir: CORE_DIR },
	{ label: 'migrate-wp', dir: 'packages/migrate-wp' },
] as const

function baseRef(argv: readonly string[] = process.argv.slice(2)): string {
	return flagValue(argv, '--base', 'a git ref') ?? 'origin/main'
}

function showAt(commit: string, file: string): string | undefined {
	try {
		return git('show', `${commit}:${file}`)
	} catch {
		return undefined
	}
}

function readText(file: string): string | undefined {
	try {
		return readFileSync(file, 'utf8')
	} catch {
		return undefined
	}
}

type PackageJson = { name?: string; version?: string; files?: string[]; private?: boolean }

const readPackage = (packageJson: string | undefined): PackageJson | undefined =>
	packageJson === undefined ? undefined : (JSON.parse(packageJson) as PackageJson)

const packageVersion = (packageJson: string | undefined): string | undefined =>
	readPackage(packageJson)?.version

function report(title: string, lines: readonly string[], hint: string): void {
	console.error(`check:api-breaking FAILED: ${title}:`)
	for (const line of lines) console.error(`  - ${line}`)
	console.error(hint)
	process.exitCode = 1
}

function main(): void {
	const ref = baseRef()
	const mergeBase = git('merge-base', 'HEAD', ref).trim()
	const changes = API_PACKAGES.flatMap((api) =>
		compareSnapshots(
			parseSnapshot(
				readSnapshotTexts(
					(file) => showAt(mergeBase, `${api.snapshotDir}/${file}`),
					api.surfaces,
				),
			),
			parseSnapshot(
				readSnapshotDir(snapshotDirArg(process.argv.slice(2), api), api.surfaces),
			),
		),
	)
	const upgrading = readText(UPGRADING_FILE) ?? ''
	const baseUpgrading = showAt(mergeBase, UPGRADING_FILE) ?? ''
	const fromVersion = packageVersion(showAt(mergeBase, CORE_PACKAGE))
	const toVersion = packageVersion(readText(CORE_PACKAGE))
	// a release bump moves the [Unreleased] transitions into the section of its version
	const transitions = [
		...sectionHeadings(upgrading, UNRELEASED),
		...(toVersion !== undefined && toVersion !== fromVersion
			? sectionHeadings(upgrading, toVersion)
			: []),
	]

	console.log(`check:api-breaking against ${ref} (merge base ${mergeBase.slice(0, 12)})`)
	for (const change of changes) console.log(`  ${formatChange(change)}`)

	// a story release moves the [Unreleased] entries into the section of the repository version
	const fromRepoVersion = packageVersion(showAt(mergeBase, REPO_PACKAGE))
	const toRepoVersion = packageVersion(readText(REPO_PACKAGE))
	const changelogSections = [
		'Unreleased',
		...(toRepoVersion !== undefined && toRepoVersion !== fromRepoVersion
			? [toRepoVersion]
			: []),
	]
	const changelog = readFileSync('CHANGELOG.md', 'utf8')
	const unlogged = unloggedChanges(
		changes,
		changelog,
		showAt(mergeBase, 'CHANGELOG.md') ?? '',
		changelogSections,
	)
	if (unlogged.length > 0)
		report(
			'API changes without a CHANGELOG entry',
			unlogged.map(formatChange),
			`Add an entry under \`## [${changelogSections.at(-1)}]\` in CHANGELOG.md that the merge base does not have; one entry covers every change of the branch.`,
		)
	const unannounced = unannouncedBreaking(changes, changelog, changelogSections)
	if (unannounced.length > 0)
		report(
			'breaking changes without a CHANGELOG entry',
			unannounced.map(formatChange),
			`Name each of them in a \`**Breaking:**\` entry under \`## [${changelogSections.at(-1)}]\` in CHANGELOG.md.`,
		)
	const untransitioned = unnamedBreaking(changes, transitions)
	if (untransitioned.length > 0)
		report(
			`breaking changes without an ${UPGRADING_FILE} entry`,
			untransitioned.map(formatChange),
			`Name each of them in a \`### <names>\` entry under \`## [${UNRELEASED}]\` in ${UPGRADING_FILE}.`,
		)
	const removed = removedEntries(baseUpgrading, upgrading)
	if (removed.length > 0)
		report(
			`${UPGRADING_FILE} entries of the merge base are gone`,
			removed,
			'Keep every transition; a release moves [Unreleased] entries into its section.',
		)
	const bump = versionBumpErrors(fromVersion, toVersion, upgrading, baseUpgrading)
	if (bump.length > 0)
		report(
			`the core version ${fromVersion} → ${toVersion}`,
			bump,
			'See the version policy in packages/core/docs/versions.md.',
		)
	const published: { name: string; version: string }[] = []
	for (const { label, dir } of PUBLISHED) {
		const head = readPackage(readText(`${dir}/package.json`))
		if (head === undefined || head.private === true) continue
		if (head.version !== undefined)
			published.push({ name: head.name ?? dir, version: head.version })
		const base = readPackage(showAt(mergeBase, `${dir}/package.json`))
		// -z keeps non-ASCII paths unquoted; --no-renames reports the source of a move as well
		const changed = git('diff', '--name-only', '--no-renames', '-z', mergeBase, '--', dir)
			.split('\0')
			.filter((line) => line !== '')
			.map((file) => file.slice(dir.length + 1))
		const unreleased = unreleasedPackageErrors(
			label,
			base?.version,
			head.version,
			shippedFiles(changed, base?.files, head.files),
		)
		if (unreleased.length > 0)
			report(
				`a ${label} change without a ${label} release`,
				unreleased,
				'See the version policy in packages/core/docs/versions.md.',
			)
	}
	const shared = sharedVersionErrors(published)
	if (shared.length > 0)
		report(
			'the published packages differ in version',
			shared,
			'See the version policy in packages/core/docs/versions.md.',
		)
	if (!process.exitCode) console.log('check:api-breaking OK')
}

main()
