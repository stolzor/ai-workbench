import test from 'node:test';
import assert from 'node:assert/strict';
import { soak } from './soak.mjs';

test('sequential repetition aggregates outcomes and supplies bounded live timeout', async () => {
  const previous = process.env.PI_VALIDATION_LIVE;
  process.env.PI_VALIDATION_LIVE = 'approved';
  let calls = 0;
  try {
    const report = await soak('test/no-provider-call', { run: async (_model, options) => {
      assert.ok(options.timeoutMs > 0 && options.timeoutMs <= 240_000);
      calls++;
      return { directory: `fixture-${calls}`, summary: { status: calls === 2 ? 'inconclusive' : 'pass' } };
    } });
    assert.equal(report.attempted, 3);
    assert.equal(report.completed, 3);
    assert.equal(report.status, 'inconclusive');
    assert.ok(report.durationMs < report.deadlineMs);
  } finally {
    if (previous === undefined) delete process.env.PI_VALIDATION_LIVE;
    else process.env.PI_VALIDATION_LIVE = previous;
  }
});
