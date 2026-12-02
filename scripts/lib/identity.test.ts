import { describe, expect, it } from 'vitest'

import {
	binaryTexts,
	type Denylist,
	denylistFingerprint,
	describeLeak,
	findBinaryLeaks,
	findLeaks,
	fingerprintProblem,
	forkPullRequest,
	isPublicHost,
	listRequired,
	parseDenylist,
	PUBLIC_HOSTS,
} from './identity.ts'
import { textFragments } from './local-paths.ts'
import { chunk, iTXt, png, pngAfterIdat, tEXt, zTXt } from './png-fixture.ts'
import { pngTextChunks } from './png-text.ts'

// samples are assembled from parts, so this file does not trip the gate it tests
const url = (host: string, path = '') => `${['https:', '', host].join('/')}${path}`
const hex = (pair: string) => pair.repeat(16)
const ENTRIES = ['Acme Photo', 'acme-owner']
const DENYLIST = { entries: ENTRIES, allowed: [] }
const kinds = (line: string, denylist: Denylist = DENYLIST) =>
	findLeaks(line, denylist).map(describeLeak)

describe('parseDenylist', () => {
	it('keeps trimmed entries, skipping blank lines and # comments', () => {
		expect(parseDenylist('# owner strings\r\n  Acme Photo \n\nacme-owner\n')).toEqual(DENYLIST)
		expect(parseDenylist('')).toEqual({ entries: [], allowed: [] })
		expect(parseDenylist('\n# only a comment\n')).toEqual({ entries: [], allowed: [] })
	})

	it('reads `!` lines as allowed contexts, not entries', () => {
		expect(parseDenylist('acme\n! @acme-org/ \n!\n')).toEqual({
			entries: ['acme'],
			allowed: ['@acme-org/'],
		})
	})
})

describe('findLeaks: allowed contexts', () => {
	const scoped = { entries: ['acme'], allowed: ['@acme-org/', 'github.com/acme/'] }

	it('skips an entry inside an allowed context in any case', () => {
		expect(kinds("import core from '@ACME-org/core'", scoped)).toEqual([])
		expect(kinds('git+https://github.com/acme/core.git', scoped)).toEqual([])
	})

	it('still flags the entry outside the context, at its true column', () => {
		const leaks = findLeaks('@acme-org/core by Acme', scoped)
		expect(leaks.map(describeLeak)).toEqual(['denylist entry #1'])
		expect(leaks.map((leak) => leak.column)).toEqual([19])
	})
})

describe('findLeaks: owner denylist', () => {
	it('flags every occurrence in any case and names the entry by number, not by text', () => {
		const leaks = findLeaks('by ACME PHOTO, see acme-owner and acme photo', DENYLIST)
		expect(leaks.map(describeLeak)).toEqual([
			'denylist entry #1',
			'denylist entry #2',
			'denylist entry #1',
		])
		expect(leaks.map((leak) => leak.column)).toEqual([4, 20, 35])
		for (const leak of leaks) expect(describeLeak(leak)).not.toMatch(/acme/i)
	})

	it('passes a line without entries', () => {
		expect(kinds('an Acme-free line about photos')).toEqual([])
	})
})

describe('findLeaks: domains', () => {
	it('flags a URL to a host that is not public', () => {
		expect(kinds(`see ${url('owner-site.dev', '/rights/')}`)).toEqual(['domain'])
		expect(kinds(`<${url('cdn.owner-site.dev')}>`)).toEqual(['domain'])
		expect(kinds(`[x](${url('Owner-Site.DEV')})`)).toEqual(['domain'])
		expect(kinds(`{"u":"https:\\/\\/owner-site.dev\\/x"}`)).toEqual(['domain'])
		expect(kinds(url('user@owner-site.dev:8080', '/x'))).toEqual(['domain'])
		expect(kinds(['http:', '', 'owner-site.dev'].join('/'))).toEqual(['domain'])
		expect(kinds(`\`${url('owner-site.dev')}\${path}\``)).toEqual(['domain'])
	})

	it('allows public hosts, their subdomains and reserved TLDs', () => {
		for (const host of ['github.com', 'api.github.com', 'demo.example.com', 'shop.test'])
			expect(kinds(url(host, '/x')), host).toEqual([])
		expect(kinds(url('api.store.example'))).toEqual([])
		expect(isPublicHost('notgithub.com')).toBe(false)
	})

	it('ignores placeholders, templates, IP addresses and single-label hosts', () => {
		expect(kinds(`${url('<domain>')} and ${url('${host}', '/x')}`)).toEqual([])
		expect(kinds('`https://cognito-idp.${region}.amazonaws.com`')).toEqual([])
		expect(kinds('`https://cdn.${domain}/x`')).toEqual([])
		expect(
			kinds(`${url('127.0.0.1:4321')} ${url('localhost:4321')} ${url('intranet')}`),
		).toEqual([])
	})

	it('keeps the allowlist free of duplicates and in lower case', () => {
		expect(new Set(PUBLIC_HOSTS).size).toBe(PUBLIC_HOSTS.length)
		for (const host of PUBLIC_HOSTS) expect(host).toBe(host.toLowerCase())
	})
})

