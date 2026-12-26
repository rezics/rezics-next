import type { KernelClient } from '@rezics/client';
import {
  PAGE_GLOBAL_CONTEXT,
  planReads,
  parseTypeDirectoryFrame,
  type TypeDirectoryFrame,
  platformRegistry,
  type CompositionDocument,
  type PageContinuation,
  type SubjectReviewQuery,
  type SubjectThreadSort,
  type SubjectOverviewAddress,
  type SubjectOverviewAddressRequest,
  type View,
} from '@rezics/composition';
import { requestLanguages } from '../../kernel/languages';
import { cataloguePageBody, PageReadError, pageReadError, type NativePageBody } from './page-read-failure';
import { assertSubjectPageReadActive, type SubjectPageReadLifetime } from './subject-page-read-lifetime';
import { accountOf } from './account-profile-reading';
import { readTermsPageAuthority, selectSubjectPageProfiles } from './subject-page-composition';
import { pageContext, type SubjectPageData } from './page-model';
import { subjectBody } from './subject-read';
import { isRecord } from './shared';

export { PageReadError, pageReadError } from './page-read-failure';

const subjectIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** A selector is an intent. Bind every successful Subject leaf to the returned population. */
function checkRealmReading(page: SubjectPageData, realm: string, id: string) {
  const context = page.context;
  const population = context?.population;
  if (
    page.subject !== id ||
    !context ||
    !subjectIdPattern.test(context.id) ||
    (population?.kind === 'global'
      ? context.id !== PAGE_GLOBAL_CONTEXT
      : population?.kind !== 'realm' || population.id !== realm || !population.title?.trim())
  )
    throw new PageReadError('dependency_unavailable', 503);
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  for (const [key, read] of Object.entries(plan.reads)) {
    const result = page.reads[key];
    if (read.kind !== 'subject' || read.id !== id || result?.status !== 200) continue;
    const body = result.body;
    if (!isRecord(body) || !isRecord(body.subject) || body.subject.id !== id || body.subject.context !== context.id)
      throw new PageReadError('dependency_unavailable', 503);
  }
}

export type SubjectPageLoad =
  | { kind: 'missing' }
  | { kind: 'redirect'; id: string; target?: 'account' }
  | {
      kind: 'page';
      page: SubjectPageData;
      overviewAddress?: SubjectOverviewAddress;
      overviewTypeFrame?: TypeDirectoryFrame | null;
    };

type SubjectPageOptions = {
  realm?: string | undefined;
  board?: string | undefined;
  sort?: SubjectThreadSort | undefined;
  reviewQuery?: SubjectReviewQuery | undefined;
  continuation?: PageContinuation | undefined;
  stream?: string | undefined;
  authorization?: string | undefined;
  signal?: SubjectPageReadLifetime | undefined;
  includeTermsAuthority?: boolean;
};
type SubjectOverviewLoad = SubjectPageLoad | { kind: 'address'; overviewAddress: SubjectOverviewAddress };

