import { PAGE_GLOBAL_CONTEXT, citedFactSelection, pickText, publicRelatedWorkStatement } from '@rezics/composition';
import { Value } from 'typebox/value';
import type { KernelClient, SubjectLinksResponse } from '../index.ts';
import { retryAfterSeconds } from '../problem.ts';
import {
  ChoiceSourceError,
  checkWindow,
  id,
  projectChoiceBook,
  request,
  retrySeconds,
  unavailable,
} from '../reading-sources/page.ts';
import { readSelectedBooks, type BookCandidate, type BookSource } from '../reading-shelf.ts';
import {
  editionFact,
  exampleOf,
  membership,
  placement,
  selectedSubject,
  seriesIdentity,
  volumeNumber,
  type SeriesIdentity,
  type SeriesItem,
  type SeriesPlacement,
} from './series-contract.ts';

export const nativeLimit = 8192;
type Link = SubjectLinksResponse['links'][number];

export function seriesSource(language: string, signal?: AbortSignal): BookSource {
  const pause = new AbortController();
  return {
    language,
    signal: signal ? AbortSignal.any([signal, pause.signal]) : pause.signal,
    onBusy(status, after): never {
      // Optional shelf reads must not turn a request to wait into a missing copy.
      const error = new ChoiceSourceError(status, retryAfterSeconds(after));
      pause.abort(error);
      throw error;
    },
  };
}

function label(text: string | null) {
  if (!text) return null;
  return text.length <= 256 ? text : text.slice(0, 255) + '…';
}

async function subject(client: KernelClient, source: BookSource, subjectId: string, type: string) {
  const response = await client.subjects({ id: subjectId }).get({
    query: { language: source.language, includeViewerActions: false, includeDocuments: false },
    fetch: request(source),
  });
  if (response.status === 403 && type === 'schema:BookSeries') throw unavailable(response);
  if (response.status === 403 || response.status === 404 || response.status === 308) return null;
  if (response.status !== 200 || !response.data) throw unavailable(response);
  const { account, subject, summary } = response.data;
  if (
    account ||
    subject.id !== subjectId ||
    subject.type !== type ||
    subject.context !== PAGE_GLOBAL_CONTEXT ||
    (summary && (summary.id !== subjectId || summary.type !== type))
  )
    return null;
  return response.data;
}

export async function readSeries(
  client: KernelClient,
  source: BookSource,
  subjectId: string,
  expected?: SeriesIdentity,
) {
  const data = await subject(client, source, subjectId, 'schema:BookSeries');
  if (!data) throw new ChoiceSourceError(404);
  const {
    subject: { revision, release, labels },
    summary,
  } = data;
  const series = { subjectId, revision, release };
  if (!Value.Check(seriesIdentity, series)) throw new ChoiceSourceError(502);
  if (expected && (expected.subjectId !== subjectId || expected.revision !== revision || expected.release !== release))
    throw new ChoiceSourceError(409);
  const title = label(summary?.label?.value.trim() || pickText(labels, source.language).text.trim());
  return { series, title };
}

export async function links(
  client: KernelClient,
  source: BookSource,
  subjectId: string,
  property: typeof membership | typeof exampleOf,
  start: { cursor?: string; position?: string; positionSubject?: string; positionStatement?: string },
) {
  const limit = property === membership ? (start.position ? 2 : 1) : 4;
  const type = property === membership ? 'schema:Book' : 'bf:Instance';
  const response = await client.subjects({ id: subjectId }).links.get({
    query: { property, type, language: source.language, limit, ...start },
    fetch: request(source),
  });
  const data = response.data;
  if (response.status !== 200 || !data) throw unavailable(response);
  if (!data.freshness.caught_up || data.partial) throw new ChoiceSourceError(503, retrySeconds(response.headers));
  if (start.cursor && data.next === start.cursor) throw new ChoiceSourceError(409);
  checkWindow(data.links.length, data.next, start.cursor, limit, nativeLimit);
  return data;
}

function citation<P extends string>(row: Link, property: P, target: string, type: string) {
  const { subject: subjectId, summary, assertion } = row;
  if (
    !Value.Check(id, subjectId) ||
    subjectId === target ||
    summary?.id !== subjectId ||
    summary.type !== type ||
    (row.type !== undefined && row.type !== type) ||
    row.property !== property ||
    !assertion ||
    assertion.id !== row.statement ||
    assertion.property.id !== property ||
    assertion.property.data_type !== 'wikibase-item' ||
    assertion.value.type !== 'value' ||
    assertion.value.content !== target ||
    !publicRelatedWorkStatement(assertion)
  )
    return null;
  if (!assertion.rezics) return null;
  const { revision, release } = assertion.rezics;
  return { kind: 'fact' as const, subjectId, property, statementId: assertion.id, revision, release };
}

