# Workflow lead/worker task

One compact dependency engine with three disjoint source scopes, journal recovery,
retry and cancellation. 31 visible node:test cases use deferred barriers, not
wall-clock sleeps. All integration semantics are in immutable CONTRACT.md.

Offline (no models): `node --test validation/workflow-task/driver.test.mjs`.
Detailed red/green evidence: `node validation/workflow-task/driver.mjs offline`.
Baseline TODO fixture must be red; external reference must be green. Reference is
outside the generated workspace and is never copied into a live task.

Live launch is reserved for the orchestrator after artifact inspection:
`PI_VALIDATION_LIVE=approved node validation/workflow-task/driver.mjs live PROVIDER/MODEL`.
Default deadline 15 minutes, <=2 concurrent workers requested, <=3 corrections.
No credentials read or lane inspection by this driver. It is not a sandbox.
Artifacts include actual parent/worker persisted sessions, captured stdout/stderr,
model, elapsed time, tool/resume/steer counts, external verifier output and gates.
`summarize DIR` reruns pristine external verification and rebuilds trace evidence.

Ownership is observational: no direct edit seen is not proof. Simple normal
read-only inspections are recognized; complex shell commands require manual review
and are reported separately, never silently accepted as ownership proof. Native
steer/result tools are recognized. Tests cannot establish who wrote code.
No mock/offline test proves live delegation behavior or stress robustness. A live
pass is one bounded task observation, not stress proof. Inspect actual transcripts
for correction intent, concurrency, worker instructions and any shell review flags.
