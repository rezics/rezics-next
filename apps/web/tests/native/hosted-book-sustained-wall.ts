import type { NativeKernelRequest } from './stack.ts';

type Selection = {
  catalogueId: string;
  member: string;
  subjectId: string;
  release: string;
  head: string;
  parts: readonly { occurrenceId: string }[];
};
type Chapter = {
  occurrenceId: string;
  post: { postId: string; revisionId: string; sha256: string };
  language?: string;
};
type Point = { start: number; end: number; auth: number | null };
const slots = ['entry', 'guard', 'part', 'previous', 'next', 'close', 'position'] as const;
type Slot = (typeof slots)[number];

// One fixed-shape diagnostic for each existing turn. No paths, actors, labels from requests,
// absolute process times, browser identifiers, content or query values leave this function.
export function chapterWall(
  requests: readonly NativeKernelRequest[],
  action: string,
  f: Selection,
  chapter: Chapter,
  version: string,
  flushed: boolean,
) {
  const rows = requests.filter((r) => !r.fixtureRequest);
  const measured = rows.filter((r) => r.j3Wall?.end !== undefined).length;
  const miss = { paid: rows.length, measured, matched: false };
  if (!flushed || (action !== 'next' && action !== 'previous') ||
      version !== f.release || measured !== 7 || rows.length !== 7) return miss;
  const result: Partial<Record<Slot, Point>> = {};
  const base = '/v1/hostedCatalogues/' + f.catalogueId;
  const origin = base + '/occurrences/' + chapter.occurrenceId;
  try {
    for (const r of rows) {
      const trace = r.j3Wall;
      if (!trace || trace.end === undefined || !Number.isFinite(trace.start) || !Number.isFinite(trace.end) ||
          trace.end < trace.start || r.method !== 'GET' || r.responseStatus !== 200 ||
          !r.access?.authenticated || r.access.actorId !== f.member) return miss;
      const { pathname, searchParams: q } = new URL(r.url, 'https://local.invalid');
      const publication = q.get('kind') === 'publication';
      const target = publication && q.get('targetPostId') === chapter.post.postId &&
        q.get('targetRevisionId') === chapter.post.revisionId && q.get('targetSha256') === chapter.post.sha256 &&
        !q.has('targetDocumentId') && q.get('language') === (chapter.language ?? null);
      const frozen = q.get('revisionId') === version;
      let slot: Slot;
      if (pathname === base && target && q.get('includeTitle') === '1' && !q.has('revisionId') &&
          q.get('ifReleaseId') === version && q.get('occurrenceId') === chapter.occurrenceId) slot = 'entry';
      else if (pathname === origin + '/body' && target && frozen &&
               q.get('currentStructureRevisionId') === f.head) slot = 'guard';
      else if (pathname === base + '/occurrences/' + f.parts.at(-1)?.occurrenceId + '/partPath' && frozen)
        slot = 'part';
      else if (pathname === origin + '/navigation' && publication && frozen &&
               q.get('limit') === '1' && !q.has('cursor')) {
        const direction = q.get('direction');
        if (direction !== 'previous' && direction !== 'next') return miss;
        slot = direction;
      } else if (pathname === base && publication && !q.has('revisionId') && !q.has('includeTitle')) slot = 'close';
      else if (pathname === '/v1/libraryHostedReading/metadata' && q.get('subjectId') === f.subjectId)
        slot = 'position';
      else return miss;
      if (result[slot]) return miss;
      const { start, end, authenticated, authMs } = trace;
      result[slot] = { start, end, auth: authenticated === 1 && authMs >= 0 && authMs <= end - start ? authMs : null };
    }
  } catch {
    return miss;
  }
  const { entry, guard, part, previous, next, close, position } = result;
  if (!entry || !guard || !part || !previous || !next || !close || !position ||
      entry.end > guard.start || guard.end > Math.min(part.start, previous.start, next.start) ||
      Math.max(part.end, previous.end, next.end) > close.start) return miss;
  // All seven intervals belong to the same Bun process. Position is independently charged.
  const relative = (n: number) => Number((n - guard.start).toFixed(3));
  return {
    ...miss,
    matched: true,
    spans: Object.fromEntries(slots.map((key) => {
      const point = result[key]!;
      return [key, [relative(point.start), relative(point.end), point.auth === null ? null : Number(point.auth.toFixed(3))]];
    })),
  };
}
