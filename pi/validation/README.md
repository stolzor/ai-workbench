# Reproducible validation

Offline fixture/driver checks (no model, no credentials read):

```sh
node --test validation/driver.test.mjs
node validation/driver.mjs fixture
node validation/driver.mjs summarize /absolute/path/to/pi-validation-existing
node --test validation/soak.test.mjs
```

Live command **only after orchestrator approves an exact provider/model ID**:

```sh
PI_VALIDATION_LIVE=approved node validation/driver.mjs live 'PROVIDER/MODEL'
PI_VALIDATION_LIVE=approved node validation/soak.mjs 'PROVIDER/MODEL' > soak-report.json
```

Uses integration/launch.mjs and actual local Pi print JSON mode with the installed
subagent extension. No duplicate install, fake provider, or mock lifecycle.
Exit 0 means the machine-checkable gates passed, not that all research-plan
criteria passed. Missing events/check history produce inconclusive (exit 1).
Artifacts stay in the printed temporary fixture directory: JSON stdout/stderr,
parent session, child session copies, metadata, pristine final acceptance output,
summary. Treat transcripts as private; no automatic publishing or credential reads.
SIGINT/SIGTERM, 18-minute timeout or 16MiB output trigger process-group TERM then
KILL after five seconds. This is process cleanup, not tested package cancellation.
Fixture cleanup is intentionally manual to preserve evidence.

Evidence supported: subagent calls in persisted assistant messages, same-ID resume
calls, repeated subagents:record terminal entries with stable outputFile, ask_parent
in worker session, scoped failing-then-passing checks, pristine final acceptance.
Installed 26.0.2 source (`lifecycle/create-subagent-session.ts`) assigns outputFile
from sessionManager.getSessionFile(): it is the actual worker session, not final
answer text. Harvesting validates session entries rather than assuming extension.
`subagents:record` does not include pendingQuestion. If child history is missing,
the exact package-rendered question affordance in parent `subagent` toolResult,
details.agentId, and a later same-ID resume provide explicitly limited fallback.
Stdout JSON message updates are retained, not mistaken for custom session entries.
Review transcripts for exact question → answer ordering, meaningful state retention,
false-done rejection, independent scopes, usage/cost and correct model inheritance.
Check log is model-writable and is NOT used to pass historical check gates.
Historical gates require JSON emitted in actual parent bash toolResult messages,
paired by toolCallId with exact `node check.mjs <scope>` simple statements.
Semicolon/newline-separated statements are supported, ignoring delimiters inside
quotes (including printf strings); general shell syntax is not supported. This recognition is
not a security gate. Integrity checks protect final verifier but do NOT make
session/check records adversarially tamper-proof.

`summarize DIR` makes no model calls: rereads the existing parent/worker sessions,
reruns pristine final acceptance, and rebuilds summary/transcript copies. Original
metadata is unchanged; prior exit/abort fields are preserved (missing exit evidence
cannot pass). The final checker appends one new local checks.jsonl observation.
This short scenario is not prolonged stress, cancellation or maxTurns live proof.
`soak.mjs` sequentially attempts three fresh scenarios under a 12-minute overall
budget (up to four minutes provider time each, reserving cleanup/check time).
It calls live directly: timeout/signals reach the detached Pi process group with
TERM/KILL cleanup rather than killing only a wrapper. Report includes attempted,
completed, per-run artifact directories/summaries and actual duration; no padding.
Any missing/failed run or deadline overrun yields nonzero. This measures repeated
scenario execution, NOT general goal solving, TUI or prolonged stress reliability.

Budgets: 18 minutes (leaves room under 20 minutes), two workers, eight turns/call,
three repair cycles requested by prompt. Turn/concurrency/cycle caps are instructions
unless package configuration enforces them; no hard aggregate token/tool/cost cap.
The driver itself never calls a provider before explicit live invocation.

Not covered: TUI, cancellation terminal status, maxTurns boundary, offline package
lifecycle (no injected provider implementation), reproducibility across models.
Separate native TUI smoke is required; print JSON success is **not TUI tested**.
No regex gate is a sandbox. Shell tools may write outside fixture despite prompts;
run only on the authorized disposable task, with no external actions permitted.
