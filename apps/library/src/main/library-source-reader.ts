import { createKernelClient } from '@rezics/client';
import { assetShelfTypes, isAssetShelf, kernelCatalogue } from '@rezics/client/distribution';
import { readCatalogueFiles } from '@rezics/distribution/catalogue';
import { localeChain, PAGE_GLOBAL_CONTEXT, pickText } from '@rezics/composition';
import { rezicsSubjectIdPattern, validPlatformTitle, videoGameType } from '@rezics/launcher-contract';
import { createRezicsLibraryReader, searchCatalogueSubjects } from '@rezics/launcher-core';
import type {
  AssetEntry,
  AssetPage,
  LibrarySource,
  OwnedPage,
  CataloguePage,
  SourceChoice,
  SourceDirectory,
  SourcePage,
  SourceProblem,
} from '../shared/library-cloud';
import { typedShelves } from '../shared/library-cloud';
import type { CloudContext } from './cloud-context';

type Session = { accountId: string; signal: AbortSignal };
const limit = 24;
const gameTypes = new Set([videoGameType, 'wd:Q20631656', 'wd:Q209163']);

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

export function searchPublicPlatforms(
  ctx: Pick<CloudContext, 'catalogUrl' | 'locale'>,
  text: unknown,
  lifetime: AbortSignal,
  cursor?: unknown,
  fetcher: typeof fetch = globalThis.fetch,
) {
  return publicChoices('platform', ctx, text, lifetime, fetcher, cursor);
}

export function searchPublicGames(
  ctx: Pick<CloudContext, 'catalogUrl' | 'locale'>,
  text: unknown,
  lifetime: AbortSignal,
  cursor?: unknown,
  fetcher: typeof fetch = globalThis.fetch,
) {
  return publicChoices('game', ctx, text, lifetime, fetcher, cursor);
}

