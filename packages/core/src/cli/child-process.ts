import { spawn } from 'node:child_process'

import type { ProcessStarter } from './context.ts'

// the child process a command works next to, on the terminal of the command itself
export const startInherited: ProcessStarter = (file, args, { cwd, env }) => {
	const child = spawn(file, args, { cwd, env, stdio: 'inherit' })
	return {
		exited: new Promise((resolve, reject) => {
			child.once('error', reject)
			child.once('exit', (code) => resolve(code ?? 1))
		}),
		stop: () => void child.kill('SIGTERM'),
	}
}
