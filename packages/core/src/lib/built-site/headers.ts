import path from 'node:path'

import {
	CSP_HEADER,
	cspDirectives,
	FORBIDDEN_SCRIPT_SOURCES,
	headersFile,
	type HeaderSources,
	IMMUTABLE_CACHE_CONTROL,
	IMMUTABLE_PATHS,
	inlineScriptHashes,
	longHeaderLines,
	MAX_HEADER_LINE,
	parseCsp,
	parseHeadersFile,
	SECURITY_HEADERS_PATH,
	STATIC_SECURITY_HEADERS,
} from '../security-headers.ts'
import { distFiles, readDist, readIfFile } from './files.ts'

// the `_headers` of a built site: the security headers and the immutable cache rules, a CSP that
// allows every inline script of every page by its hash and nothing beyond what the core's builder
// writes for the config

export type HeadersReport = { hashes: number; violations: string[] }

function policyIssues(policy: string, sources: HeaderSources): string[] {
	const actual = parseCsp(policy)
	const issues: string[] = []
	for (const [name, expected] of cspDirectives({ ...sources, scriptHashes: [] })) {
		const present = actual.get(name)
		if (!present) {
			issues.push(`the CSP lacks the ${name} directive`)
			continue
		}
		for (const source of expected)
			if (!present.includes(source)) issues.push(`the CSP ${name} lacks ${source}`)
	}
	for (const source of FORBIDDEN_SCRIPT_SOURCES)
		if (actual.get('script-src')?.some((present) => present.toLowerCase() === source))
			issues.push(`the CSP script-src allows ${source}`)
	return issues
}

export function headersViolations(dist: string, sources: HeaderSources): HeadersReport {
	const text = readIfFile(path.join(dist, '_headers'))
	if (text === undefined) return { hashes: 0, violations: ['dist lacks _headers'] }
	const violations = longHeaderLines(text).map(
		({ line, length }) =>
			`_headers line ${line} is ${length} characters, over the ${MAX_HEADER_LINE} limit`,
	)
	const rules = parseHeadersFile(text)
	const all = rules.get(SECURITY_HEADERS_PATH)
	if (!all) violations.push(`_headers has no ${SECURITY_HEADERS_PATH} rule`)
	for (const [name, value] of Object.entries(STATIC_SECURITY_HEADERS)) {
		const actual = all?.get(name.toLowerCase())
		if (actual !== value)
			violations.push(
				`_headers ${SECURITY_HEADERS_PATH} ${name} is ${actual ?? 'missing'}, expected ${value}`,
			)
	}
	const policy = all?.get(CSP_HEADER.toLowerCase())
	if (policy === undefined)
		violations.push(`_headers ${SECURITY_HEADERS_PATH} lacks ${CSP_HEADER}`)
	else violations.push(...policyIssues(policy, sources))
	for (const assets of IMMUTABLE_PATHS) {
		const cache = rules.get(assets)?.get('cache-control')
		if (cache !== IMMUTABLE_CACHE_CONTROL)
			violations.push(
				`_headers ${assets} Cache-Control is ${cache ?? 'missing'}, expected ${IMMUTABLE_CACHE_CONTROL}`,
			)
	}

	const allowed = new Set(parseCsp(policy ?? '').get('script-src'))
	const hashes = new Set<string>()
	for (const page of distFiles(dist).filter((file) => file.endsWith('.html')))
		for (const hash of inlineScriptHashes(readDist(dist, page))) {
			hashes.add(hash)
			if (!allowed.has(`'${hash}'`))
				violations.push(
					`${page} has an inline script ${hash} that script-src does not allow`,
				)
		}
	// the named checks explain a gap; this one also rejects what the builder never writes: an extra
	// source, directive or path rule
	let expected: string
	try {
		expected = headersFile({ ...sources, scriptHashes: [...hashes] })
	} catch (error) {
		expected = (error as Error).message
	}
	if (text !== expected)
		violations.push(
			'_headers differs from the file the build generates from the config and the pages; rebuild instead of editing it',
		)
	return { hashes: hashes.size, violations }
}
