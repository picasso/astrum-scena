import { describe, expect, it } from 'vitest'

import {
	assertCommitRange,
	checkCommitMessage,
	commitLabel,
	parseCommitRules,
	parseScopes,
	parseTypes,
} from './commit-message.ts'

const SCOPES = ['alpha', 'beta-two']
const TYPES = ['feat', 'fix', 'chore', 'refactor']
const check = (message: string) => checkCommitMessage(message, { types: TYPES, scopes: SCOPES })

describe('parseScopes', () => {
	it('reads backtick tokens between "scopes:" and the dash in the Commits section', () => {
		const agentsMd = [
			'## Other',
			'',
			'- the scopes: `wrong` — elsewhere',
			'',
			'## Commits',
			'',
			'- this repo defines only the scopes:',
			'  `alpha` · `beta-two` —',
			'  domain scopes only, `not-a-scope`.',
			'',
			'## Next',
		].join('\n')
		expect(parseScopes(agentsMd)).toEqual(SCOPES)
		expect(parseScopes(agentsMd.replaceAll('\n', '\r\n'))).toEqual(SCOPES)
	})

	it('fails closed on a missing, empty or malformed list', () => {
		expect(() => parseScopes('## Other\n\nscopes: `alpha` —\n')).toThrow()
		expect(() => parseScopes('## Commits\n\n- the scopes: none —\n')).toThrow()
		expect(() => parseScopes('## Commits\n\n- the scopes: `alpha` `beta`\n')).toThrow()
		expect(() => parseScopes('## Commits\n\n- the scopes: `Bad Scope` —\n')).toThrow()
	})
})

describe('parseTypes', () => {
	it('reads backtick tokens between "types:" and the dash, apart from the scopes', () => {
		const agentsMd = [
			'## Commits',
			'',
			'- the types:',
			'  `feat` · `fix` — conventional; and the scopes:',
			'  `alpha` —',
			'',
		].join('\n')
		expect(parseTypes(agentsMd)).toEqual(['feat', 'fix'])
		expect(parseScopes(agentsMd)).toEqual(['alpha'])
	})

	it('fails closed on a missing or malformed list', () => {
		expect(() =>
			parseTypes('## Commits\n\n- the types: `feat` `fix` and the scopes: `alpha` —\n'),
		).toThrow()
		expect(() => parseTypes('## Commits\n\n- the scopes: `alpha` —\n')).toThrow()
		expect(() => parseTypes('## Commits\n\n- the types: `Feat` —\n')).toThrow()
		expect(() => parseTypes('## Commits\n\n- the types: `feat` `fix`\n')).toThrow()
	})
})

