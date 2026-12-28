import inventory from '../recorded/library-copies.json';
import { storyAccountId, storyViewerId } from './identities';

export type WalkMode =
  | 'walk'
  | 'walk-retry'
  | 'walk-pages'
  | 'walk-morning'
  | 'walk-afternoon'
  | 'walk-large'
  | 'walk-restart'
  | 'walk-move'
  | 'walk-partial';

export function shelfWalkFixture(mode: WalkMode) {
  const id = (i: number) => '0192f3a0-6c1e-7b2a-9d4e-' + String(i).padStart(12, '0');
  const north = 'North bookcase';
  const south = 'South bookcase';
  const original = {
    ...inventory.copies[0]!,
    subjectId: id(9001),
    subject: { id: id(9001), type: 'bf:Instance', label: 'The Atlas of Borrowed Days' },
    location: north,
    source: null,
    kind: 'physical',
    note: 'Signed on the title page.',
  };
  const blue = { ...original, id: id(9101), note: 'Blue cloth binding, gold star on the spine.' };
  const guide = {
    ...original,
    id: id(9102),
    subjectId: id(9002),
    subject: { id: id(9002), type: 'bf:Instance', label: 'Birds of Hollow Bay' },
    note: 'Pencil sketch inside the back cover.',
  };
  const extra = { ...guide, id: id(9103), location: south, note: 'Green dust jacket.' };
  const rows = [original, blue, guide, extra];
  const partial = mode === 'walk-partial';
  const receipts = new Map<string, typeof blue>();
  let retryKey: string | undefined;
  if (mode === 'walk-move' || partial) {
    const bindings = [
      'Red endpapers.',
      'Owner stamp.',
      'Deckled edges.',
      'Foldout map.',
      'Pale linen.',
      'Large print.',
      'Red bookmark.',
      'Leather corners.',
      'Marbled cover.',
      'Black spine.',
    ].map((note, i) => ({ ...blue, id: id(9800 + i), note }));
    rows.push(
      ...bindings.slice(0, 4),
      { ...blue, id: id(9900), note: 'Keep here.' },
      ...Array.from({ length: 92 }, (_, i) => ({ ...guide, id: id(9500 + i), kind: 'digital' })),
      ...bindings.slice(4),
      // The first continuation still exists after relocation. Its old observations are no longer current.
      ...Array.from({ length: 8 }, (_, i) => ({ ...guide, id: id(9600 + i), kind: 'digital' })),
    );
  }
  if (mode === 'walk-large' || mode === 'walk-restart') {
    // 100 physical, 100 digital, then three more physical copies at the same location.
    rows.push(
      ...Array.from({ length: 97 }, (_, i) => ({ ...guide, id: id(9400 + i), note: 'Field notebook ' + (i + 1) })),
      ...Array.from({ length: 100 }, (_, i) => ({ ...guide, id: id(9500 + i), kind: 'digital' })),
      ...['Red spine.', 'Loose map.', 'Large print.'].map((note, i) => ({ ...original, id: id(9600 + i), note })),
    );
  }
  const afternoon = mode === 'walk-afternoon';
  if (afternoon || mode === 'walk-morning') {
    rows.push(
      { ...blue, id: id(9710), note: 'Cloth slipcase.' },
      ...(!afternoon ? [{ ...guide, id: id(9711), note: 'Spare key to the map drawer.' }] : []),
      ...Array.from({ length: afternoon ? 196 : 195 }, (_, i) => ({ ...guide, id: id(97000 + i), kind: 'digital' })),
      { ...guide, id: id(9712), note: 'Loose map.' },
      { ...guide, id: id(9713), note: 'Red ribbon.' },
    );
    if (afternoon) {
      // The off-shelf copy now falls beyond the digital-only second inventory page.
      rows.push({ ...guide, id: id(9711), note: 'Spare key to the map drawer.', location: south, revision: 2 });
      guide.revision++;
      guide.note = 'New stamp inside the front cover.';
    }
  }
  if (mode === 'walk-pages') {
    rows.push(...Array.from({ length: 197 }, (_, i) => ({ ...guide, id: id(9300 + i), kind: 'digital' })), {
      ...guide,
      id: id(9600),
      note: 'First printing.',
    });
    // A separate exact shelf exercises the count boundary across sparse windows.
    rows.push(
      ...Array.from({ length: 2001 }, (_, i) => ({
        ...guide,
        id: id(10000 + i),
        location: 'Archive',
        kind: i % 2000 === 0 ? 'physical' : 'digital',
        note: i === 0 ? 'Archive opening.' : 'Archive closing.',
      })),
    );
  }
  let interrupted = false;
  let reads = 0;
  let failLoans = false;
  const failure = { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
  return async (request: Request) => {
    if (storyAccountId() !== storyViewerId) return { status: 403, code: 'forbidden' };
    const { pathname, searchParams: query } = new URL(request.url);
    if (pathname === '/v1/copy-loans') {
      if (!failLoans || !query.has('copyIds')) return;
      failLoans = false;
      return failure;
    }
    const location = query.get('location');
    const offset = Number(query.get('cursor') ?? 0);
    if (mode === 'walk-large' || mode === 'walk-restart') {
      if (location === north && offset === 200 && !interrupted) {
        interrupted = true;
        if (mode === 'walk-restart')
          return { status: 409, code: 'stale_cursor', type: 'https://rezics.com/problems/stale_cursor' };
        return failure;
      }
      if (location === north && offset === 0 && interrupted && guide.revision === 1) {
        guide.revision++;
        guide.note = 'Pencil sketch and a new library stamp.';
      }
    }
    if (pathname.startsWith('/v1/copies/')) {
      const copy = rows.find((row) => pathname.endsWith('/' + row.id));
      if (!copy || (partial && copy.id === id(9802))) return { status: 404, code: 'not_found' };
      if (request.method !== 'PATCH') return { status: 200, copy };
      const key = request.headers.get('idempotency-key');
      const patch = (await request.json()) as { revision: number; location: string };
      const invalid = { status: 422, code: 'invalid_request' };
      const conflict = { status: 409, code: 'conflict' };
      if (!key || Object.keys(patch).sort().join(',') !== 'location,revision' || !patch.location) return invalid;
      const saved = receipts.get(key);
      if (saved)
        return saved.id === copy.id && saved.location === patch.location && saved.revision === patch.revision + 1
          ? { status: 200, copy: saved }
          : conflict;
      if (partial) {
        if (copy.id === id(9800) && !interrupted) {
          interrupted = true;
          return invalid;
        }
        if (copy.id === id(9801) && copy.revision === 1) {
          copy.revision++;
          copy.note = 'Stamp removed.';
        }
        if (copy.id === id(9803)) {
          if (!retryKey) {
            retryKey = key;
            return failure;
          }
          if (key !== retryKey) return conflict;
        }
      }
      if (copy.revision !== patch.revision) return conflict;
      copy.location = patch.location;
      copy.revision++;
      receipts.set(key, { ...copy });
      if (partial && copy === guide) return failure;
      return { status: 200, copy };
    }
    if (afternoon && !location && query.get('kind') === 'physical' && offset === 100) {
      if (!interrupted) {
        interrupted = true;
        return failure;
      }
      await new Promise((resolve) => setTimeout(resolve, 1200));
    }
    if (afternoon && location === north) {
      if (offset === 0 && !reads++) failLoans = true;
      if (offset === 200) await new Promise((resolve) => setTimeout(resolve, 1800));
    }
    if (location === north && mode === 'walk-retry') {
      reads++;
      if (reads === 1) failLoans = true;
      if (reads === 2) return failure;
      if (reads === 3) {
        guide.location = south;
        guide.revision++;
      }
    }
    if (mode === 'walk-pages' && location === 'Archive' && offset === 2000 && !interrupted) {
      interrupted = true;
      return failure;
    }
    const window = rows
      .filter((row) => !location || row.location === location)
      .map((row) => (afternoon && row.id === id(9710) ? { ...row, subject: null, note: null } : row));
    return {
      status: 200,
      copies: window
        .slice(offset, offset + 100)
        .filter(
          (row) =>
            (['subjectId', 'kind', 'status', 'platformId'] as const).every(
              (key) => !query.has(key) || (key !== 'platformId' && query.get(key) === row[key]),
            ) && !query.has('locationState'),
        ),
      next: window.length > offset + 100 ? String(offset + 100) : null,
    };
  };
}
