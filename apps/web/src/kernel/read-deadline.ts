/** Keep the deadline through body decoding, even when a transport ignores cancellation. */
export async function readWithin<T>(
  read: (signal: AbortSignal) => Promise<T>,
  caller: AbortSignal | undefined,
  milliseconds: number,
): Promise<T> {
  const controller = new AbortController();
  const signal = caller ? AbortSignal.any([caller, controller.signal]) : controller.signal;
  signal.throwIfAborted();
  const timeout = setTimeout(() => controller.abort(new DOMException('Read timed out', 'TimeoutError')), milliseconds);
  let onAbort: () => void = () => {};
  try {
    const interrupted = new Promise<never>((_, reject) => {
      onAbort = () => reject(signal.reason);
      signal.addEventListener('abort', onAbort, { once: true });
    });
    const result = (async () => {
      signal.throwIfAborted();
      return read(signal);
    })();
    return await Promise.race([interrupted, result]);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener('abort', onAbort);
  }
}