describe('checkCommitMessage', () => {
	it('accepts listed types and scopes, no scope and the breaking marker', () => {
		expect(check('feat(alpha): add toggle')).toEqual([])
		expect(check('fix(beta-two)!: drop field')).toEqual([])
		expect(check('chore: bump version to 1.5.9')).toEqual([])
		expect(check('refactor!: drop field')).toEqual([])
	})

	it('rejects an unlisted type and names the allowed ones', () => {
		expect(check('wip(alpha): x')).toEqual([
			'type "wip" is not allowed; use one of: feat, fix, chore, refactor',
		])
		expect(check('Feat(alpha): x')).toHaveLength(1)
		expect(check('build-deps(gallery): x')).toHaveLength(2)
	})

	it('rejects a header without a type, a space after the colon or a subject', () => {
		for (const header of [
			'add toggle',
			'feat(alpha):x',
			'feat(alpha):',
			'feat(alpha):\tx',
			'feat(alpha)  : x',
			'feat (alpha): x',
			': x',
			'',
		])
			expect(check(header), header).toHaveLength(1)
	})

	it('rejects unlisted, multiple and empty scopes and names the allowed ones', () => {
		expect(check('feat(gallery): x')).toEqual([
			'scope "gallery" is not allowed; use one of: alpha, beta-two',
		])
		for (const header of [
			'fix(alpha,beta-two): x',
			'fix(alpha beta-two): x',
			'feat(): x',
			'feat(gallery)!: x',
		])
			expect(check(header)).toHaveLength(1)
	})

	it('accepts messages git writes itself: merge, revert, fixup, squash and amend', () => {
		expect(check("Merge branch 'main' into feat/x")).toEqual([])
		expect(check("Merge remote-tracking branch 'origin/main' into feat/x")).toEqual([])
		expect(check('Merge pull request #30 from owner/branch')).toEqual([])
		expect(check('amend! feat(gallery): x')).toEqual([])
		expect(check('Revert "feat(gallery): x"\n\nThis reverts commit abc.')).toEqual([])
		expect(check('fixup! feat(gallery): x')).toEqual([])
		expect(check('squash! feat(gallery): x')).toEqual([])
	})

	it('rejects AI co-authors in any case', () => {
		for (const trailer of [
			'Co-authored-by: Claude Opus 5.5 <noreply@anthropic.com>',
			'Co-authored-by: Codex <codex@openai.com>',
			'Co-authored-by: Cursor Agent <cursoragent@cursor.com>',
			'co-authored-by: Copilot <198982749+Copilot@users.noreply.github.com>',
			'CO-AUTHORED-BY: Gemini <gemini@google.com>',
			'Co-authored-by: bot <noreply@chatgpt.com>',
			'Co-authored-by : Codex <codex@openai.com>',
		])
			expect(check(`feat(alpha): x\n\nBody.\n\n${trailer}`)).toHaveLength(1)
	})

	it('rejects an AI tool in any trailer, not only Co-authored-by', () => {
		for (const trailer of [
			'Assisted-by: Claude',
			'Signed-off-by: Codex <codex@openai.com>',
			'Generated-by: Cursor',
			'AI-Assistant: GPT-5',
		])
			expect(check(`feat(alpha): x\n\n${trailer}`), trailer).toHaveLength(1)
		expect(check('fix: x\n\nSigned-off-by: Jane <jane@x.dev>')).toEqual([])
		expect(check('fix: x\n\nThe cursor: now moves.')).toEqual([])
	})

	it('rejects an AI tool in a single-word trailer of the final trailer paragraph only', () => {
		expect(check('feat: x\n\nBody.\n\nAssistant: Claude')).toHaveLength(1)
		expect(check('feat: x\n\nBody.\n\nReviewed-by: Jane <j@x.dev>\nTool: Codex')).toHaveLength(
			1,
		)
		expect(check('feat: x\n\nNote: cursor moves\n\nCo-authored-by: Claudette <c@x>')).toEqual(
			[],
		)
		expect(
			check('feat: x\n\nBody.\n\nNote: cursor moves and more prose.\nSecond line'),
		).toEqual([])
	})

	it('rejects "Made with" and "Generated by" naming a tool anywhere in a line', () => {
		for (const line of [
			'Made with Claude',
			'This change was made with [Cursor](https://cursor.com).',
			'Generated by Codex.',
			'Body made by *Copilot*.',
		])
			expect(check(`feat: x\n\n${line}`), line).toHaveLength(1)
		expect(check('feat: x\n\nMade with care for the cursor position.')).toEqual([])
		expect(check('feat: x\n\nThe fix was made by moving the cursor.')).toEqual([])
	})

	it('rejects attribution in the subject line', () => {
		expect(check('feat: Made with Claude')).toHaveLength(1)
		expect(check('feat: Generated by Codex')).toHaveLength(1)
	})

	it('allows capitalized words between the phrase and the tool', () => {
		expect(check('feat: x\n\nThis was made with GitHub Copilot.')).toHaveLength(1)
		expect(check('feat: x\n\nMade with "Anthropic\'s Claude Code".')).toHaveLength(1)
	})

	it('needs a tool name after "Generated by" or "Made with", not after a line-start "Generated with"', () => {
		expect(check('feat: x\n\nGenerated by the release script.')).toEqual([])
		expect(check('feat: x\n\nMade by hand.')).toEqual([])
		expect(check('feat: x\n\nGenerated with the release script.')).toHaveLength(1)
	})

	it('rejects "Generated with" lines after non-letter prefixes', () => {
		expect(
			check('feat: x\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)'),
		).toHaveLength(1)
		expect(check('feat: x\n\nGenerated with some tool')).toHaveLength(1)
		expect(check('feat: x\n\nThe file was generated with a script.')).toEqual([])
		expect(check('feat: x\n\nGenerated without AI assistance.')).toEqual([])
	})

	it('accepts human co-authors and words that merely contain a tool name', () => {
		expect(check('feat: x\n\nCo-authored-by: Claudette <c@x>')).toEqual([])
		expect(check('feat: x\n\nCo-authored-by: Jane <jane@x.dev>')).toEqual([])
		expect(check('feat: x\n\nCo-authored-by: Claudette <c@x.dev>')).toEqual([])
	})

	it('ignores git comments and everything below the scissors line', () => {
		const message = [
			'# Please enter the commit message',
			'',
			'feat(alpha): x',
			'# Co-authored-by: Claude <noreply@anthropic.com>',
			'# ------------------------ >8 ------------------------',
			'feat(gallery): diff content',
			'Co-authored-by: Claude <noreply@anthropic.com>',
		].join('\n')
		expect(check(message)).toEqual([])
		expect(check(message.replaceAll('\n', '\r\n'))).toEqual([])
	})
})

describe('parseCommitRules', () => {
	it('reads both lists and names the file of a list it cannot read', () => {
		const agentsMd = '## Commits\n\n- the types: `feat` — and the scopes: `alpha` —\n'
		expect(parseCommitRules(agentsMd)).toEqual({ types: ['feat'], scopes: ['alpha'] })
		expect(() => parseCommitRules('# Rules\n', 'site/AGENTS.md')).toThrow(
			'cannot read commit types from the site/AGENTS.md "Commits" section',
		)
		expect(() => parseCommitRules('## Commits\n\n- the types: `feat` —\n')).toThrow(
			'cannot read commit scopes from the AGENTS.md "Commits" section',
		)
	})
})

describe('assertCommitRange', () => {
	it('takes only <base>..<head>', () => {
		expect(() => assertCommitRange('abc..HEAD')).not.toThrow()
		for (const range of ['abc...HEAD', 'abc..', '..HEAD', 'HEAD', 'a b..c', 'a..b..c'])
			expect(() => assertCommitRange(range), range).toThrow('--range expects <base>..<head>')
	})
})

describe('commitLabel', () => {
	it('names a commit by its short hash and header', () => {
		expect(commitLabel('0123456789abcdef', 'feat: x\n\nbody')).toBe('0123456 feat: x')
	})
})