export function loadSubjectPage(
  client: KernelClient,
  id: string,
  view: undefined,
  locale: string,
  options: SubjectPageOptions & { overviewAddress: SubjectOverviewAddressRequest },
): Promise<SubjectOverviewLoad>;
export function loadSubjectPage(
  client: KernelClient,
  id: string,
  view?: View,
  locale?: string,
  options?: SubjectPageOptions,
): Promise<SubjectPageLoad>;
/** One pages.read carries the overview or the named view and optional canonical address. */
export async function loadSubjectPage(
  client: KernelClient,
  id: string,
  view?: View,
  locale = 'en',
  options: SubjectPageOptions & { overviewAddress?: SubjectOverviewAddressRequest } = {},
): Promise<SubjectOverviewLoad> {
  assertSubjectPageReadActive(options.signal);
  if (!subjectIdPattern.test(id)) return { kind: 'missing' };
  let result: Awaited<ReturnType<typeof client.pages.$read.post>>;
  try {
    result = await client.pages.$read.post(
      {
        target: {
          subject: id,
          ...(view ? { view } : {}),
          ...(options.realm ? { realm: options.realm } : {}),
          ...(options.board ? { board: options.board } : {}),
          ...(options.sort ? { sort: options.sort } : {}),
          ...(options.reviewQuery ? { reviewQuery: options.reviewQuery } : {}),
        },
        ...(options.continuation ? { continuation: options.continuation } : {}),
        ...(options.stream ? { stream: options.stream } : {}),
        ...(options.overviewAddress ? { overviewAddress: options.overviewAddress } : {}),
        languages: requestLanguages(locale),
      },
      {
        fetch: { redirect: 'manual', ...(options.signal ? { signal: options.signal } : {}) },
        ...(options.authorization ? { headers: { authorization: options.authorization } } : {}),
      },
    );
  } catch (error) {
    assertSubjectPageReadActive(options.signal);
    if (error instanceof TypeError) throw new PageReadError('dependency_unavailable', 503, '1');
    throw error;
  }
  assertSubjectPageReadActive(options.signal);
  if (result.status === 404) return { kind: 'missing' };
  if (result.status === 308) {
    const body = result.data ?? result.error?.value;
    // A merged subject names its survivor id; a moved account names its handle.
    if (isRecord(body) && 'redirect' in body && isRecord(body.redirect) && typeof body.redirect.to === 'string')
      return subjectIdPattern.test(body.redirect.to)
        ? { kind: 'redirect', id: body.redirect.to }
        : { kind: 'redirect', id: body.redirect.to, target: 'account' };
  }
  if (result.status === 200 && result.data) {
    const data: unknown = result.data;
    let overviewAddress: SubjectOverviewAddress | undefined;
    if (options.overviewAddress && isRecord(data) && isRecord(data.overviewAddress)) {
      const { id: canonicalId, labels, originalLanguage } = data.overviewAddress;
      if (
        typeof canonicalId !== 'string' ||
        !subjectIdPattern.test(canonicalId) ||
        !isRecord(labels) ||
        Object.values(labels).some((value) => typeof value !== 'string') ||
        (originalLanguage !== undefined && typeof originalLanguage !== 'string')
      )
        throw new PageReadError('dependency_unavailable', 503);
      overviewAddress = {
        id: canonicalId,
        labels: labels as Record<string, string>,
        ...(originalLanguage === undefined ? {} : { originalLanguage }),
      };
      if (!Object.hasOwn(data, 'reads')) return { kind: 'address', overviewAddress };
    }
    const native = result.data as NativePageBody;
    if (overviewAddress && (native.subject !== id || overviewAddress.id !== id))
      throw new PageReadError('dependency_unavailable', 503);
    if (typeof native.account === 'string') {
      const raw = {
        ...cataloguePageBody(native),
        account: { id: native.account, handle: '' },
      } as SubjectPageData;
      const reads = planReads(platformRegistry, raw.document as CompositionDocument, pageContext(raw)).reads;
      for (const [key, read] of Object.entries(reads)) {
        if (read.kind !== 'account' || raw.reads[key]?.status !== 200) continue;
        // Account descriptors select by handle, which this envelope does not carry.
        // The native profile's immutable ID binds the planned slot to the admitted account.
        const profile = accountOf(raw.reads[key]?.body);
        if (profile?.id === native.account && subjectIdPattern.test(profile.id) && profile.handle)
          return { kind: 'redirect', id: profile.handle, target: 'account' };
      }
      // An absent, handleless or foreign profile supplies no admitted public @ address.
      const catalogue = cataloguePageBody(native);
      if (catalogue.subject !== id) throw new PageReadError('dependency_unavailable', 503);
      if (options.realm) checkRealmReading(catalogue as SubjectPageData, options.realm, id);
      return {
        kind: 'page',
        page: {
          ...catalogue,
          subject: id,
          ...(options.realm ? { requestedRealm: options.realm } : {}),
          ...(options.board ? { board: options.board, requestedBoard: options.board } : {}),
        },
      };
    }
    const survivor = native.subject;
    if (typeof survivor === 'string' && survivor !== id) return { kind: 'redirect', id: survivor };
    const page = cataloguePageBody(native);
    if (options.realm) checkRealmReading(page as SubjectPageData, options.realm, id);
    const rawFrame = overviewAddress && isRecord(data) ? data.overviewTypeFrame : undefined;
    const overviewTypeFrame = rawFrame === null ? null : parseTypeDirectoryFrame(rawFrame, 'schema:Book');
    // Read the existing mounted Terms authority resource once, alongside this page reading.
    // An advice outage must never fail or conceal the admitted public page.
    const currentPage = page as SubjectPageData;
    const reading = options.includeTermsAuthority === false ? undefined : subjectBody(currentPage);
    const eligible =
      reading &&
      currentPage.catalogue?.state === 'released' &&
      selectSubjectPageProfiles({
        type: reading.subject.type,
        definitions: currentPage.catalogue.definitions,
      }).releasedWorkNames;
    let termsAuthority;
    if (eligible) {
      assertSubjectPageReadActive(options.signal);
      termsAuthority = await readTermsPageAuthority(
        client,
        options.authorization ? 'signed-in' : 'signed-out',
        options.authorization,
        options.signal,
      );
      assertSubjectPageReadActive(options.signal);
    }
    return {
      kind: 'page',
      ...(overviewAddress ? { overviewAddress } : {}),
      ...(overviewTypeFrame === undefined ? {} : { overviewTypeFrame }),
      page: {
        ...page,
        subject: page.subject ?? null,
        ...(view ? { requestedView: view } : {}),
        ...(options.realm ? { requestedRealm: options.realm } : {}),
        ...(options.board ? { board: options.board, requestedBoard: options.board } : {}),
        ...(options.sort ? { sort: options.sort } : {}),
        ...(options.reviewQuery ? { reviewQuery: options.reviewQuery } : {}),
        ...(termsAuthority ? { termsAuthority } : {}),
      },
    };
  }
  throw pageReadError(result.error?.value ?? result.data, result.status, result.headers);
}
