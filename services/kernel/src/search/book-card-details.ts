import { BOOK_TAG_LIMIT, directBookTagIds, EDITION_CARD_PROPERTIES, parseDiscoveryFilter } from '@rezics/filter';
import { classifyUnavailability } from '../access/unavailable.ts';
import { hasQueryAccounting } from '../database/pool.ts';
import { ProblemError } from '../http/problem-error.ts';
import { routeOf } from '../route/route.ts';
import { BOOK_CARD_WINDOW, BOOK_TOPIC_SAMPLE_SIZE } from '../semantic/book-topics.ts';
import { readListPresentationFacts } from '../semantic/copy-work-application.ts';
import type {
  CopyWorkListPresentationDependencies,
  CopyWorkListPresentationOptions,
  CopyWorkListPresentationResult,
} from '../semantic/index.ts';
import type { CardItem, EditionDetails } from './hits.ts';
import type { DiscoveryPage } from './discovery.ts';
import type { DiscoveryHttpPage } from './discovery-http.ts';
import type { ReleaseActivation } from './source.ts';

/** One optional observation after the essential card reads. Leave time and a connection for Search to close. */
export async function readBookCardDetails(
  deps: CopyWorkListPresentationDependencies,
  ids: readonly string[],
  languages: readonly string[],
  bookCardDetails: NonNullable<CopyWorkListPresentationOptions['bookCardDetails']>,
  available: () => boolean,
) {
  const { pool } = deps;
  const deadline = Date.now() + 150;
  if (
    !ids.length ||
    ids.length > BOOK_CARD_WINDOW ||
    deps.deadline - deadline < 600 ||
    !available() ||
    hasQueryAccounting(pool) ||
    pool.waitingCount > 0 ||
    pool.totalCount - pool.idleCount >= (pool.options.max ?? 10) - 1
  )
    return;
  // Only the Books Zone preview samples. Search reads the admitted Books and Editions together.
  const width = bookCardDetails.kind === 'preview' ? Math.min(BOOK_TOPIC_SAMPLE_SIZE, ids.length) : ids.length;
  const selected =
    width === ids.length
      ? ids
      : Array.from({ length: width }, (_, index) => ids[Math.floor((index * ids.length) / width)]!);
  try {
    const result = await readListPresentationFacts({ ...deps, deadline, coLocatedHomes: true }, selected, {
      ...(languages.length ? { languages } : {}),
      bookCardDetails,
    });
    if (Date.now() < deadline && available()) return result;
  } catch (error) {
    if (classifyUnavailability(error)) return;
    if (
      error instanceof ProblemError &&
      ['semantic_not_ready', 'dependency_unavailable', 'deadline_exceeded', 'overloaded'].includes(error.code)
    )
      return;
    throw error;
  }
}

export function bookCardDetailsFor(
  topics: CopyWorkListPresentationResult | undefined,
  id: string,
  type: string,
  shown?: Readonly<Record<string, unknown>>,
): { bookTags?: CardItem[]; editionDetails?: EditionDetails } {
  const row = topics?.get(id);
  if (!row || row.id !== id) return {};
  if (type === 'bf:Instance') {
    const editionDetails: EditionDetails = {};
    for (const property of EDITION_CARD_PROPERTIES) {
      const item = row.facts[property]?.[0];
      if (item?.kind === 'item' && !shown?.[property]) editionDetails[property] = item;
    }
    return Object.keys(editionDetails).length ? { editionDetails } : {};
  }
  if (type !== 'schema:Book') return {};
  const tags = row.facts['schema:keywords']?.filter((fact): fact is CardItem => fact.kind === 'item');
  return tags?.length ? { bookTags: tags.slice(0, BOOK_TAG_LIMIT) } : {};
}

/** Discovery keeps the page provisional through its native close or the session's final publication check. */
export async function withDiscoveryBookDetails<Page extends DiscoveryPage | DiscoveryHttpPage>(
  page: Page,
  deps: CopyWorkListPresentationDependencies,
  release: ReleaseActivation,
  languages: readonly string[],
  filter: unknown,
  available: () => boolean,
): Promise<Page> {
  const ids = page.hits.flatMap(({ key, summary }) =>
    key.owner === 'semantic' &&
    (key.kind === 'schema:Book' || key.kind === 'bf:Instance') &&
    summary.kind === 'subject' &&
    summary.value.id === key.id &&
    summary.value.type === key.kind
      ? [key.id]
      : [],
  );
  if (!ids.length || ids.length > BOOK_CARD_WINDOW) return page;
  const preferred = directBookTagIds(filter === undefined ? undefined : parseDiscoveryFilter(filter))
    .filter((id) => routeOf(id) !== null)
    .slice(0, BOOK_TAG_LIMIT);
  const topics = await readBookCardDetails(deps, ids, languages, { ...release, kind: 'results', preferred }, available);
  if (!topics) return page;
  return {
    ...page,
    hits: page.hits.map((hit) => {
      if (hit.key.owner !== 'semantic' || hit.summary.kind !== 'subject') return hit;
      const details = bookCardDetailsFor(topics, hit.key.id, hit.key.kind, 'facts' in hit ? hit.facts : undefined);
      return details.bookTags || details.editionDetails ? { ...hit, ...details } : hit;
    }),
  };
}
