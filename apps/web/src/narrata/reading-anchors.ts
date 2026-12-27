export type Anchor = { id: string | null; index: number; offset: number };
type Entry = Anchor & { visit: string };
type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function isEntry(value: unknown): value is Entry {
  if (!value || typeof value !== 'object') return false;
  const row = value as Partial<Entry>;
  return (
    typeof row.visit === 'string' &&
    (row.id === null || typeof row.id === 'string') &&
    typeof row.index === 'number' &&
    Number.isInteger(row.index) &&
    row.index >= 0 &&
    typeof row.offset === 'number' &&
    Number.isFinite(row.offset) &&
    row.offset >= 0 &&
    row.offset <= 1
  );
}

// One bounded record per edition. Re-read the generation on every write because another tab
// can restart a deleted edition before the old tab flushes a scroll or receives its erase receipt.
export function readingAnchors(store: Store, key: string, generation: number) {
  function current(): Entry[] | undefined {
    const raw = store.getItem(key);
    if (!raw) return [];
    try {
      const data: unknown = JSON.parse(raw);
      if (!data || typeof data !== 'object' || !('generation' in data) || typeof data.generation !== 'number')
        return [];
      if (data.generation > generation) return undefined;
      return data.generation === generation && 'items' in data && Array.isArray(data.items)
        ? data.items.slice(0, 24).filter(isEntry)
        : [];
    } catch {
      return [];
    }
  }
  return {
    find(visit: string) {
      try {
        return current()?.find((item) => item.visit === visit);
      } catch {
        return undefined;
      }
    },
    remember(visit: string, anchor: Anchor) {
      try {
        const saved = current();
        if (!saved) return;
        const others = saved.filter((row) => row.visit !== visit).slice(0, 23);
        store.setItem(key, JSON.stringify({ generation, items: [{ visit, ...anchor }, ...others] }));
      } catch {
        // A disabled or full device store never blocks a choice.
      }
    },
    erase() {
      if (current()) store.removeItem(key);
    },
  };
}
