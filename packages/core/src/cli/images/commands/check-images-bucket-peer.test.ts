import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterEach, beforeEach, describe, expect, it } from 'vitest'

import { writeSiteFiles } from '../../../config/__fixtures__/site-files.ts'
import { CORE_ROOT } from '../../../core-root.ts'
import { runAstrumScena } from '../../__fixtures__/index.ts'
import { S3_PACKAGE, type S3Module } from '../s3-client.ts'

const TEMPLATE = readFileSync(path.join(CORE_ROOT, 'templates/site/site.yaml'), 'utf8')
const ORIGIN = 'https://media.example.com'

const missing = () =>
	Promise.reject(
		Object.assign(new Error(`Cannot find package '${S3_PACKAGE}'`), {
			code: 'ERR_MODULE_NOT_FOUND',
		}),
	)
const installed = () => Promise.resolve({} as S3Module)

let root: string
const run = (importS3: () => Promise<S3Module>) =>
	runAstrumScena(root, ['check', 'images-bucket-peer'], { importS3 })
const withBucket = () =>
	writeSiteFiles(root, TEMPLATE.replace('images:\n', `images:\n    publicOrigin: ${ORIGIN}\n`))

beforeEach(() => {
	root = writeSiteFiles(mkdtempSync(path.join(tmpdir(), 'bucket-peer-')), TEMPLATE)
})

afterEach(() => {
	rmSync(root, { recursive: true, force: true })
})

describe('check images-bucket-peer', () => {
	it('fails a site with a bucket and without the S3 SDK, naming the install command', async () => {
		withBucket()
		const result = await run(missing)
		expect(result.status).toBe(1)
		expect(result.stderr).toContain(
			`check images-bucket-peer FAIL: images.publicOrigin ${ORIGIN}`,
		)
		expect(result.stderr).toContain(`pnpm add -D ${S3_PACKAGE}`)
	})

	it('passes a site with a bucket and the S3 SDK', async () => {
		withBucket()
		const result = await run(installed)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain(`bucket: ${ORIGIN}`)
	})

	it('passes a site that serves its images itself without the S3 SDK', async () => {
		const result = await run(missing)
		expect(result.status, result.stderr).toBe(0)
		expect(result.stdout).toContain('no bucket: images.publicOrigin is unset')
	})
})
