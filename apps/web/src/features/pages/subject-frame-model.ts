import type { KernelClient } from '@rezics/client';
import { quotationSource } from '@rezics/definitions/contract';
import {
  literaryReaderType,
  planReads,
  platformRegistry,
  walkStructuralContent,
  type CompositionDocument,
  type SubjectReviewQuery,
  type SubjectThreadSort,
  type View,
} from '@rezics/composition';
import type { SubjectSummary } from '../../media/summary';
import { isMangaReaderType } from '../catalogue/manga-reader/types';
import { subjectIdentityFrame, type SubjectFrameData } from './subject-identity-frame';
import { subjectRead } from './subject-read';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/index';
import { assertSamePageContext } from './context-subject';
import { pageContext, type SubjectPageData } from './page-model';
import { assertSubjectPageReadActive, type SubjectPageReadLifetime } from './subject-page-read-lifetime';
import { readSparseWindows } from '../../search/read-sparse-windows';
import { SUBJECT_VIEW_CURSOR_LIMIT } from './view-cursor';
import { collectionListValue } from './collection-list-value';
import { loadSubjectPage, PageReadError, type SubjectPageLoad } from './subject-page-load';
import { isRecord } from './reading-values';

/** The frame of a view page, from the overview read the view already makes. */
export function subjectFrame(overview: SubjectPageData, locale: string): SubjectFrameData | undefined {
  const read = subjectRead(overview);
  if (!read) return;
  const summary = isRecord(read.body.summary) ? (read.body.summary as unknown as SubjectSummary) : null;
  const context = overview.context?.id ?? read.subject.context;
  const catalogueSubject = !overview.account && !read.body.account;
  const vocabulary =
    catalogueSubject &&
    context === read.subject.context &&
    subjectCatalogueTagDefinitions(read.subject, overview.catalogue);
  return {
    ...subjectIdentityFrame(read.subject, summary, locale),
    allowLike: catalogueSubject,
    context,
    ...(vocabulary && quotationSource(vocabulary, read.subject.type) ? { quotationSource: true as const } : {}),
  };
}

export type ViewPagesLoad =
  | { kind: 'missing' }
  | { kind: 'redirect'; id: string; target?: 'account' }
  | { kind: 'page'; page: SubjectPageData; overview: SubjectPageData; next?: string; node?: string };

function validNext(value: unknown) {
  return typeof value === 'string' && value.length <= SUBJECT_VIEW_CURSOR_LIMIT ? value : null;
}

function planFor(page: SubjectPageData) {
  return planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
}

