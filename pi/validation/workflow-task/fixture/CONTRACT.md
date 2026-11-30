# Immutable workflow contract

Implement only graph.mjs, state.mjs, runner.mjs (ESM, Node built-ins only).
Tests, this contract and package.json are immutable. No network, dependencies,
credentials, or writes outside this workspace. No timers/sleeps for scheduling.

## graph.mjs (one owner)
`compile(definitions)` accepts an array of plain JSON objects `{id,deps?,maxAttempts?}`.
Only these keys are allowed. IDs are nonempty strings, unique. deps defaults to []:
unique existing IDs, no self-edge, no cycles. maxAttempts defaults to 1 and must
be an integer 1..10. Reject malformed inputs by throwing. Input must not mutate.
Return a deeply frozen array in input order, each `{id,deps,maxAttempts}` normalized.

## state.mjs (one owner)
`initial(graph)` returns fresh JSON state `{seq:0,tasks:{[id]:{status:'pending',attempt:0}}}`.
Use own enumerable task keys safely, including '__proto__'.
`apply(graph,state,event)` validates and returns fresh state without mutating inputs.
Event has exactly `{seq,id,type}` with optional `error` only for fail. seq is the
next positive integer, id exists. Types: start, succeed, fail, cancel.
start requires pending and all dependencies succeeded; increments attempt.
succeed/fail require running. fail requires string error, records error on task,
and becomes pending if attempt < maxAttempts, otherwise failed. start removes error.
cancel requires pending or running, becomes cancelled, preserves attempt and error.
succeed becomes succeeded. Terminal transitions otherwise reject. Unchanged tasks
may share references; changed task/state must not. No extra state/task/event keys.
State validation must reject impossible statuses/attempts, unknown/missing tasks,
bad seq, running with attempt 0, pending exhausted, terminal success/fail with
attempt 0, failed not exhausted, and running/succeeded/failed with unmet deps.
Cancelled may have attempt 0. Error is optional string only. State seq >= sum of
attempt counts. No graph mutation. Exceptions leave all inputs unchanged.
`encode(events)` returns JSON.stringify(events); validate exact event shape, known
type, positive contiguous seq starting at 1, string id and fail error, no error
for other types. `replay(graph,text)` JSON-parses a complete array and folds apply
from initial. Corrupt/truncated/invalid input throws, no partial result or mutation.

## runner.mjs (one owner)
`run(graph,handler,{concurrency=2,events=[],signal,onEvent}={})` returns
`{state,events}`. Replay input events (do not mutate), reject malformed history and
concurrency outside integer 1..8 before any handler. Completed/failed/cancelled
tasks never rerun. Recovered running tasks are recorded as fail with error
'interrupted' before scheduling; retry budget is consumed normally.
Handler receives `(id,{attempt,signal})`; synchronous throws and rejected promises
become fail with Error.message or String(reason). onEvent, if supplied, is called
synchronously after each committed event, with event and new state. Its throw
rejects run; no scheduling after that throw. Each start is committed before handler.
Schedule ready tasks in graph input order, fill available slots, never exceed
concurrency. Retry pending tasks may run immediately; dependencies run only after
success. Failed/cancelled dependencies cause transitive pending descendants to be
cancelled, not executed. Independent branches continue. Return only when handlers
settle; no busy wait. Empty graph returns immediately.
On external AbortSignal abort: stop launching, commit cancel for all pending/running
tasks in graph order; wait for active handlers, ignore their later results. Pass
the supplied signal to handlers. Already-aborted signals launch nothing. If signal
is absent provide a non-aborted AbortSignal. No timers required. Cancellation
does not overwrite already-terminal outcomes. Returned history is a fresh array
and replays to exactly returned state. Callback events and replay must agree.

Acceptance includes cross-module recovery, adversarial JSON keys, atomic malformed
input, retry/cancel races using deferred promises, and immutable final verification.
This is one task, not a forced-failure exercise. Ask questions only if truly blocked.
