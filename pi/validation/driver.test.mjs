import test from 'node:test';
import assert from 'node:assert/strict';
import { rm, readFile, mkdir, writeFile } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { fixture, evidence, transcriptChecks, replaySummary } from './driver.mjs';

test('isolated fixture intentionally fails both real acceptance checks', async () => {
  const dir = await fixture();
  try {
    for (const scope of ['parser', 'example']) {
      const result = spawnSync(process.execPath, ['check.mjs', scope], { cwd: dir, encoding: 'utf8' });
      assert.equal(result.status, 1);
      assert.match(result.stdout, /"passed":false/);
    }
    assert.equal((await readFile(`${dir}/checks.jsonl`, 'utf8')).trim().split('\n').length, 2);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
// Synthetic fixtures model actual SessionEntry/message/toolCall/toolResult shapes;
// they test the evidence parser, NOT the package lifecycle or a successful live run.
const assistant = (...content) => ({ type: 'message', message: { role: 'assistant', content } });
const call = (id, name, args) => ({ type: 'toolCall', id, name, arguments: args });
const result = (id, name, text, details) => ({ type: 'message', message: {
  role: 'toolResult', toolCallId: id, toolName: name, content: [{ type: 'text', text }], details,
} });
const run = id => ({ type: 'custom', customType: 'subagents:record', data: {
  id, type: 'worker', description: 'fixture worker', status: 'completed',
  startedAt: 1, completedAt: 2, stoppedWhileQueued: false, toolUses: 1,
  outputFile: `/fixture/${id}.jsonl`,
} });
test('live regression: semicolon-separated scoped checks preserve failed then passed outputs', () => {
  const command = 'node check.mjs parser; p=$?; node check.mjs example; e=$?; printf \'parser exit=%s; example exit=%s\\n\' "$p" "$e"';
  const parent = [];
  for (const passed of [false, true]) {
    const id = `compound-${passed}`;
    parent.push(assistant(call(id, 'bash', { command: command + (passed ? '; node check.mjs all; a=$?' : '') })),
      result(id, 'bash', `assertion output\n${JSON.stringify({ scope: 'parser', passed, at: 1796022036385 })}\n${JSON.stringify({ scope: 'example', passed, at: 1796022036449 })}\nparser exit=${passed ? 0 : 1}; example exit=${passed ? 0 : 1}\n`));
  }
  assert.deepEqual(transcriptChecks(parent).map(c => [c.scope, c.passed]), [
    ['parser', false], ['example', false], ['parser', true], ['example', true],
  ]);
  assert.deepEqual(transcriptChecks([assistant(call('fake', 'bash', { command: `printf 'node check.mjs parser'` })),
    result('fake', 'bash', '{"scope":"parser","passed":true,"at":1}')]), []);
});
test('real-schema parent tool results supply question/resume fallback and check history', () => {
  const parent = [
    assistant(call('spawn-a', 'subagent', { prompt: 'A', description: 'worker A', subagent_type: 'worker', max_turns: 8 }),
      call('spawn-b', 'subagent', { prompt: 'B', description: 'worker B', subagent_type: 'worker' })),
    run('a'), run('b'),
    result('spawn-a', 'subagent', 'This agent is waiting on an answer:\n\n  Empty fields?\n\nAnswer by calling subagent with resume: "a" and your answer as the prompt.', { agentId: 'a', status: 'completed' }),
    assistant(call('resume-a', 'subagent', { resume: 'a', prompt: 'Discard empties', description: 'answer worker', subagent_type: 'worker' })),
    run('a'),
  ];
  for (const passed of [false, true]) for (const scope of ['parser', 'example']) {
    const id = `${scope}-${passed}`;
    parent.push(assistant(call(id, 'bash', { command: `node check.mjs ${scope}` })),
      result(id, 'bash', `${JSON.stringify({ scope, passed, at: 100 })}\n${passed ? '' : 'Command exited with code 1'}`));
  }
  const report = evidence(parent, [], [], true, true);
  assert.equal(report.status, 'pass');
  assert.match(report.questionProof, /child history unavailable/);
  assert.equal(report.observedChecks.length, 4);
  assert.equal(transcriptChecks(parent).every(c => c.source === 'parent-toolResult'), true);
});
test('model-written log and assistant narrative cannot satisfy observed checks', () => {
  const checks = ['parser', 'example'].flatMap(scope => [{ scope, passed: false }, { scope, passed: true }]);
  const parent = [assistant({ type: 'text', text: JSON.stringify({ scope: 'parser', passed: true, at: 1 }) })];
  assert.equal(evidence(parent, [], checks, true, true).gates.failedThenPassed, false);
  assert.deepEqual(transcriptChecks([result('unmatched', 'bash', '{"scope":"parser","passed":true,"at":1}')]), []);
});
test('question fallback must precede matching resume, not a different worker', () => {
  const question = result('s', 'subagent', 'This agent is waiting on an answer:\nAnswer by calling subagent with resume: "a"', { agentId: 'a' });
  const resume = assistant(call('r', 'subagent', { resume: 'a' }));
  assert.equal(evidence([run('a'), run('a'), resume, question], [], [], true, true).gates.sameIdQuestionResume, false);
  assert.equal(evidence([run('a'), run('a'), question, assistant(call('r', 'subagent', { resume: 'b' }))], [], [], true, true).gates.sameIdQuestionResume, false);
});
test('no lifecycle evidence cannot pass even if final checks pass', () => {
  const result = evidence([], [], [], true, true);
  assert.equal(result.status, 'inconclusive');
  assert.equal(result.gates.twoWorkers, false);
  assert.equal(result.gates.sameIdQuestionResume, false);
  assert.equal(result.gates.failedThenPassed, false);
});
test('offline replay preserves metadata and process outcome and runs pristine acceptance', async () => {
  const directory = await fixture();
  try {
    await mkdir(`${directory}/artifacts`);
    await writeFile(`${directory}/artifacts/parent.jsonl`, '{"type":"session","version":3}\n');
    await writeFile(`${directory}/artifacts/metadata.json`, '{"unchanged":true}\n');
    await writeFile(`${directory}/artifacts/summary.json`, JSON.stringify({ exit: { code: 0, signal: null }, aborted: false }));
    const report = await replaySummary(directory);
    assert.equal(report.status, 'inconclusive');
    assert.equal(report.gates.finalAcceptance, false);
    assert.equal(report.exit.code, 0);
    assert.equal(await readFile(`${directory}/artifacts/metadata.json`, 'utf8'), '{"unchanged":true}\n');
    assert.match(await readFile(`${directory}/artifacts/final-check.txt`, 'utf8'), /"passed":false/);
  } finally { await rm(directory, { recursive: true, force: true }); }
});