async function publicChoices(
  scope: 'game' | 'platform',
  ctx: Pick<CloudContext, 'catalogUrl' | 'locale'>,
  text: unknown,
  lifetime: AbortSignal,
  fetcher: typeof fetch = globalThis.fetch,
  cursor?: unknown,
): Promise<CataloguePage> {
  const empty: CataloguePage = { matches: [], next: null };
  if (cursor !== undefined && typeof cursor !== 'string') throw new Error('Restart the catalogue search.');
  if (typeof text !== 'string' || text.length > 2048 || !text.trim() || /[\u0000-\u001f\u007f]/u.test(text))
    throw new Error('Enter a catalogue name or REZICS link.');
  const value = text.trim();
  const link = /^(?:\/|file:|https?:|[a-z][a-z+.-]*:\/\/)/i.test(value);
  let exact = rezicsSubjectIdPattern.test(value) ? value.toLowerCase() : undefined;
  if (link) {
    const url = URL.parse(value, 'https://rezics.com');
    const id = url?.pathname.match(/^\/(?:[a-z-]+\/)?(?:subjects|id)\/([^/]+)(?:\/|$)/i)?.[1];
    if (
      !url ||
      url.origin !== 'https://rezics.com' ||
      url.username ||
      url.password ||
      !id ||
      !rezicsSubjectIdPattern.test(id)
    )
      return empty;
    exact = id.toLowerCase();
  } else if (value.length > 120) throw new Error('Enter a catalogue name of up to 120 characters.');
  const types = scope === 'platform' ? ['rezics:Platform'] : [...gameTypes];
  // This is a public catalogue lookup. No private Library credential or installation data is sent.
  const signal = AbortSignal.any([lifetime, AbortSignal.timeout(15_000)]);
  try {
    signal.throwIfAborted();
    const endpoint = new URL(ctx.catalogUrl);
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
    if (endpoint.protocol !== 'https:' && !(loopback && endpoint.protocol === 'http:')) throw new Error();
    const client = createKernelClient(endpoint.origin, { fetch: fetcher });
    const options = {
      fetch: { signal, cache: 'no-store' as const, redirect: 'error' as const, credentials: 'omit' as const },
    };
    if (exact) {
      if (cursor !== undefined) throw new Error();
      const response = await client.subjects({ id: exact }).get(options);
      signal.throwIfAborted();
      if (response.status === 404) return empty;
      const subject = response.data?.subject;
      if (!subject || subject.id !== exact) throw new Error();
      if (!types.includes(subject.type)) return empty;
      const title = pickText(subject.labels, ctx.locale).text?.trim().slice(0, 160);
      return validPlatformTitle(title)
        ? { matches: [{ id: exact, title, ...(scope === 'game' && { type: subject.type }) }], next: null }
        : empty;
    }
    const page = await searchCatalogueSubjects(
      client,
      value,
      { types, gameFacts: scope === 'game' },
      ctx.locale,
      localeChain(ctx.locale),
      signal,
      cursor,
    );
    const matches = page.matches.flatMap(({ title: name, id, type, cue, description }) => {
      const title = name.slice(0, 160);
      return validPlatformTitle(title)
        ? [{ id, title, ...(scope === 'game' && { type }), ...(cue && { cue }), ...(description && { description }) }]
        : [];
    });
    return { matches, next: page.next };
  } catch {
    throw new Error(
      scope === 'platform'
        ? 'Could not search REZICS platforms. Try again.'
        : 'Could not search REZICS games. Try again.',
    );
  }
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
    const headers = { 'accept-language': localeChain(ctx.locale).join(', ') };
    const client = createKernelClient(new URL(ctx.catalogUrl).origin, { headers, fetch: grant.signedFetch(fetcher) });
    return { client, grant, token: grant.token, request: { signal, cache: 'no-store', redirect: 'error' } as const };
  }

  async function assets(collectionId?: string, cursor?: string): Promise<AssetPage & { collectionId?: string }> {
    try {
      const auth = await access(['collection:read', 'subject:read']);
      if (!auth) return { status: 'denied' };
      // Like Web, bind each page to the owner's current built-in Everything identity.
      const directory = await auth.client.collections.get({
        query: { curatorAccountId: session.accountId, ownerManagement: true, view: 'FULL', limit: 1 },
        fetch: auth.request,
      });
      auth.request.signal.throwIfAborted();
      if (directory.status !== 200) return { status: problem(directory.status) };
      const owner = directory.data;
      if (
        !owner ||
        !('collections' in owner) ||
        owner.ownerManagement !== 'owner' ||
        owner.ownerAccountId !== session.accountId ||
        owner.collections.length !== 1
      )
        return { status: 'unavailable' };
      const source = owner.collections[0];
      if (
        !source ||
        source.curatorAccountId !== session.accountId ||
        source.membershipKind !== 'dynamic' ||
        !('builtinKind' in source) ||
        source.builtinKind !== 'everything' ||
        !rezicsSubjectIdPattern.test(source.id)
      )
        return { status: 'unavailable' };
      if (collectionId && source.id !== collectionId) return { status: 'stale' };
      const filter = JSON.stringify({ type: { in: assetShelfTypes } });
      const result = await auth.client.collections({ collectionId: source.id }).members.get({
        query: { view: 'FULL', limit, filter, ...(cursor && { cursor }) },
        fetch: auth.request,
      });
      auth.request.signal.throwIfAborted();
      if (result.status !== 200) return { status: problem(result.status) };
      const page = result.data;
      if (!page || !('members' in page) || !Array.isArray(page.members) || page.members.length > limit)
        return { status: 'unavailable' };
      const entries = new Map<string, AssetEntry>();
      for (const member of page.members) {
        const subject = member.subject;
        if (!subject || !isAssetShelf(subject.type) || member.subjectId !== subject.id) continue;
        const description =
          'description' in subject ? label(subject.description?.value, auth.token)?.slice(0, 160) : undefined;
        entries.set(subject.id, {
          ...entry(member, auth.token),
          type: subject.type,
          ...(description && { description }),
        });
      }
      return {
        status: 'ready',
        collectionId: source.id,
        entries: [...entries.values()],
        next: nextCursor(page.next, auth.token),
      };
    } catch {
      return { status: 'unavailable' };
    }
  }

  async function assetEvidence(asset: AssetEntry) {
    const auth = await access(['subject:read']);
    if (!auth) throw new Error();
    const reader = kernelCatalogue(auth.client, {
      context: PAGE_GLOBAL_CONTEXT,
      language: ctx.locale,
      signal: auth.request.signal,
    });
    const record = await reader.get(asset.subjectId, 'files');
    if (!record || record.type !== asset.type) throw new Error();
    const result = await readCatalogueFiles(reader, record);
    auth.request.signal.throwIfAborted();
    return { revision: record.revision, ...result };
  }

  async function owned(platformId: string, cursor?: string): Promise<OwnedPage> {
    try {
      const auth = await access(['copy:list', 'subject:read']);
      if (!auth) return { status: 'denied' };
      const result = await auth.client.copies.get({
        query: { platformId, status: 'owned', view: 'FULL', limit, ...(cursor && { cursor }) },
        fetch: auth.request,
      });
      auth.request.signal.throwIfAborted();
      if (result.status !== 200) return { status: problem(result.status) };
      const data = result.data;
      if (!data || !('copies' in data) || !Array.isArray(data.copies) || data.copies.length > limit)
        return { status: 'unavailable' };
      const titles = new Map<string, ReturnType<typeof entry> & { type: string }>();
      let metadataUnavailable = false;
      for (const copy of data.copies) {
        if (copy.status !== 'owned' || copy.platformId !== platformId) return { status: 'unavailable' };
        const subject = copy.subject;
        if (!subject || subject.id !== copy.subjectId || typeof subject.type !== 'string') {
          metadataUnavailable = true;
          continue;
        }
        const types: string[] = 'types' in subject && Array.isArray(subject.types) ? subject.types : [];
        if (!gameTypes.has(subject.type) && !types.some((type) => gameTypes.has(type))) continue;
        titles.set(copy.subjectId, { ...entry(copy, auth.token), type: subject.type });
      }
      return {
        status: 'ready',
        page: {
          entries: [...titles.values()],
          metadataUnavailable,
          next: nextCursor(data.next, auth.token),
        },
      };
    } catch {
      return { status: 'unavailable' };
    }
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
          () => auth.grant,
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
        entries: data.members.flatMap((row) => {
          // Curated occurrences can refer to posts, lists or unavailable resources.
          if (row.subjectId === null || ('target' in row && row.target === null)) return [];
          if (!metadataUnavailable) {
            const subject = row.subject;
            if (!subject || subject.id !== row.subjectId) return [];
            const types = 'types' in subject && Array.isArray(subject.types) ? subject.types : [];
            if (!gameTypes.has(subject.type) && !types.some((type) => gameTypes.has(type))) return [];
          }
          return [entry(row, auth.token)];
        }),
      };
    } catch {
      return failed('unavailable');
    }
  }

  return {
    assets,
    assetEvidence,
    directory,
    describe,
    page,
    platforms: (text: string, cursor?: string) => searchPublicPlatforms(ctx, text, session.signal, cursor, fetcher),
    owned,
  };
}
