type After = readonly [number, string, string];
type Batch<T> = { intents: T[]; next: After | null };

/** Read one indexed batch or execute one intent per turn. Only the current batch
 * lives in memory. A committed successor rotates behind its peers and remains
 * discoverable in the native index if this executor stops before its next turn. */
export function nativeIntentPages<T>(
  read: (after: After | null) => Promise<Batch<T>>,
  advance: (intent: T) => Promise<T | null>,
) {
  function finishOne(batch: Batch<T>, successor: T | null) {
    batch.intents.shift();
    if (successor !== null) batch.intents.push(successor);
    return batch.intents.length || batch.next ? batch : null;
  }
  return {
    start: (): Batch<T> => ({ intents: [], next: null }),
    async page(batch: Batch<T>) {
      if (!batch.intents.length) {
        const found = await read(batch.next);
        return found.intents.length ? found : null;
      }
      // Leave the head untouched on failure so retries use the identical page.
      const successor = await advance(batch.intents[0]!);
      return finishOne(batch, successor);
    },
    onFailure(batch: Batch<T>) {
      // After retries, defer only this intent to the next pass. A failed index
      // read has no trusted successor key, so the pass must stop there.
      return batch.intents.length ? finishOne(batch, null) : null;
    },
  };
}
