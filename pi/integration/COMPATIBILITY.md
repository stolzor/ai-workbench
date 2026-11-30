# Local Pi integration

`npm run tui` launches the pinned local Pi 1.7.0 binary, not a global install.
The parent disables extension/resource/context discovery and explicitly loads
`node_modules/@gotgenes/pi-subagents/src/index.ts` from exact version 26.0.2.
The package root export is the service API, **not** the extension factory.
Its `./settings` export is the generic layered-settings API.

The separate `integration/agent` directory holds Pi configuration. Existing home
credentials are neither copied nor changed. Authentication for this configuration
is an explicit later operator step; this change does not perform it. Runtime
sessions/auth files may subsequently be written there by Pi.
`--offline` disables startup networking (not model calls during actual use).
The CLI help smoke initialized two empty 2-byte local auth/model-store files;
these generated files were removed without reading their contents. No existing
credential file was accessed or changed by that smoke.

If the orchestrator creates `integration/harness-system.md`, the launcher passes
its absolute path via `--append-system-prompt`. No harness instructions are
invented here. Instructions are not a sandbox or an approval enforcement layer.

## Important worker-loading limitation

The parent is explicitly selected, but the package's child factory
`src/lifecycle/create-subagent-session.ts:254-278` constructs a new
`DefaultResourceLoader` **without `noExtensions`**. Parent CLI flags do not
propagate. Children discover project extensions and configured packages in their
effective cwd. `excludedExtensionPackages` filters configured package sources,
not arbitrary discovered extension files. Thus this launcher does **not** provide
the stronger guarantee that workers cannot load unreviewed project extensions.
Use only reviewed workspaces; arbitrary worker cwd and later filesystem changes
are not constrained. This is a blocker if no-discovery is required for workers,
not evidence of a Pi 1.7.0 import incompatibility. No SDK monkeypatch/shim added.
Options: upstream supported child `noExtensions` setting, a separately reviewed
upstream fix/release, or explicitly accept reviewed-workspace-only operation.

The checked-in subagent settings choose 12 productive turns, 2 wrap-up turns and
concurrency 2. Project `.pi/subagents.json` overrides global values, and tool
arguments can change limits: these are defaults, not hard policy. Errors do not
spend the productive-turn budget; no wall-clock/error retry cap is implemented.
Native subagent/result/steering tools provide delegation/resume/questions; their
full runtime behavior is not established by the registration smoke test.

## Offline validation hooks

`npm run test:integration` uses tsx/node:test. It creates a temporary isolated
resource loader, explicitly loads the extension, asserts exactly three tools,
creates a real SDK session using no-op credential storage with model networking
disabled, binds extensions and checks active registration. No prompt/model call.

Second validation lane can import `extensionPath`, `cliPath`, `launchArgs` from
`integration/launch.mjs` and reuse the loader/runtime setup in
`integration/compatibility.test.ts`. Add an explicit in-process fake provider
before prompting; do not fall back to configured paid models. Repeatable entry:
`node --import tsx --test integration/compatibility.test.ts` (or loop it from the
test runner). Worker turn/error/abort/question/resume/reload tests remain for that
lane; root `npm test`/typecheck remain the orchestrator's final suite.

Install used `npm install --save-exact --ignore-scripts @gotgenes/pi-subagents@26.0.2`.
Registry metadata points to `github.com/gotgenes/pi-packages`, directory
`packages/pi-subagents`; no install lifecycle scripts are declared by this
package, and scripts were disabled for all dependencies. Peer ranges: Pi coding
agent/AI/TUI `>=1.0.0`, `typebox: *`, Node `>=22`. The lockfile resolves Pi/AI/TUI
1.7.0 and typebox 1.3.27. No global install or paid model invocation.
