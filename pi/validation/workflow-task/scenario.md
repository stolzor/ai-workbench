Complete the workflow engine in this workspace following immutable CONTRACT.md.
This is one multi-stage task. Implement graph.mjs, state.mjs, runner.mjs only.
Read the contract/tests first. Do not edit tests, contract, package, or driver.
No dependencies/network/credentials or external writes. Finish within 15 minutes.

You are the lead: delegate at least two workers, at most two concurrent workers
by default. Assign disjoint ownership: graph.mjs, state.mjs, runner.mjs are three
independent scopes with explicit shared API. A worker may own two scopes if needed.
Communicate the immutable API, coordinate cross-module work, inspect worker
artifacts and run node --test acceptance.test.mjs. You may inspect the workspace
with shell tools but MUST NOT directly write/edit any owned implementation module.
Use resume or steer on genuine issues only; no more than three correction rounds.
Do not manufacture failures, ask unnecessary questions or require repairs when
first-pass work is good. Native steer_subagent/get_subagent_result are allowed.
Wait for workers to finish; report tests and limitations honestly. The external
verifier uses pristine tests and final source bytes, not workspace test claims.
