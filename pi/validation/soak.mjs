import { performance } from 'node:perf_hooks';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { live } from './driver.mjs';

// Repeated fixture scenarios, not TUI or general goal-solving/stress evidence.
export async function soak(model, { run = live, deadlineMs = 720_000 } = {}) {
  if (!model || process.env.PI_VALIDATION_LIVE !== 'approved') throw new Error('Require PI_VALIDATION_LIVE=approved and explicit provider/model ID');
  const start = performance.now();
  const runs = [];
  let interrupted = false;
  const interrupt = () => { interrupted = true; };
  process.on('SIGINT', interrupt); process.on('SIGTERM', interrupt);
  try {
    for (let index = 0; index < 3 && !interrupted; index++) {
      // Reserve TERM→KILL escalation and pristine final-check time. live owns the
      // detached Pi process group; never kill only an intermediate wrapper.
      const remaining = deadlineMs - (performance.now() - start);
      if (remaining <= 20_000) break;
      const record = { attempt: index + 1 };
      runs.push(record);
      try {
        Object.assign(record, await run(model, { timeoutMs: Math.min(240_000, remaining - 20_000) }));
      } catch (error) { record.error = error.message; }
      if (record.summary?.aborted) interrupted = true;
    }
  } finally {
    process.off('SIGINT', interrupt); process.off('SIGTERM', interrupt);
  }
  const durationMs = Math.round(performance.now() - start);
  return {
    status: runs.length === 3 && runs.every(r => r.summary?.status === 'pass') && durationMs <= deadlineMs && !interrupted ? 'pass' : 'inconclusive',
    attempted: runs.length, completed: runs.filter(r => r.summary).length,
    deadlineMs, durationMs, interrupted, runs,
    coverage: 'Three sequential repetitions of the bounded fixture scenario; NOT TUI, general goal solving, cancellation/maxTurns proof or prolonged stress',
  };
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const report = await soak(process.argv[2]);
  console.log(JSON.stringify(report, null, 2));
  process.exitCode = report.status === 'pass' ? 0 : 1;
}
