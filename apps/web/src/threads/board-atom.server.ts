import type { KernelClient } from '@rezics/client';
import { readWithin } from '../kernel/read-deadline.ts';
import { validatePublicOrigin } from '../shell/origin.ts';
import { assertXmlText, escapeXml, xmlDeclaration } from '../sitemap/xml.ts';
import { boardAtomContentId, boardAtomLink, boardAtomType } from './board-atom.ts';
import { threadHref } from './thread-href.ts';

const boardAtomRoute = /^\/audiences\/([^/]+)\/atom\.xml$/;
const pageSize = 20;
const headers = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const hidden = (status: number) => status === 404 || status === 403;

export function boardAtomId(pathname: string): string | undefined {
  return boardAtomRoute.exec(pathname)?.[1];
}

type BoardClient = Pick<KernelClient, 'audiences'>;
type BoardResource = ReturnType<BoardClient['audiences']>;
type BoardThreads = NonNullable<Awaited<ReturnType<BoardResource['threads']['get']>>['data']>;

function xmlTitle(title: string | null): string | undefined {
  if (!title?.trim()) return;
  try {
    assertXmlText(title, 'Atom title');
    return escapeXml(title);
  } catch {
    return undefined;
  }
}

function atomDate(value: string): string | undefined {
  const date = new Date(value);
  return Number.isFinite(date.valueOf()) ? date.toISOString() : undefined;
}

function entries(page: BoardThreads, boardId: string) {
  const byId = new Map<string, { id: string; title: string; xmlTitle: string; createdAt: string }>();
  for (const thread of [...page.threads.slice(0, pageSize), ...page.pinnedThreads]) {
    if (
      thread.boardId !== boardId ||
      thread.visibility !== 'published' ||
      thread.availability !== 'available' ||
      thread.firstPost.availability !== 'available' ||
      thread.firstPost.visibility !== 'published' ||
      !thread.title ||
      !boardAtomContentId.test(thread.id) ||
      byId.has(thread.id)
    )
      continue;
    const title = xmlTitle(thread.title);
    const createdAt = atomDate(thread.createdAt);
    if (!title || !createdAt) continue;
    byId.set(thread.id, { id: thread.id, title: thread.title, xmlTitle: title, createdAt });
  }
  // Pins and ordinary topics are independently admitted by the native page. Sort both by creation.
  return [...byId.values()]
    .sort((left, right) => right.createdAt.localeCompare(left.createdAt) || right.id.localeCompare(left.id))
    .slice(0, pageSize);
}

export async function boardAtomResponse(
  request: Request,
  boardId: string,
  publicOrigin: string | undefined,
  locale: string,
  createAnonymousClient: () => BoardClient | undefined,
): Promise<Response> {
  if (request.method !== 'GET' && request.method !== 'HEAD')
    return new Response(null, { status: 405, headers: { ...headers, allow: 'GET, HEAD' } });
  if (!boardAtomContentId.test(boardId)) return new Response(null, { status: 404, headers });

  try {
    const origin = validatePublicOrigin(publicOrigin);
    return await readWithin(
      async (signal) => {
        const resource = createAnonymousClient()?.audiences({ id: boardId });
        if (!resource) return new Response(null, { status: 503, headers });
        const fetch = { cache: 'no-store', credentials: 'omit', redirect: 'manual', signal } as const;
        const boardResult = await resource.get({ fetch });
        if (hidden(boardResult.status)) return new Response(null, { status: 404, headers });
        if (!boardResult.data) return new Response(null, { status: 503, headers });
        const { board } = boardResult.data;
        const feed = board.id === boardId ? boardAtomLink(board, origin) : undefined;
        if (!feed) return new Response(null, { status: 404, headers });
        const page = await resource.threads.get({ query: { sort: 'newest', limit: pageSize }, fetch });
        if (hidden(page.status)) return new Response(null, { status: 404, headers });
        if (!page.data) return new Response(null, { status: 503, headers });

        const topics = entries(page.data, boardId);
        const self = escapeXml(feed.href);
        const boardHref = escapeXml(`${origin}/${locale}/audiences/${boardId}`);
        const updated = topics[0]?.createdAt ?? atomDate(board.createdAt);
        if (!updated) return new Response(null, { status: 503, headers });
        const body = [
          xmlDeclaration + '<feed xmlns="http://www.w3.org/2005/Atom">',
          `<id>${self}</id><title>${xmlTitle(feed.title) ?? 'REZICS Board'}</title><updated>${updated}</updated>`,
          '<author><name>REZICS</name></author>',
          `<link rel="self" href="${self}"/><link rel="alternate" href="${boardHref}"/>`,
          ...topics.map(({ id, title, xmlTitle, createdAt }) => {
            const href = escapeXml(`${origin}/${locale}${threadHref({ id, title })}`);
            return `<entry><id>urn:uuid:${id}</id><title>${xmlTitle}</title><updated>${createdAt}</updated><link rel="alternate" href="${href}"/></entry>`;
          }),
          '</feed>',
        ].join('\n');
        return new Response(request.method === 'HEAD' ? null : body, {
          headers: { ...headers, 'content-type': `${boardAtomType}; charset=utf-8` },
        });
      },
      request.signal,
      10_000,
    );
  } catch {
    return new Response(null, { status: 503, headers });
  }
}
