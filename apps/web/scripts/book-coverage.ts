import { createKernelClient, type KernelClient } from '@rezics/client';
import { BOOK_CATALOGUE_TYPES, canonicalLanguageKey } from '@rezics/definitions/contract';
import type { DocumentNode } from '@rezics/document';
import { BOOK_ANCESTOR_LIMIT, BOOK_CONTENTS_LIMIT, type BookChapterPage } from '@rezics/reader/source';
import * as v from 'valibot';
import { catalogueIsbn } from '../src/books/catalogue/isbn-intake.ts';
import { readCurrentPlacement } from '../src/books/reader/current-placement.ts';
import { readHostedDiscovery } from '../src/books/reader/discovery.ts';
import { createHostedCatalogueApi, hostedId } from '../src/books/reader/native-api.ts';
import { readHostedBook } from '../src/books/reader/native-mapper.ts';
import { isWithinGlobalSearchQueryLimit } from '../src/search/query-text-limit.ts';
import { publicCatalogueSearchRequest } from '../src/search/search-request.ts';

const language = v.pipe(
  v.string(),
  v.check((tag) => canonicalLanguageKey(tag) === tag, 'Use a canonical language tag'),
);
const chapterTarget = v.strictObject({
  catalogueId: hostedId,
  occurrenceId: hostedId,
  language: v.exactOptional(language),
});
const sample = v.pipe(
  v.strictObject({
    id: v.nullable(hostedId),
    type: v.picklist(BOOK_CATALOGUE_TYPES),
    query: v.pipe(
      v.string(),
      v.trim(),
      v.minLength(1),
      v.check(isWithinGlobalSearchQueryLimit, 'Shorten the search query'),
    ),
    language,
    chapters: v.exactOptional(v.array(v.union([chapterTarget, v.literal('unmapped')])), []),
  }),
  v.check(({ query, type }) => {
    const isbn = catalogueIsbn(query);
    return isbn === undefined || (isbn !== null && type === 'bf:Instance');
  }, 'An ISBN must be valid and target an Edition'),
  v.check(({ chapters }) => {
    const keys = chapters.flatMap((target) =>
      target === 'unmapped' ? [] : [`${target.catalogueId}/${target.occurrenceId}/${target.language ?? ''}`],
    );
    return new Set(keys).size === keys.length;
  }, 'Duplicate chapter target'),
);
export const bookCoverageInput = v.pipe(
  v.array(sample),
  v.minLength(1),
  v.maxLength(100),
  v.check((rows) => {
    const ids = rows.map((row) => row.id).filter((id) => id !== null);
    return new Set(ids).size === ids.length;
  }, 'Duplicate Subject'),
  v.check((rows) => rows.reduce((count, row) => count + row.chapters.length, 0) <= 100, 'At most 100 chapters'),
);
type Sample = v.InferOutput<typeof sample>;
type VerifiedChapter = (subjectId: string, page: BookChapterPage) => void;
const catalogueLimit = 4;

function failure(status?: number) {
  if (status === 401 || status === 403) return 'denied';
  if (status === 308 || status === 409) return 'changed';
  return 'unavailable';
}

async function readSubject(client: KernelClient, item: Sample, signal: AbortSignal) {
  if (!item.id) return { state: 'unmapped' };
  const result = await client
    .subjects({ id: item.id })
    .get({
      query: { language: item.language },
      fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' },
    })
    .catch(() => null);
  if (result?.status === 404) return { state: 'not-found' };
  if (result?.status !== 200 || result.error || !result.data?.subject) return { state: failure(result?.status) };
  const subject = result.data.subject;
  if (subject.id !== item.id || subject.type !== item.type) return { state: 'changed' };
  const title = subject.labels?.[item.language];
  return { state: 'current', title: typeof title === 'string' ? title.trim() : '' };
}

