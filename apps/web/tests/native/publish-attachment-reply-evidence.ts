import { writeAtomicJson } from '../../../../scripts/check-custody.ts';

export async function withBoardWalkEvidence(
  path: string,
  phase: 'setup' | 'journey',
  sequence: readonly string[],
  signal: AbortSignal,
  operation: () => Promise<void>,
): Promise<void> {
  let recorded = false;
  const record = (error: unknown) => {
    if (recorded) return;
    recorded = true;
    const name = error instanceof Error ? error.name : typeof error;
    try {
      writeAtomicJson(path, {
        outcome: 'failed',
        phase,
        sequence,
        error: /^[a-zA-Z][a-zA-Z0-9_]{0,63}$/.test(name) ? name : 'unknown',
      });
    } catch {
      console.error('Could not write the native Board failure result');
    }
  };
  const onAbort = () => record(signal.reason);
  signal.addEventListener('abort', onAbort, { once: true });
  try {
    signal.throwIfAborted();
    await operation();
  } catch (error) {
    record(error);
    throw error;
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}
