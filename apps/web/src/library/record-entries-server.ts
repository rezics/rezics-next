import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { kernelClient, requestLocale } from '../kernel/client';
import type { SessionEnv } from '../session/client';
import { prepareSession, sessionSubject, viewerCredential } from '../session/request';
import { nameSubjectTypes, readRelease } from '../subject/definitions';
import { libraryAnyStateLabel, libraryStateLabel, shelfFilterLabels } from './profiles';
import { libraryEntryStateWrite } from './shelf/shelf-params';
import type { AudienceSelection } from './record-links';
import type { RecordAudience } from './record-audience';
import { subjectOf, type LibrarySubject } from './subject-summary';

export const accountPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$(?![\s\S])/i;
type RequestInput = {
  scope: 'tracked' | 'everything';
  audience: AudienceSelection;
  accountId?: string;
  viewer: string | null;
  state?: string;
  profileId?: string;
  cursor?: string;
};
export type RecordRow = {
  subject: LibrarySubject | null;
  subjectId: string;
  audience: RecordAudience;
  state: string | null;
  label: string | null;
  revision?: number;
  incarnationId?: string | null;
};
type Result = { states: [string, string][]; records: RecordRow[]; next: string | null; stateLabel: string | null };
function validate(input: RequestInput) {
  if (
    !input ||
    !['everything', 'tracked'].includes(input.scope) ||
    !['all', 'public', 'private'].includes(input.audience) ||
    (input.accountId !== undefined &&
      (typeof input.accountId !== 'string' || !accountPattern.test(input.accountId) || input.audience !== 'public')) ||
    (input.viewer !== null && (typeof input.viewer !== 'string' || !accountPattern.test(input.viewer))) ||
    (input.state !== undefined &&
      (input.scope !== 'tracked' || typeof input.state !== 'string' || !libraryEntryStateWrite(input.state))) ||
    (input.profileId !== undefined &&
      (!input.state || typeof input.profileId !== 'string' || !input.profileId || input.profileId.length > 256)) ||
    (input.cursor !== undefined && (typeof input.cursor !== 'string' || !input.cursor || input.cursor.length > 4096))
  )
    throw new Error('Invalid Library record selection');
  return input;
}
export const loadRecordEntries = createServerFn({ method: 'GET' })
  .validator(validate)
  .handler(async ({ data }): Promise<Result> => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    if (await prepareSession(request, env as Partial<SessionEnv>)) throw new Error('Library reader changed');
    const authorization = viewerCredential(request);
    if ((sessionSubject(request) ?? null) !== data.viewer || (!data.accountId && (!authorization || !data.viewer)))
      throw new Error('Library reader changed');
    const locale = requestLocale(request) ?? 'en';
    const client = kernelClient(locale);
    const query = {
      scope: data.scope,
      ...(data.cursor ? { cursor: data.cursor } : {}),
      ...(data.state ? { state: data.state } : {}),
      ...(data.profileId ? { profileId: data.profileId } : {}),
    };
    const options = {
      headers: !data.accountId && authorization ? { authorization } : {},
      fetch: { signal: request.signal, cache: 'no-store' as const, redirect: 'manual' as const },
    };
    const result = data.accountId
      ? await client.accounts({ accountId: data.accountId }).libraryRecords.get({ ...options, query })
      : await client.libraryRecords.get({
          ...options,
          query: { ...query, ...(data.audience === 'all' ? {} : { audience: data.audience }) },
        });
    if (result.error || !result.data) throw new Error('Library records unavailable');
    const release = await readRelease().catch(() => null);
    const records: RecordRow[] = result.data.records.map((row) => {
      if (
        (data.audience !== 'all' && row.audience !== data.audience) ||
        (data.accountId && (!row.subject || !row.state || 'revision' in row || 'incarnationId' in row))
      )
        throw new Error('Mismatched Library audience');
      const item = row.subject;
      const subject = subjectOf(item);
      return {
        subject,
        subjectId: row.subjectId,
        state: row.state,
        audience: row.audience,
        label:
          row.state && release && item
            ? (libraryStateLabel(release, item.type, row.state, locale)?.text ?? null)
            : null,
        ...(!data.accountId && 'revision' in row && row.revision !== undefined
          ? { revision: row.revision, incarnationId: row.incarnationId ?? null }
          : {}),
      };
    });
    await nameSubjectTypes(
      records.map((row) => row.subject),
      locale,
    );
    return {
      states: release ? Object.entries(shelfFilterLabels(release, undefined, locale)) : [],
      records,
      next: result.data.next,
      stateLabel:
        data.state && release
          ? (libraryAnyStateLabel(release, data.state, locale, data.profileId)?.text ?? null)
          : null,
    };
  });

async function recordOwnerHandle(accountId: string, signal: AbortSignal) {
  const { accountOf } = await import('../features/pages/account-profile-reading');
  const { isCanonicalPublicHandle } = await import('../accounts/public-profile/handle');
  const result = await kernelClient().accounts.get({
    query: { ids: accountId },
    fetch: { signal, cache: 'no-store', redirect: 'manual' },
  });
  if (result.error || result.status !== 200) return null;
  const account = accountOf(result.data);
  if (account?.id !== accountId || account.movedTo || !isCanonicalPublicHandle(account.handle)) return null;
  return account.publicViews.collections ? account.handle : null;
}

/** Resolve the link from the account ID. Never trust a caller-supplied handle or label. */
export const loadRecordOwner = createServerFn({ method: 'GET' })
  .validator((input: { accountId: string }) => {
    if (typeof input?.accountId !== 'string' || !accountPattern.test(input.accountId))
      throw new Error('Invalid record owner');
    return { accountId: input.accountId };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    return recordOwnerHandle(data.accountId, getRequest().signal);
  });

/** Only the follower can distinguish their own disabled switch from an unavailable profile here. */
export const readMyProfileCollections = createServerFn({ method: 'GET' })
  .validator((subject: string) => {
    if (typeof subject !== 'string' || !accountPattern.test(subject)) throw new Error('Invalid record owner');
    return subject;
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = new Request(getRequest());
    if (await prepareSession(request, env, { refresh: false })) return null;
    if (!viewerCredential(request) || sessionSubject(request) !== data) return null;
    // The ID lookup only establishes the current handle. Publication comes from the profile itself.
    const handle = await recordOwnerHandle(data, request.signal);
    if (!handle) return null;
    const result = await kernelClient().accounts.get({
      query: { handle },
      fetch: { signal: request.signal, cache: 'no-store', redirect: 'manual' },
    });
    if (result.error || result.status !== 200) return null;
    const profile = result.data.accounts[0];
    if (
      !profile ||
      !('publicViews' in profile) ||
      profile.id !== data ||
      profile.state !== 'active' ||
      profile.handle !== handle ||
      profile.movedTo
    )
      return null;
    const collections = profile.publicViews?.collections;
    return typeof collections === 'boolean' ? collections : null;
  });