describe('findLeaks: account and bucket IDs', () => {
	it('flags a standalone 32-digit hex ID in either case', () => {
		expect(kinds(`account_id = "${hex('a1')}"`)).toEqual(['hex-id'])
		expect(kinds(`ID ${hex('F0')}`)).toEqual(['hex-id'])
		expect(kinds(`pub-${hex('0c')}.r2.dev`)).toEqual(['hex-id'])
	})

	it('ignores longer hashes and hex runs inside a word', () => {
		expect(kinds(`sha256 ${'ab'.repeat(32)}`)).toEqual([])
		expect(kinds(`commit ${'ab'.repeat(20)}`)).toEqual([])
		expect(kinds(`x${hex('ab')}z`)).toEqual([])
	})
})

describe('findBinaryLeaks', () => {
	const binary = (text: string) =>
		Buffer.concat([Buffer.from([0x00, 0xff, 0x01]), Buffer.from(text), Buffer.from([0x00])])

	it('applies the domain and hex-ID patterns to the text runs of any binary file', () => {
		expect(
			findBinaryLeaks(binary(`x ${url('owner-site.dev')} y`), DENYLIST).map(describeLeak),
		).toEqual(['domain'])
		expect(findBinaryLeaks(binary(`id=${hex('a1')}`), DENYLIST).map(describeLeak)).toEqual([
			'hex-id',
		])
		expect(findBinaryLeaks(binary('by Acme Photo'), DENYLIST).map(describeLeak)).toEqual([
			'denylist entry #1',
		])
		expect(findBinaryLeaks(binary(url('www.w3.org', '/1999/')), DENYLIST)).toEqual([])
	})

	it('cuts a host or an ID at a control byte, as a text run ends there', () => {
		const split = Buffer.concat([
			Buffer.from(`${url('github.com')}`),
			Buffer.from([0x01]),
			Buffer.from('evil.dev/'),
		])
		expect(findBinaryLeaks(split, DENYLIST)).toEqual([])
		const hexRun = Buffer.concat([
			Buffer.from('ab'.repeat(8)),
			Buffer.from([0x02]),
			Buffer.from('ab'.repeat(8)),
		])
		expect(findBinaryLeaks(hexRun, DENYLIST)).toEqual([])
	})

	it('reads the text chunks of a PNG, compressed ones inflated', () => {
		for (const leaking of [
			zTXt('Source', `see ${url('owner-site.dev')}`),
			iTXt('XML:com.adobe.xmp', `<x id="${hex('c3')}"/>`),
			iTXt('Author', 'Acme Photo', { compressed: false }),
			tEXt('Comment', 'acme-owner'),
		]) {
			const file = png(leaking)
			expect(pngTextChunks(file)).toHaveLength(1)
			// an uncompressed chunk is also found by the byte search, so a leak may show twice
			expect(findBinaryLeaks(file, DENYLIST).length).toBeGreaterThan(0)
		}
	})

	it('keeps a compressed leak hidden from the byte search alone', () => {
		const file = png(zTXt('Source', `see ${url('owner-site.dev')}`))
		expect(binaryTexts(file).join('\n')).toContain('owner-site.dev')
		expect(Buffer.from(file).toString('latin1')).not.toContain('owner-site.dev')
	})

	it('finds a compressed leak in a text chunk after the image data', () => {
		const file = pngAfterIdat(zTXt('Source', `see ${url('owner-site.dev')}`))
		expect(findBinaryLeaks(file, DENYLIST).map(describeLeak)).toEqual(['domain'])
	})

	it('does not let the CRC after a text chunk extend a URL that ends it', () => {
		// a keyword whose chunk CRC starts with a letter, which a byte search reads as part of the host
		let text: Buffer = Buffer.alloc(0)
		for (let index = 0; ; index += 1) {
			text = tEXt(`k${index}`, url('example.com'))
			if (/[a-z]/.test(String.fromCharCode(text[text.length - 4]!))) break
		}
		const file = png(text)
		expect(findLeaks(textFragments(file).join('\n'), DENYLIST).map(describeLeak)).toEqual([
			'domain',
		])
		expect(findBinaryLeaks(file, DENYLIST)).toEqual([])
	})

	it('throws on a PNG text chunk it cannot read', () => {
		const broken = png(chunk('zTXt', Buffer.from('Source\0\0not deflate', 'latin1')))
		expect(() => findBinaryLeaks(broken, DENYLIST)).toThrow('PNG zTXt chunk cannot be inflated')
	})
})

