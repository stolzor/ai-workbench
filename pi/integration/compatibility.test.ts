import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isAbsolute } from 'node:path';
import { DefaultResourceLoader, SettingsManager, ModelRuntime, SessionManager, createAgentSession } from '@earendil-works/pi-coding-agent';
import { extensionPath, launchArgs, root } from './launch.mjs';

test('launcher selects local Pi and exactly one explicit extension', () => {
  const args = launchArgs(['--help']);
  assert.match(args[0], /node_modules\/@earendil-works\/pi-coding-agent\/dist\/bundle\/cli.js$/);
  assert.ok(args.includes('--no-extensions'));
  assert.equal(args.filter(x => x === '--extension').length, 1);
  assert.throws(() => launchArgs(['--extension', '/untrusted.ts']));
});

test('launcher forwards RPC/provider/model flags unchanged without running a model', () => {
  const forwarded = ['--mode', 'rpc', '--provider', 'scripted-test', '--model', 'fixture-model', '--no-session'];
  const args = launchArgs(forwarded);
  assert.deepEqual(args.slice(-forwarded.length), forwarded);
  assert.equal(args[args.indexOf('--extension') + 1], extensionPath);
  assert.ok(args.includes('--no-extensions'));
  for (const override of [['-e', '/other.ts'], ['--extension=/other.ts'], ['--agent-dir', '/other']]) {
    assert.throws(() => launchArgs(override));
  }
});

test('launcher accepts generated resume commands with its own agent directory', () => {
  const agentDir = join(root, 'integration', 'agent');
  const session = ['--session', '01a23fab-c6b4-764c-8f71-79a1620149b3'];
  for (const option of [['--agent-dir', agentDir], [`--agent-dir=${agentDir}`]]) {
    assert.deepEqual(launchArgs([...option, ...session]), launchArgs(session));
  }
  for (const option of [['--agent-dir'], ['--agent-dir='], ['--agent-dir=/other'], ['--agent-dir', agentDir, '--agent-dir', '/other']]) {
    assert.throws(() => launchArgs(option), /Unsupported resource override/);
  }
});

test('validation driver contract: absolute CLI plus JSON/print/session/model flags', () => {
  const extra = ['--mode', 'json', '--print', '--session', '/fixture/session.jsonl', '--model', 'openai/gpt-6.1-sol'];
  const args = launchArgs(extra);
  assert.ok(isAbsolute(args[0]));
  assert.ok(isAbsolute(args[args.indexOf('--extension') + 1]));
  assert.ok(isAbsolute(args[args.indexOf('--agent-dir') + 1]));
  assert.deepEqual(args.slice(-extra.length), extra);
  const promptIndex = args.indexOf('--append-system-prompt');
  if (promptIndex !== -1) assert.ok(isAbsolute(args[promptIndex + 1]));
});

test('Pi 1.7.0 loads and registers subagents 26.0.2 offline', async () => {
  const cwd = await mkdtemp(join(tmpdir(), 'pi-subagents-compat-'));
  const settingsManager = SettingsManager.inMemory({});
  const loader = new DefaultResourceLoader({ cwd, agentDir: cwd, settingsManager,
    additionalExtensionPaths: [extensionPath], noExtensions: true, noSkills: true,
    noPromptTemplates: true, noThemes: true, noContextFiles: true });
  let runtime: Awaited<ReturnType<typeof ModelRuntime.create>> | undefined;
  try {
    await loader.reload();
    const loaded = loader.getExtensions();
    assert.deepEqual(loaded.errors, []);
    assert.equal(loaded.extensions.length, 1);
    assert.deepEqual([...loaded.extensions[0].tools.keys()].sort(), ['get_subagent_result', 'steer_subagent', 'subagent']);
    runtime = await ModelRuntime.create({ credentials: {
      read: async () => undefined, list: async () => [], modify: async () => undefined, delete: async () => {},
    }, modelsPath: null, modelsStorePath: join(cwd, 'models-cache.json'), refreshOnCreate: false, allowModelNetwork: false });
    const { session } = await createAgentSession({ cwd, agentDir: cwd, settingsManager,
      resourceLoader: loader, modelRuntime: runtime, sessionManager: SessionManager.inMemory(cwd) });
    try {
      await session.bindExtensions({});
      for (const name of ['subagent', 'get_subagent_result', 'steer_subagent']) assert.ok(session.getActiveToolNames().includes(name));
    } finally { session.dispose(); }
  } finally {
    await runtime?.settleCredentialWrites();
    await rm(cwd, { recursive: true, force: true });
  }
});
