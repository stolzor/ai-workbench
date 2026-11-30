# One sustained coding task

This isolated benchmark asks a lead to deliver a deterministic durable queue, atomic JSON store and CLI through disjoint workers. It does not inject faults or require artificial questions, failures or resumes. All starter modules deliberately throw. Reference code stays outside the cloned model workspace and is used only by offline tests.

Run offline: `node --test validation/long-task/driver.test.mjs`

Create inspectable starter: `node validation/long-task/driver.mjs fixture`

Launch explicitly (orchestrator only): `PI_VALIDATION_LIVE=approved node validation/long-task/driver.mjs live PROVIDER/MODEL`

Replay: `node validation/long-task/driver.mjs summarize DIR`

Twenty acceptance tests cover FIFO/distinct claims, detached payload/snapshot/get results, input validation and no-mutation rejection, retry priority/exhaustion, cancellation/terminal states, recovery and opt-out, snapshot counters/duplicates, durable active claims, missing/corrupt state, invalid save preserving old bytes, rename failure cleanup, and CLI multi-process lifecycle/arity/error atomicity. No sleeps, network or dependencies. Atomic rename protects against truncated replacement; this is not an fsync/crash-durability or multi-process locking benchmark.

The final verifier is staged externally after exit using pristine package/tests and submitted source bytes. Integrity is separately checked. Artifacts retain parent JSONL, copied worker sessions, stdout/stderr, verifier output, metadata and summary. Timeout is at most 15 minutes, with process-group termination and escalation/cleanup. Unknown/missing evidence is inconclusive, never success. A pass needs green external tests, unchanged contract/tests/package, two actual worker records and delegation calls, completed workers, clean exit, ownership trace and at most three resume calls. Resume counts conservatively approximate repair rounds; actual repairs versus continuation require transcript inspection. Failure counts remain in verifier/transcripts, not a required failure-then-success gate.

Ownership recognition is intentionally narrow: parent may use read tools and exact test commands; unknown shell activity is inconclusive. It is not a shell parser, sandbox, regex security guarantee or adversarial attestation. Workers are instructed to own disjoint files; semantic task completion and scope adherence still merit transcript review. Print JSON is covered; TUI has only startup testing elsewhere, not this long-task scenario. Offline tests do not establish any live model outcome.
