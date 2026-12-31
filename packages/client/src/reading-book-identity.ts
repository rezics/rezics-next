import { PAGE_GLOBAL_CONTEXT, pickText, publicRelatedWorkStatement } from '@rezics/composition';
import { canonicalQuantityDecimal } from '@rezics/filter';
import type { KernelClient, SubjectRead } from './index.ts';
import { isPlatformClosedError } from './platform-closed.ts';
import { decodeKernelFailure } from './problem.ts';

export class BookShelfError extends Error {
  constructor(readonly status: number) {
    super('Reading shelf unavailable');
  }
}

export type BookRead = {
  signal?: AbortSignal;
  /** A comparison can pause the whole window without changing ordinary optional shelf reads. */
  onBusy?: (status: number, retryAfter: string | null) => never;
};
export type BookSource = BookRead & { language: string };

// A parent selection's cursor belongs to its own index, never to a child read.
export function bookReadOptions({ signal, onBusy }: BookRead): BookRead {
  return { ...(signal && { signal }), ...(onBusy && { onBusy }) };
}

export function checkBookRead(input: BookRead, result: { status: number }) {
  if (!input.onBusy) return;
  input.signal?.throwIfAborted();
  if (result.status !== 429 && result.status !== 503) return;
  // A rejected fetch can be a synthetic 503. Only a native response is a busy signal.
  const { status, retryAfter } = decodeKernelFailure(result);
  if (status === 429 || status === 503) input.onBusy(status, retryAfter);
}

export type BookIdentity = {
  subjectId: string;
  type: 'schema:Book' | 'bf:Instance';
  title: string | null;
  cover: NonNullable<SubjectRead['summary']>['cover'];
  workId: string | null;
  workTitle: string | null;
  languages: string[] | null;
  characterCount: number | null;
};

type Subject = SubjectRead['subject'];
type Statement = Subject['statements'][string][number];
const workProperty = 'schema:exampleOfWork';
const languageProperty = 'schema:inLanguage';
const countProperty = 'rezics:characterCount';
const editionLimit = 4;

function request({ signal }: BookSource) {
  signal?.throwIfAborted();
  return { cache: 'no-store', redirect: 'manual', ...(signal && { signal }) } as const;
}

// These are the resource's languages, independent of the locale selected for the label.
function languages(subject: Subject): string[] | null {
  if (subject.resolution[languageProperty] !== undefined) return null;
  const codes = new Set<string>();
  for (const statement of subject.statements[languageProperty] ?? []) {
    const { property, value } = statement;
    if (
      property.id === languageProperty &&
      property.data_type === 'string' &&
      publicRelatedWorkStatement(statement) &&
      value.type === 'value' &&
      typeof value.content === 'string' &&
      /^[a-z]{2,3}(?:-[A-Z][a-z]{3})?(?:-(?:[A-Z]{2}|[0-9]{3}))?$/.test(value.content)
    )
      codes.add(value.content);
  }
  return codes.size ? [...codes] : null;
}

/** Only one exact catalogue quantity on this holder can establish its character count. */
function characterCount(subject: Subject): number | null {
  if (subject.resolution[countProperty] !== undefined) return null;
  const candidates = (subject.statements[countProperty] ?? []).filter(({ rank }) => rank !== 'deprecated');
  const [statement] = candidates;
  if (
    candidates.length !== 1 ||
    !statement ||
    statement.property.id !== countProperty ||
    statement.property.data_type !== 'quantity' ||
    !publicRelatedWorkStatement(statement) ||
    statement.value.type !== 'value'
  )
    return null;
  const value: unknown = statement.value.content;
  if (!value || typeof value !== 'object' || !('unit' in value) || value.unit !== '1' || !('amount' in value))
    return null;
  const digits = canonicalQuantityDecimal(value.amount);
  if (!digits || !/^\d+$/.test(digits) || 'lowerBound' in value || 'upperBound' in value) return null;
  const count = Number(digits);
  return Number.isSafeInteger(count) ? count : null;
}

function represents(statement: Statement, work: string) {
  return (
    statement.property.id === workProperty &&
    statement.property.data_type === 'wikibase-item' &&
    statement.value.type === 'value' &&
    statement.value.content === work &&
    publicRelatedWorkStatement(statement)
  );
}

