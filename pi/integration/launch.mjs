import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

export const root = fileURLToPath(new URL('../', import.meta.url));
export const extensionPath = resolve(root, 'node_modules/@gotgenes/pi-subagents/src/index.ts');
export const cliPath = resolve(root, 'node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js');

export function launchArgs(args = []) {
  const agentDir = resolve(root, 'integration/agent');
  const forwarded = [];
  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--agent-dir' || arg.startsWith('--agent-dir=')) {
      const value = arg === '--agent-dir' ? args[++i] : arg.slice('--agent-dir='.length);
      if (!value || resolve(value) !== agentDir) {
        throw new Error(`Unsupported resource override: ${arg}`);
      }
      // Pi includes its active agent directory in generated resume commands.
      continue;
    }
    if (/^(?:-e|--extension)(?:=|$)/.test(arg) || arg.startsWith('-e')) {
      throw new Error(`Unsupported resource override: ${arg}`);
    }
    forwarded.push(arg);
  }
  const prompt = resolve(root, 'integration/harness-system.md');
  return [cliPath, '--offline', '--agent-dir', agentDir, '--no-extensions', '--no-skills', '--no-prompt-templates',
    '--no-themes', '--no-context-files', '--extension', extensionPath,
    ...(existsSync(prompt) ? ['--append-system-prompt', prompt] : []), ...forwarded];
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const child = spawn(process.execPath, launchArgs(process.argv.slice(2)), { stdio: 'inherit' });
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => child.kill(signal));
  child.on('error', error => { console.error(error.message); process.exitCode = 1; });
  child.on('exit', (code, signal) => { process.exitCode = code ?? (signal ? 130 : 1); });
}
