import { useLayoutEffect, useRef } from 'react';
import { PublicAccountState } from '../accounts/public-profile/view';
import { useProfileCollectionReturn } from '../accounts/public-profile/collection-windows/return';
import { useSuspenseQuery } from '@tanstack/react-query';
import { createFileRoute, notFound, redirect, useLocation, useRouter } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import { agentPageHead, agentPagePaths } from '../features/pages/agent-page';
import { canonicalRedirect, keepSearch } from '../subject/subject-href';
import { agentPath } from '../features/pages/agent';
import { agentPageQuery } from '../features/pages/agent-queries';
import { useProfileReading } from '../accounts/public-profile/reader-presentation/adapter';
import { SubjectLink, subjectPageMessages, viewTabLabels } from '../features/pages/route-support';
import { PublicProfilePage } from '../accounts/public-profile/page';
import { publicAccountProfileBinding } from './accounts/-public-profile-binding';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { validatePublicOrigin } from '../shell/origin';
import { projectShareCardPage } from '../media/share-card-page';

const publicOrigin = createIsomorphicFn()
  .server(() => validatePublicOrigin((env as { PUBLIC_ORIGIN?: string }).PUBLIC_ORIGIN))
  .client(() =>
    validatePublicOrigin(new URL(document.querySelector<HTMLLinkElement>('link[rel="canonical"]')!.href).origin),
  );

// An agent's page is its own address: never inside a Realm or a Zone, whatever venue the agent speaks in.
// readAgentPage(...) is called by the shared public query factory so SSR and hydration use the same cache entry.
export const Route = createFileRoute('/@{$handle}')({
  staticData: { publicCache: true, readingWindowSearch: /^bookCursor$/ },
  shouldReload: ({ location }) => (new URLSearchParams(location.searchStr).has('booksBy') ? true : undefined),
  loader: async ({ params, location, context }) => {
    const locale = getLocale();
    const query = agentPageQuery(params.handle, locale, location.searchStr);
    const page = await context.queryClient.fetchQuery({ ...query, staleTime: 0 }).catch((error: unknown) => {
      context.queryClient.removeQueries({ queryKey: query.queryKey });
      throw error;
    });
    if (page.kind === 'redirect') {
      throw redirect({
        href: keepSearch(page.redirectTo, '', location.hash),
        statusCode: 302,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    if (page.kind === 'state') return page;
    const canonicalHandle = page.page.account?.handle;
    if (!canonicalHandle) throw notFound();
    if (canonicalHandle !== params.handle) {
      throw redirect(canonicalRedirect(agentPath(locale, canonicalHandle), location.searchStr, location.hash, 308));
    }
    return {
      ...page,
      shareCard: page.overview.subject
        ? projectShareCardPage({ kind: 'page', page: page.overview }, { id: page.overview.subject, locale })
        : undefined,
      paths: agentPagePaths(canonicalHandle),
    };
  },
  head: ({ loaderData }) =>
    loaderData?.kind === 'page'
      ? agentPageHead(
          { ...loaderData.overview, account: loaderData.page.account! },
          getLocale(),
          publicOrigin(),
          loaderData.paths,
          loaderData.view,
          undefined,
          loaderData.shareCard,
        )
      : { meta: [{ title: m.public_account_heading() }, { name: 'robots', content: 'noindex, nofollow' }] },
  component: AgentRoute,
});

function AgentRoute() {
  const { handle } = Route.useParams();
  const locale = getLocale();
  const router = useRouter();
  const { searchStr, publicHref } = useLocation();
  const query = agentPageQuery(handle, locale, searchStr);
  const { data, dataUpdatedAt } = useSuspenseQuery(query);
  const withdrawal = useProfileCollectionReturn(JSON.stringify(query.queryKey));
  const reading = useProfileReading({
    handle,
    locale,
    path: { kind: 'overview' },
    enabled: !withdrawal && data.kind === 'page' && !data.bookCredits,
    owner: data,
  });
  const retryAddress = useRef<string | null>(null);
  useLayoutEffect(() => {
    const requested = retryAddress.current;
    retryAddress.current = null;
    if (requested !== publicHref || withdrawal || data.kind !== 'page' || document.activeElement !== document.body)
      return;
    document
      .querySelector<HTMLElement>('main [data-slot="agent-header"] h1, main [data-slot="profile-books"] h1')
      ?.focus();
  }, [publicHref, dataUpdatedAt, data.kind, withdrawal]);
  if (withdrawal) return <PublicAccountState page {...withdrawal} />;
  if (data.kind === 'redirect') {
    throw redirect({ href: data.redirectTo, statusCode: 302, headers: { 'Cache-Control': 'private, no-store' } });
  }
  if (data.kind === 'state')
    return (
      <PublicAccountState
        page
        requestedHandle={handle}
        state={data.state}
        retry={(event) => {
          retryAddress.current = event.currentTarget === document.activeElement ? publicHref : null;
          void router.invalidate();
        }}
      />
    );
  return (
    <PublicProfilePage
      profile={publicAccountProfileBinding}
      bookVisit={{ search: searchStr, credits: data.bookCredits }}
      overviewSearch
      page={data.page}
      verification={data.verification}
      locale={locale}
      messages={subjectPageMessages()}
      reading={reading}
      relations={data.relations}
      {...(data.operator ? { operator: data.operator } : {})}
      link={SubjectLink}
      tabs={data.tabs}
      tabLabels={viewTabLabels()}
      base={`/${encodeURIComponent(locale)}/@${encodeURIComponent(handle)}`}
      publicRealms={data.publicRealms}
      renderJsonLd={false}
    />
  );
}
