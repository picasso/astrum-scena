import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, truncateSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { MASTERS_BUDGET_BYTES, measureMasters, megabytes } from './masters-budget.ts'

const scratch = mkdtempSync(path.join(tmpdir(), 'astrum-scena-masters-budget-'))
afterAll(() => rmSync(scratch, { recursive: true, force: true }))

describe('measureMasters', () => {
	it('sums every file, nested ones included', () => {
		const directory = path.join(scratch, 'small')
		mkdirSync(path.join(directory, 'nested'), { recursive: true })
		writeFileSync(path.join(directory, 'a.jpg'), Buffer.alloc(300))
		writeFileSync(path.join(directory, 'nested', 'b.jpg'), Buffer.alloc(200))
		expect(measureMasters(directory)).toEqual({ total: 500, files: 2, ok: true })
		expect(measureMasters(directory, 499).ok).toBe(false)
	})

	it('fails a set above 50 MB', () => {
		const directory = path.join(scratch, 'large')
		mkdirSync(directory)
		writeFileSync(path.join(directory, 'a.jpg'), Buffer.alloc(MASTERS_BUDGET_BYTES))
		expect(measureMasters(directory).ok).toBe(true)
		writeFileSync(path.join(directory, 'b.jpg'), Buffer.alloc(1))
		expect(measureMasters(directory)).toEqual({
			total: MASTERS_BUDGET_BYTES + 1,
			files: 2,
			ok: false,
		})
	})
})

describe('check-masters-budget', () => {
	// `--site` takes a directory inside the repository; `.cache/` is ignored by git
	const cache = path.resolve('.cache')
	mkdirSync(cache, { recursive: true })
	const site = mkdtempSync(path.join(cache, 'masters-budget-'))
	afterAll(() => rmSync(site, { recursive: true, force: true }))

	it('exits non-zero on masters just over the budget and reports their total', () => {
		mkdirSync(path.join(site, 'masters'))
		const file = path.join(site, 'masters', 'large.jpg')
		writeFileSync(file, '')
		// a sparse file: the size counts, no disk is written
		truncateSync(file, MASTERS_BUDGET_BYTES + 1)
		const result = spawnSync(
			process.execPath,
			[
				'--experimental-strip-types',
				'scripts/check-masters-budget.ts',
				'--site',
				path.relative(process.cwd(), site),
			],
			{ encoding: 'utf8' },
		)
		expect(result.status).not.toBe(0)
		expect(result.stderr).toContain('check:masters-budget FAILED')
		expect(result.stderr).toContain(`1 files, ${megabytes(MASTERS_BUDGET_BYTES + 1)} of`)
	})
})
