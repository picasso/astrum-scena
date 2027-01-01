import { tmpdir } from 'node:os'

import { expect, it } from 'vitest'

import { startInherited } from './child-process.ts'

it('stop ends the child process', async () => {
	// left alone, the child exits with 0
	const child = startInherited(process.execPath, ['-e', 'setTimeout(() => {}, 3000)'], {
		cwd: tmpdir(),
		env: process.env,
	})
	child.stop()
	expect(await child.exited).toBe(1)
})
