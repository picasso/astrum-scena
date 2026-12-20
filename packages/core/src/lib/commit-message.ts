// the rule of a commit message, which the `commit-msg` hook, the CI of a site and the core repository's
// own gate share: the header is `type(scope)?!?: subject` with a listed type and scope, and no line
// attributes the commit to an AI tool. Both lists live only in the "Commits" section of an AGENTS.md —
// backtick tokens between `types:` (or `scopes:`) and the next `—` — so a format change there fails
// the check (fail closed) rather than lets everything through. The module reads no file: the caller
// passes the text of AGENTS.md and the message

export const COMMITS_SECTION = '## Commits'
export const SCISSORS = '# ------------------------ >8 ------------------------'
const HEADER = /^([^\s(:!]+)(?:\(([^)]*)\))?!?: (\S.*)$/
// headers git writes itself: merges, reverts and autosquash markers carry no type
const GIT_GENERATED = /^(?:Merge |Revert "|fixup! |squash! |amend! )/
const AI_TOOL =
	/\b(?:claude|anthropic|opus|sonnet|codex|openai|chatgpt|gpt|cursor|cursoragent|copilot|gemini|google-labs|grok|xai|devin|aider|windsurf|codeium|deepseek|qwen|mistral|llama|tabnine|cline|junie|kiro)\b/i
// a hyphenated token (`Co-authored-by`, `Assisted-by`, …) is a trailer anywhere in the body; a single
// word (`Assistant:`) only inside the final trailer paragraph, so prose like `Note: …` stays free
const HYPHENATED_TRAILER = /^[a-z]+(?:-[a-z]+)+\s*:/i
const TRAILER = /^[a-z]+(?:-[a-z]+)*\s*:\s*\S/i
const GENERATED_WITH = /^[^\p{L}]*generated with\b/iu
const MADE_WITH = /\b(?:generated|made) (?:with|by)\s+(.*)$/i

// the tool may follow after up to three capitalized words (`made with GitHub Copilot`); a lowercase word
// ends the name, so `made by moving the cursor` is prose
function madeWithTool(line: string): boolean {
	const words = MADE_WITH.exec(line)?.[1]?.split(/\s+/) ?? []
	for (const raw of words.slice(0, 4)) {
		const word = raw.replace(/^[[("'`*_]+/, '')
		if (AI_TOOL.test(word)) return true
		if (!/^\p{Lu}/u.test(word)) return false
	}
	return false
}

const KEBAB_CASE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/

// `file` names the AGENTS.md the text comes from in the error
function parseList(agentsMd: string, label: 'types' | 'scopes', file: string): string[] {
	const section = /^## Commits\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(
		agentsMd.replaceAll('\r\n', '\n'),
	)?.[1]
	const list = section && new RegExp(`\\b${label}:([\\s\\S]*?)—`).exec(section)?.[1]
	const items = list ? [...list.matchAll(/`([^`]+)`/g)].map((match) => match[1]!) : []
	// a lost dash would let one list run into the next
	if (
		items.length === 0 ||
		/\b(?:types|scopes):/.test(list ?? '') ||
		!items.every((item) => KEBAB_CASE.test(item))
	)
		throw new Error(
			`cannot read commit ${label} from the ${file} "Commits" section (expected \`${label.slice(0, -1)}\` tokens between "${label}:" and "—")`,
		)
	return items
}

export const parseTypes = (agentsMd: string, file = 'AGENTS.md'): string[] =>
	parseList(agentsMd, 'types', file)
export const parseScopes = (agentsMd: string, file = 'AGENTS.md'): string[] =>
	parseList(agentsMd, 'scopes', file)

export type CommitRules = { types: readonly string[]; scopes: readonly string[] }

export const parseCommitRules = (agentsMd: string, file = 'AGENTS.md'): CommitRules => ({
	types: parseTypes(agentsMd, file),
	scopes: parseScopes(agentsMd, file),
})

// `cleanup` mirrors git's editor cleanup for hook input; a stored commit (`--range`) is read whole
function messageLines(message: string, cleanup: boolean): string[] {
	const all = message.replaceAll('\r\n', '\n').split('\n')
	const scissors = cleanup ? all.indexOf(SCISSORS) : -1
	const lines = (scissors === -1 ? all : all.slice(0, scissors)).map((line) => line.trim())
	return cleanup ? lines.filter((line) => !line.startsWith('#')) : lines
}

const paragraphs = (lines: readonly string[]): string[][] =>
	lines
		.join('\n')
		.split(/\n{2,}/)
		.map((block) => block.split('\n').filter((line) => line !== ''))
		.filter((block) => block.length > 0)

function headerViolations(header: string | undefined, rules: CommitRules): string[] {
	if (header === undefined) return ['the commit message is empty']
	if (GIT_GENERATED.test(header)) return []
	const match = HEADER.exec(header)
	if (!match)
		return [`header "${header}" must be "type(scope)?!?: subject" with a space after the colon`]
	const [, type, scope] = match
	const violations: string[] = []
	if (!rules.types.includes(type!))
		violations.push(`type "${type}" is not allowed; use one of: ${rules.types.join(', ')}`)
	if (scope !== undefined && !rules.scopes.includes(scope))
		violations.push(`scope "${scope}" is not allowed; use one of: ${rules.scopes.join(', ')}`)
	return violations
}

export function checkCommitMessage(
	message: string,
	rules: CommitRules,
	{ cleanup = true }: { cleanup?: boolean } = {},
): string[] {
	const blocks = paragraphs(messageLines(message, cleanup))
	const lines = blocks.flat()
	const last = blocks.length > 1 ? blocks.at(-1)! : []
	const trailerBlock = new Set(last.every((line) => TRAILER.test(line)) ? last : [])
	const violations = headerViolations(lines[0], rules)
	lines.forEach((line, index) => {
		const trailer = index > 0 && (HYPHENATED_TRAILER.test(line) || trailerBlock.has(line))
		if (trailer && AI_TOOL.test(line))
			violations.push(`AI attribution is not allowed: "${line}"`)
		else if (GENERATED_WITH.test(line) || madeWithTool(line))
			violations.push(`"Generated with" attribution is not allowed: "${line}"`)
	})
	return violations
}

// `<base>..<head>`, the range of a pull request; three dots or a missing end would check other commits
export function assertCommitRange(range: string): void {
	const ends = range.split('..')
	if (ends.length !== 2 || ends.some((end) => !/^[^\s.][^\s]*$/.test(end)))
		throw new Error(`--range expects <base>..<head>, got "${range}"`)
}

// how a failure of a stored commit names it: the short hash and the header
export const commitLabel = (commit: string, message: string): string =>
	`${commit.slice(0, 7)} ${message.split('\n')[0]}`
