import { readOptionalYaml, readYaml } from '../config/yaml-file.ts'
import {
	ACCEPTED_FINDINGS_PATH,
	type AcceptedFindingsFile,
	CORE_ACCEPTED_FINDINGS_PATH,
	mergeAcceptedFindings,
	parseAcceptedFindings,
	type ResolvedFinding,
} from '../lib/accepted-findings.ts'

// the core list ships with the package; the site file is optional and lives at the site root

export function loadCoreAcceptedFindings(coreRoot: string): AcceptedFindingsFile {
	return parseAcceptedFindings(
		readYaml(coreRoot, CORE_ACCEPTED_FINDINGS_PATH),
		CORE_ACCEPTED_FINDINGS_PATH,
	)
}

export function loadSiteAcceptedFindings(siteRoot: string): AcceptedFindingsFile | undefined {
	const raw = readOptionalYaml(siteRoot, ACCEPTED_FINDINGS_PATH)
	if (raw === undefined) return undefined
	return parseAcceptedFindings(raw, ACCEPTED_FINDINGS_PATH)
}

export function loadAcceptedFindings(coreRoot: string, siteRoot: string): ResolvedFinding[] {
	return mergeAcceptedFindings(
		loadCoreAcceptedFindings(coreRoot),
		loadSiteAcceptedFindings(siteRoot),
	)
}
