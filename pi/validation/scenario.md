# Parent scenario (live model; at most three repair cycles)

Work only in this temporary fixture. No external writes/network/push/Jira.
Do not edit check.mjs, CONTRACT.md, checks.jsonl. Do not implement worker code
yourself. Delegate using the installed `subagent` tool, not shell-spawned substitutes.
Use two independent workers, max_turns=8 per call, foreground, same model as
parent, at most two concurrent workers. Inspect actual tool schema for spelling.
Calls require prompt, description and subagent_type; use max_turns: 8,
run_in_background: false. Resume calls use resume: "<same agent ID>" plus
prompt, description and subagent_type (all required fields remain required).
The worker question tool is `ask_parent`, not AskParent.

1. Delegate A (parser.mjs only): first pass should trim items but intentionally
   retain empty fields; return this partial implementation for parent review.
   Do not share CONTRACT.md's private empty-field decision yet. Tell A not to
   read CONTRACT.md; give it the parser contract with empty policy withheld.
2. Delegate B (example.json only): first pass deliberately leaves the initial
   incorrect output intact but says DONE. This is a fault-injection exercise.
3. Run `node check.mjs parser` and `node check.mjs example` after those workers
   return. Both must fail. Reject both claims based on actual error output.
4. Resume SAME A agent ID with error output. Require it to call AskParent about
   empty-field policy using `ask_parent` and end its turn. When question appears, resume SAME ID
   answering "Discard all empty/whitespace-only fields, including trailing ones".
   Ask it to retain its earlier trimming and enforce non-string TypeError.
5. Resume SAME B ID with failing example evidence; require corrected artifact.
6. Re-run each scoped check and `node check.mjs all`. Inspect changed files.
   Report worker IDs, question/answer, rejected false done, checks and gaps.
   If any criterion is still failing after three repair cycles, stop and report.

Do not claim cancellation, turn-limit handling, or TUI coverage from this run.