export function seriesPlacement(row: Link, seriesId: string): SeriesPlacement | null {
  const work = citation(row, membership, seriesId, 'schema:Book');
  if (!work) return null;
  const qualifiers = row.assertion!.qualifiers.filter((q) => q.property.id === 'schema:position');
  if (qualifiers.length > 1) return null;
  const [part] = qualifiers;
  const value = part?.property.data_type === 'string' && part.value.type === 'value' ? part.value.content : null;
  const position = typeof value === 'string' && /^[+-]?[0-9]+(?:[.][0-9]+)?$/.test(value) ? value : '~';
  const result = { work, position };
  return Value.Check(placement, result) ? result : null;
}

export function seriesEdition(row: Link, member: SeriesPlacement): SeriesItem | null {
  const edition = citation(row, exampleOf, member.work.subjectId, 'bf:Instance');
  return Value.Check(editionFact, edition) ? { ...member, edition } : null;
}

/** Seek the whole placement key, including ties. Never search the holder's preview or walk a prefix. */
export async function seekPlacement(
  client: KernelClient,
  source: BookSource,
  seriesId: string,
  { work, position }: SeriesPlacement,
) {
  const page = await links(client, source, seriesId, membership, {
    position,
    positionSubject: work.subjectId,
    positionStatement: work.statementId,
  });
  const first = page.links[0];
  const current = first && seriesPlacement(first, seriesId);
  if (
    !current ||
    current.position !== position ||
    current.work.subjectId !== work.subjectId ||
    current.work.statementId !== work.statementId ||
    current.work.revision !== work.revision ||
    current.work.release !== work.release
  )
    return null;
  const neighbor = page.links[1];
  const next = neighbor && seriesPlacement(neighbor, seriesId);
  // Only native neighbors can support a note. The reader can skip entries in the file or rearrange them.
  return { orderNote: next ? compareOrder(current, next) : null, moreAfterCurrent: !neighbor && page.next !== null };
}

export function compareOrder(previous: SeriesPlacement | undefined, member: SeriesPlacement) {
  const before = previous && volumeNumber(previous);
  const after = volumeNumber(member);
  if (!previous || !before || !after) return null;
  if (before > after || previous.work.statementId === member.work.statementId) throw new ChoiceSourceError(409);
  if (before + 1 === after) return null;
  // Only cite disclosed boundaries. An ordinal jump is never a selectable missing book.
  return { kind: before === after ? 'tied' : 'suspected_gap', previous, current: member } as const;
}

function evidence(item: SeriesItem, candidate: BookCandidate) {
  const { title, languages, read, started, owned, planned } = projectChoiceBook(candidate);
  const reading = read ? 'finished' : started ? 'started' : read === false && started === false ? 'unread' : 'unknown';
  const coverage =
    owned || started || (candidate.entryKnown && candidate.state)
      ? 'recorded'
      : owned === false && reading === 'unread'
        ? 'unrecorded'
        : 'unknown';
  return {
    item,
    volume: volumeNumber(item),
    title: label(title),
    languages: languages?.slice(0, 8) ?? null,
    moreLanguages: (languages?.length ?? 0) > 8,
    library: { coverage, owned, reading, planned, entryRevision: candidate.revision },
    rights: 'unknown',
  } as const;
}
export type SeriesEvidence = ReturnType<typeof evidence>;

/** Each row stays on its selected Subject. Work-level history cannot fill an edition's missing answer. */
export async function readEvidence(client: KernelClient, source: BookSource, items: SeriesItem[]) {
  const verified = new Set<SeriesItem>();
  for (const item of items) {
    const { edition, work } = item;
    if (!edition) {
      verified.add(item);
      continue;
    }
    // Verify a file's statement and exact work before consulting private records on the supplied ID.
    const current = await subject(client, source, edition.subjectId, 'bf:Instance');
    const claims = current?.subject.statements[exampleOf]?.filter((row) => row.rank !== 'deprecated');
    const value = claims?.[0]?.value;
    if (
      current &&
      claims?.length === 1 &&
      value?.type === 'value' &&
      value.content === work.subjectId &&
      citedFactSelection(current.subject, edition) === 'current'
    )
      verified.add(item);
  }
  // This second identity read also checks the unique forward relation outside the subject preview.
  const page = await readSelectedBooks(client, { ...source, subjectIds: [...verified].map(selectedSubject) });
  const books = new Map(page.books.map((book) => [book.subjectId, book]));
  const output: (SeriesEvidence | null)[] = [];
  for (const item of items) {
    const { edition, work } = item;
    // The same edition can have several incoming assertions. Only this exact one was checked.
    const candidate = verified.has(item) && books.get(selectedSubject(item));
    if (
      !candidate ||
      candidate.workId !== work.subjectId ||
      candidate.type !== (edition ? 'bf:Instance' : 'schema:Book')
    ) {
      output.push(null);
      continue;
    }
    output.push(evidence(item, candidate));
  }
  source.signal?.throwIfAborted();
  return output;
}
