import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { afterAll, describe, expect, it } from 'vitest'

import { denylistFingerprint, FINGERPRINT_FILE, parseDenylist } from './lib/identity.ts'

// samples are assembled from parts, so this file does not trip the gate it tests
const OWNER = ['Acme', 'Owner'].join(' ')

describe('identity:fingerprint', () => {
	const script = fileURLToPath(new URL('./identity-fingerprint.ts', import.meta.url))
	const root = mkdtempSync(join(tmpdir(), 'identity-fingerprint-'))
	afterAll(() => rmSync(root, { recursive: true, force: true }))
	const run = (denylist: string) => {
		const cwd = mkdtempSync(join(root, 'repo-'))
		mkdirSync(join(cwd, 'scripts'))
		const env = { ...process.env, IDENTITY_DENYLIST: denylist }
		const result = spawnSync(process.execPath, ['--experimental-strip-types', script], {
			cwd,
			env,
			encoding: 'utf8',
		})
		return { ...result, file: join(cwd, FINGERPRINT_FILE) }
	}

	it('writes the fingerprint of the list, never the list', () => {
		const list = `# owner\n${OWNER}\n!@acme-org/\n`
		const result = run(list)
		expect(result.status).toBe(0)
		expect(readFileSync(result.file, 'utf8')).toBe(
			`${denylistFingerprint(parseDenylist(list))}\n`,
		)
		expect(result.stdout).toContain('1 denylist entries, 1 allowed contexts')
		expect(result.stdout + result.stderr).not.toMatch(/acme/i)
	})

	it('fails without a list and writes nothing', () => {
		const result = run('')
		expect(result.status).toBe(1)
		expect(result.stderr).toContain('owner denylist is missing or empty')
		expect(existsSync(result.file)).toBe(false)
	})
})
