import type { KernelClient } from '@rezics/client';
import { planReads, platformRegistry, type CompositionDocument, type PageRead, type View } from '@rezics/composition';
import { requestLanguages } from '../../kernel/languages.ts';
import { parseRetryAfterDeadline } from '../../kernel/retry-after';
import { accountHref, canonicalRedirect } from '../../subject/subject-href';
import { accountOf, pageProfile, plannedAccountProfileSource, type AccountView } from './account-profile-reading';
export { pageProfile } from './account-profile-reading';
import { pageContext, type SubjectPageData } from './page-model';
import { isRecord } from './shared';

export class AgentReadError extends Error {
  constructor(
    message: string,
    public state: 'denied' | 'preparing' | 'unavailable',
    public retryAt?: number,
  ) {
    super(message);
  }
}

export type AgentPageLoad =
  | { kind: 'missing' }
  | {
      kind: 'page';
      page: SubjectPageData & {
        account: NonNullable<SubjectPageData['account']>;
        operator?: { id: string; handle: string | null; displayName: string | null };
      };
    };

type AccountListRead = Extract<PageRead, { kind: 'accountPosts' | 'accountThreads' | 'accountCollections' }>;

/** A bare cursor can identify only one distinct planned account list. */
function accountListEntry(reads: Record<string, PageRead>): [string, AccountListRead] {
  let entry: [string, AccountListRead] | undefined;
  for (const [key, read] of Object.entries(reads)) {
    if (read.kind !== 'accountPosts' && read.kind !== 'accountThreads' && read.kind !== 'accountCollections') continue;
    // Identical descriptors already share a key; different limits or kinds cannot share a continuation.
    if (entry) throw new AgentReadError('Ambiguous account list continuation', 'unavailable');
    entry = [key, read];
  }
  if (!entry) throw new AgentReadError('Account page has no list to continue', 'unavailable');
  return entry;
}

function problemError(value: unknown): Error {
  const code = isRecord(value) && typeof value.code === 'string' && value.code ? value.code : 'internal_error';
  return new AgentReadError(code, 'unavailable');
}

/** The address of an agent's page, or of one of its views. */
export function agentPath(locale: string, handle: string, view?: AccountView): string {
  return accountHref(locale, handle, view);
}

/** The owner lookup decides former-claim expiry and current account eligibility. */
export async function formerHandleRedirect(
  client: KernelClient,
  handle: string,
  locale: string,
  view?: AccountView,
  search = '',
) {
  const result = await client.accounts.get({ query: { handle } });
  if (result.status === 400 || result.status === 404) return undefined;
  if (result.status !== 200 || result.error) throw problemError(result.error?.value);
  const movedTo = accountOf(result.data)?.movedTo;
  return movedTo ? canonicalRedirect(agentPath(locale, movedTo, view), search, '', 302) : undefined;
}

/**
 * One `pages.read` of the agent's overview, or of the named view. The kernel resolves the account and the subject
 * it is, so the page is a subject page whichever agent it is. An unknown, reserved, deleted or invisible handle is
 * the same 404, and a handle the kernel refuses to read is the same missing page; neither echoes the handle.
 */
async function readAgentComposition(
  client: KernelClient,
  handle: string,
  view?: AccountView,
  locale = 'en',
): Promise<AgentPageLoad> {
  const result = await client.pages.$read.post({
    target: { account: handle, ...(view && view !== 'realms' ? { view } : {}) },
    languages: requestLanguages(locale),
  });
  if (result.status === 404 || result.status === 400) return { kind: 'missing' };
  if (result.status === 200 && result.data) {
    const data = result.data as unknown as Omit<SubjectPageData, 'subject' | 'account'> & {
      subject?: string;
      account?: string;
    };
    if (typeof data.account !== 'string') throw new Error('internal_error');
    const { account, subject, ...rest } = data;
    return { kind: 'page', page: { ...rest, subject: subject ?? null, account: { id: account, handle } } };
  }
  if (result.status === 401 || result.status === 403) throw new AgentReadError('denied', 'denied');
  const retryAt = parseRetryAfterDeadline(new Headers(result.headers).get('retry-after'), Date.now());
  const failure = result.error?.value;
  if (
    result.status === 202 ||
    (result.status === 503 && isRecord(failure) && failure.code === 'presentation_not_ready')
  )
    throw new AgentReadError('preparing', 'preparing', retryAt);
  throw new AgentReadError(problemError(failure).message, 'unavailable', retryAt);
}

