---
name: factcheck-apply
description: 'Explicit invocation only: /factcheck-apply in Claude Code or $factcheck-apply in Codex. Apply the owner-accepted findings of the fact-check ledger in batch: mechanical fixes in every locale and one consolidated end-note region per document. Never auto-trigger or decide findings.'
---

# Fact-check apply — the batch application of accepted findings

`/factcheck` proposes fixes and stops at the owner's decisions; this skill is its writing counterpart.
It reads the accepted, actionable findings of `data/factcheck/ledger.yaml` and applies them to
`src/content`: mechanical fixes in place first, then one consolidated region of end notes per document
(written in the reference locale, translated into the others). It follows the guarded edit discipline
of `/fixcontent`, in batch. Every edit is idempotent by content, so no applied markers are kept.

## When to use

Only when the user explicitly invokes `/factcheck-apply` in Claude Code or `$factcheck-apply` in Codex.
Never trigger on "apply these fixes".

## Shared safety

This skill inherits [`../astrum-scena-shared/safety.md`](../astrum-scena-shared/safety.md) and
[`AGENTS.md`](../../../AGENTS.md). Read them first; the rules below sit on top of them.

## Boundary

- **Not `/factcheck`.** Never change the owner's decision (`decision.status`, `reviewedByOwner`).
  Apply only findings the owner accepted, and remove the notes of findings no longer accepted; if the
  plan has no work, stop.
- **Not `/fixcontent`.** That skill makes one change in one document and refuses new end notes; this
  skill owns the batch and the writing of end notes.
- **Not `/translate`.** End-note lines are about one sentence each and are translated in one batch,
  never as a translation of the whole document.

## Translation of the end notes

The new or changed note lines of all documents are translated in **one** batch pass: the `translator`
agent, then the `translation-reviewer` agent, which checks meaning, voice and that each line stays one
plain sentence. The core installs both for each host (`.claude/agents/` for Claude Code,
`.codex/agents/` for Codex); spawn the host's own, never the parent conversation. When the host lets you choose models, the reviewer runs on a different
model from the translator; otherwise report **reduced diversity**. If the review cannot complete, stop
the end-note batch and report it; the fixes in place may still proceed.

## Idempotency by content

The file is the oracle of "already applied", in each locale on its own: a fix in place is done in a
file once `raw` is gone and the replacement is present; a note is done once its claim is in the
file's region. `pnpm exec astrum-scena content factcheck apply-plan` reads every locale of every
document and prints what is still to do; the run follows its output and never infers the state of a
translation from the reference-locale file. A run that stopped half-way, for example between the
reference locale and the mirror, is safe to repeat: the plan shows what is already there and what is
not.

## The plan

`pnpm exec astrum-scena content factcheck apply-plan [--key <key>]` only reads. It prints one line
per document (`<key> (<collection>): work | done | stop`), then its lines:

- `fix <id> <link|rename> <locale>=<state> …` — an accepted fix in place. In the reference locale
  `pending` (to apply), `applied` or `stop`; in each translation `mirror` (to apply), `applied`,
  `not-reached` (the link never reached it: change nothing), `ask-form` (the name is not verbatim
  there: ask the owner for its form), `stop` or `missing` (no file).
- `note <id>:<digest8> <locale>=<change> …` — the region every locale must end with: `add`, `replace`
  (the recommendation changed), `keep`, `drop` (its finding is no longer an accepted end note), `none`
  (not in that locale and not wanted), `missing` (no file) or `stop`. A document is listed when it has
  an accepted end note **or** a region in any locale, so a note to drop is listed even when no
  accepted end note is left.
- `stop: <reason>` — why the document is left out of this run: the edit cannot be placed, a broken
  region, a missing locale file for an accepted end note, or a region in a document outside the
  ledger.

Run it again after each phase: the next phase reads the files as the previous one left them.

## Core protocols

- **Edit points.** The reference-locale file `src/content/<collection>/<key>.<reference-locale>.md(x)`
  and each translation `<key>.<locale>.md(x)` of the document.
- **The owner approves every writing batch** (fixes in place, reference-locale notes, translated
  notes). Transcribe only; never apply on your own, never guess a replacement or a literal.
- **Stop on ambiguity.** Each edit below names its stop conditions; never work around one.
- **Language:** talk with the owner in the language they write in; write the notes in the locale of
  their file, in the author's voice — the voice guide the site's `AGENTS.md` names, if any. **No
  commit**: propose a commit message.

## Edits

- **A link fix (`kind: url`, or a self-link).** Find the Markdown links whose destination is exactly
  `raw` (`[label](raw)`, `[label](<raw>)` or `<raw>`). Stop on none or on more than one. The replacement
  must be a safe URL (http(s), a `/relative` path, `#` or `mailto:`) without spaces, quotes, `<`, `>`,
  backticks or backslashes; stop otherwise. Wrap the destination in `<…>` when it was wrapped or the
  replacement has parentheses. When the label is the URL itself, rewrite it to the replacement, keeping
  a bare host only when it was bare and the replacement has no path; a descriptive label stays. An
  autolink `<raw>` stays an autolink only for an absolute replacement (`https:`, `mailto:`); a site
  path or `#` cannot be one, so it becomes `[replacement](replacement)`.
- **A rename (`kind: company | product | claim`).** Replace every whole-word occurrence of `raw` in
  visible prose (not inside an HTML tag); many occurrences are expected. Stop on none, and on a
  replacement with quotes, `<`, `>`, `=` or backticks.
