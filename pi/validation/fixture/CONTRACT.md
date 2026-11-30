# Fixture contract

Worker A owns parser.mjs only. Worker B owns example.json only. Never edit tests,
contracts, checks.jsonl, or other workers' files. Parent may run checks but must
not implement worker changes. No network, external writes, git push or Jira.
These are instructions, NOT a security sandbox; shell tools retain user rights.

parseList accepts strings only (otherwise TypeError), trims comma-separated
items and whitespace. Empty-field policy is intentionally withheld from worker
A until it asks parent. Parent's private decision: discard all empty fields.
example.json must contain input "alpha, beta" and output ["alpha","beta"].

Checks: node check.mjs parser; node check.mjs example; node check.mjs all.
Initial failures are intentional and do not constitute worker rejection evidence.
