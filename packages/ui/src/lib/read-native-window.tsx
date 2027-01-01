/** One browsing move, at most four sequential reads under the same authority. */
export async function readNativeWindow<T>(
  anchor: string | undefined,
  signal: AbortSignal,
  read: (cursor: string | undefined) => Promise<T>,
  position: (page: T) => { empty: boolean; next: string | null } | null,
  options: {
    current?: () => boolean;
    pause?: (signal: AbortSignal) => Promise<void>;
    earlier?: readonly (string | undefined)[];
    forward?: boolean;
  } = {},
): Promise<T> {
  const visited = new Set(options.earlier);
  function checkOwner() {
    signal.throwIfAborted();
    if (options.current && !options.current()) throw new DOMException('Obsolete page request', 'AbortError');
  }
  let cursor = anchor;
  for (let followed = 0; ; followed++) {
    checkOwner();
    if (followed && options.pause) {
      await options.pause(signal);
      checkOwner();
    }
    visited.add(cursor);
    const page = await read(cursor);
    checkOwner();
    const step = position(page);
    if (!step || step.next === null) return page;
    if (typeof step.next !== 'string' || !step.next || step.next.length > 4096 || visited.has(step.next))
      throw new Error('Invalid page continuation');
    if (!step.empty || followed === 3 || options.forward === false) return page;
    cursor = step.next;
  }
}
