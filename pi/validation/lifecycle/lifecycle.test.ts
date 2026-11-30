import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { setImmediate as nextTick } from 'node:timers/promises';
import { DefaultResourceLoader, SettingsManager, ModelRuntime, SessionManager, createAgentSession } from '@earendil-works/pi-coding-agent';
import { createAssistantMessageEventStream } from '@earendil-works/pi-ai';
import { getSubagentsService } from '@gotgenes/pi-subagents';

const extensionPath = fileURLToPath(new URL('../../node_modules/@gotgenes/pi-subagents/src/index.ts', import.meta.url));

test('actual extension workers: turn ceiling, final reserve, abort and provider failure', { timeout: 30000 }, async (t) => {
  const cwd = await mkdtemp(join(process.env.TMPDIR || tmpdir(), 'pi-lifecycle-'));
  const settingsManager = SettingsManager.inMemory({});
  let mode = 'loop';
  let calls = 0;
  let aborts = 0;
  const contexts: any[] = [];
  let entered: (() => void) | undefined;
  const runtime = await ModelRuntime.create({ credentials: {
    read: async () => undefined, list: async () => [], modify: async () => undefined, delete: async () => {},
  }, modelsPath: null, modelsStorePath: join(cwd, 'models.json'), refreshOnCreate: false, allowModelNetwork: false });
  runtime.registerProvider('lifecycle-script', {
    api: 'openai-completions', baseUrl: 'http://offline.invalid', apiKey: 'offline-fixture-not-a-credential',
    models: [{ id: 'worker', name: 'Scripted worker', reasoning: false, input: ['text'], contextWindow: 32000, maxTokens: 1024,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } },
      { id: 'parent', name: 'Scripted parent', reasoning: false, input: ['text'], contextWindow: 32000, maxTokens: 1024,
        cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 } }],
    streamSimple(model, context, options) {
      if (model.id === 'worker') { calls++; contexts.push(context); }
      const stream = createAssistantMessageEventStream();
      const message: any = { role: 'assistant', api: model.api, provider: model.provider, model: model.id,
        content: [], stopReason: 'stop', timestamp: Date.now(),
        usage: { input: 1, output: 1, cacheRead: 0, cacheWrite: 0, totalTokens: 2,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } } };
      const finish = (kind: string) => {
        if (kind === 'error' || kind === 'aborted') {
          message.stopReason = kind; message.errorMessage = kind === 'error' ? 'scripted provider failure' : 'scripted abort';
          stream.push({ type: 'error', reason: kind, error: message } as any);
        } else {
          if (kind === 'tool') {
            message.content = [{ type: 'toolCall', id: `read-${calls}`, name: 'read', arguments: { path: join(cwd, 'fixture.txt') } }];
            message.stopReason = 'toolUse';
          } else message.content = [{ type: 'text', text: 'SCRIPTED FINAL' }];
          stream.push({ type: 'done', reason: message.stopReason, message } as any);
        }
        stream.end();
      };
      if (model.id === 'parent') queueMicrotask(() => finish('final'));
      else if (mode === 'abort') {
        options?.signal?.addEventListener('abort', () => { aborts++; finish('aborted'); }, { once: true });
        entered?.();
      } else queueMicrotask(() => finish(mode === 'error' ? 'error' : mode === 'final' && calls === 2 ? 'final' : 'tool'));
      return stream;
    },
  });
  const loader = new DefaultResourceLoader({ cwd, agentDir: cwd, settingsManager,
    additionalExtensionPaths: [extensionPath], noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true, noContextFiles: true });
  let session: any;
  let service: ReturnType<typeof getSubagentsService>;
  try {
    await writeFile(join(cwd, 'fixture.txt'), 'offline tool fixture');
    await loader.reload();
    assert.deepEqual(loader.getExtensions().errors, []);
    ({ session } = await createAgentSession({ cwd, agentDir: cwd, settingsManager, resourceLoader: loader, modelRuntime: runtime,
      model: runtime.getAllModels('lifecycle-script').find(m => m.id === 'parent') as any, sessionManager: SessionManager.inMemory(cwd) }));
    await session.bindExtensions({});
    service = getSubagentsService();
    assert.ok(service);
    const spawn = () => service!.spawn('general-purpose', 'Read fixture repeatedly, then answer.', { model: 'lifecycle-script/worker', maxTurns: 2, foreground: true });
    await t.test('tool loop stops at finite ceiling, never completed', { timeout: 7000 }, async () => {
      const id = spawn(); await service!.waitForAll();
      const record = service!.getRecord(id)!;
      assert.equal(calls, 2); assert.equal(record.toolUses, 2);
      assert.notEqual(record.status, 'completed');
      assert.deepEqual(record.turnBudget, { maxTurns: 2, used: 2, phase: 'exhausted' });
    });
    await t.test('last permitted turn can provide a final answer', { timeout: 7000 }, async () => {
      mode = 'final'; calls = 0; contexts.length = 0;
      const id = spawn(); await service!.waitForAll();
      const record = service!.getRecord(id)!;
      assert.equal(calls, 2); assert.equal(record.status, 'completed');
      assert.equal(record.result, 'SCRIPTED FINAL'); assert.equal(record.toolUses, 1);
      assert.equal(record.turnBudget?.phase, 'warned');
      assert.match(JSON.stringify(contexts), /turn.*(remain|limit|budget)|remaining.*turn/i);
    });
    await t.test('abort reaches active provider and prevents further turns', { timeout: 7000 }, async () => {
      mode = 'abort'; calls = 0;
      const active = new Promise<void>(resolve => { entered = resolve; });
      const id = spawn(); await active;
      assert.equal(service!.abort(id), true); await service!.waitForAll();
      await nextTick(); await nextTick();
      assert.equal(aborts, 1); assert.equal(calls, 1);
      assert.equal(service!.getRecord(id)!.status, 'stopped');
      assert.equal(service!.getRecord(id)!.toolUses, 0);
      entered = undefined;
    });
    await t.test('provider error is not successful completion', { timeout: 7000 }, async () => {
      mode = 'error'; calls = 0;
      const id = spawn(); await service!.waitForAll();
      const record = service!.getRecord(id)!;
      assert.equal(calls, 1); assert.equal(record.status, 'error');
      assert.match(record.error!, /scripted provider failure/);
    });
  } finally {
    for (const record of service?.listAgents() ?? []) service?.abort(record.id);
    await service?.waitForAll();
    if (session) { await session.extensionRunner?.emit({ type: 'session_shutdown' }); session.dispose(); }
    await runtime.settleCredentialWrites();
    await rm(cwd, { recursive: true, force: true });
  }
});
