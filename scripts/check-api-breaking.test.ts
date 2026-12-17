import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterEach, beforeEach, expect, it } from 'vitest'

const script = fileURLToPath(new URL('./check-api-breaking.ts', import.meta.url))
const SNAPSHOT = 'packages/core/api-snapshot'
// a run spawns git and Node several times
const TIMEOUT = 30_000

let root: string

const git = (...args: string[]) => {
	const result = spawnSync(
		'git',
		[
			'-c',
			'user.name=test',
			'-c',
			'user.email=test@localhost',
			'-c',
			'core.hooksPath=/dev/null',
			...args,
		],
		{ cwd: root, encoding: 'utf8' },
	)
	if (result.status !== 0) throw new Error(result.stderr)
}

const write = (file: string, content: string) => {
	mkdirSync(path.dirname(path.join(root, file)), { recursive: true })
	writeFileSync(path.join(root, file), content)
}

const changelog = (...entries: string[]) =>
	write('CHANGELOG.md', ['# Changelog', '', '## [Unreleased]', '', ...entries, ''].join('\n'))

const transition = (heading: string) =>
	[
		`### ${heading}`,
		'',
		'**Before:** the old form.',
		'',
		'**After:** the new form.',
		'',
		'**Order:** before the build.',
		'',
		'**Writers:** none.',
		'',
		'**Verify:** `pnpm build` passes.',
		'',
	].join('\n')

const upgrading = (unreleased: string[], ...released: [string, ...string[]][]) =>
	write(
		'UPGRADING.md',
		[
			'# Upgrading',
			'',
			'## [Unreleased]',
			'',
			...unreleased,
			...released.flatMap(([version, ...entries]) => [
				`## [${version}] - 2026-11-06`,
				'',
				...entries,
			]),
		].join('\n'),
	)

// as in packages/core/package.json: the snapshot ships only tokens.json, tests and fixtures not at all
const CORE_FILES = ['api-snapshot/tokens.json', 'src', '!src/**/*.test.ts', '!src/**/__fixtures__']

const coreVersion = (version: string) =>
	write(
		'packages/core/package.json',
		`${JSON.stringify({ version, files: CORE_FILES }, null, '\t')}\n`,
	)

const repoVersion = (version: string) =>
	write('package.json', `${JSON.stringify({ version }, null, '\t')}\n`)

// a story release: `/ver` moves the [Unreleased] entries into the section of the repository version
const releasedChangelog = (version: string, ...entries: string[]) =>
	write(
		'CHANGELOG.md',
		[
			'# Changelog',
			'',
			'## [Unreleased]',
			'',
			`## [${version}] - 2026-11-07`,
			'',
			...entries,
			'',
		].join('\n'),
	)

const run = () =>
	spawnSync(process.execPath, ['--experimental-strip-types', script, '--base', 'main'], {
		cwd: root,
		encoding: 'utf8',
	})

