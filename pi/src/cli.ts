import { HELP, parseArgs } from './args.js';
import { openSession } from './sdk.js';
import { runSession } from './run.js';

async function main() {
  let args;
  try { args = parseArgs(process.argv.slice(2)); }
  catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : 'Invalid arguments'}\n`);
    process.exitCode = 1;
    return;
  }
  if (!args) { console.log(HELP); return; }
  const controller = new AbortController();
  const interrupt = () => controller.abort();
  process.on('SIGINT', interrupt);
  let opened: Awaited<ReturnType<typeof openSession>> | undefined;
  try {
    opened = await openSession(args);
    if (opened.path()) process.stderr.write(`Session: ${opened.path()}\n`);
    process.exitCode = await runSession(opened.session, args.task, {
      out: text => { process.stdout.write(text); }, err: text => { process.stderr.write(text); }, signal: controller.signal,
    });
  } finally {
    process.removeListener('SIGINT', interrupt);
    await opened?.settle();
    if (opened?.path()) process.stderr.write(`Session: ${opened.path()}\n`);
  }
}
main().catch(() => {
  // Avoid dumping provider exceptions, request headers, or credential material.
  process.stderr.write('Harness failed. Check arguments (--help), cwd/session file, and existing Pi auth/model configuration.\n');
  process.exitCode = 1;
});
