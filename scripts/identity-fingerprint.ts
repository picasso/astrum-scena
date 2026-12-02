import { writeFile } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'

import {
	denylistFingerprint,
	FINGERPRINT_FILE,
	loadDenylist,
	MISSING_DENYLIST_HINT,
} from './lib/identity.ts'

// writes the fingerprint of the owner's current list, which check:identity and the commit-msg gate
// compare the list with; run it when the list changes, then commit the file and update the secret

async function main(): Promise<void> {
	const denylist = await loadDenylist()
	if (denylist.entries.length === 0) {
		console.error('identity:fingerprint FAILED — the owner denylist is missing or empty.')
		console.error(MISSING_DENYLIST_HINT)
		process.exitCode = 1
		return
	}
	await writeFile(FINGERPRINT_FILE, `${denylistFingerprint(denylist)}\n`)
	console.log(
		`identity:fingerprint wrote ${FINGERPRINT_FILE} (${denylist.entries.length} denylist entries, ${denylist.allowed.length} allowed contexts); commit it and update the IDENTITY_DENYLIST secret to the same list.`,
	)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main()
