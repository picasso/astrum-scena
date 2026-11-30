import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'

// the stand-in for Turnstile siteverify and Telegram sendMessage that `wrangler pages dev` of the
// contact e2e talks to (playwright.config.ts starts both and points the function's bindings here);
// its call counters are the specs' only evidence of upstream calls. Request bodies carry the secret,
// the token and the visitor's message, so they are drained and never logged

const port = Number(process.env.CONTACT_UPSTREAM_PORT)
// the function compares both with its own expected values by exact equality, so the config passes
// the same values to the mock and to the bindings
const hostname = process.env.CONTACT_MOCK_HOSTNAME
const action = process.env.CONTACT_MOCK_ACTION
if (!port || !hostname || !action)
	throw new Error(
		'contact-upstream needs CONTACT_UPSTREAM_PORT, CONTACT_MOCK_HOSTNAME and CONTACT_MOCK_ACTION',
	)

type Outcomes = { turnstile: boolean; telegram: boolean }

const SUCCESS: Outcomes = { turnstile: true, telegram: true }
let outcomes: Outcomes = { ...SUCCESS }
let calls = { siteverify: 0, telegram: 0 }
// what the last sendMessage carried, kept in memory for the specs (`GET /__last-message`) and never
// logged: the bot token of its path, the chat id and the text
type SentMessage = { botToken: string; chatId: unknown; text: unknown }
let lastMessage: SentMessage | null = null
const SEND_MESSAGE = /\/bot([^/]+)\/sendMessage$/

function parseMessage(pathname: string, body: string): SentMessage {
	let payload: { chat_id?: unknown; text?: unknown } = {}
	try {
		payload = JSON.parse(body) as typeof payload
	} catch {
		// an unparsable body is recorded as one without a chat id or text
	}
	return {
		botToken: SEND_MESSAGE.exec(pathname)?.[1] ?? '',
		chatId: payload.chat_id,
		text: payload.text,
	}
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
	response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' })
	response.end(JSON.stringify(body))
}

async function readBody(request: IncomingMessage): Promise<string> {
	const chunks: Buffer[] = []
	for await (const chunk of request) chunks.push(chunk as Buffer)
	return Buffer.concat(chunks).toString('utf8')
}

function applyControl(text: string): boolean {
	let next: unknown
	try {
		next = text ? JSON.parse(text) : {}
	} catch {
		return false
	}
	if (typeof next !== 'object' || next === null) return false
	for (const key of ['turnstile', 'telegram'] as const) {
		const value = (next as Partial<Outcomes>)[key]
		if (typeof value === 'boolean') outcomes[key] = value
	}
	return true
}

const server = createServer(async (request, response) => {
	const { pathname } = new URL(request.url ?? '/', 'http://localhost')
	const route = `${request.method ?? 'GET'} ${pathname}`
	let body: string
	try {
		body = await readBody(request)
	} catch {
		// an aborted request must not take the mock down
		if (!response.headersSent) response.writeHead(400)
		return response.end()
	}

	if (route === 'GET /health') return sendJson(response, 200, { ok: true })
	if (route === 'GET /__calls') return sendJson(response, 200, calls)
	if (route === 'GET /__last-message') return sendJson(response, 200, lastMessage)
	if (route === 'POST /__reset') {
		outcomes = { ...SUCCESS }
		calls = { siteverify: 0, telegram: 0 }
		lastMessage = null
		return sendJson(response, 200, { ok: true })
	}
	if (route === 'POST /__control')
		return applyControl(body)
			? sendJson(response, 200, outcomes)
			: sendJson(response, 400, { ok: false })

	if (route === 'POST /siteverify') {
		calls.siteverify += 1
		return sendJson(response, 200, {
			success: outcomes.turnstile,
			action,
			hostname,
			'error-codes': outcomes.turnstile ? [] : ['invalid-input-response'],
		})
	}

	if (request.method === 'POST' && SEND_MESSAGE.test(pathname)) {
		calls.telegram += 1
		lastMessage = parseMessage(pathname, body)
		return outcomes.telegram
			? sendJson(response, 200, { ok: true, result: { message_id: calls.telegram } })
			: sendJson(response, 500, { ok: false, description: 'mock failure' })
	}

	sendJson(response, 404, { ok: false, error: 'not_found' })
})

server.listen(port, '127.0.0.1', () => {
	console.log(`contact-upstream listening on http://127.0.0.1:${port}`)
})

for (const signal of ['SIGINT', 'SIGTERM'] as const)
	process.on(signal, () => server.close(() => process.exit(0)))
