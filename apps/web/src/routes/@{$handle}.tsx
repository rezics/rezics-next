import { useLayoutEffect, useRef } from 'react';
import { PublicAccountState } from '../accounts/public-profile/state';
import { createFileRoute, notFound, redirect, useLocation, useRouter } from '@tanstack/react-router';
import { createIsomorphicFn } from '@tanstack/react-start';
import { env } from 'cloudflare:workers';
import { agentPageHead, agentPagePaths } from '../features/pages/agent-page';
import { accountHref, canonicalRedirect, keepSearch } from '../subject/subject-href';
import { loadPublicProfile } from '../accounts/public-profile/route-load';
import { usePublicProfileVisit } from '../accounts/public-profile/collection-windows/return';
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
export const Route = createFileRoute('/@{$handle}')({
  staticData: { publicCache: true, readingWindowSearch: /^bookCursor$/ },
  shouldReload: ({ location }) => (new URLSearchParams(location.searchStr).has('booksBy') ? true : undefined),
  loader: async ({ params, location, context }) => {
    const locale = getLocale();
    const page = await loadPublicProfile(context.queryClient, {
      handle: params.handle,
      locale,
      search: location.searchStr,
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
      throw redirect(canonicalRedirect(accountHref(locale, canonicalHandle), location.searchStr, location.hash, 308));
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
  const { data, dataUpdatedAt, withdrawal, reading } = usePublicProfileVisit({ handle, locale, search: searchStr });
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
        retryAt={data.retryAt}
        check={{ owner: publicHref, receipt: dataUpdatedAt, read: () => void router.invalidate() }}
        retry={(event) => {
          retryAddress.current = event.currentTarget === document.activeElement ? publicHref : null;
          void router.invalidate();
        }}
      />
    );
  return (
    <PublicProfilePage
      profile={publicAccountProfileBinding}
      bookVisit={{ search: searchStr, credits: data.bookCredits, revision: dataUpdatedAt }}
      overviewSearch
      page={data.page}
      listCheck={{
        owner: JSON.stringify([publicHref, data.page.account?.id]),
        receipt: dataUpdatedAt,
        read: () => void router.invalidate(),
      }}
      verification={data.verification}
      locale={locale}
      messages={subjectPageMessages()}
      reading={reading}
      relations={data.relations}
      {...(data.operator ? { operator: data.operator } : {})}
      link={SubjectLink}
      tabs={data.tabs}
      tabLabels={viewTabLabels()}
      base={accountHref(locale, handle)}
      publicRealms={data.publicRealms}
      renderJsonLd={false}
    />
  );
}
