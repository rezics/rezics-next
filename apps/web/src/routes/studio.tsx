import { lazy, Suspense } from 'react';
import { createFileRoute, Link, useRouterState, type ErrorComponentProps } from '@tanstack/react-router';
import * as v from 'valibot';
import { readOwnedHostedBook } from '../studio/hosted-actions';
import { hostedId } from '../studio/hosted-contract';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { useSession } from '../session/query';
import { requireSignedIn } from '../session/guard';
import { ClosedErrorPage } from '../shell/closed';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { StudioMessage, StudioPreparing } from './-studio-state';

const StudioVisit = lazy(() => import('./-studio-visit'));

const searchSchema = v.pipe(
  v.strictObject({
    catalogueId: v.optional(hostedId),
    postId: v.optional(hostedId),
    section: v.optional(v.picklist(['drafts', 'history', 'create'])),
    books: v.optional(v.literal('1')),
    append: v.optional(v.literal('1')),
    points: v.optional(v.literal('1')),
    prepare: v.optional(v.literal('1')),
    import: v.optional(v.literal('1')),
    stageId: v.optional(hostedId),
    eraseDocument: v.optional(hostedId),
    eraseRevision: v.optional(hostedId),
    ownerAccount: v.optional(hostedId),
    ownerEpoch: v.optional(
      v.pipe(
        v.string(),
        v.regex(/^(0|[1-9][0-9]*)$/),
        v.check((value) => Number.isSafeInteger(Number(value))),
      ),
    ),
    cursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(4096))),
    draftCursor: v.optional(v.pipe(v.string(), v.minLength(1), v.maxLength(32768))),
  }),
  v.check(
    ({ catalogueId, ownerAccount, ownerEpoch, eraseDocument, eraseRevision, ...other }) =>
      (eraseDocument === undefined && eraseRevision === undefined) ||
      (catalogueId !== undefined &&
        ownerAccount !== undefined &&
        ownerEpoch !== undefined &&
        eraseDocument !== undefined &&
        eraseRevision !== undefined &&
        Object.values(other).every((value) => value === undefined)),
  ),
  v.check(
    (value) =>
      !value.section || !(value.catalogueId || value.postId || value.books || value.cursor || value.draftCursor),
  ),
  v.check((value) => !(value.catalogueId && value.postId) && !(value.books && (value.catalogueId || value.postId))),
  v.check(
    (value) => !(value.append || value.points || value.prepare || value.import) || value.catalogueId !== undefined,
  ),
  v.check((value) => !value.prepare || !(value.append || value.points || value.import)),
  v.check((value) => !value.import || !(value.append || value.points)),
  v.check((value) => !value.stageId || value.prepare === '1'),
  v.check(
    (value) =>
      (value.ownerAccount === undefined && value.ownerEpoch === undefined) ||
      (value.catalogueId !== undefined && value.ownerAccount !== undefined && value.ownerEpoch !== undefined),
  ),
);

export type StudioSearch = v.InferOutput<typeof searchSchema>;

export const Route = createFileRoute('/studio')({
  beforeLoad: requireSignedIn,
  validateSearch: (search: unknown) => v.parse(searchSchema, search),
  loaderDeps: ({ search }) => ({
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
          data: { catalogueId: deps.catalogueId, expectedViewer: deps.expectedViewer, locale: getLocale() },
        }).catch(() => null)
      : Promise.resolve(null),
  head: ({ match }) => {
    const context = pageHeadContext(match.pathname);
    return pageHead({ title: m.studio_title({}, { locale: context.locale }), robots: 'noindex, nofollow' }, context);
  },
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

// URLSearchParams and Router can enumerate the same search fields in different
// orders after an in-place stage write. Keep the authoring visit keyed by values.
function visitIdentity(search: StudioSearch) {
  return Object.entries(search)
    .filter(([key, value]) => key !== 'stageId' && value !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
}

function StudioRoute() {
  const search = Route.useSearch();
  const book = Route.useLoaderData();
  const session = useSession();
  const locale = getLocale();

  if (search.catalogueId) {
    const ended =
      session.state === 'signed-out' ||
      session.state === 'unavailable' ||
      (session.state === 'signed-in' &&
        ((search.ownerAccount && search.ownerAccount !== session.subject) ||
          (book?.ok && book.value.viewer.accountId !== session.subject)));
    if (ended || !book || !book.ok) {
      const error = book && !book.ok ? book.error : null;
      return (
        <StudioMessage
          message={
            ended
              ? m.studio_books_ended({}, { locale })
              : (error?.message ?? m.studio_workspace_book_unavailable({}, { locale }))
          }
        >
          <div className="flex flex-wrap gap-x-5">
            {!ended && (!book || error?.kind === 'unavailable' || error?.kind === 'stale') ? (
              <Link className="studio-skip min-h-10" to="/studio" search={search} reloadDocument>
                {m.studio_books_retry({}, { locale })}
              </Link>
            ) : null}
            <Link className="studio-skip min-h-10" to="/studio" search={{ books: '1' }} reloadDocument>
              {m.studio_books_reopen({}, { locale })}
            </Link>
          </div>
        </StudioMessage>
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
