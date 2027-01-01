import { nextVisibleRead } from '@rezics/ui/hooks/use-visible-read';

/** Additional commands belong to one frozen confirmation. The provider
 * validates its own ordered receipt before granting the next command. */
export function confirmedSequence(signal: AbortSignal, current: () => boolean) {
  let waiting: AbortController | undefined;
  async function next() {
    if (!current()) return false;
    const controller = new AbortController();
    waiting = controller;
    try {
      await nextVisibleRead(AbortSignal.any([controller.signal, signal]));
      return !controller.signal.aborted && !signal.aborted && current();
    } catch {
      return false;
    } finally {
      if (waiting === controller) waiting = undefined;
    }
  }
  return {
    next,
    stop: () => waiting?.abort(),
    async apply<T>(queue: T[], send: (batch: T, retry: boolean) => Promise<boolean>, retry: boolean) {
      while (queue.length) {
        if (!(await send(queue[0]!, retry)) || !current()) return false;
        queue.shift();
        if (!queue.length) return true;
        if (!(await next())) return false;
        retry = false;
      }
      return false;
    },
  };
}

export function settledImportReceipt(row: {
  status: string;
  score?: object | null;
  progress?: { complete: boolean } | null;
}) {
  const settled = (status: unknown) => status === 'applied' || status === 'skipped' || status === 'unsupported';
  return (
    settled(row.status) &&
    (!row.score || ('status' in row.score && settled(row.score.status))) &&
    row.progress?.complete !== false
  );
}
