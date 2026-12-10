import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, describe, expect, it } from 'vitest'

import { FACTCHECK_RELATIVE_PATH } from '../../lib/content/factcheck.ts'
import { readFactcheckLedger } from './factcheck-io.ts'

const scratch: string[] = []
afterAll(() => {
	for (const dir of scratch) rmSync(dir, { force: true, recursive: true })
})

const siteWith = (ledger?: string): string => {
	const root = mkdtempSync(path.join(tmpdir(), 'astrum-scena-factcheck-io-'))
	scratch.push(root)
	if (ledger !== undefined) {
		mkdirSync(path.dirname(path.join(root, FACTCHECK_RELATIVE_PATH)), { recursive: true })
		writeFileSync(path.join(root, FACTCHECK_RELATIVE_PATH), ledger)
	}
	return root
}

describe('readFactcheckLedger', () => {
	it('is undefined for a site without a ledger', async () => {
		expect(await readFactcheckLedger(siteWith())).toBeUndefined()
	})

	it('names the file of broken YAML', async () => {
		await expect(readFactcheckLedger(siteWith('documents: [\n'))).rejects.toThrow(
			new RegExp(`^${FACTCHECK_RELATIVE_PATH}: `),
		)
	})
})
