import { queryOptions } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { kernelClient } from '../kernel/client';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserObservation, type BrowserObservationSnapshot } from '../reader/lifetime';
import type { SessionEnv } from '../session/client';
import { discussionListReader } from '../threads/discussion-list-reader';
import { reportVerificationConfig } from '../report/verification-config';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { GlobalDiscussionBoard } from '../threads/global-discussions';
import { discussionSearch, readGlobalDiscussions, type DiscussionSearch } from '../threads/publication-discussions';

const readDiscussions = createServerFn({ method: 'GET' })
  .validator((input: { search: DiscussionSearch; viewer: string | null }) => {
    if (input.viewer !== null && (typeof input.viewer !== 'string' || !input.viewer || input.viewer.length > 256))
      throw new TypeError('Invalid discussion reader');
    return { search: discussionSearch(input.search), viewer: input.viewer };
  })
  .handler(async ({ data }) => {
    setResponseHeader('cache-control', 'private, no-store');
    const request = getRequest();
    const { env } = await import('cloudflare:workers');
    const verification = reportVerificationConfig(env as Parameters<typeof reportVerificationConfig>[0]);
    const reader = await discussionListReader(request, env as Partial<SessionEnv>, data.viewer);
    if (reader.kind !== 'ready') return { page: { state: 'unavailable' as const }, verification };
    return {
      page: await readGlobalDiscussions(kernelClient(undefined, reader.authorization), data.search, request.signal),
      verification,
    };
  });

function discussionQuery(search: DiscussionSearch, reader: BrowserObservationSnapshot, entry: string | undefined) {
  const viewer = reader.state === 'signed-in' ? reader.observation : null;
  return queryOptions({
    queryKey: ['global-discussions', getLocale(), search, entry, viewer, reader.state],
    queryFn: ({ signal }) => readDiscussions({ data: { search, viewer: viewer?.subject ?? null }, signal }),
    enabled: reader.state === 'signed-out' || reader.state === 'signed-in',
    retry: false,
    staleTime: 0,
    gcTime: 0,
  });
}

export const Route = createFileRoute('/discussions')({
  gcTime: 0,
  staticData: { publicCache: false, readingWindowSearch: /^(sort|query|replyStatus|questionsOnly|cursor)$/ },
  validateSearch: discussionSearch,
  loaderDeps: ({ search }) => search,
  loader: async ({ context, deps, location }) => {
    // Keep the committed list on screen during navigation. A cold visit waits for the browser reader.
    const reader = browserObservation(context.queryClient).getSnapshot();
    if (reader.state === 'signed-in' || reader.state === 'signed-out')
      await context.queryClient.prefetchQuery(discussionQuery(deps, reader, location.state.__TSR_key));
    return { search: deps, entry: location.state.__TSR_key };
  },
  head: ({ match }) => pageHead({ title: m.board_directory_discussion() }, pageHeadContext(match.pathname)),
  component: GlobalDiscussions,
});

function GlobalDiscussions() {
  return <GlobalDiscussionBoard discussionQuery={discussionQuery} />;
}
