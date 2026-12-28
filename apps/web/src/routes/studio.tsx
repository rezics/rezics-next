import { lazy, Suspense } from 'react';
import { createFileRoute, Link, useRouterState, type ErrorComponentProps } from '@tanstack/react-router';
import * as v from 'valibot';
import { readOwnedHostedBook } from '../studio/owner-read';
import { searchSchema, visitIdentity } from '../studio/visit-search';
import { StudioBookRecovery } from '../studio/book-recovery';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { requireSignedIn } from '../session/guard';
import { ClosedErrorPage } from '../shell/closed';
import { productHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { StudioMessage, StudioPreparing } from '../studio/visit-state';

const StudioVisit = lazy(() => import('../studio/visit'));
const StudioHandoffVisit = lazy(() => import('./-studio-handoff'));

export const Route = createFileRoute('/studio')({
  beforeLoad: requireSignedIn,
  // Leaving a chapter can change the outline. Re-enter the Book with a fresh owner observation.
  gcTime: 0,
  staleTime: 0,
  validateSearch: (search: unknown) => v.parse(searchSchema, search),
  loaderDeps: ({ search }) => ({
    // The author can repin a translation inline before entering private preparation.
    prepare: search.prepare,
    chapter: search.chapter,
    manuscript: search.manuscript,
    outlineRevision: search.outlineRevision,
    catalogueId: search.catalogueId ?? null,
    eraseDocument: search.eraseDocument,
    eraseRevision: search.eraseRevision,
    expectedViewer:
      search.ownerAccount !== undefined && search.ownerEpoch !== undefined
        ? { accountId: search.ownerAccount, authnEpoch: Number(search.ownerEpoch) }
        : undefined,
    postId: search.postId ?? null,
    books: search.books ?? null,
    cursor: search.cursor ?? null,
    draftCursor: search.draftCursor ?? null,
  }),
  loader: ({ deps }) =>
    deps.catalogueId
      ? readOwnedHostedBook({
          data: {
            accountId: deps.expectedViewer?.accountId,
            catalogueId: deps.catalogueId,
            expectedViewer: deps.expectedViewer,
            locale: getLocale(),
          },
        }).catch(() => null)
      : Promise.resolve(null),
  head: ({ match }) => productHead('studio', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  errorComponent: StudioRouteError,
  component: StudioRoute,
});

function StudioRouteError(props: ErrorComponentProps) {
  const invalidReview = useRouterState({
    select: ({ location }) =>
      ('eraseDocument' in location.search || 'eraseRevision' in location.search) &&
      !v.is(searchSchema, location.search),
  });
  if (!invalidReview) return <ClosedErrorPage {...props} />;
  const locale = getLocale();
  return (
    <StudioMessage message={m.studio_document_operation_unavailable({}, { locale })}>
      <Link className="studio-skip min-h-10" to="/studio" search={{ books: '1' }} reloadDocument>
        {m.studio_books_reopen({}, { locale })}
      </Link>
    </StudioMessage>
  );
}

function StudioRoute() {
  const search = Route.useSearch();
  const book = Route.useLoaderData();
  const session = useSession();
  const locale = getLocale();

  const handoffBook = search.titleEditor ?? search.title ?? search.orderEditor ?? search.order;
  if (handoffBook) {
    const scope = search.orderEditor || search.order ? 'order' : 'title';
    const manage = Boolean(search.titleEditor || search.orderEditor);
    if (session.state === 'unknown') return <StudioPreparing />;
    if (session.state !== 'signed-in' || !session.subject || !session.csrfToken)
      return <StudioMessage message={m.studio_authorization_changed({}, { locale })} />;
    return (
      <Suspense fallback={<StudioPreparing />}>
        <StudioHandoffVisit
          key={JSON.stringify([handoffBook, scope, manage, locale])}
          catalogueId={handoffBook}
          scope={scope}
          manage={manage}
          accountId={session.subject}
          csrfToken={session.csrfToken}
          locale={locale}
        />
      </Suspense>
    );
  }

  if (search.catalogueId) {
    const ended =
      session.state === 'signed-out' ||
      session.state === 'unavailable' ||
      (session.state === 'signed-in' &&
        ((search.ownerAccount && search.ownerAccount !== session.subject) ||
          (book?.ok && book.value.viewer.accountId !== session.subject)));
    if (ended || !book || !book.ok) {
      const error = book && !book.ok ? book.error : null;
      const editorAccount =
        session.state === 'signed-in' &&
        session.subject === search.ownerAccount &&
        !search.append &&
        !search.points &&
        !search.prepare &&
        !search.import &&
        !search.eraseDocument &&
        !search.draftCursor
          ? session.subject
          : null;
      return (
        <StudioBookRecovery
          error={error}
          retry={!ended && (!book || error?.kind === 'unavailable' || error?.kind === 'stale')}
          catalogueId={search.catalogueId}
          editorAccount={editorAccount ?? null}
          ended={Boolean(ended)}
          locale={locale}
          search={search}
        />
      );
    }
  }

  // The mounted shell and this route share the browser session read. Start it before
  // loading the private workspace so an editor import cannot delay session observation.
  // Preparation updates its own stage locator while the same command and recovery visit stay mounted.
  return session.state === 'signed-in' ? (
    <Suspense fallback={<StudioPreparing />}>
      <StudioVisit
        key={JSON.stringify([session.subject, locale, visitIdentity(search)])}
        search={search}
        owner={book?.ok ? book.value : undefined}
        accountId={session.subject ?? null}
        csrfToken={session.csrfToken}
        locale={locale}
      />
    </Suspense>
  ) : (
    <StudioPreparing />
  );
}
