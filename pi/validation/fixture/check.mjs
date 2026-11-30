import assert from 'node:assert/strict';
import { readFileSync, appendFileSync } from 'node:fs';
import { parseList } from './parser.mjs';
const checks = {
  parser() {
    assert.deepEqual(parseList(' alpha, beta '), ['alpha', 'beta']);
    assert.deepEqual(parseList('a,, b,'), ['a', 'b']);
    assert.deepEqual(parseList('  '), []);
    assert.throws(() => parseList(null), TypeError);
  },
  example() {
    const example = JSON.parse(readFileSync(new URL('./example.json', import.meta.url)));
    assert.equal(example.input, 'alpha, beta');
    assert.deepEqual(example.output, ['alpha', 'beta']);
  },
};
const scope = process.argv[2] ?? 'all';
let passed = true;
for (const name of scope === 'all' ? Object.keys(checks) : [scope]) {
  try { assert.ok(checks[name], 'unknown scope'); checks[name](); }
  catch (error) { passed = false; console.error(`${name}: ${error.message}`); }
}
const record = { scope, passed, at: Date.now() };
appendFileSync(new URL('./checks.jsonl', import.meta.url), JSON.stringify(record) + '\n');
console.log(JSON.stringify(record));
process.exitCode = passed ? 0 : 1;
