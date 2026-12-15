import { spawnSync } from 'node:child_process'
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

import { denylistFingerprint, FINGERPRINT_FILE, parseDenylist } from './lib/identity.ts'
import { iTXt, png, tEXt, zTXt } from './lib/png-fixture.ts'

// samples are assembled from parts, so this file does not trip the gate it tests
const OWNER = ['Acme', 'Owner'].join(' ')
const LEAKED_URL = ['https:', '', 'owner-site.dev', 'about'].join('/')

describe('check-identity CLI', () => {
	const script = fileURLToPath(new URL('./check-identity.ts', import.meta.url))
	const root = mkdtempSync(join(tmpdir(), 'check-identity-'))
	afterAll(() => rmSync(root, { recursive: true, force: true }))

	const repoWith = (files: Record<string, string | Buffer>) => {
		const repo = mkdtempSync(join(root, 'repo-'))
		spawnSync('git', ['init', '-q'], { cwd: repo })
		for (const [file, content] of Object.entries(files)) {
			mkdirSync(dirname(join(repo, file)), { recursive: true })
			writeFileSync(join(repo, file), content)
		}
		return repo
	}
	// the committed fingerprint matches the list the run gets, unless `recorded` says otherwise
	const run = (
		repo: string,
		denylist?: string,
		{
			ci = false,
			fork = false,
			args = [] as string[],
			recorded,
		}: { ci?: boolean; fork?: boolean; args?: string[]; recorded?: string | null } = {},
	) => {
		const env = { ...process.env }
		delete env.IDENTITY_DENYLIST
		delete env.CI
		delete env.IDENTITY_FORK_PR
		if (denylist !== undefined) env.IDENTITY_DENYLIST = denylist
		if (ci) env.CI = 'true'
		if (fork) env.IDENTITY_FORK_PR = 'true'
		const listFile = join(repo, '.identity-denylist')
		const listText = denylist ?? (existsSync(listFile) ? readFileSync(listFile, 'utf8') : '')
		const fingerprint = join(repo, FINGERPRINT_FILE)
		rmSync(fingerprint, { force: true })
		const content =
			recorded === undefined ? denylistFingerprint(parseDenylist(listText)) : recorded
		if (content !== null) {
			mkdirSync(dirname(fingerprint), { recursive: true })
			writeFileSync(fingerprint, `${content}\n`)
		}
		return spawnSync(process.execPath, ['--experimental-strip-types', script, ...args], {
			cwd: repo,
			env,
			encoding: 'utf8',
		})
	}

	it('passes a clean tree', () => {
		const repo = repoWith({
			'packages/core/index.ts': 'export const name = "core"\n',
			'docs/adr/0001.md': 'about the reference site\n',
		})
		const result = run(repo, `# owner\n${OWNER}\n`)
		expect(result.stderr).toBe('')
		expect(result.status).toBe(0)
	})

	it('scans docs/ and _bmad-output/, file names included', () => {
		const repo = repoWith({
			'docs/adr/0001.md': `about ${OWNER}\n${LEAKED_URL}\n`,
			[`_bmad-output/notes-${OWNER}.md`]: 'clean\n',
			'_bmad-output/plan.md': `# plan\nby ${OWNER}\n`,
		})
		const result = run(repo, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('docs/adr/0001.md:1:7: denylist entry #1')
		expect(result.stderr).toContain('_bmad-output/plan.md:2:4: denylist entry #1')
		expect(result.stderr).toContain('docs/adr/0001.md:2:1: domain')
		expect(result.stderr).toContain('<file name withheld #1>: file name, denylist entry #1')
		expect(result.stderr).not.toMatch(/acme/i)
	})

	it('lets only the publication runbook name the owner, still checking its patterns', () => {
		const runbook = `owner \`${OWNER}\`\n${LEAKED_URL}\n`
		const repo = repoWith({
			'docs/publication.md': runbook,
			'docs/other.md': runbook,
			'docs/nested/docs/publication.md': runbook,
		})
		const result = run(repo, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).not.toContain('- docs/publication.md:1:')
		expect(result.stderr).toContain('- docs/publication.md:2:1: domain')
		expect(result.stderr).toContain('docs/other.md:1:8: denylist entry #1')
		expect(result.stderr).toContain('docs/nested/docs/publication.md:1:8: denylist entry #1')
	})

	it('fails on an owner string with file, line and entry number, never the string', () => {
		const repo = repoWith({
			'packages/core/index.ts': `// one\n// by ${OWNER.toUpperCase()}\n`,
		})
		const result = run(repo, `first-entry\n${OWNER}\n`)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('packages/core/index.ts:2:7: denylist entry #2')
		expect(result.stderr + result.stdout).not.toMatch(/acme/i)
	})

	it('scans committed files, not only new ones', () => {
		const repo = repoWith({ 'scripts/a.ts': `// ${OWNER}\n` })
		spawnSync('git', ['add', '.'], { cwd: repo })
		const result = run(repo, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('scripts/a.ts:1:4: denylist entry #1')
	})

	it('fails on an owner string in a file name and withholds the name everywhere', () => {
		const result = run(repoWith({ [`demo/public/${OWNER}.txt`]: `by ${OWNER}\n` }), OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('<file name withheld #1>: file name, denylist entry #1')
		expect(result.stderr).toContain('<file name withheld #1>:1:4: denylist entry #1')
		expect(result.stderr).not.toMatch(/acme/i)
	})

	it('withholds a leaking name in binary findings too', () => {
		const binary = Buffer.concat([Buffer.from([0x89, 0x00]), Buffer.from(OWNER)])
		const result = run(repoWith({ [`demo/public/${OWNER}.jpg`]: binary }), OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('<file name withheld #1>: denylist entry #1')
		expect(result.stderr + result.stdout).not.toMatch(/acme/i)
	})

	it('drops a name finding once the leaking file is deleted from the working tree', () => {
		const repo = repoWith({ [`demo/${OWNER}.txt`]: 'x\n', 'a.ts': 'x\n' })
		spawnSync('git', ['add', '.'], { cwd: repo })
		rmSync(join(repo, `demo/${OWNER}.txt`))
		expect(run(repo, OWNER).status).toBe(0)
	})

	it.skipIf(process.getuid?.() === 0)('fails on a file it cannot read', () => {
		const repo = repoWith({ 'scripts/a.ts': 'x\n' })
		chmodSync(join(repo, 'scripts/a.ts'), 0o000)
		const result = run(repo, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('scripts/a.ts: unreadable (EACCES)')
	})

	it.skipIf(process.getuid?.() === 0)(
		'withholds a leaking name when the file cannot be read',
		() => {
			const repo = repoWith({ [`scripts/${OWNER}.ts`]: 'x\n' })
			chmodSync(join(repo, `scripts/${OWNER}.ts`), 0o000)
			const result = run(repo, OWNER)
			expect(result.status).toBe(1)
			expect(result.stderr).toContain('<file name withheld #1>: unreadable (EACCES)')
			expect(result.stderr + result.stdout).not.toMatch(/acme/i)
		},
	)

	it('finds an owner string inside a binary file', () => {
		const binary = Buffer.concat([Buffer.from([0x89, 0x00]), Buffer.from(OWNER)])
		const result = run(repoWith({ 'demo/public/photo.jpg': binary }), OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('demo/public/photo.jpg: denylist entry #1')
	})

	it('fails on pattern leaks with file and line', () => {
		const repo = repoWith({
			'demo/site.yaml': `url: ${LEAKED_URL}\naccount: ${'ab'.repeat(16)}\n`,
		})
		const result = run(repo, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('demo/site.yaml:1:6: domain')
		expect(result.stderr).toContain('demo/site.yaml:2:10: hex-id')
		expect(result.stderr).not.toContain('owner-site')
	})

	it('reads the gitignored list file when the variable is unset', () => {
		const repo = repoWith({
			'.gitignore': '.identity-denylist\n',
			'.identity-denylist': `${OWNER}\n`,
			'scripts/a.ts': `// ${OWNER}\n`,
		})
		const result = run(repo)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('scripts/a.ts:1:4: denylist entry #1')
	})

	it('fails in CI with a hint when no list is given, even if the list file exists', () => {
		for (const [repo, denylist] of [
			[repoWith({ 'a.ts': 'x\n' }), undefined],
			[repoWith({ 'a.ts': 'x\n', '.identity-denylist': `${OWNER}\n` }), ''],
			[repoWith({ 'a.ts': 'x\n' }), '# comments only\n\n'],
		] as const) {
			const result = run(repo, denylist, { ci: true })
			expect(result.status).toBe(1)
			expect(result.stderr).toContain('owner denylist is missing or empty')
			expect(result.stderr).toContain('.identity-denylist')
			expect(result.stderr).toContain('IDENTITY_DENYLIST')
		}
	})

	it('passes outside CI without a list, warning on stderr', () => {
		for (const denylist of [undefined, '', '# comments only\n']) {
			const result = run(repoWith({ 'a.ts': `// ${OWNER}\n` }), denylist)
			expect(result.status).toBe(0)
			expect(result.stderr).toContain('owner denylist is missing or empty')
			expect(result.stderr).toContain('.identity-denylist')
			expect(result.stdout).toContain('check:identity OK without the owner denylist')
		}
	})

	it('still fails on pattern leaks outside CI without a list', () => {
		const result = run(repoWith({ 'demo/site.yaml': `url: ${LEAKED_URL}\n` }))
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('demo/site.yaml:1:6: domain')
	})

	it('scans the bytes after the IEND of a PNG', () => {
		const file = Buffer.concat([png(), Buffer.from([0x00]), Buffer.from(LEAKED_URL)])
		const result = run(repoWith({ 'docs/tail.png': file }), OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('docs/tail.png: domain')
		expect(result.stderr).not.toContain('owner-site')
	})

	it('applies the patterns to binary files and reads PNG text chunks, compressed ones included', () => {
		const repo = repoWith({
			'docs/a.png': png(zTXt('Source', `see ${LEAKED_URL}`)),
			'docs/b.png': png(iTXt('XML:com.adobe.xmp', `<x id="${'c3'.repeat(16)}"/>`)),
			'docs/c.png': png(tEXt('Author', OWNER)),
			'docs/d.webp': Buffer.concat([Buffer.from([0x00, 0x01]), Buffer.from(LEAKED_URL)]),
			'docs/clean.png': png(
				iTXt('XML:com.adobe.xmp', '<x xmlns="http://ns.adobe.com/xap/1.0/"/>'),
			),
		})
		const result = run(repo, OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('docs/a.png: domain')
		expect(result.stderr).toContain('docs/b.png: hex-id')
		expect(result.stderr).toContain('docs/d.webp: domain')
		expect(result.stderr.match(/docs\/c\.png: denylist entry #1/g)).toHaveLength(1)
		expect(result.stderr).not.toContain('docs/clean.png')
		expect(result.stderr).not.toMatch(/acme|owner-site/i)
	})

	it('fails on a PNG text chunk it cannot read, naming the file', () => {
		const broken = png(iTXt('Title', 'x', { compressed: false }))
		// flags the chunk as compressed while its text stays raw, so inflating it fails
		broken[broken.indexOf('Title\0') + 6] = 1
		const result = run(repoWith({ 'docs/broken.png': broken }), OWNER)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('docs/broken.png: PNG iTXt chunk')
	})

	it('passes a list whose fingerprint matches the committed one', () => {
		const result = run(repoWith({ 'a.ts': 'x\n' }), `${OWNER}\n!@acme-org/\n`)
		expect(result.status).toBe(0)
		expect(result.stdout).toContain('check:identity OK (1 denylist entries, 1 allowed contexts')
	})

	it('fails a stale local list, naming the side and never the list', () => {
		const result = run(repoWith({ 'a.ts': 'x\n' }), OWNER, {
			recorded: denylistFingerprint(parseDenylist(`${OWNER}\nanother\n`)),
		})
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('local list is stale (.identity-denylist or .env)')
		expect(result.stderr + result.stdout).not.toMatch(/acme/i)
	})

	it('fails a stale secret in CI, and a list without a committed fingerprint', () => {
		const stale = run(repoWith({ 'a.ts': 'x\n' }), OWNER, {
			ci: true,
			recorded: '0'.repeat(64),
		})
		expect(stale.status).toBe(1)
		expect(stale.stderr).toContain('IDENTITY_DENYLIST secret is stale')
		const missing = run(repoWith({ 'a.ts': 'x\n' }), OWNER, { recorded: null })
		expect(missing.status).toBe(1)
		expect(missing.stderr).toContain(`${FINGERPRINT_FILE} is missing`)
	})

	it('checks only the patterns in the CI of a pull request from a fork, with a warning', () => {
		const clean = run(repoWith({ 'a.ts': `// ${OWNER}\n` }), '', { ci: true, fork: true })
		expect(clean.status).toBe(0)
		expect(clean.stderr).toContain('comes from a fork')
		expect(clean.stdout).toContain('check:identity OK without the owner denylist')
		const leaked = run(repoWith({ 'demo/site.yaml': `url: ${LEAKED_URL}\n` }), '', {
			ci: true,
			fork: true,
		})
		expect(leaked.status).toBe(1)
		expect(leaked.stderr).toContain('demo/site.yaml:1:6: domain')
	})

	it('fails without a list under --require-list, outside CI and in a fork', () => {
		for (const options of [{}, { ci: true, fork: true }]) {
			const result = run(repoWith({ 'a.ts': 'x\n' }), '', {
				...options,
				args: ['--require-list'],
			})
			expect(result.status).toBe(1)
			expect(result.stderr).toContain(
				'check:identity FAILED — the owner denylist is missing or empty',
			)
		}
		expect(run(repoWith({ 'a.ts': 'x\n' }), OWNER, { args: ['--require-list'] }).status).toBe(0)
	})

	it('finds an accented entry inside a Latin-1 zTXt payload, naming file and rule only', () => {
		const entry = ['Acmé', 'Studio'].join(' ')
		const result = run(
			repoWith({ 'docs/e.png': png(zTXt('Author', `© ${entry.toUpperCase()}`)) }),
			entry,
		)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('docs/e.png: denylist entry #1')
		expect(result.stderr + result.stdout).not.toMatch(/acm/i)
	})
})
