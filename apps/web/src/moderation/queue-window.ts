/** The requested cursor anchors one displayed window. Never refill a page containing any rows. */
export async function readQueueWindow<T>(
  anchor: string | undefined,
  signal: AbortSignal,
  read: (cursor: string | undefined) => Promise<T>,
  position: (page: T) => { empty: boolean; next: string | null } | null,
): Promise<T> {
  const visited = new Set<string>();
  let cursor = anchor;
  for (let followed = 0; ; followed++) {
    signal.throwIfAborted();
    if (cursor !== undefined) visited.add(cursor);
    const page = await read(cursor);
    signal.throwIfAborted();
    const step = position(page);
    if (!step || step.next === null) return page;
    if (typeof step.next !== 'string' || !step.next || step.next.length > 4096 || visited.has(step.next))
      throw new Error('Invalid moderation queue continuation');
    if (!step.empty || followed === 3) return page;
    cursor = step.next;
  }
}
