import { createFileRoute, notFound, redirect } from '@tanstack/react-router';
import * as v from 'valibot';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { preparePrivatePage } from '../kernel/client';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { publicPath } from '../paths/address';
import { targetHref } from '../paths/destination';
import { PathLanding } from '../paths/landing';
import { resolvePath } from '../paths/server';
import { sessionQuery, useSession } from '../session/query';

const searchFields = v.object({
  namespaceId: v.exactOptional(v.fallback(v.string(), '')),
  path: v.exactOptional(v.fallback(v.string(), '')),
  after: v.exactOptional(v.fallback(v.pipe(v.string(), v.maxLength(4096)), '')),
});

// A splat is the least specific route. Fixed Web routes, including @handle and
// Zone readers, retain priority over all user-selected namespace entrances.
export const Route = createFileRoute('/$')({
  staticData: { publicCache: false, sessionReread: 'unless-prepared' },
  preload: false,
  gcTime: 0,
  shouldReload: true,
  validateSearch: (search: Record<string, unknown>) => v.parse(searchFields, search),
  loaderDeps: ({ search }) => search,
  loader: async ({ location, context, deps, abortController }) => {
    preparePrivatePage();
    const address = publicPath(location.pathname, deps);
    if (!address) throw notFound();
    const result = await resolvePath({
      data: { ...address, ...(deps.after ? { after: deps.after } : {}) },
      signal: abortController.signal,
    });
    if (!result) throw notFound();
    if (result.kind === 'resource') {
      const href = targetHref(getLocale(), result.binding.target);
      if (!href) throw notFound();
      throw redirect({ href, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } });
    }
    if (result.viewer) await context.queryClient.ensureQueryData(sessionQuery);
    return { result, address, sessionReader: result.viewer };
  },
  head: ({ loaderData, match }) =>
    pageHead(
      {
        title: loaderData?.result.binding.target.title || m.paths_heading(),
        robots: 'noindex, nofollow',
      },
      pageHeadContext(match.pathname),
    ),
  component: ResolvedPath,
});

function ResolvedPath() {
  const { result, address, sessionReader } = Route.useLoaderData();
  const { after } = Route.useSearch();
  const session = useSession();
  if (sessionReader && (session.state !== 'signed-in' || session.subject !== sessionReader)) throw notFound();
  return <PathLanding data={result} address={address} after={after} />;
}