async function discover(client: KernelClient, item: Sample, isbn: string | undefined, signal: AbortSignal) {
  const fetch = { signal, credentials: 'omit', cache: 'no-store', redirect: 'manual' } as const;
  if (isbn) {
    const result = await client.subjects.isbn.get({
      query: { isbn },
      headers: { 'accept-language': item.language },
      fetch,
    });
    if (result.status !== 200 || result.error || !result.data) return failure(result.status);
    const { complete, editions } = result.data;
    if (typeof complete !== 'boolean' || !Array.isArray(editions) || !editions.every((row) => v.is(hostedId, row.id)))
      return 'unavailable';
    if (!complete) return 'incomplete';
    return editions.some((row) => row.id === item.id) ? 'found' : 'missing';
  }
  const request = publicCatalogueSearchRequest(
    { query: item.query, type: item.type, cursor: undefined, facets: {}, sort: undefined },
    [item.language],
  );
  if (!request) return 'invalid';
  const result = await client.subjects.$search.post(request, { fetch });
  if (result.status !== 200 || result.error || !result.data || !('subjects' in result.data))
    return failure(result.status);
  const { subjects, next } = result.data;
  if (
    !Array.isArray(subjects) ||
    subjects.length > request.limit ||
    !subjects.every((row) => v.is(hostedId, row.id) && typeof row.type === 'string') ||
    (next !== null && (typeof next !== 'string' || !next))
  )
    return 'unavailable';
  const exact = subjects.filter((hit) => hit.id === item.id);
  if (exact.length > 1 || (exact[0] && exact[0].type !== item.type)) return 'changed';
  if (exact.length === 1) return 'found';
  return next === null ? 'missing' : 'outside-first-page';
}

