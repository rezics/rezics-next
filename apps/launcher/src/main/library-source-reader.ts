import { createKernelClient } from '@rezics/client';
import { localeChain, pickText } from '@rezics/composition';
import { rezicsSubjectIdPattern } from '@rezics/launcher-contract';
import { createRezicsLibraryReader } from '@rezics/launcher-core';
import type { LibrarySource, SourceChoice, SourceDirectory, SourcePage, SourceProblem } from '../shared/library-cloud';
import { typedShelves } from '../shared/library-cloud';
import type { CloudContext } from './cloud-context';

type Session = { accountId: string; signal: AbortSignal };
const limit = 24;

function problem(status: number): SourceProblem {
  switch (status) {
    case 401:
      return 'revoked';
    case 403:
      return 'denied';
    case 404:
      return 'missing';
    case 202:
      return 'preparing';
    case 400:
    case 409:
      return 'stale';
    default:
      return 'unavailable';
  }
}

function unavailable(source: LibrarySource, problem: SourceProblem): SourceChoice {
  const title = typedShelves.find((item) => item.source.id === source.id)?.title ?? source.id;
  return { source, title, problem };
}

function label(value: unknown, token: string) {
  return typeof value === 'string' && value.trim() && !value.includes(token) ? value.slice(0, 512) : null;
}

function nextCursor(value: unknown, token: string) {
  if (value === null) return null;
  if (
    typeof value !== 'string' ||
    !value.trim() ||
    value.length > 4096 ||
    /[\u0000-\u001f\u007f]/u.test(value) ||
    value.includes(token)
  )
    throw new Error('Invalid continuation.');
  return value;
}

function collectionChoice(row: unknown, accountId: string, locale: string, token: string): SourceChoice {
  if (
    !row ||
    typeof row !== 'object' ||
    !('id' in row) ||
    typeof row.id !== 'string' ||
    !rezicsSubjectIdPattern.test(row.id) ||
    !('curatorAccountId' in row) ||
    row.curatorAccountId !== accountId ||
    !('membershipKind' in row) ||
    (row.membershipKind !== 'curated' && row.membershipKind !== 'dynamic')
  )
    throw new Error('Invalid Collection.');
  let title = 'title' in row ? label(row.title, token) : null;
  if (!title && 'builtinLabels' in row && row.builtinLabels && typeof row.builtinLabels === 'object') {
    const labels = Object.fromEntries(Object.entries(row.builtinLabels).filter(([, value]) => label(value, token)));
    title = label(pickText(labels, locale).text, token);
  }
  if (!title && 'builtinKind' in row) {
    if (row.builtinKind === 'everything') title = 'Everything';
    if (row.builtinKind === 'liked') title = 'Liked';
  }
  return {
    source: { kind: 'collection', id: row.id.toLowerCase() },
    title: title ?? row.id,
    membership: row.membershipKind,
  };
}

function entry(row: unknown, token: string) {
  if (
    !row ||
    typeof row !== 'object' ||
    !('subjectId' in row) ||
    typeof row.subjectId !== 'string' ||
    !rezicsSubjectIdPattern.test(row.subjectId)
  )
    throw new Error('Invalid Subject.');
  const subject = 'subject' in row ? row.subject : null;
  const title =
    subject && typeof subject === 'object' && 'id' in subject && subject.id === row.subjectId && 'label' in subject
      ? subject.label
      : null;
  return {
    subjectId: row.subjectId,
    title: label(title && typeof title === 'object' && 'value' in title ? title.value : title, token),
  };
}