/** Keep one overview. A selected list may replace empty native windows before the view becomes visible. */
export async function loadViewPages(
  client: KernelClient,
  id: string,
  view: View,
  locale = 'en',
  cursor?: string,
  options: {
    realm?: string | undefined;
    board?: string | undefined;
    sort?: SubjectThreadSort | undefined;
    reviewQuery?: SubjectReviewQuery | undefined;
    node?: string | undefined;
    authorization?: string | undefined;
    signal?: SubjectPageReadLifetime | undefined;
    overview?: SubjectPageData | undefined;
  } = {},
): Promise<ViewPagesLoad> {
  assertSubjectPageReadActive(options.signal);
  // Resolve a node from the current template; the continued request independently resolves and guards it again.
  const first = await loadSubjectPage(client, id, view, locale, {
    ...options,
    // Collections use their owner endpoint. They are not native composition cursors.
    ...(options.node && view !== 'lists' ? { stream: options.node } : {}),
    ...(cursor !== undefined && options.node && view !== 'lists'
      ? { continuation: { node: options.node, cursor } }
      : {}),
  });
  assertSubjectPageReadActive(options.signal);
  if (first.kind !== 'page') return first;
  const plan = planFor(first.page);
  const selectedNode = options.node ?? first.page.streams?.selected;
  const primary = Object.entries(plan.nodes).find(([node, key]) => {
    const read = plan.reads[key];
    return (
      (!selectedNode || selectedNode === node) &&
      (read?.kind === 'links' ||
        read?.kind === 'relations' ||
        read?.kind === 'relatedWorks' ||
        read?.kind === 'subjectThreads' ||
        read?.kind === 'collections')
    );
  });
  let result = first;
  if ((cursor !== undefined || options.node) && !primary && view === 'lists') return { kind: 'missing' };
  const read = primary && plan.reads[primary[1]];
  const paged =
    primary &&
    Array.from(walkStructuralContent(platformRegistry, first.page.document.content)).some(
      (node) => node.props.id === primary[0] && node.props.paged === true,
    );
  const requestedStream =
    !!selectedNode ||
    Object.values(plan.reads).filter(
      (item) =>
        item.kind === 'links' ||
        item.kind === 'relations' ||
        item.kind === 'collections' ||
        item.kind === 'relatedWorks' ||
        item.kind === 'subjectThreads',
    ).length === 1;
  const signal = options.signal ?? new AbortController().signal;
  if (primary && read?.kind === 'collections' && view === 'lists') {
    const section = first.page.reads[primary[1]];
    const global = first.page.context?.population.kind !== 'realm';
    if (cursor && !global) throw new PageReadError('dependency_unavailable', 503);
    if (cursor && !section) return { kind: 'missing' };
    if (section && (cursor || (global && requestedStream && paged))) {
      const turn = await readSparseWindows<typeof section>({
        cursor: cursor ?? null,
        signal,
        read: async (position) => {
          if (position === null) return section;
          const response = await client.subjects({ id }).collections.get({
            query: { limit: read.limit, cursor: position },
            ...(options.authorization ? { headers: { authorization: options.authorization } } : {}),
            fetch: { signal },
          });
          return { status: response.status, body: response.error ? {} : response.data };
        },
        next: (reply) => {
          if (!requestedStream || !paged || reply.status !== 200) return null;
          const items = collectionListValue(reply.body);
          return items && !items.collections.length ? validNext(items.next) : null;
        },
      });
      if (turn.value.status === 400 && cursor && turn.reads === 1) return { kind: 'missing' };
      first.page.reads[primary[1]] = turn.reason === 'cycle' ? { status: 409, body: {} } : turn.value;
    }
  } else if (cursor !== undefined && !options.node) {
    if (!primary) return { kind: 'missing' };
    let continued: SubjectPageLoad;
    try {
      continued = await loadSubjectPage(client, id, view, locale, {
        ...options,
        stream: primary[0],
        continuation: { node: primary[0], cursor },
      });
    } catch (error) {
      if (error instanceof PageReadError && error.status === 400) return { kind: 'missing' };
      throw error;
    }
    assertSubjectPageReadActive(options.signal);
    if (continued.kind !== 'page') return continued;
    assertSamePageContext(first.page, continued.page);
    result = continued;
  }
  // General paged relationships own their own visible continuation and evidence-return guards.
  // The literary and manga readers consume the composed window directly.
  const catalogue = first.page.catalogue;
  const bookStream =
    catalogue?.state === 'released' &&
    (view === 'contents' || view === 'editions') &&
    !first.page.account &&
    (literaryReaderType(catalogue.type, catalogue.definitions?.types[catalogue.type]?.bases) ||
      isMangaReaderType(catalogue.type));
  if (bookStream && primary && paged && requestedStream && (read?.kind === 'links' || read?.kind === 'relations')) {
    const node = primary[0];
    const activeStream = (page: SubjectPageData) => {
      assertSamePageContext(first.page, page);
      const plan = planFor(page);
      const key = plan.nodes[node];
      const active = key ? plan.reads[key] : undefined;
      if (
        !key ||
        !active ||
        active.kind !== read.kind ||
        active.id !== read.id ||
        active.property !== read.property ||
        active.context !== read.context ||
        active.limit !== read.limit ||
        active.filter !== read.filter ||
        active.type !== read.type ||
        page.profile !== first.page.profile ||
        page.template.key !== first.page.template.key ||
        page.template.scope !== first.page.template.scope ||
        page.catalogue?.digest !== first.page.catalogue?.digest
      )
        throw new PageReadError('dependency_unavailable', 503);
      const released =
        page.catalogue?.state === 'released' &&
        page.catalogue.type === catalogue.type &&
        page.catalogue.directions?.some(
          (direction) =>
            direction.property === read.property &&
            direction.direction === (read.kind === 'links' ? 'inverse' : 'forward') &&
            direction.state === 'admitted' &&
            direction.release === catalogue.digest,
        );
      return { key, reply: released ? page.reads[key] : undefined };
    };
    const requested = cursor ?? null;
    const turn = await readSparseWindows<SubjectPageLoad>({
      cursor: requested,
      signal,
      read: async (position) => {
        if (position === requested || !position) return result;
        const continued = await loadSubjectPage(client, id, view, locale, {
          ...options,
          signal,
          stream: node,
          continuation: { node, cursor: position },
        });
        if (
          continued.kind === 'page' &&
          (continued.page.continuation?.node !== node || continued.page.continuation.cursor !== position)
        )
          throw new PageReadError('dependency_unavailable', 503);
        return continued;
      },
      next: (value) => {
        if (value.kind !== 'page') return null;
        const { reply } = activeStream(value.page);
        if (reply?.status !== 200 || !isRecord(reply.body)) return null;
        const rows = reply.body[read.kind];
        if (
          !Array.isArray(rows) ||
          rows.length ||
          (isRecord(reply.body.freshness) && reply.body.freshness.caught_up === false)
        )
          return null;
        return validNext(reply.body.next);
      },
    });
    if (turn.value.kind !== 'page') return turn.value;
    result = turn.value;
    if (turn.reason === 'cycle') result.page.reads[activeStream(result.page).key] = { status: 409, body: {} };
  }
  assertSubjectPageReadActive(options.signal);
  const overview = options.overview
    ? { kind: 'page' as const, page: options.overview }
    : await loadSubjectPage(client, id, undefined, locale, { ...options, sort: undefined, reviewQuery: undefined });
  assertSubjectPageReadActive(options.signal);
  if (overview.kind !== 'page') return overview;
  assertSamePageContext(result.page, overview.page);
  const currentPlan = planFor(result.page);
  const key = primary ? currentPlan.nodes[primary[0]] : undefined;
  const body = key ? result.page.reads[key]?.body : undefined;
  const groupCount = Object.values(currentPlan.reads).filter(
    (read) => read.kind === 'links' || read.kind === 'relations' || read.kind === 'subjectThreads',
  ).length;
  const next =
    key &&
    currentPlan.reads[key]?.kind !== 'subjectThreads' &&
    groupCount <= 1 &&
    isRecord(body) &&
    typeof body.next === 'string'
      ? body.next
      : undefined;
  return {
    kind: 'page',
    page: result.page,
    overview: overview.page,
    ...(next ? { next } : {}),
    ...(primary && read?.kind !== 'collections' ? { node: primary[0] } : {}),
  };
}