export async function workOfEdition(client: KernelClient, subject: Subject, source: BookSource) {
  const count = subject.relationCounts[workProperty];
  const candidates = (subject.statements[workProperty] ?? []).filter(({ rank }) => rank !== 'deprecated');
  const [link] = candidates;
  if (
    subject.resolution[workProperty] !== undefined ||
    (count !== undefined && count !== 1) ||
    candidates.length !== 1 ||
    !link?.id
  )
    return null;

  // A preview alone cannot rule out a second work. Leave the forward read unfiltered.
  const response = await client.subjects({ id: subject.id }).relations.get({
    query: { property: workProperty, language: source.language, limit: 2 },
    fetch: request(source),
  });
  checkBookRead(source, response);
  if (response.status === 401) throw new BookShelfError(401);
  const page = response.data;
  const row = page?.relations[0];
  if (
    response.status !== 200 ||
    !page?.freshness.caught_up ||
    page.next !== null ||
    (page.count && (!page.count.exact || page.count.value !== 1)) ||
    page.relations.length !== 1 ||
    !row?.target ||
    row.target === subject.id ||
    row.summary?.id !== row.target ||
    row.summary.type !== 'schema:Book' ||
    row.statement.id !== link.id ||
    !represents(row.statement, row.target) ||
    !represents(link, row.target)
  )
    return null;
  return { id: row.target, title: row.summary.label?.value.trim() || null, statement: link.id };
}

async function readIdentity(
  client: KernelClient,
  subjectId: string,
  source: BookSource,
  expected?: { work: string; statement: string },
): Promise<BookIdentity | null> {
  const response = await client.subjects({ id: subjectId }).get({
    query: { language: source.language, includeViewerActions: false, includeDocuments: false },
    fetch: request(source),
  });
  checkBookRead(source, response);
  if (response.status === 401) throw new BookShelfError(401);
  if (response.status !== 200 || !response.data || response.data.account) return null;
  const { subject, summary } = response.data;
  if (
    subject.id !== subjectId ||
    subject.context !== PAGE_GLOBAL_CONTEXT ||
    (subject.type !== 'schema:Book' && subject.type !== 'bf:Instance') ||
    (summary && (summary.id !== subjectId || summary.type !== subject.type))
  )
    return null;
  const title = summary?.label?.value.trim() || pickText(subject.labels, source.language).text.trim() || null;
  const work =
    subject.type === 'bf:Instance'
      ? await workOfEdition(client, subject, source).catch((error) => {
          source.signal?.throwIfAborted();
          if (isPlatformClosedError(error) || error instanceof BookShelfError) throw error;
          return null;
        })
      : null;
  if (expected && (work?.id !== expected.work || work.statement !== expected.statement)) return null;
  return {
    subjectId,
    type: subject.type,
    title,
    cover: summary?.cover ?? null,
    workId: subject.type === 'schema:Book' ? subjectId : (work?.id ?? null),
    workTitle: subject.type === 'schema:Book' ? title : (work?.title ?? null),
    languages: languages(subject),
    characterCount: characterCount(subject),
  };
}

export function readBookIdentity(client: KernelClient, subjectId: string, source: BookSource) {
  return readIdentity(client, subjectId, source);
}

/** One native inverse window. A sparse window can still have a continuation. */
export async function readBookEditions(client: KernelClient, workId: string, source: BookSource & { cursor?: string }) {
  const { language, cursor } = source;
  const response = await client.subjects({ id: workId }).links.get({
    query: { property: workProperty, type: 'bf:Instance', language, limit: editionLimit, ...(cursor && { cursor }) },
    fetch: request(source),
  });
  checkBookRead(source, response);
  if (response.status === 401) throw new BookShelfError(401);
  const page = response.data;
  if (
    response.status !== 200 ||
    !page?.freshness.caught_up ||
    page.partial ||
    page.links.length > editionLimit ||
    (page.next !== null && (typeof page.next !== 'string' || !page.next || page.next === cursor))
  )
    throw new Error('Book editions unavailable');
  const rows = await Promise.all(
    page.links.map(({ subject, property, type, summary, statement, assertion }) => {
      if (
        property !== workProperty ||
        subject === workId ||
        (type !== undefined && type !== 'bf:Instance') ||
        summary?.id !== subject ||
        summary.type !== 'bf:Instance' ||
        !assertion ||
        assertion.id !== statement ||
        !represents(assertion, workId)
      )
        return null;
      return readIdentity(client, subject, source, { work: workId, statement }).catch((error) => {
        source.signal?.throwIfAborted();
        if (isPlatformClosedError(error) || error instanceof BookShelfError) throw error;
        return null;
      });
    }),
  );
  const books = rows.filter((row) => row !== null);
  return { books, unavailable: rows.length - books.length, next: page.next };
}
