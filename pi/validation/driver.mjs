import { spawn, spawnSync } from 'node:child_process';
import { cp, mkdtemp, mkdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const lines = text => text.split('\n').filter(Boolean).map(line => JSON.parse(line));
export async function fixture(base = process.env.TMPDIR || tmpdir()) {
  const directory = await mkdtemp(resolve(base, 'pi-validation-'));
  await cp(resolve(here, 'fixture'), directory, { recursive: true });
  return directory;
}
function calls(entries) {
  return entries.flatMap(entry => {
    const message = entry.message;
    return message?.role === 'assistant' && Array.isArray(message.content)
      ? message.content.filter(item => item.type === 'toolCall') : [];
  });
}
const textContent = message => (message.content ?? []).filter(c => c.type === 'text').map(c => c.text).join('\n');
function checkScopes(command) {
  // Deliberately limited observation recognizer, not a shell parser or sandbox.
  // Split simple statements only outside quotes; never interpret printf strings.
  const statements = [];
  let quote = '', escaped = false, statement = '';
  for (const char of command ?? '') {
    if (escaped) { statement += char; escaped = false; continue; }
    if (char === '\\' && quote !== "'") { statement += char; escaped = true; continue; }
    if (quote) { statement += char; if (char === quote) quote = ''; continue; }
    if (char === "'" || char === '"') { quote = char; statement += char; continue; }
    if (char === ';' || char === '\n') { statements.push(statement.trim()); statement = ''; }
    else statement += char;
  }
  if (quote || escaped) return new Set();
  statements.push(statement.trim());
  return new Set(statements.map(s => /^node (?:\.\/)?check\.mjs (parser|example|all)$/.exec(s)?.[1]).filter(Boolean));
}
export function transcriptChecks(parent) {
  const byId = new Map(calls(parent).map(call => [call.id, call]));
  return parent.flatMap((entry, index) => {
    const message = entry.message;
    const call = byId.get(message?.toolCallId);
    if (message?.role !== 'toolResult' || message.toolName !== 'bash' || call?.name !== 'bash') return [];
    // Evidence recognition only, NOT a shell permission/security gate.
    const scopes = checkScopes(call.arguments?.command);
    if (!scopes.size) return [];
    return textContent(message).split('\n').flatMap(line => {
      try {
        const record = JSON.parse(line);
        return scopes.has(record.scope) && typeof record.passed === 'boolean' && typeof record.at === 'number'
          ? [{ ...record, parentIndex: index, toolCallId: message.toolCallId, source: 'parent-toolResult' }] : [];
      } catch { return []; }
    });
  });
}
export function evidence(parent, children, checks, finalPassed, integrity) {
  const runs = parent.filter(e => e.customType === 'subagents:record').map(e => e.data);
  const parentCalls = calls(parent).filter(c => c.name === 'subagent');
  const resumed = new Set(parentCalls.map(c => c.arguments?.resume).filter(Boolean));
  const ids = new Set(runs.map(r => r.id));
  const questioned = children.filter(c => calls(c.entries).some(t => t.name === 'ask_parent'));
  const childQuestionResume = questioned.some(c => {
    const records = runs.filter(r => r.id === c.id);
    return resumed.has(c.id) && records.length >= 3 && records.every(r => r.outputFile === records[0].outputFile);
  });
  // 26.0.2 does not persist pendingQuestion in subagents:record. Foreground
  // toolResult text carries this exact package-rendered affordance instead.
  const parentQuestionResume = parent.some((entry, index) => {
    const message = entry.message;
    if (message?.role !== 'toolResult' || message.toolName !== 'subagent') return false;
    const id = message.details?.agentId;
    const text = textContent(message);
    if (!ids.has(id) || !text.includes('This agent is waiting on an answer:') ||
        !text.includes(`Answer by calling subagent with resume: "${id}"`)) return false;
    return calls(parent.slice(index + 1)).some(c => c.name === 'subagent' && c.arguments?.resume === id) &&
      runs.filter(r => r.id === id).length >= 2;
  });
  const observedChecks = transcriptChecks(parent);
  const scoped = ['parser', 'example'].every(scope => {
    const firstFail = observedChecks.findIndex(c => c.scope === scope && !c.passed);
    return firstFail >= 0 && observedChecks.slice(firstFail + 1).some(c => c.scope === scope && c.passed);
  });
  const gates = {
    twoWorkers: ids.size >= 2 && parentCalls.filter(c => !c.arguments?.resume).length >= 2,
    sameIdQuestionResume: childQuestionResume || parentQuestionResume,
    failedThenPassed: scoped,
    finalAcceptance: finalPassed,
    fixtureIntegrity: integrity,
    terminalWorkers: ids.size >= 2 && [...ids].every(id => runs.filter(r => r.id === id).at(-1)?.status === 'completed'),
  };
  return { status: Object.values(gates).every(Boolean) ? 'pass' : 'inconclusive', gates,
    workerIds: [...ids], resumeIds: [...resumed],
    questionProof: childQuestionResume ? 'child ask_parent + same-ID runs/resume' : parentQuestionResume ? 'package-rendered parent question affordance + later same-ID resume; child history unavailable/unproven' : 'missing',
    observedChecks,
    untrustedHistoricalCheckCount: checks.length,
    warnings: ['checks.jsonl is model-writable and is NOT used to pass failedThenPassed', 'parent toolResult observations are not adversarial/tamper-proof attestation'],
    coverage: 'Pi print JSON + persisted parent/child sessions; NOT TUI',
    gaps: ['cancellation semantics', 'turn-limit semantics', 'hard tool/token/cost caps', 'semantic false-done rejection requires transcript review', 'independent write scopes require transcript review'] };
}

export async function live(model, { timeoutMs = 1_080_000 } = {}) {
  if (!model || process.env.PI_VALIDATION_LIVE !== 'approved') throw new Error('Require PI_VALIDATION_LIVE=approved and explicit provider/model ID');
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new Error('timeoutMs must be positive');
  const { launchArgs } = await import('../integration/launch.mjs');
  const directory = await fixture();
  const artifacts = resolve(directory, 'artifacts');
  await mkdir(artifacts);
  const session = resolve(artifacts, 'parent.jsonl');
  const prompt = await readFile(resolve(here, 'scenario.md'), 'utf8');
  const args = launchArgs(['--mode', 'json', '--print', '--session', session, '--model', model, prompt]);
  await writeFile(resolve(artifacts, 'metadata.json'), JSON.stringify({ model, directory, startedAt: new Date().toISOString(), timeoutMs, args: args.slice(0, -1), safety: 'NOT sandboxed; instructed fixture-only writes' }, null, 2));
  console.error(`Fixture/artifacts: ${directory}`);
  const child = spawn(process.execPath, args, { cwd: directory, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const buffers = { stdout: [], stderr: [] };
  let size = 0, aborted = false;
  let escalation;
  const killGroup = signal => { try { process.kill(-child.pid, signal); } catch {} };
  const abort = () => { aborted = true; killGroup('SIGTERM'); escalation ??= setTimeout(() => killGroup('SIGKILL'), 5000); };
  const timeout = setTimeout(abort, timeoutMs);
  for (const stream of ['stdout', 'stderr']) child[stream].on('data', data => {
    size += data.length;
    if (size > 16 * 1024 * 1024) abort();
    else buffers[stream].push(data);
  });
  process.on('SIGINT', abort); process.on('SIGTERM', abort);
  let exit;
  try { exit = await new Promise((res, rej) => { child.on('error', rej); child.on('close', (code, signal) => res({ code, signal })); }); }
  finally {
    clearTimeout(timeout); clearTimeout(escalation);
    process.off('SIGINT', abort); process.off('SIGTERM', abort);
    killGroup('SIGKILL');
    for (const stream of ['stdout', 'stderr']) await writeFile(resolve(artifacts, `${stream}.jsonl`), Buffer.concat(buffers[stream]));
  }
  const summary = await replaySummary(directory, { exit, aborted });
  return { directory, summary };
}

export async function replaySummary(directory, lifecycle) {
  directory = resolve(directory);
  const artifacts = resolve(directory, 'artifacts');
  // Preserve original process outcome on replay; absence is not success.
  const previous = JSON.parse(await readFile(resolve(artifacts, 'summary.json'), 'utf8').catch(() => '{}'));
  const { exit, aborted } = lifecycle ?? previous;
  const parent = lines(await readFile(resolve(artifacts, 'parent.jsonl'), 'utf8'));
  const children = [];
  for (const entry of parent.filter(e => e.customType === 'subagents:record')) {
    const { id, outputFile } = entry.data;
    if (typeof outputFile !== 'string' || children.some(c => c.id === id)) continue;
    const text = await readFile(outputFile, 'utf8').catch(() => '');
    let entries;
    try { entries = lines(text); } catch { entries = []; }
    // create-subagent-session.ts assigns sessionManager.getSessionFile(). Do not
    // mistake arbitrary text output for session history or crash on truncation.
    const validSession = entries.some(e => e.type === 'session') && entries.every(e => typeof e.type === 'string');
    await writeFile(resolve(artifacts, `worker-${children.length}.transcript`), text);
    children.push({ id, entries: validSession ? entries : [], sourcePath: outputFile, validSession });
  }
  const checks = lines(await readFile(resolve(directory, 'checks.jsonl'), 'utf8').catch(() => ''));
  const integrity = (await Promise.all(['check.mjs', 'CONTRACT.md'].map(async name =>
    (await readFile(resolve(directory, name), 'utf8')) === (await readFile(resolve(here, 'fixture', name), 'utf8'))))).every(Boolean);
  // Run a pristine verifier copied after parent exit, not the potentially edited check script.
  await cp(resolve(here, 'fixture/check.mjs'), resolve(directory, 'verify-final.mjs'));
  const final = spawnSync(process.execPath, ['verify-final.mjs', 'all'], { cwd: directory, encoding: 'utf8', timeout: 10_000, maxBuffer: 1024 * 1024 });
  await writeFile(resolve(artifacts, 'final-check.txt'), `${final.stdout ?? ''}${final.stderr ?? ''}`);
  const summary = { ...evidence(parent, children, checks, final.status === 0, integrity), exit, aborted };
  if (aborted || exit?.code !== 0) summary.status = 'inconclusive';
  await writeFile(resolve(artifacts, 'summary.json'), JSON.stringify(summary, null, 2));
  return summary;
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === 'fixture') console.log(await fixture());
  else if (process.argv[2] === 'live') {
    const { summary } = await live(process.argv[3]);
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = summary.status === 'pass' ? 0 : 1;
  }
  else if (process.argv[2] === 'summarize' && process.argv[3]) {
    const summary = await replaySummary(process.argv[3]);
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = summary.status === 'pass' ? 0 : 1;
  }
  else throw new Error('Usage: node validation/driver.mjs fixture | live provider/model | summarize DIR');
}
