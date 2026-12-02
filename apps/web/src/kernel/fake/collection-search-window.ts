type WindowSource = {
  key: string;
  size: number;
  undisclosed?: readonly [start: number, end: number];
};

export function fixtureCursor(key: string, offset: number): string {
  return `${key}/${offset}+=`;
}

/** Logical slots are indexed directly. An undisclosed range consumes slots without materializing rows. */
export function fixtureWindow<Row>(
  { key, size, undisclosed }: WindowSource,
  cursor: string | null,
  limit: number,
  rowAt: (index: number) => Row,
): { rows: Row[]; next: string | null } | undefined {
  const offset = cursor === null ? 0 : Number(cursor.slice(key.length + 1, -2));
  if (
    cursor !== null &&
    (!Number.isSafeInteger(offset) || offset <= 0 || offset >= size || cursor !== fixtureCursor(key, offset))
  )
    return;
  const end = Math.min(size, offset + limit);
  const rows: Row[] = [];
  for (let index = offset; index < end; index++) {
    if (undisclosed && index >= undisclosed[0] && index < undisclosed[1]) continue;
    rows.push(rowAt(index));
  }
  return { rows, next: end < size ? fixtureCursor(key, end) : null };
}

export function fixtureWindowLimit(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= 100;
}

export type FixtureWindowRead = {
  method: string;
  path: string;
  cursor: string | null;
  limit: number;
  returned: number;
  next: string | null;
};
type Observer = (read: FixtureWindowRead) => void;
const readers = new Map<string, Observer>();

export function watchFixtureWindow(key: string, observe: Observer): () => void {
  // The lease gives each PageStory mount its own callback even if a successor reuses the same spy.
  const observer: Observer = (read) => observe(read);
  readers.set(key, observer);
  return () => {
    if (readers.get(key) === observer) readers.delete(key);
  };
}

export function reportFixtureWindow(key: string, read: FixtureWindowRead): void {
  readers.get(key)?.(read);
}

export const fixtureAsOf = '2026-10-31T00:00:00Z';

export function fixtureId(kind: 'collection' | 'occurrence' | 'subject' | 'search', index: number): string {
  const namespace = { collection: '1', occurrence: '2', subject: '3', search: '4' }[kind];
  return `01a20000-5b11-7000-8000-0000${namespace}${index.toString(16).padStart(7, '0')}`;
}

const titles = [
  'Tide marks',
  'A field guide to rain, freight maps, and the names of rivers that moved',
  '橋の向こうの観測記録 — Field notes from the other bank',
  'IntertidalSedimentCoreRevisionWithUnbrokenReference'.repeat(3),
  'Night transit',
  'Marginal notes on an archive of diagrams for untitled stations',
] as const;

export function fixtureWindowTitle(index: number): string {
  return `${index + 1} · ${titles[index % titles.length]}`;
}