/** Follow only anonymous links to the requested publication. Preserve an incomplete observation at the read cap. */
async function publication(client: KernelClient, id: string, catalogueId: string, signal: AbortSignal) {
  let cursor: string | undefined;
  const seen = new Set<string>();
  for (let i = 0; i < catalogueLimit; i++) {
    const result = await readHostedDiscovery(client, null, id, cursor, signal).catch(() => null);
    if (!result || signal.aborted) return { state: 'unavailable' } as const;
    if (result.state !== 'ready') return result;
    const matches = result.value.items.filter((row) => row.catalogueId === catalogueId);
    if (matches.length > 1) return { state: 'changed' } as const;
    const [match] = matches;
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

// Image captions and other metadata alone cannot fulfill a promise of chapter text.
function hasText(node: DocumentNode): boolean {
  return node.type === 'text' ? !!node.text?.trim() : !!node.content?.some(hasText);
}

async function chapter(
  client: KernelClient,
  item: Sample,
  subject: Awaited<ReturnType<typeof readSubject>>,
  target: Sample['chapters'][number],
  signal: AbortSignal,
  onRead?: VerifiedChapter,
) {
  if (target === 'unmapped') return { stage: 'target', state: 'unmapped' };
  if (!item.id || subject.state !== 'current') return { stage: 'subject', state: subject.state };
  const { catalogueId, occurrenceId, language } = target;
  const expected = await publication(client, item.id, catalogueId, signal);
  if (expected.state !== 'linked') return { stage: 'association', state: expected.state };
  const title = expected.title?.trim() || subject.title;
  if (!title) return { stage: 'placement', state: 'missing-title' };
  const api = createHostedCatalogueApi(client, null, signal);
  const current = await readCurrentPlacement(api, {
    catalogueId,
    occurrenceId,
    expected,
    includeNext: false,
    ...(language ? { preference: { language, preferredLanguages: [] } } : {}),
  });
  if (current.state !== 'ready') return { stage: 'placement', state: current.state };
  if (language && current.address.selection.bodyLanguage !== language)
    return { stage: 'placement', state: 'wrong-language' };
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
  if (opened.state !== 'ready') return { stage: 'reader', state: opened.state };
  if (opened.page.kind !== 'chapter' || opened.page.currentLocationUnavailable)
    return { stage: 'reader', state: 'changed' };

  // A verified body is evidence of a check even if the association disappears during the read.
  if (!hasText(opened.page.body.document.doc)) return { checked: true, stage: 'reader', state: 'no-text' };
  const final = await publication(client, item.id, catalogueId, signal);
  if (final.state !== 'linked') return { checked: true, stage: 'recheck', state: final.state };
  if (final.release !== expected.release || final.structure !== expected.structure)
    return { checked: true, stage: 'recheck', state: 'changed' };
  // Let the local reader continue from the verified page without including it in the coverage report.
  onRead?.(item.id, opened.page);
  return { checked: true, stage: 'recheck', state: 'readable', bodyLanguage: opened.page.language };
}

async function observe(client: KernelClient, item: Sample, onRead?: VerifiedChapter) {
  const signal = AbortSignal.timeout(30_000);
  const subject = await readSubject(client, item, signal);
  const isbn = catalogueIsbn(item.query) ?? undefined;
  const discovery = item.id
    ? await discover(client, item, isbn, signal).catch(() => 'unavailable' as const)
    : 'unmapped';
  let found: boolean | null = null;
  if (subject.state === 'not-found') found = false;
  if (subject.state === 'current' && (discovery === 'found' || discovery === 'missing')) found = discovery === 'found';
  const chapters = [];
  for (const target of item.chapters) {
    const reading = await chapter(client, item, subject, target, signal, onRead);
    chapters.push({
      language: target === 'unmapped' ? null : (target.language ?? null),
      checked: false,
      ...reading,
    });
  }
  return {
    id: item.id,
    type: item.type,
    language: item.language,
    subject: subject.state,
    label: subject.state === 'current' ? !!subject.title : null,
    lookup: isbn ? 'isbn' : 'title',
    discovery,
    found,
    chapters,
  };
}

/** A missing denominator carries no evidence of coverage. Every unresolved request stays in its own denominator. */
export async function bookCoverage(client: KernelClient, manifest: unknown, onRead?: VerifiedChapter) {
  const samples = v.parse(bookCoverageInput, manifest);
  const rows = [];
  for (const item of samples) rows.push(await observe(client, item, onRead));
  const catalogue = {
    selected: rows.length,
    current: rows.filter((row) => row.subject === 'current').length,
    localized: rows.filter((row) => row.label).length,
    discovered: rows.filter((row) => row.discovery === 'found').length,
    complete: rows.every((row) => row.found && row.label),
  };
  const requests = rows.filter((row) => row.type === 'bf:Instance');
  const found = requests.filter((row) => row.found).length;
  const editions = {
    requested: requests.length,
    found,
    unknown: requests.filter((row) => row.found === null).length,
    foundShare: requests.length ? found / requests.length : null,
  };
  const promises = rows.flatMap((row) => row.chapters);
  const checked = promises.filter((chapter) => chapter.checked).length;
  const readable = promises.filter((chapter) => chapter.state === 'readable').length;
  const chapters = {
    promised: promises.length,
    checked,
    readable,
    checkedShare: promises.length ? checked / promises.length : null,
    readableShare: promises.length ? readable / promises.length : null,
  };
  const complete = catalogue.complete && editions.foundShare === 1 && chapters.readableShare === 1;
  return { observedAt: new Date().toISOString(), complete, catalogue, editions, chapters, rows };
}

async function run(args: string[]) {
  if (args.length === 1 && args[0] === '--example') {
    const { coverageExample } = await import('./book-coverage-example.ts');
    const { client, manifest } = await coverageExample();
    return { source: 'controlled-example', ...(await bookCoverage(client, manifest)) };
  }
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
  return { source: 'anonymous-kernel', ...(await bookCoverage(createKernelClient(url.origin), await file.json())) };
}

if (import.meta.main) {
  const args = Bun.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    console.log(
      'bun run books:coverage KERNEL_ORIGIN MANIFEST.json\n' +
        'bun run books:coverage --example (offline, intentional gaps, exit 1)\n' +
        'Report Editions found per request and bodies checked and readable per chapter promise.\n' +
        'See src/books/catalogue/README.md and scripts/book-coverage-example.json.',
    );
  } else {
    try {
      const report = await run(args);
      console.log(JSON.stringify(report, null, 2));
      if (!report.complete) process.exitCode = 1;
    } catch (error) {
      if (v.isValiError(error)) {
        const issue = error.issues[0];
        const index = issue.path?.[0]?.key;
        const row = typeof index === 'number' ? ' row ' + (index + 1) : '';
        // Only our checks have fixed messages. Schema errors can contain private input.
        const hint = issue.type === 'check' ? issue.message : 'See scripts/book-coverage-example.json';
        console.error(`Invalid manifest${row}. ${hint}.`);
      } else {
        console.error(
          'Could not read the book coverage sample. Check the origin and file against books:coverage --help.',
        );
      }
      process.exitCode = 2;
    }
  }
}
