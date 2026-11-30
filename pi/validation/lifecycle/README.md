# Scripted-provider lifecycle integration

Run from repository root:

```sh
node --import tsx --test validation/lifecycle/*.test.ts
```

Uses the installed real Pi SDK and actual subagents extension, loaded by
`DefaultResourceLoader`. `ModelRuntime.registerProvider` supplies a supported
`streamSimple` callback returning a real `AssistantMessageEventStream`. The
package inherits that registration into its real child sessions. No SDK globals
or package files are patched. Credentials are an empty in-memory implementation;
model discovery refresh/network is disabled. The provider never makes HTTP calls.

The worker calls the real built-in `read` tool against a temporary fixture.
Assertions cover two tool turns exhausting `maxTurns: 2` without completion,
one tool turn followed by a successful final answer at the ceiling (with a budget
warning in the actual provider context), cancellation delivered to the active
provider AbortSignal with no subsequent worker turns/tools, and provider failure
reported as error. The package's cancellation status is **`stopped`**, not
`aborted`; this is asserted explicitly. A distinct scripted parent model absorbs
real completion notifications without contaminating worker call counts.

The package does not forcibly remove tools on the reserved answer turn: an
uncooperative scripted worker can call a second tool, then is stopped. Thus the
reserve is a warning plus bounded ceiling, not guaranteed final-answer output.

All tests have deadlines. Teardown aborts remaining workers, waits for settlement,
emits real extension shutdown, disposes the parent and removes fixture data.
This is deterministic scripted-provider integration, not live model quality,
credential/provider connectivity, TUI behavior, or ask/resume validation.

Observed run: 5 tests passed (parent + four subtests), 0 failed, approximately 1.2s.
