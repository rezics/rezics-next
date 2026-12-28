import { createFileRoute, useRouter } from '@tanstack/react-router';
import { preparePrivatePage } from '../../kernel/client';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { pathManagerHref } from '../../paths/address';
import { AccountChoiceLabel, AccountPicker } from '../../accounts/account-picker';
import { pathFailure } from '../../paths/editor';
import { readPaths, readPathSearch } from '../../paths/server';
import { PathsWorkspace } from '../../paths/workspace';
import { requireSignedIn } from '../../session/guard';
import { useSession } from '../../session/query';
import { pageHead } from '../../shell/head';
import { pageHeadContext } from '../../shell/head-context';
import { RouteState } from '../../shell/route-state';

export const Route = createFileRoute('/my/paths')({
  staticData: { publicCache: false },
  beforeLoad: async (context) => {
    preparePrivatePage();
    await requireSignedIn(context);
  },
  validateSearch: readPathSearch,
  gcTime: 0,
  preload: false,
  shouldReload: true,
  loaderDeps: ({ search }) => search,
  loader: ({ deps, abortController }) => readPaths({ data: deps, signal: abortController.signal }),
  head: ({ match }) =>
    pageHead({ title: m.paths_heading(), robots: 'noindex, nofollow' }, pageHeadContext(match.pathname)),
  component: PathsRoute,
});

function PathsRoute() {
  const session = useSession();
  const data = Route.useLoaderData();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const router = useRouter();
  if (
    data.kind === 'failed' ||
    session.state !== 'signed-in' ||
    session.subject !== data.viewer ||
    session.csrfToken !== data.csrfToken
  )
    return (
      <RouteState
        kind="unavailable"
        heading={m.paths_heading()}
        message={data.kind === 'failed' && data.status < 500 ? pathFailure(data.status) : m.paths_unavailable()}
        onRetry={() => void router.invalidate()}
        returnHref={pathManagerHref(getLocale())}
      />
    );
  return (
    <PathsWorkspace
      key={JSON.stringify([session.subject, session.csrfToken, search])}
      people={{ AccountPicker, AccountChoiceLabel }}
      data={data}
      search={search}
      navigate={(next) => navigate({ search: next })}
    />
  );
}