beforeEach(() => {
	root = mkdtempSync(path.join(tmpdir(), 'api-breaking-'))
	git('init', '-q', '-b', 'main')
	write(`${SNAPSHOT}/i18n.json`, '["nav.home", "nav.portfolio"]\n')
	write(`${SNAPSHOT}/replacement-points.json`, '["logo"]\n')
	changelog()
	upgrading([])
	coreVersion('0.3.1')
	repoVersion('0.6.2')
	write('packages/core/src/index.ts', 'export const a = 1\n')
	write('packages/core/src/index.test.ts', 'it.todo("a")\n')
	write('packages/core/README.md', '# Core\n')
	git('add', '.')
	git('commit', '-q', '-m', 'base')
	git('checkout', '-q', '-b', 'feature')
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

it(
	'fails a compatible change without a new CHANGELOG entry, listing the changes',
	() => {
		write(`${SNAPSHOT}/replacement-points.json`, '["logo", "menu-icon"]\n')
		const result = run()
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('API changes without a CHANGELOG entry')
		expect(result.stderr).toContain('replacement-points: menu-icon — added [compatible]')
		expect(result.stderr).toContain('under `## [Unreleased]` in CHANGELOG.md')
	},
	TIMEOUT,
)

it(
	'passes compatible changes with one new CHANGELOG entry that need not name them',
	() => {
		write(`${SNAPSHOT}/replacement-points.json`, '["footer-mark", "logo", "menu-icon"]\n')
		changelog('### Added', '', '- New replacement points.')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('replacement-points: menu-icon — added [compatible]')
		expect(result.stdout).toContain('replacement-points: footer-mark — added [compatible]')
	},
	TIMEOUT,
)

it(
	'passes a compatible change whose entry a repository release moved into its section',
	() => {
		write(`${SNAPSHOT}/replacement-points.json`, '["logo", "menu-icon"]\n')
		releasedChangelog('0.6.3', '- New replacement point.')
		const unbumped = run()
		expect(unbumped.status).toBe(1)
		expect(unbumped.stderr).toContain('API changes without a CHANGELOG entry')

		repoVersion('0.6.3')
		const released = run()
		expect(released.status, released.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'fails a compatible change when every [Unreleased] entry is already on the merge base',
	() => {
		git('checkout', '-q', 'main')
		changelog('### Added', '', '- An earlier change.')
		git('commit', '-q', '-am', 'earlier entry')
		git('checkout', '-q', 'feature')
		git('merge', '-q', 'main')
		write(`${SNAPSHOT}/replacement-points.json`, '["logo", "menu-icon"]\n')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('API changes without a CHANGELOG entry')

		changelog('### Added', '', '- An earlier change.', '- New replacement point.')
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'reads the CHANGELOG of the merge base, not of the base tip that dropped an entry after the fork',
	() => {
		git('checkout', '-q', 'main')
		changelog('### Added', '', '- An earlier change.')
		git('commit', '-q', '-am', 'earlier entry')
		git('checkout', '-q', 'feature')
		git('merge', '-q', 'main')
		git('checkout', '-q', 'main')
		changelog()
		git('commit', '-q', '-am', 'main drops the entry')
		git('checkout', '-q', 'feature')
		write(`${SNAPSHOT}/replacement-points.json`, '["logo", "menu-icon"]\n')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('API changes without a CHANGELOG entry')
	},
	TIMEOUT,
)

it(
	'fails a breaking change named only by a **Breaking:** entry the merge base already has',
	() => {
		git('checkout', '-q', 'main')
		changelog('### Removed', '', '- **Breaking:** the i18n key `nav.portfolio` is removed.')
		upgrading([transition('`nav.portfolio`')])
		git('commit', '-q', '-am', 'announced earlier')
		git('checkout', '-q', 'feature')
		git('merge', '-q', 'main')
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('API changes without a CHANGELOG entry')
		expect(failed.stderr).toContain('i18n: nav.portfolio — removed [breaking]')
		expect(failed.stderr).not.toContain('breaking changes without')
	},
	TIMEOUT,
)

it(
	'passes without an API change and without a CHANGELOG change',
	() => {
		write('packages/core/tsconfig.json', '{}\n')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
		expect(result.stderr).not.toContain('CHANGELOG')
	},
	TIMEOUT,
)

it(
	'fails a breaking change until a **Breaking:** entry in [Unreleased] names it',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('i18n: nav.portfolio — removed [breaking]')

		changelog('### Removed', '', '- `nav.portfolio` is gone.')
		expect(run().status).toBe(1)

		changelog('### Removed', '', '- **Breaking:** the i18n key `nav.portfolio` is removed.')
		const untransitioned = run()
		expect(untransitioned.status).toBe(1)
		expect(untransitioned.stderr).toContain('breaking changes without an UPGRADING.md entry')
		expect(untransitioned.stderr).toContain('i18n: nav.portfolio — removed [breaking]')
		expect(untransitioned.stderr).not.toContain('without a CHANGELOG entry')

		upgrading([transition('`nav.portfolio`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

// a site's src/overrides/logo.astro stops building once the core drops the point
it(
	'fails the removal of a replacement point until the CHANGELOG and UPGRADING.md name it',
	() => {
		git('checkout', '-q', 'main')
		write(`${SNAPSHOT}/replacement-points.json`, '["footer-copyright", "logo"]\n')
		git('add', '.')
		git('commit', '-q', '-m', 'points')
		git('checkout', '-q', 'feature')
		git('merge', '-q', 'main')
		write(`${SNAPSHOT}/replacement-points.json`, '["footer-copyright"]\n')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('replacement-points: logo — removed [breaking]')

		changelog('### Removed', '', '- **Breaking:** the replacement point `logo` is removed.')
		upgrading([transition('The `logo` replacement point')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

// a new route segment of a module may shadow a page of the site, so the module surface breaks on it
it(
	'fails a segment added to a module until the CHANGELOG and UPGRADING.md name it',
	() => {
		const modules = (segments: string[]) =>
			`${JSON.stringify({ courses: { namespace: 'courses', segments } })}\n`
		git('checkout', '-q', 'main')
		write(`${SNAPSHOT}/modules.json`, modules(['courses']))
		git('add', '.')
		git('commit', '-q', '-m', 'modules')
		git('checkout', '-q', 'feature')
		git('merge', '-q', 'main')
		write(`${SNAPSHOT}/modules.json`, modules(['courses', 'workshops']))
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('modules: courses.segments.workshops — added [breaking]')

		changelog('- **Breaking:** the courses module serves `courses.segments.workshops`.')
		upgrading([transition('`courses.segments.workshops`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

// a site's package script stops working once the bin drops a command or an option of it
it(
	'fails the removal of a CLI command until the CHANGELOG and UPGRADING.md name it, and passes an addition',
	() => {
		const cli = (...commands: string[]) => `${JSON.stringify(commands)}\n`
		git('checkout', '-q', 'main')
		write(
			`${SNAPSHOT}/cli.json`,
			cli('astrum-scena check pages', 'astrum-scena check pages --root <dir>'),
		)
		git('add', '.')
		git('commit', '-q', '-m', 'cli')
		git('checkout', '-q', 'feature')
		git('merge', '-q', 'main')

		write(
			`${SNAPSHOT}/cli.json`,
			cli(
				'astrum-scena check pages',
				'astrum-scena check pages --root <dir>',
				'astrum-scena check routes',
			),
		)
		changelog('- `astrum-scena check routes` checks the routes.')
		const added = run()
		expect(added.status, added.stderr).toBe(0)
		expect(added.stdout).toContain('cli: astrum-scena check routes — added [compatible]')

		write(`${SNAPSHOT}/cli.json`, cli('astrum-scena check pages'))
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain(
			'cli: astrum-scena check pages --root <dir> — removed [breaking]',
		)

		changelog('- **Breaking:** `astrum-scena check pages --root <dir>` is removed.')
		upgrading([transition('`astrum-scena check pages --root <dir>`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'compares against the merge base, not the tip of the base branch',
	() => {
		git('checkout', '-q', 'main')
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		git('commit', '-q', '-am', 'main moves on')
		git('checkout', '-q', 'feature')
		expect(run().status).toBe(0)
	},
	TIMEOUT,
)

it(
	'reports a removal both branches made after the fork, which the base tip would hide',
	() => {
		git('checkout', '-q', 'main')
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		git('commit', '-q', '-am', 'main removes the key')
		git('checkout', '-q', 'feature')
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		git('commit', '-q', '-am', 'feature removes the key too')

		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('i18n: nav.portfolio — removed [breaking]')

		changelog('### Removed', '', '- **Breaking:** the i18n key `nav.portfolio` is removed.')
		upgrading([transition('`nav.portfolio`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'takes a surface the merge base has no snapshot of as new',
	() => {
		write(`${SNAPSHOT}/directives.json`, '["note"]\n')
		expect(run().status).toBe(0)
	},
	TIMEOUT,
)

it(
	'requires a **Breaking:** entry for a new required token, not for a new optional one',
	() => {
		git('checkout', '-q', 'main')
		write(`${SNAPSHOT}/tokens.json`, '{ "--color-ink": "required" }\n')
		git('add', '.')
		git('commit', '-q', '-m', 'tokens')
		git('checkout', '-q', '-b', 'tokens')
		// tokens.json ships, so its change is a core release
		coreVersion('0.3.2')

		write(`${SNAPSHOT}/tokens.json`, '{ "--color-ink": "required", "--gap": "optional" }\n')
		changelog('- Themes may define `--gap`.')
		const optional = run()
		expect(optional.status, optional.stderr).toBe(0)
		expect(optional.stdout).toContain('tokens: --gap — added (optional) [compatible]')

		write(`${SNAPSHOT}/tokens.json`, '{ "--color-ink": "required", "--gap": "required" }\n')
		const required = run()
		expect(required.status).toBe(1)
		expect(required.stderr).toContain(
			'tokens: --gap — added, the theme must define it [breaking]',
		)
		changelog('- **Breaking:** themes must define `--gap`.')
		upgrading([], ['0.3.2', transition('`--gap`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'does not take an UPGRADING.md entry for a longer name, or one of a released section, as naming it',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		changelog('- **Breaking:** the i18n key `nav.portfolio` is removed.')
		upgrading([transition('`nav.portfolio-extra`')], ['0.3.0', transition('`nav.portfolio`')])
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('breaking changes without an UPGRADING.md entry')
	},
	TIMEOUT,
)

it(
	'leaves compatible changes alone when UPGRADING.md is untouched',
	() => {
		write(`${SNAPSHOT}/replacement-points.json`, '["logo", "menu-icon"]\n')
		changelog('- New replacement point.')
		coreVersion('0.3.2')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'takes a 0.y.z bump with transitions for the breaking release, which needs its section',
	() => {
		coreVersion('0.3.2')
		upgrading([transition('`nav.portfolio`')])
		const unreleased = run()
		expect(unreleased.status).toBe(1)
		expect(unreleased.stderr).toContain('needs a `## [0.3.2]` section in UPGRADING.md')

		upgrading([], ['0.3.2', transition('`nav.portfolio`')])
		const section = run()
		expect(section.status, section.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'passes 1.0.0 without transitions and requires its UPGRADING.md section with them',
	() => {
		coreVersion('1.0.0')
		const stable = run()
		expect(stable.status, stable.stderr).toBe(0)

		upgrading([transition('`nav.portfolio`')])
		const missing = run()
		expect(missing.status).toBe(1)
		expect(missing.stderr).toContain('needs a `## [1.0.0]` section in UPGRADING.md')

		upgrading([], ['1.0.0', transition('`nav.portfolio`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'takes the section of the bumped version as naming the breaking changes of the release',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		changelog('- **Breaking:** the i18n key `nav.portfolio` is removed.')
		coreVersion('0.4.0')
		upgrading([], ['0.4.0', transition('`nav.portfolio`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'accepts a **Breaking:** entry in the section of the repository version this branch bumps to',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		coreVersion('0.4.0')
		upgrading([], ['0.4.0', transition('`nav.portfolio`')])
		releasedChangelog('0.6.3', '- **Breaking:** the i18n key `nav.portfolio` is removed.')
		const unbumped = run()
		expect(unbumped.status).toBe(1)
		expect(unbumped.stderr).toContain('breaking changes without a CHANGELOG entry')
		expect(unbumped.stderr).toContain('under `## [Unreleased]`')

		repoVersion('0.6.3')
		const released = run()
		expect(released.status, released.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'fails a change to a shipped file of the core without a new core version, in a story or not',
	() => {
		write('packages/core/src/index.ts', 'export const a = 2\n')
		write('packages/core/README.md', '# Core, changed\n')
		const outside = run()
		expect(outside.status).toBe(1)
		expect(outside.stderr).toContain('a core change without a core release')
		expect(outside.stderr).toContain('(README.md, src/index.ts)')
		expect(outside.stderr).toContain('its npm version stays 0.3.1')

		releasedChangelog('0.6.3', '- The core exports `a = 2`.')
		repoVersion('0.6.3')
		const story = run()
		expect(story.status).toBe(1)
		expect(story.stderr).toContain('its npm version stays 0.3.1')

		coreVersion('0.3.2')
		const released = run()
		expect(released.status, released.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'passes a change to the tests, fixtures and unshipped snapshots of the core without a release',
	() => {
		write('packages/core/src/index.test.ts', 'it.todo("b")\n')
		write('packages/core/src/pages/__fixtures__/page.md', '# Page\n')
		write(`${SNAPSHOT}/replacement-points.json`, '["logo", "menu-icon"]\n')
		write('packages/core/tsconfig.json', '{}\n')
		changelog('- New replacement point.')
		git('add', '.')
		git('commit', '-q', '-m', 'tests')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'fails a new shipped file of the core without a new core version',
	() => {
		write('packages/core/src/added.ts', 'export const b = 1\n')
		git('add', '.')
		git('commit', '-q', '-m', 'added')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('(src/added.ts)')
	},
	TIMEOUT,
)

it(
	'fails a shipped file moved into a fixture directory without a new core version',
	() => {
		mkdirSync(path.join(root, 'packages/core/src/__fixtures__'))
		git('mv', 'packages/core/src/index.ts', 'packages/core/src/__fixtures__/index.ts')
		git('commit', '-q', '-m', 'moved')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('(src/index.ts)')
	},
	TIMEOUT,
)

it(
	'names a non-ASCII shipped path as it is',
	() => {
		write('packages/core/src/café.ts', 'export const c = 1\n')
		git('add', '.')
		git('commit', '-q', '-m', 'non-ascii')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('(src/café.ts)')
	},
	TIMEOUT,
)

it(
	'passes a bump of the core version alone',
	() => {
		coreVersion('0.3.2')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'sees a shipped file that the head drops from `files`',
	() => {
		write(
			'packages/core/package.json',
			`${JSON.stringify({ version: '0.3.1', files: ['api-snapshot/tokens.json'] }, null, '\t')}\n`,
		)
		rmSync(path.join(root, 'packages/core/src/index.ts'))
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('(package.json, src/index.ts)')
	},
	TIMEOUT,
)

it(
	'does not accept an entry in the section of another repository version',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		upgrading([transition('`nav.portfolio`')])
		repoVersion('0.6.4')
		releasedChangelog('0.6.3', '- **Breaking:** the i18n key `nav.portfolio` is removed.')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('breaking changes without a CHANGELOG entry')
		expect(failed.stderr).toContain('under `## [0.6.4]`')
	},
	TIMEOUT,
)

const onMain = (change: () => void) => {
	git('checkout', '-q', 'main')
	change()
	git('add', '.')
	git('commit', '-q', '-m', 'main')
	git('checkout', '-q', '-b', 'release')
}

it(
	'fails a patch bump that drops [Unreleased] entries the merge base already has',
	() => {
		onMain(() => upgrading([transition('`nav.portfolio`')]))
		coreVersion('0.3.2')
		upgrading([])
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('UPGRADING.md entries of the merge base are gone')
		expect(failed.stderr).toContain('`nav.portfolio`')
		expect(failed.stderr).toContain('needs a `## [0.3.2]` section in UPGRADING.md')
	},
	TIMEOUT,
)

it(
	'fails when a released section of the merge base is deleted',
	() => {
		onMain(() => {
			coreVersion('0.4.0')
			upgrading([], ['0.4.0', transition('`nav.portfolio`')])
		})
		upgrading([])
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('UPGRADING.md entries of the merge base are gone')
	},
	TIMEOUT,
)

it(
	'does not take a name in the body of another entry as an UPGRADING.md entry for it',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		changelog('- **Breaking:** the i18n key `nav.portfolio` is removed.')
		upgrading([transition('`nav.other`').replace('the old form', 'the old `nav.portfolio`')])
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('breaking changes without an UPGRADING.md entry')
	},
	TIMEOUT,
)

it(
	'fails a breaking change the CHANGELOG does not mark, even with its UPGRADING.md entry',
	() => {
		write(`${SNAPSHOT}/i18n.json`, '["nav.home"]\n')
		upgrading([transition('`nav.portfolio`')])
		const missing = run()
		expect(missing.status).toBe(1)
		expect(missing.stderr).toContain('without a CHANGELOG entry')
		expect(missing.stderr).not.toContain('without an UPGRADING.md entry')

		changelog('### Removed', '', '- `nav.portfolio` is gone.')
		const unmarked = run()
		expect(unmarked.status).toBe(1)
		expect(unmarked.stderr).toContain('without a CHANGELOG entry')
	},
	TIMEOUT,
)

const MIGRATE_WP = 'packages/migrate-wp'
const MIGRATE_WP_SNAPSHOT = `${MIGRATE_WP}/api-snapshot`

const migrateWpVersion = (version: string, extra: Record<string, unknown> = {}) =>
	write(
		`${MIGRATE_WP}/package.json`,
		`${JSON.stringify({ name: '@scope/migrate-wp', version, files: ['bin', 'dist', 'README.md', 'LICENSE'], ...extra }, null, '\t')}\n`,
	)

// migrate-wp on main, released with the core as 0.3.1, with its bin in the snapshot
const withMigrateWp = () =>
	onMain(() => {
		migrateWpVersion('0.3.1')
		write(`${MIGRATE_WP}/README.md`, '# migrate-wp\n')
		write(`${MIGRATE_WP}/src/run.test.ts`, 'it.todo("a")\n')
		write(
			`${MIGRATE_WP_SNAPSHOT}/cli.json`,
			`${JSON.stringify(['astrum-scena-migrate-wp import', 'astrum-scena-migrate-wp normalize'])}\n`,
		)
	})

it(
	'fails a change to a shipped file of migrate-wp without a new migrate-wp version, naming it',
	() => {
		withMigrateWp()
		write(`${MIGRATE_WP}/README.md`, '# migrate-wp, changed\n')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('a migrate-wp change without a migrate-wp release')
		expect(failed.stderr).toContain(
			'the shipped files of the migrate-wp change (README.md) but its npm version stays 0.3.1',
		)
		expect(failed.stderr).not.toContain('a core change without a core release')

		migrateWpVersion('0.3.2')
		coreVersion('0.3.2')
		const released = run()
		expect(released.status, released.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'passes a change to the tests and the snapshot of migrate-wp without a release',
	() => {
		withMigrateWp()
		write(`${MIGRATE_WP}/src/run.test.ts`, 'it.todo("b")\n')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'fails published packages whose versions differ, naming both',
	() => {
		withMigrateWp()
		coreVersion('0.3.2')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain('the published packages differ in version')
		expect(failed.stderr).toContain('@scope/migrate-wp@0.3.1')
		// the fixture's core manifest has no name, so the gate names it by its directory
		expect(failed.stderr).toContain('packages/core@0.3.2')

		migrateWpVersion('0.3.2')
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'leaves a private migrate-wp out of the release rules',
	() => {
		withMigrateWp()
		migrateWpVersion('0.0.0', { private: true })
		write(`${MIGRATE_WP}/README.md`, '# migrate-wp, changed\n')
		const result = run()
		expect(result.status, result.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'fails the removal of a migrate-wp subcommand until the CHANGELOG and UPGRADING.md name it',
	() => {
		withMigrateWp()
		write(
			`${MIGRATE_WP_SNAPSHOT}/cli.json`,
			`${JSON.stringify(['astrum-scena-migrate-wp import'])}\n`,
		)
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain(
			'cli: astrum-scena-migrate-wp normalize — removed [breaking]',
		)

		changelog('- **Breaking:** `astrum-scena-migrate-wp normalize` is removed.')
		const untransitioned = run()
		expect(untransitioned.status).toBe(1)
		expect(untransitioned.stderr).toContain('breaking changes without an UPGRADING.md entry')

		upgrading([transition('`astrum-scena-migrate-wp normalize`')])
		const passed = run()
		expect(passed.status, passed.stderr).toBe(0)
	},
	TIMEOUT,
)

it(
	'fails a migrate-wp option that becomes required as breaking',
	() => {
		const cli = (...lines: string[]) => `${JSON.stringify(lines)}\n`
		const root = 'astrum-scena-migrate-wp import --root <dir>'
		onMain(() => {
			migrateWpVersion('0.3.1')
			write(`${MIGRATE_WP_SNAPSHOT}/cli.json`, cli('astrum-scena-migrate-wp import', root))
		})
		write(
			`${MIGRATE_WP_SNAPSHOT}/cli.json`,
			cli('astrum-scena-migrate-wp import', `${root} (required)`),
		)
		changelog('- `--root` of `astrum-scena-migrate-wp import` is required.')
		const failed = run()
		expect(failed.status).toBe(1)
		expect(failed.stderr).toContain(`cli: ${root} — removed [breaking]`)
		expect(failed.stderr).toContain('breaking changes without a CHANGELOG entry')
	},
	TIMEOUT,
)
