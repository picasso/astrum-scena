import { readFileSync } from 'node:fs'
import path from 'node:path'

// astro drops a change of a watch file that arrives while it restarts the setup (`restartInFlight`), so
// a lock saved then would wait unread until the next restart: an invalid one is never reported, a valid
// one never applied. Every attempt of the setup records the lock text it read, and in `astro dev` the
// lock's change is emitted again, once an interval, until an attempt has read the text on disk

export type LockRetryOptions = { intervalMs: number; attempts: number; giveUp: () => void }

// logged on each emission, so a check can tell that a dropped change was replayed
export const LOCK_REPLAY_LOG = 'the lock changed while astro dev restarted; restarting again'

export const LOCK_RETRY_INTERVAL_MS = 500
// a restart that reads the content of a large site on a synced volume takes seconds
export const LOCK_RETRY_ATTEMPTS = 60

type LockState = {
	// the text the last setup attempt read; null for a missing lock
	read?: string | null
	emit?: () => void
	giveUp?: () => void
	timer?: ReturnType<typeof setInterval>
}

// each restart runs a new instance of the integration, whose closures do not outlive it, so the
// state of a lock lives on globalThis, keyed by its absolute path
const REGISTRY = Symbol.for('@picasso-ai/astrum-scena/dev-lock')

function lockState(file: string): LockState {
	const scope = globalThis as { [REGISTRY]?: Map<string, LockState> }
	const registry = (scope[REGISTRY] ??= new Map())
	const key = path.resolve(file)
	let state = registry.get(key)
	if (state === undefined) {
		state = {}
		registry.set(key, state)
	}
	return state
}

function readLock(file: string): string | null {
	try {
		return readFileSync(file, 'utf8')
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
		throw error
	}
}

// called by every setup attempt before it parses the lock, so a failed attempt counts as read too
export function recordSetupLock(file: string): void {
	lockState(file).read = readLock(file)
}

// starts emitting `change` of the lock while its text differs from the one the last setup attempt
// read; a call while that runs only hands it the emitter and the logger of the current server
export function retryUnreadLock(file: string, emit: () => void, options: LockRetryOptions): void {
	const state = lockState(file)
	state.emit = emit
	state.giveUp = options.giveUp
	if (state.timer !== undefined || state.read === undefined || readLock(file) === state.read)
		return
	let left = options.attempts
	const stop = () => {
		clearInterval(state.timer)
		state.timer = undefined
	}
	state.timer = setInterval(() => {
		if (readLock(file) === state.read) return stop()
		if (left === 0) {
			stop()
			return state.giveUp?.()
		}
		left -= 1
		state.emit?.()
	}, options.intervalMs)
	state.timer.unref?.()
}

// a change or an addition of the lock may have arrived during a restart
export function lockEditListener(lock: string, retry: () => void): (file: string) => void {
	const target = path.resolve(lock)
	return (file) => {
		if (path.resolve(file) === target) retry()
	}
}