// The device manager validates the paired issuer and resource before issuing a credential.
// Each operation uses a fresh client so its private read session cannot cross accounts.
export function sourceReader(ctx: CloudContext, session: Session, fetcher: typeof fetch) {
  async function access(scopes: string[]) {
    session.signal.throwIfAborted();
    const grant = await ctx.authorize(scopes).catch(() => null);
    if (!grant || grant.accountId !== session.accountId) return null;
    const signal = AbortSignal.any([session.signal, grant.signal, AbortSignal.timeout(15_000)]);
    signal.throwIfAborted();
    const headers = { authorization: 'Bearer ' + grant.token, 'accept-language': localeChain(ctx.locale).join(', ') };
    const client = createKernelClient(new URL(ctx.catalogUrl).origin, { headers, fetch: fetcher });
    return { client, token: grant.token, request: { signal, cache: 'no-store', redirect: 'error' } as const };
  }

  async function directory(cursor?: string): Promise<SourceDirectory> {
    try {
      const auth = await access(['collection:read']);
      if (!auth) return { status: 'denied' };
      const result = await auth.client.collections.get({
        query: {
          curatorAccountId: session.accountId,
          view: 'BASIC',
          ownerManagement: true,
          limit,
          ...(cursor && { cursor }),
        },
        fetch: auth.request,
      });
      auth.request.signal.throwIfAborted();
      if (result.status !== 200) return { status: problem(result.status) };
      const page = result.data;
      if (
        !page ||
        !('collections' in page) ||
        page.ownerManagement !== 'owner' ||
        page.ownerAccountId !== session.accountId ||
        !Array.isArray(page.collections) ||
        page.collections.length > limit
      )
        return { status: 'unavailable' };
      const choices = page.collections.map((row) => collectionChoice(row, session.accountId, ctx.locale, auth.token));
      return { status: 'ready', choices, next: nextCursor(page.next, auth.token) };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async function describe(source: LibrarySource): Promise<SourceChoice> {
    if (source.kind === 'shelf') return typedShelves.find((item) => item.source.id === source.id)!;
    try {
      const auth = await access(['collection:read']);
      if (!auth) return unavailable(source, 'denied');
      const result = await auth.client.collections({ collectionId: source.id }).get({
        query: { view: 'BASIC', ownerManagement: true },
        fetch: auth.request,
      });
      auth.request.signal.throwIfAborted();
      if (result.status !== 200) return unavailable(source, problem(result.status));
      if (!result.data || !('collection' in result.data)) return unavailable(source, 'unavailable');
      const choice = collectionChoice(result.data.collection, session.accountId, ctx.locale, auth.token);
      return choice.source.id === source.id ? choice : unavailable(source, 'unavailable');
    } catch {
      return unavailable(source, 'unavailable');
    }
  }

  async function page(source: LibrarySource, cursor?: string): Promise<SourcePage> {
    const failed = (reason: SourceProblem): SourcePage => ({
      choice: unavailable(source, reason),
      entries: [],
      metadataUnavailable: false,
      next: null,
    });
    const choice = await describe(source);
    if (choice.problem) return failed(choice.problem);
    try {
      if (source.kind === 'shelf') {
        const auth = await access(['library_entry:list', 'progress_session:list']);
        if (!auth) return failed('denied');
        // Both kinds use the same live installation index in the renderer.
        const read = createRezicsLibraryReader(
          ctx.catalogUrl,
          async () => [],
          () => auth.token,
          ctx.locale,
          fetcher,
        );
        const result = await read({ kind: source.id, ...(cursor && { cursor }) }, auth.request.signal);
        if (result.status === 'authorization-required') return failed('revoked');
        if (result.status === 'denied') return failed('denied');
        if (result.status === 'stale-cursor') return failed('stale');
        if (result.status !== 'ready' || result.entries.length > limit) return failed('unavailable');
        return {
          choice,
          next: nextCursor(result.next, auth.token),
          metadataUnavailable: !!result.metadataUnavailable,
          entries: result.entries.map(({ subjectId, title }) => ({ subjectId, title: label(title, auth.token) })),
        };
      }
      const auth = await access(['collection:read', 'subject:read']);
      if (!auth) return failed('denied');
      const read = (view: 'FULL' | 'BASIC') =>
        auth.client.collections({ collectionId: source.id }).members.get({
          query: { view, limit, ...(cursor && { cursor }) },
          fetch: auth.request,
        });
      const full = await read('FULL');
      const error = full.error?.value;
      const metadataUnavailable = !!(
        full.status === 503 &&
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'semantic_not_ready'
      );
      const response = metadataUnavailable ? await read('BASIC') : full;
      auth.request.signal.throwIfAborted();
      if (response.status !== 200) return failed(problem(response.status));
      const data = response.data;
      if (!data || !('members' in data) || !Array.isArray(data.members) || data.members.length > limit)
        return failed('unavailable');
      return {
        choice,
        next: nextCursor(data.next, auth.token),
        metadataUnavailable,
        entries: data.members.map((row) => entry(row, auth.token)),
      };
    } catch {
      return failed('unavailable');
    }
  }

  return { directory, describe, page };
}
