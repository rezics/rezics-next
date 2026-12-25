import { createKernelClient, type KernelClient } from '@rezics/client';
import { BOOK_CATALOGUE_TYPES, canonicalLanguageKey } from '@rezics/definitions/contract';
import { BOOK_ANCESTOR_LIMIT, BOOK_CONTENTS_LIMIT } from '@rezics/reader/source';
import * as v from 'valibot';
import { readCurrentPlacement } from '../src/books/reader/current-placement.ts';
import { readHostedDiscovery } from '../src/books/reader/discovery.ts';
import { createHostedCatalogueApi, hostedId } from '../src/books/reader/native-api.ts';
import { readHostedBook } from '../src/books/reader/native-mapper.ts';
import { isWithinGlobalSearchQueryLimit } from '../src/search/query-text-limit.ts';
import { bookCatalogueSearchRequest } from '../src/search/search-request.ts';

const language = v.pipe(
  v.string(),
  v.check((tag) => canonicalLanguageKey(tag) === tag),
);
const sample = v.strictObject({
  id: hostedId,
  type: v.picklist(BOOK_CATALOGUE_TYPES),
  query: v.pipe(v.string(), v.trim(), v.minLength(1), v.check(isWithinGlobalSearchQueryLimit)),
  language,
  chapter: v.exactOptional(
    v.strictObject({
      catalogueId: hostedId,
      occurrenceId: hostedId,
      language: v.exactOptional(language),
    }),
  ),
});
export const bookCoverageInput = v.pipe(
  v.array(sample),
  v.minLength(1),
  v.maxLength(100),
  v.check((rows) => new Set(rows.map((row) => row.id)).size === rows.length, 'Duplicate Subject'),
);
type Sample = v.InferOutput<typeof sample>;
const catalogueLimit = 4;

async function search(client: KernelClient, item: Sample, signal: AbortSignal) {
  const request = bookCatalogueSearchRequest(
    { query: item.query, type: item.type, cursor: undefined, facets: {}, sort: undefined },
    [item.language],
  );
  if (!request) return 'invalid';
  const result = await client.subjects.$search.post(request, {
    fetch: { signal, cache: 'no-store', redirect: 'manual' },
  });
  if (result.status !== 200 || result.error || !result.data || !('subjects' in result.data)) return 'unavailable';
  const { subjects, next } = result.data;
  if (!Array.isArray(subjects) || subjects.length > request.limit) return 'unavailable';
  const exact = subjects.filter((hit) => hit.id === item.id);
  if (exact.length > 1 || (exact[0] && exact[0].type !== item.type)) return 'changed';
  if (exact.length === 1) return 'found';
  return next === null ? 'missing' : 'outside-first-page';
}

/** Follow only anonymous links to the requested publication. Preserve an incomplete observation at the read cap. */
async function publication(client: KernelClient, item: Sample, signal: AbortSignal) {
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (let i = 0; i < catalogueLimit; i++) {
    const result = await readHostedDiscovery(client, null, item.id, cursor, signal);
    if (result.state !== 'ready') return result;
    const match = result.value.items.find((row) => row.catalogueId === item.chapter?.catalogueId);
    if (match?.sourceRevisionId)
      return {
        state: 'linked',
        release: match.revisionId,
        structure: match.sourceRevisionId,
        title: match.title,
      } as const;
    if (match) return { state: 'changed' } as const;
    const next = result.value.nextCursor;
    if (next === null) return { state: 'unlinked' } as const;
    if (seen.has(next)) return { state: 'changed' } as const;
    seen.add(next);
    cursor = next;
  }
  return { state: 'incomplete' } as const;
}

