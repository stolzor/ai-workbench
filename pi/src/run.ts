import type { AgentSessionEvent } from '@earendil-works/pi-coding-agent';

export interface SessionAdapter {
  subscribe(listener: (event: AgentSessionEvent) => void): () => void;
  prompt(task: string): Promise<void>;
  abort(): Promise<void>;
  dispose(): void;
}
export async function runSession(session: SessionAdapter, task: string, io: {
  out: (text: string) => void; err: (text: string) => void; signal: AbortSignal;
}): Promise<number> {
  let failed = false;
  let abortPromise: Promise<void> | undefined;
  const abort = () => { abortPromise ??= session.abort().catch(() => { failed = true; }); };
  const unsubscribe = session.subscribe(event => {
    if (event.type === 'message_update' && event.assistantMessageEvent.type === 'text_delta') io.out(event.assistantMessageEvent.delta);
    if (event.type === 'tool_execution_start') io.err(`[tool ${event.toolName}: start]\n`);
    if (event.type === 'tool_execution_end') io.err(`[tool ${event.toolName}: ${event.isError ? 'error' : 'done'}]\n`);
    if (event.type === 'message_end' && event.message.role === 'assistant' && event.message.stopReason === 'error') {
      failed = true;
      io.err('Model request failed. Check Pi authentication, model configuration and connectivity.\n');
    }
  });
  io.signal.addEventListener('abort', abort, { once: true });
  try {
    if (io.signal.aborted) abort();
    else await session.prompt(task);
    return io.signal.aborted ? 130 : failed ? 1 : 0;
  } finally {
    io.signal.removeEventListener('abort', abort);
    await abortPromise;
    unsubscribe();
    session.dispose();
    io.out('\n');
  }
}
