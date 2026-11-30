import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from '../src/args.js';
import { ALLOWED_TOOLS, safeResources } from '../src/sdk.js';
import { runSession, type SessionAdapter } from '../src/run.js';
import { ModelRuntime, createAgentSession, SessionManager } from '@earendil-works/pi-coding-agent';
import type { AgentSessionEvent } from '@earendil-works/pi-coding-agent';

test('arguments', () => {
  assert.equal(parseArgs(['--help']), undefined);
  assert.equal(parseArgs(['run', 'task', '--cwd', './x', '--session', 's'])?.session, 's');
  for (const args of [['run'], ['run', 'x', '--bad', 'x'], ['run', 'x', '--cwd'], ['run', 'x', '--model', 'x'], ['run', 'x', '--cwd', 'a', '--cwd', 'b']]) assert.throws(() => parseArgs(args));
});

test('offline SDK smoke: only four tools and no resources', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'pi-harness-'));
  try {
    const resources = safeResources(cwd);
    await resources.resourceLoader.reload();
    assert.deepEqual(resources.resourceLoader.getExtensions().extensions, []);
    assert.deepEqual(resources.resourceLoader.getAgentsFiles().agentsFiles, []);
    assert.deepEqual(resources.resourceLoader.getSkills().skills, []);
    const runtime = await ModelRuntime.create({ credentials: {
      read: async () => undefined, list: async () => [], modify: async () => undefined, delete: async () => {},
    }, modelsPath: null, modelsStorePath: join(cwd, 'models-cache.json'), refreshOnCreate: false, allowModelNetwork: false });
    const { session } = await createAgentSession({ cwd, ...resources, modelRuntime: runtime, sessionManager: SessionManager.inMemory(cwd), tools: [...ALLOWED_TOOLS] });
    try { assert.deepEqual(session.getActiveToolNames().sort(), [...ALLOWED_TOOLS].sort()); }
    finally { session.dispose(); await runtime.settleCredentialWrites(); }
  } finally { await rm(cwd, { recursive: true, force: true }); }
});

for (const mode of ['stream', 'error', 'abort', 'throw'] as const) test(`runner ${mode} cleans up`, async () => {
  let listener: (event: AgentSessionEvent) => void = () => {};
  const controller = new AbortController();
  const calls: string[] = [];
  const session: SessionAdapter = {
    subscribe(fn) { listener = fn; return () => { calls.push('unsubscribe'); }; },
    async prompt() {
      if (mode === 'throw') throw new Error('failure');
      if (mode === 'abort') { controller.abort(); return; }
      listener({ type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: 'hello' } } as AgentSessionEvent);
      listener({ type: 'tool_execution_start', toolName: 'read' } as AgentSessionEvent);
      if (mode === 'error') listener({ type: 'message_end', message: { role: 'assistant', stopReason: 'error' } } as AgentSessionEvent);
    },
    async abort() { calls.push('abort'); },
    dispose() { calls.push('dispose'); },
  };
  let out = ''; let err = '';
  const result = runSession(session, 'task', { signal: controller.signal, out: t => { out += t; }, err: t => { err += t; } });
  if (mode === 'throw') await assert.rejects(result);
  else assert.equal(await result, mode === 'abort' ? 130 : mode === 'error' ? 1 : 0);
  assert.deepEqual(calls.slice(-2), ['unsubscribe', 'dispose']);
  if (mode === 'abort') assert.equal(calls[0], 'abort');
  if (mode === 'stream') { assert.match(out, /hello/); assert.match(err, /read/); }
});
