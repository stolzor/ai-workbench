export const HELP = `Usage: npm run harness -- run "задача" [--cwd DIR] [--session FILE] [--provider NAME --model ID]

Read-only Pi SDK harness. Text streams to stdout; progress to stderr.
Sessions are saved by Pi; use the printed session path to resume.
Only read/grep/find/ls are enabled. This is NOT a sandbox: tools can read outside cwd.
No extensions, MCP, skills, project context or prompt files are loaded.
Authentication uses existing Pi configuration. Ctrl+C aborts the request.`;

export interface Args { task: string; cwd: string; session?: string; provider?: string; model?: string }
export function parseArgs(argv: string[]): Args | undefined {
  if (argv.length === 0 || argv.includes('--help') || argv.includes('-h')) return undefined;
  if (argv[0] !== 'run' || !argv[1]?.trim() || argv[1].startsWith('--')) throw new Error('Expected: run "задача" (see --help)');
  const result: Args = { task: argv[1], cwd: process.cwd() };
  const seen = new Set<string>();
  for (let i = 2; i < argv.length; i += 2) {
    const key = argv[i];
    if (!['--cwd', '--session', '--provider', '--model'].includes(key)) throw new Error(`Unknown option: ${key}`);
    if (seen.has(key)) throw new Error(`Duplicate option: ${key}`);
    const value = argv[i + 1];
    if (!value || value.startsWith('--')) throw new Error(`Missing value for ${key}`);
    seen.add(key);
    Object.assign(result, { [key.slice(2)]: value });
  }
  if (!!result.provider !== !!result.model) throw new Error('Use --provider and --model together');
  return result;
}
