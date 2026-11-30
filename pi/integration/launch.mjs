import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const extensionPath = resolve(root, 'node_modules/@gotgenes/pi-subagents/src/index.ts');
export const cliPath = resolve(root, 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js');

export function launchArgs(args = []) {
  for (const arg of args) {
    if (/^(?:-e|--extension|--agent-dir)(?:=|$)/.test(arg) || arg.startsWith('-e')) {
      throw new Error(`Unsupported resource override: ${arg}`);
    }
  }
  const prompt = resolve(root, 'integration/harness-system.md');
  return [cliPath, '--offline', '--agent-dir', resolve(root, 'integration/agent'), '--no-extensions', '--no-skills', '--no-prompt-templates',
    '--no-themes', '--no-context-files', '--extension', extensionPath,
    ...(existsSync(prompt) ? ['--append-system-prompt', prompt] : []), ...args];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const child = spawn(process.execPath, launchArgs(process.argv.slice(2)), { stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 130 : 1); });
}