export async function loadAgentPage(
  client: KernelClient,
  handle: string,
  view?: AccountView,
  locale = 'en',
): Promise<AgentPageLoad> {
  const result = await readAgentComposition(client, handle, view, locale);
  if (result.kind === 'missing') return result;
  const canonicalHandle = plannedAccountProfileSource(result.page)?.handle;
  if (typeof canonicalHandle !== 'string' || !canonicalHandle) {
    const { page } = result;
    const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
    for (const [key, read] of Object.entries(plan.reads)) {
      if (read.kind !== 'account') continue;
      const observation = page.reads[key];
      if (observation?.status === 401 || observation?.status === 403) throw new AgentReadError('denied', 'denied');
      if (observation?.status === 202)
        throw new AgentReadError(
          'preparing',
          'preparing',
          observation.retryAt ??
            parseRetryAfterDeadline(new Headers(observation.headers).get('retry-after'), Date.now()),
        );
    }
    throw new Error('Account page has no current handle');
  }
  return { kind: 'page', page: { ...result.page, account: { ...result.page.account, handle: canonicalHandle } } };
}

/** Bind a named composition to the canonical identity read by the overview of the same native account. */
export async function loadAgentPages(
  client: KernelClient,
  handle: string,
  view: View | undefined,
  locale: string,
): Promise<[AgentPageLoad, AgentPageLoad | undefined]> {
  const overview = loadAgentPage(client, handle, undefined, locale);
  if (!view) return [await overview, undefined];
  // A named wait must not mask a refused overview. Fail fast on either terminal failure.
  function keepWait(error: unknown) {
    if (error instanceof AgentReadError && error.state === 'preparing') return error;
    throw error;
  }
  const [named, canonical] = await Promise.all([
    readAgentComposition(client, handle, view, locale).catch(keepWait),
    overview.catch(keepWait),
  ]);
  if (canonical instanceof AgentReadError) {
    if (named instanceof AgentReadError && (named.retryAt ?? 0) > (canonical.retryAt ?? 0)) throw named;
    throw canonical;
  }
  if (canonical.kind === 'missing') return [canonical, canonical];
  if (named instanceof AgentReadError) throw named;
  if (named.kind === 'missing') return [named, canonical];
  if (named.page.account.id !== canonical.page.account.id)
    throw new AgentReadError('Account view belongs to another account', 'unavailable');
  return [{ kind: 'page', page: { ...named.page, account: canonical.page.account } }, canonical];
}

/**
 * Replace the planned list through its standalone route. The composition supplies the newest first page.
 * Oldest starts on the standalone route without a cursor. Both orders continue with a native cursor.
 * Without a list address, zero or multiple distinct account lists make the continuation unavailable.
 */
export async function continueAgentList(
  client: KernelClient,
  page: SubjectPageData & { account: NonNullable<SubjectPageData['account']> },
  cursor: string | undefined,
  oldest = false,
): Promise<SubjectPageData> {
  const plan = planReads(platformRegistry, page.document as CompositionDocument, pageContext(page));
  const [key, read] = accountListEntry(plan.reads);
  const accountId = page.account.id;
  const query = { ...(cursor ? { cursor } : {}), limit: read.limit };
  const authorQuery = { ...query, limit: String(query.limit), ...(oldest ? { order: 'oldest' as const } : {}) };
  const outcome =
    read.kind === 'accountPosts'
      ? await client.accounts({ accountId }).posts.get({ query: authorQuery })
      : read.kind === 'accountThreads'
        ? await client.accounts({ accountId }).threads.get({ query: { ...authorQuery, kind: read.threadKind } })
        : await client.accounts({ accountId }).collections.get({ query: { ...query, view: 'BASIC' } });
  const retryAt = parseRetryAfterDeadline(new Headers(outcome.headers).get('retry-after'), Date.now());
  return {
    ...page,
    reads: {
      ...page.reads,
      [key]: {
        status: outcome.status,
        body: outcome.data ?? outcome.error?.value ?? null,
        ...(retryAt === undefined ? {} : { retryAt }),
      },
    },
  };
}

/** The agent's name: its display name, else its handle. */
export function agentTitle(page: SubjectPageData): string {
  const profile = pageProfile(page);
  const handle = profile?.handle || page.account?.handle;
  return profile?.displayName || (handle ? `@${handle}` : '');
}
