// the HTTP client a command gets from the context: the part of the global fetch the commands use, so a
// test passes a fake. No command follows a redirect: where a URL leads is what they check

export type HttpInit = {
	method: 'GET' | 'HEAD' | 'POST'
	redirect: 'manual'
	headers?: Record<string, string>
	body?: string
	signal?: AbortSignal
}

export type HttpResponse = {
	ok: boolean
	status: number
	headers: { get: (name: string) => string | null }
	text: () => Promise<string>
}

export type HttpFetch = (url: string, init: HttpInit) => Promise<HttpResponse>