async function chapter(client: KernelClient, item: Sample, signal: AbortSignal, label?: string) {
  if (!item.chapter) return 'not-requested';
  const expected = await publication(client, item, signal);
  if (expected.state !== 'linked') return expected.state;
  const title = expected.title?.trim() || label?.trim();
  if (!title) return 'missing-title';
  const { catalogueId, occurrenceId, language } = item.chapter;
  const api = createHostedCatalogueApi(client, null, signal);
  const current = await readCurrentPlacement(api, {
    catalogueId,
    occurrenceId,
    expected,
    includeNext: false,
    ...(language ? { preference: { language, preferredLanguages: [] } } : {}),
  });
  if (current.state !== 'ready') return current.state;
  if (language && current.address.selection.bodyLanguage !== language) return 'wrong-language';
  // Use the same exact, verified body and navigation contract as a reader entering the chapter.
  const opened = await readHostedBook(
    api,
    {
      address: current.address,
      locale: item.language,
      limit: BOOK_CONTENTS_LIMIT,
      ancestorLimit: BOOK_ANCESTOR_LIMIT,
    },
    title,
    signal,
    undefined,
    {
      releaseRevisionId: expected.release,
      structureRevisionId: expected.structure,
    },
  );
  if (opened.state !== 'ready') return opened.state;
  if (opened.page.kind !== 'chapter') return 'changed';
  const final = await publication(client, item, signal);
  if (final.state !== 'linked') return final.state;
  return final.release === expected.release && final.structure === expected.structure ? 'readable' : 'changed';
}

async function observe(client: KernelClient, item: Sample) {
  const signal = AbortSignal.timeout(30_000);
  const result = await client
    .subjects({ id: item.id })
    .get({
      query: { language: item.language },
      fetch: { signal, cache: 'no-store', redirect: 'manual' },
    })
    .catch(() => null);
  const subject = result?.status === 200 && !result.error ? result.data?.subject : undefined;
  const current = subject?.id === item.id && subject.type === item.type;
  const title = current ? subject.labels?.[item.language] : undefined;
  const label = typeof title === 'string' && !!title.trim();
  const discovery = await search(client, item, signal).catch(() => 'unavailable');
  const reading = !item.chapter
    ? 'not-requested'
    : !current
      ? 'unconfirmed'
      : await chapter(client, item, signal, title).catch(() => 'unavailable');
  return { id: item.id, type: item.type, language: item.language, current, label, discovery, reading };
}

/** The manifest is the denominator. Never infer total catalogue coverage or count metadata as a chapter. */
export async function bookCoverage(client: KernelClient, manifest: unknown) {
  const samples = v.parse(bookCoverageInput, manifest);
  const rows = [];
  for (const item of samples) rows.push(await observe(client, item));
  const totals = {
    selected: rows.length,
    current: rows.filter((row) => row.current).length,
    localized: rows.filter((row) => row.label).length,
    firstPage: rows.filter((row) => row.discovery === 'found').length,
    requestedChapters: samples.filter((item) => item.chapter).length,
    readableChapters: rows.filter((row) => row.reading === 'readable').length,
  };
  const complete =
    totals.current === totals.selected &&
    totals.localized === totals.selected &&
    totals.firstPage === totals.selected &&
    totals.readableChapters === totals.requestedChapters;
  return { observedAt: new Date().toISOString(), complete, totals, rows };
}

if (import.meta.main) {
  const args = Bun.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'bun run books:coverage KERNEL_ORIGIN MANIFEST.json\nSee src/books/catalogue/README.md for the anonymous coverage sample.',
    );
  } else {
    try {
      const [origin, path] = args;
      if (args.length !== 2 || !origin || !path) throw new Error();
      const url = new URL(origin);
      if (
        !['http:', 'https:'].includes(url.protocol) ||
        url.username ||
        url.password ||
        url.pathname !== '/' ||
        url.search ||
        url.hash
      )
        throw new Error();
      const file = Bun.file(path);
      if (file.size > 1024 * 1024) throw new Error();
      const report = await bookCoverage(createKernelClient(url.origin), await file.json());
      console.log(JSON.stringify(report, null, 2));
      if (!report.complete) process.exitCode = 1;
    } catch {
      console.error(
        'Could not read the book coverage sample. Check the Kernel origin and manifest against books:coverage --help.',
      );
      process.exitCode = 2;
    }
  }
}