describe('denylistFingerprint', () => {
	const list = parseDenylist('# owner\nAcme Photo\n!@acme-org/\nacme-owner\n!github.com/acme/\n')

	it('is the sha256 of the entries and the `!` lines, apart from comments and blank lines', () => {
		expect(denylistFingerprint(list)).toMatch(/^[0-9a-f]{64}$/)
		expect(
			denylistFingerprint(
				parseDenylist('Acme Photo\r\n\n  acme-owner\n!@acme-org/\n! github.com/acme/'),
			),
		).toBe(denylistFingerprint(list))
	})

	it('changes with the order of the entries or of the allowed contexts, and with each string', () => {
		const base = denylistFingerprint(list)
		expect(denylistFingerprint({ ...list, entries: [...list.entries].reverse() })).not.toBe(
			base,
		)
		expect(denylistFingerprint({ ...list, allowed: [...list.allowed].reverse() })).not.toBe(
			base,
		)
		expect(denylistFingerprint({ ...list, entries: ['Acme Photo'] })).not.toBe(base)
		expect(
			denylistFingerprint({ entries: [...list.entries, '!@acme-org/'], allowed: [] }),
		).not.toBe(base)
	})
})

describe('fingerprintProblem', () => {
	const recorded = denylistFingerprint(DENYLIST)
	const stale = { entries: ['Acme Photo'], allowed: [] }

	it('passes a list that matches the recorded fingerprint, and no list at all', () => {
		expect(fingerprintProblem(DENYLIST, recorded, { ci: false })).toBeUndefined()
		expect(fingerprintProblem(DENYLIST, recorded, { ci: true })).toBeUndefined()
		expect(
			fingerprintProblem({ entries: [], allowed: [] }, recorded, { ci: true }),
		).toBeUndefined()
	})

	it('names the stale side, the local list outside CI and the secret in CI, never the list', () => {
		const local = fingerprintProblem(stale, recorded, { ci: false })
		expect(local).toContain('local list is stale (.identity-denylist or .env)')
		const secret = fingerprintProblem(stale, recorded, { ci: true })
		expect(secret).toContain('IDENTITY_DENYLIST secret is stale')
		for (const message of [local, secret]) {
			expect(message).toContain('pnpm identity:fingerprint')
			expect(message).not.toMatch(/acme/i)
			expect(message).not.toContain(recorded)
			expect(message).not.toContain(denylistFingerprint(stale))
		}
	})

	it('fails a list when the fingerprint file is missing', () => {
		expect(fingerprintProblem(DENYLIST, undefined, { ci: false })).toContain(
			'scripts/identity-denylist.sha256 is missing',
		)
	})
})

describe('listRequired', () => {
	it('requires the list in CI, except in a pull request from a fork', () => {
		expect(listRequired({ CI: 'true' })).toBe(true)
		expect(listRequired({ CI: 'true', IDENTITY_FORK_PR: 'false' })).toBe(true)
		expect(listRequired({ CI: 'true', IDENTITY_FORK_PR: 'true' })).toBe(false)
		expect(listRequired({})).toBe(false)
		expect(forkPullRequest({ IDENTITY_FORK_PR: 'true' })).toBe(true)
		expect(forkPullRequest({ IDENTITY_FORK_PR: '' })).toBe(false)
	})
})
