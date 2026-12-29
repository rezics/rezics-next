import type { KernelClient } from '@rezics/client';
import { quotationSource } from '@rezics/definitions/contract';
import {
  planReads,
  platformRegistry,
  type CompositionDocument,
  type SubjectReviewQuery,
  type SubjectThreadSort,
  type View,
} from '@rezics/composition';
import type { SubjectSummary } from '../../media/summary';
import { subjectIdentityFrame, type SubjectFrameData } from './subject-identity-frame';
import { subjectRead } from './subject-read';
import { subjectCatalogueTagDefinitions } from './subject-catalogue-metadata/index';
import { assertSamePageContext } from './context-subject';
import { pageContext, type SubjectPageData } from './page-model';
import { assertSubjectPageReadActive, type SubjectPageReadLifetime } from './subject-page-read-lifetime';
import { loadSubjectPage, PageReadError } from './subject-page-load';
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

/** One view read and one overview read, whose previews give the tab bar its counts and the frame its subject. */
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
    ...(options.node ? { stream: options.node } : {}),
    ...(cursor !== undefined && options.node ? { continuation: { node: options.node, cursor } } : {}),
  });
  assertSubjectPageReadActive(options.signal);
  if (first.kind !== 'page') return first;
  const plan = planReads(platformRegistry, first.page.document as CompositionDocument, pageContext(first.page));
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
  if (cursor !== undefined && !options.node) {
    if (!primary) return { kind: 'missing' };
    const primaryRead = plan.reads[primary[1]];
    if (primaryRead?.kind === 'collections') {
      if (first.page.context?.population.kind === 'realm') throw new PageReadError('dependency_unavailable', 503);
      assertSubjectPageReadActive(options.signal);
      const response = await client.subjects({ id }).collections.get({
        query: { limit: primaryRead.limit, cursor },
        ...(options.authorization ? { headers: { authorization: options.authorization } } : {}),
        ...(options.signal ? { fetch: { signal: options.signal } } : {}),
      });
      assertSubjectPageReadActive(options.signal);
      if (response.status === 400) return { kind: 'missing' };
      first.page.reads[primary[1]] = { status: response.status, body: response.error ? {} : response.data };
    } else {
      let continued: Awaited<ReturnType<typeof loadSubjectPage>>;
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
  }
  assertSubjectPageReadActive(options.signal);
  const overview = options.overview
    ? { kind: 'page' as const, page: options.overview }
    : await loadSubjectPage(client, id, undefined, locale, { ...options, sort: undefined, reviewQuery: undefined });
  assertSubjectPageReadActive(options.signal);
  if (overview.kind !== 'page') return overview;
  assertSamePageContext(result.page, overview.page);
  const currentPlan = planReads(
    platformRegistry,
    result.page.document as CompositionDocument,
    pageContext(result.page),
  );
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
    ...(primary && currentPlan.reads[primary[1]]?.kind !== 'collections' ? { node: primary[0] } : {}),
  };
}
