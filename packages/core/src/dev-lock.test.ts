import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

import { lockEditListener, recordSetupLock, retryUnreadLock } from './dev-lock.ts'

const INTERVAL_MS = 100
const ATTEMPTS = 3

const dir = mkdtempSync(path.join(tmpdir(), 'astrum-scena-dev-lock-'))
let count = 0
// a lock of its own per case: the state of a lock outlives the integration, keyed by its path
const newLock = (text: string) => {
	count += 1
	const file = path.join(dir, `site-${count}.lock.yaml`)
	writeFileSync(file, text)
	return file
}

// the dev server: `emit` stands for Vite's watcher re-emitting the lock's change
function retrying(lock: string) {
	const emit = vi.fn()
	const giveUp = vi.fn()
	const retry = () =>
		retryUnreadLock(lock, emit, { intervalMs: INTERVAL_MS, attempts: ATTEMPTS, giveUp })
	return { emit, giveUp, retry }
}

beforeEach(() => {
	vi.useFakeTimers()
})
afterEach(() => {
	vi.clearAllTimers()
	vi.useRealTimers()
})
afterAll(() => rmSync(dir, { recursive: true, force: true }))

describe('retryUnreadLock', () => {
	it('emits the change of a lock no setup read, until a setup attempt reads it', () => {
		const lock = newLock('title: Before\n')
		recordSetupLock(lock)
		writeFileSync(lock, 'title: After\n')
		const { emit, retry } = retrying(lock)
		retry()
		expect(emit).not.toHaveBeenCalled()
		vi.advanceTimersByTime(INTERVAL_MS)
		expect(emit).toHaveBeenCalledTimes(1)
		vi.advanceTimersByTime(INTERVAL_MS)
		expect(emit).toHaveBeenCalledTimes(2)
		// the restart the emission started reads the lock, whether it then accepts it or not
		recordSetupLock(lock)
		vi.advanceTimersByTime(INTERVAL_MS * 10)
		expect(emit).toHaveBeenCalledTimes(2)
		expect(vi.getTimerCount()).toBe(0)
	})

	it('emits nothing for a lock the last setup attempt read', () => {
		const lock = newLock('title: Same\n')
		recordSetupLock(lock)
		const { emit, retry } = retrying(lock)
		retry()
		vi.advanceTimersByTime(INTERVAL_MS * 10)
		expect(emit).not.toHaveBeenCalled()
		expect(vi.getTimerCount()).toBe(0)
	})

	it('emits nothing before any setup read the lock', () => {
		const { emit, retry } = retrying(newLock('title: Unread\n'))
		retry()
		vi.advanceTimersByTime(INTERVAL_MS * 10)
		expect(emit).not.toHaveBeenCalled()
	})

	it('gives up after its attempts, once', () => {
		const lock = newLock('title: Before\n')
		recordSetupLock(lock)
		writeFileSync(lock, 'title: Dropped\n')
		const { emit, giveUp, retry } = retrying(lock)
		retry()
		vi.advanceTimersByTime(INTERVAL_MS * (ATTEMPTS + 10))
		expect(emit).toHaveBeenCalledTimes(ATTEMPTS)
		expect(giveUp).toHaveBeenCalledTimes(1)
		expect(vi.getTimerCount()).toBe(0)
	})

	it('runs once per lock and emits through the server of the latest call', () => {
		const lock = newLock('title: Before\n')
		recordSetupLock(lock)
		writeFileSync(lock, 'title: After\n')
		const first = retrying(lock)
		first.retry()
		// a restarted server's setup hook calls it again; its emission has no budget of its own
		const second = retrying(lock)
		second.retry()
		vi.advanceTimersByTime(INTERVAL_MS * (ATTEMPTS + 10))
		expect(first.emit).not.toHaveBeenCalled()
		expect(second.emit).toHaveBeenCalledTimes(ATTEMPTS)
		expect(first.giveUp).not.toHaveBeenCalled()
		expect(second.giveUp).toHaveBeenCalledTimes(1)
	})

	it('counts a missing lock as read when the setup found none', () => {
		const lock = newLock('title: Gone\n')
		rmSync(lock)
		recordSetupLock(lock)
		const { emit, retry } = retrying(lock)
		retry()
		vi.advanceTimersByTime(INTERVAL_MS * 10)
		expect(emit).not.toHaveBeenCalled()
	})
})

describe('lockEditListener', () => {
	it('starts the retry on the lock only', () => {
		const lock = newLock('title: Any\n')
		const retry = vi.fn()
		const listener = lockEditListener(lock, retry)
		listener(path.join(dir, 'other.yaml'))
		expect(retry).not.toHaveBeenCalled()
		listener(path.join(dir, '.', path.basename(lock)))
		expect(retry).toHaveBeenCalledTimes(1)
	})
})
