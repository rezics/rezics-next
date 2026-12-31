import { createKernelClient } from '@rezics/client';
import { localeChain } from '@rezics/composition';
import {
  rezicsSubjectIdPattern,
  installedFrom,
  isInstallPlatform,
  videoGameType,
  type Instance,
  type RezicsLibraryPage,
  type RezicsLibraryQuery,
} from '@rezics/launcher-contract';

export type DeviceAccess = {
  token: string;
  signedFetch(fetcher?: typeof fetch): typeof fetch;
};

// Independently provisioned stdin readers can still present their own non-Launcher bearer.
type Credential = string | DeviceAccess | undefined;
type LibraryCredential = (signal?: AbortSignal) => Credential | Promise<Credential>;

const pageLimit = 24;

// Keep public classification resolution separate from the credential-bound Library client.
async function visualNovelGenre(origin: string, signal: AbortSignal, fetcher?: typeof fetch) {
  const catalogue = createKernelClient(origin, fetcher ? { fetch: fetcher } : {});
  const { data, status } = await catalogue.subjects['game-genres'].get({
    query: {},
    fetch: { signal, credentials: 'omit', cache: 'no-store', redirect: 'error' },
  });
  signal.throwIfAborted();
  if (status !== 200 || !data || !Array.isArray(data.items)) return;
  const matches = data.items.filter((item) => item.member === 'visual-novel');
  const id = matches[0]?.id;
  if (matches.length === 1 && typeof id === 'string' && rezicsSubjectIdPattern.test(id)) return id;
}

function problemCode(value: unknown) {
  return value && typeof value === 'object' && 'code' in value ? value.code : undefined;
}

export function createRezicsLibraryReader(
  endpoint: string,
  installations: (signal: AbortSignal) => Promise<Instance[]>,
  readCredential: LibraryCredential | undefined,
  locale: string,
  fetcher?: typeof fetch,
) {
  const url = new URL(endpoint);
  url.pathname = url.pathname.replace(/\/+$/, '').replace(/\/v1$/, '') || '/';
  const origin = url.href.replace(/\/$/, '');
  const language = localeChain(locale).join(', ');

  return async function read(query: RezicsLibraryQuery, signal?: AbortSignal): Promise<RezicsLibraryPage> {
    signal?.throwIfAborted();
    if (query.kind !== 'visual-novels' && query.kind !== 'video-games')
      throw new Error('Choose a REZICS Library shelf.');
    if (query.installPlatform !== undefined && !isInstallPlatform(query.installPlatform))
      throw new Error('Choose an installation source.');
    const installedOnly = query.installedOnly || !!query.installPlatform;
    const visualNovels = query.kind === 'visual-novels';
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback))
    ) {
      return { status: 'unavailable' };
    }

    const deadline = AbortSignal.timeout(15_000);
    const request = signal ? AbortSignal.any([signal, deadline]) : deadline;
    try {
      const credential = await readCredential?.(request);
      const token = typeof credential === 'string' ? credential : credential?.token;
      signal?.throwIfAborted();
      if (!credential || !token || !/^[A-Za-z0-9._~+/\-]+=*$/u.test(token)) return { status: 'authorization-required' };
      const genre = visualNovels ? await visualNovelGenre(origin, request, fetcher) : undefined;
      if (visualNovels && !genre) return { status: 'unavailable' };
      // The client remembers the REZICS session returned to one reader.
      const client = createKernelClient(
        origin,
        typeof credential === 'string'
          ? { headers: { authorization: 'Bearer ' + credential }, ...(fetcher && { fetch: fetcher }) }
          : { fetch: credential.signedFetch(fetcher) },
      );
      const readPage = (view: 'FULL' | 'BASIC') =>
        client.libraryEntries.get({
          query: {
            type: videoGameType,
            ...(genre && { genre }),
            view,
            orderBy: 'lastActivity',
            direction: 'desc',
            limit: pageLimit,
            ...(query.cursor && { cursor: query.cursor }),
          },
          headers: { 'accept-language': language },
          fetch: { signal: request, redirect: 'error', cache: 'no-store' },
        });
      const full = await readPage('FULL');
      // BASIC can recover a typed game page but cannot establish the selected genre.
      const metadataUnavailable =
        !visualNovels && full.status === 503 && problemCode(full.error?.value) === 'semantic_not_ready';
      const result = metadataUnavailable ? await readPage('BASIC') : full;
      signal?.throwIfAborted();
      if (result.status === 401) return { status: 'authorization-required' };
      if (result.status === 403) return { status: 'denied' };
      if (query.cursor && (result.status === 400 || result.status === 409)) {
        const code = problemCode(result.error?.value);
        if (code === 'invalid_cursor' || code === 'stale_cursor') return { status: 'stale-cursor' };
      }
      const page = result.data;
      if (
        !page ||
        !('libraryEntries' in page) ||
        !Array.isArray(page.libraryEntries) ||
        page.libraryEntries.length > pageLimit ||
        (visualNovels &&
          page.libraryEntries.some(
            (entry) =>
              !('subject' in entry) || entry.subject?.type !== videoGameType || entry.subject.id !== entry.subjectId,
          )) ||
        (page.next !== null && (typeof page.next !== 'string' || !page.next.trim() || page.next === query.cursor))
      ) {
        return { status: 'unavailable' };
      }
      const bySubject = new Map<string, Instance[]>();
      let installationsUnavailable = false;
      if (page.libraryEntries.length) {
        try {
          for (const instance of await installations(request)) {
            const platform = installedFrom(instance);
            if (!instance.subjectId || !platform || (query.installPlatform && query.installPlatform !== platform))
              continue;
            const id = instance.subjectId.toLowerCase();
            const matching = bySubject.get(id);
            if (matching) matching.push(instance);
            else bySubject.set(id, [instance]);
          }
          request.throwIfAborted();
        } catch {
          signal?.throwIfAborted();
          if (installedOnly) return { status: 'installations-unavailable' };
          bySubject.clear();
          installationsUnavailable = true;
        }
      }
      const entries: Extract<RezicsLibraryPage, { status: 'ready' }>['entries'] = [];
      for (const row of page.libraryEntries) {
        if (typeof row?.subjectId !== 'string' || !rezicsSubjectIdPattern.test(row.subjectId))
          return { status: 'unavailable' };
        const matching = bySubject.get(row.subjectId.toLowerCase()) ?? [];
        if (installedOnly && !matching.length) continue;
        const subject = 'subject' in row && row.subject?.id === row.subjectId ? row.subject : null;
        const label = subject?.label;
        const title = typeof label === 'string' ? label : label?.value;
        entries.push({
          subjectId: row.subjectId,
          title: typeof title === 'string' && title.trim() ? title : null,
          installations: matching,
        });
      }
      signal?.throwIfAborted();
      return {
        status: 'ready',
        entries,
        next: page.next,
        ...(metadataUnavailable && { metadataUnavailable }),
        ...(installationsUnavailable && { installationsUnavailable }),
      };
    } catch {
      signal?.throwIfAborted();
      return { status: 'unavailable' };
    }
  };
}
