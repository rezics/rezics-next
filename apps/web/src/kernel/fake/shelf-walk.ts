import inventory from '../recorded/library-copies.json';
import { storyAccountId, storyViewerId } from './identities';

export type WalkMode = 'walk' | 'walk-retry' | 'walk-pages';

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
  let reads = 0;
  let failLoans = false;
  const failure = { status: 503, type: 'https://rezics.com/problems/unavailable', code: 'unavailable' };
  return (request: Request) => {
    if (storyAccountId() !== storyViewerId) return { status: 403, code: 'forbidden' };
    const { pathname, searchParams: query } = new URL(request.url);
    if (pathname === '/v1/copy-loans') {
      if (!failLoans || !query.has('copyIds')) return;
      failLoans = false;
      return failure;
    }
    const rows = [original, blue, guide, extra];
    if (pathname.startsWith('/v1/copies/')) {
      const copy = rows.find((row) => pathname.endsWith('/' + row.id));
      return copy ? { status: 200, copy } : { status: 404, code: 'not_found' };
    }
    const location = query.get('location');
    if (location === north && mode === 'walk-retry') {
      reads++;
      if (reads === 1) failLoans = true;
      if (reads === 2) return failure;
      if (reads === 3) {
        guide.location = south;
        guide.revision++;
      }
    }
    if (mode === 'walk-pages') {
      // Two full location windows before the last physical copy. The middle one has no matches.
      rows.push(...Array.from({ length: 197 }, (_, i) => ({ ...guide, id: id(9300 + i), kind: 'digital' })), {
        ...guide,
        id: id(9600),
        note: 'First printing.',
      });
    }
    const offset = Number(query.get('cursor') ?? 0);
    const window = rows.filter((row) => !location || row.location === location);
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