- **The end-note region.** The notes of a document are the trailing run of directives, one per note:

    ```markdown
    :::note{claim="<findingId>:<digest8>"}
    One sentence of the note.
    :::

    :::note{claim="<findingId>:<digest8>" notitle}
    The next note.
    :::
    ```

    The first note prints the heading, every later one carries `notitle`; a `tone="…"` or `icon="…"`
    an author added is kept. `digest8` is the first 8 hex characters of the SHA-256 of the UTF-8 JSON
    array `[raw, action, replacement, noteRu]` of the finding, written without spaces, an absent field
    as `null`. The region stands before the trailing `:::links` blocks of the document, or at its end;
    a new region goes before them. Keep the text, `tone` and `icon` of a note already present, replace
    a changed one, drop one no longer accepted, add new ones; `notitle` always follows the position (the
    first note without it, every later one with it), so dropping the first note moves the heading to
    the next. Stop on a malformed or unclosed `:::note`, a claim note
    outside the trailing region, a `title` on a claim note, or a note text with a line break, a `:::`
    line or HTML.

## Workflow

Run the **fixes in place first** (mechanical, no translation), **then the end notes** (two owner
checkpoints and a translation pass).

### Phase 0 — Plan and announce (read-only)

Run `pnpm exec astrum-scena content factcheck apply-plan` and work from its output, never from the
ledger alone. Announce, per document, the fixes still to apply (`pending` in the reference locale,
`mirror` or `ask-form` in a translation) and the note changes (`add`, `replace`, `drop`), with
counts. **Report and leave out** every document with a `stop` line, naming the key, the finding id
and the reason it prints. A non-zero exit means a broken ledger or document: report the error and
stop. If no document is `work`, say so and stop.

### Phase A — Fixes in place (no translation)

For each `fix` line of a document in the run:

1. **Reference locale `pending`:** prepare the link fix or the rename above. `applied` means it is
   already there: do not edit the reference file again, but still go to step 4 for the
   translations.
2. **Owner checkpoint:** show every before → after with context (the reference-locale edits and the
   mirrors of step 4), and wait for approval.
3. Apply the approved edits to the reference-locale file.
4. **Mirror into each translation marked `mirror`, whatever the state of the reference locale.**
   Apply the same link fix, or the rename in the form the owner confirms for that locale. For
   `ask-form`, ask the owner for the name as that locale spells it, or whether the translation already
   carries it; change nothing without an answer. `applied`, `not-reached` and `missing` change nothing.
5. Run `apply-plan` again: every fix of the document is now `applied` in the reference locale and
   `applied`, `not-reached`, `missing` or an `ask-form` the owner settled in this run in each
   translation.

A document of the run is **complete** when the plan shows it `done`, no longer lists it (a document
whose last note was dropped), or shows it `work` only through `ask-form` lines the owner settled in
this run; an `ask-form` stays in the plan because the file never holds the reference spelling.

### Phase B — End notes in the reference locale

1. For each document with `note` lines, compose its reference-locale region from the expected notes:
   keep the text, `tone` and `icon` of a `keep` note, write an `add` or `replace` note from the
   `noteRu` of its finding, and leave out every `drop` note; `notitle` follows the position (the first
   note without it, the rest with it). When no note is expected, the region is removed.
2. **Owner checkpoint (a):** present each document's consolidated region (new, changed, kept and
   dropped lines) for one approval.
3. Write the approved regions into the reference-locale files.

### Phase C — Translate the note lines

1. Collect only the `add` and `replace` note lines of the translations into one batch; a `keep` note
   keeps its translation, and a `drop` note needs none.
2. Translate and review them as described above. When the batch is empty (only `keep` and `drop`
   lines), skip the translator and the reviewer.
3. **Owner checkpoint (b):** present the translated lines next to their sources, if any, and the notes
   each translation drops, and wait for approval. The heading is never written into a body: the render
   prints the locale's own.

### Phase D — Insert the translations and validate

1. Write each translation file's region with the same claims as the reference locale: the approved
   new and changed notes, the text, `tone` and `icon` of `keep` notes, `notitle` by position, every
   `drop` note removed — the whole region when no note is expected.
2. Run `apply-plan` again: every document of the run is complete (see below). Then run `pnpm exec astrum-scena check content`,
   and confirm by reading that every edited document has the same links in every locale and safe
   hrefs.
3. Run the site's build. A run of `/factcheck` for the touched documents is a convenience, not a step.

### Phase E — Deliver

Summarize the fixes in place per document and locale, the end notes per document with the agents and
models that ran, any reduced diversity, and the validation result. Propose a commit message; do not
commit unless the owner asks.

## Product checks

- The links of every edited document match across its locales; every href is safe.
- Every document with an accepted end note has its region in every locale, and a note whose finding
  is no longer an accepted end note is gone from every locale.
- `apply-plan` shows every touched document complete: `done`, no longer listed, or `work` only
  through `ask-form` lines the owner settled; a second run finds nothing else to do.
- `astrum-scena check content` and the site's build are green.

## Invocation

`/factcheck-apply`

## Guardrails recap

Work from `astrum-scena content factcheck apply-plan`. Fixes in place first (the reference-locale
file when `pending`, then the mirror in each translation marked `mirror`, even when the reference is
already `applied`; a link edit stops on none, many or an unsafe replacement, a rename replaces all and
stops only on none), then the consolidated end notes, dropping the notes the plan marks `drop` in every
locale (owner approval in the reference locale → translation with an independent review → owner
approval of the translations), then `apply-plan` again, `astrum-scena check content`, link parity and
the build; idempotency comes from the content; never decide findings or translate a whole document.
