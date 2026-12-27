import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Button } from '@rezics/ui/shadcn/button';
import { createFileRoute, Link, useRouterState, type ErrorComponentProps } from '@tanstack/react-router';
import * as v from 'valibot';
import { readOwnedHostedBook } from '../studio/hosted-actions';
import { hostedId } from '../studio/hosted-contract';
import { m } from '../paraglide/messages.js';
import { getLocale, type Locale } from '../paraglide/runtime.js';
import { historicalReaderSource } from '../threads/historical-reader-provenance';
import { hostedBookAnchor } from '../studio/hosted-inventory';
import { manuscriptCopy } from '../studio/manuscript-editor-copy';
import { useSession } from '../session/query';
import { requireSignedIn } from '../session/guard';
import { ClosedErrorPage } from '../shell/closed';
import { pageHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { StudioMessage, StudioPreparing } from './-studio-state';

const StudioVisit = lazy(() => import('./-studio-visit'));
const StudioHandoffVisit = lazy(() => import('./-studio-handoff'));

const searchSchema = v.pipe(
  v.strictObject({
    title: v.optional(hostedId),
    titleEditor: v.optional(hostedId),
    order: v.optional(hostedId),
    orderEditor: v.optional(hostedId),
    catalogueId: v.optional(hostedId),
    postId: v.optional(hostedId),
    section: v.optional(v.picklist(['drafts', 'history', 'create'])),
    books: v.optional(v.picklist(['1', 'new'])),
    manuscript: v.optional(hostedId),
    chapter: v.optional(v.union([v.picklist(['new', 'drafts']), hostedId])),
    outlineRevision: v.optional(hostedId),
    append: v.optional(v.literal('1')),
    points: v.optional(v.picklist(['1', 'publish'])),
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
  // Starting a book has no existing document, viewer comparison or page continuation.
  v.check(({ books, ...other }) => books !== 'new' || Object.values(other).every((value) => value === undefined)),
  // A handoff link must never enter the full Book loader or carry an owner observation.
  v.check(({ title, titleEditor, order, orderEditor, ...other }) => {
    const targets = [title, titleEditor, order, orderEditor].filter(Boolean);
    return !targets.length || (targets.length === 1 && Object.values(other).every((value) => value === undefined));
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
  // A document address opens its working head. Only a verified occurrence can replace an outline pin.
  v.check((input) => {
    const { manuscript, chapter, outlineRevision, catalogueId, ownerAccount } = input;
    if (!chapter && !manuscript) return !outlineRevision;
    if (
      !catalogueId ||
      !ownerAccount ||
      input.append ||
      input.points ||
      input.prepare ||
      input.import ||
      input.draftCursor
    )
      return false;
    if (!chapter) return !outlineRevision;
    if (chapter === 'new' || chapter === 'drafts') return !manuscript && !outlineRevision;
    return Boolean(outlineRevision && manuscript !== catalogueId);
  }),
  v.check((value) => value.points !== 'publish' || Boolean(value.ownerAccount && !value.append && !value.draftCursor)),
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

// Start a new owner observation only on request. The rejected viewer cannot admit an editor.
function ReopenBook({
  accountId,
  catalogueId,
  cursor,
  locale,
}: {
  accountId: string;
  catalogueId: string;
  cursor: string | undefined;
  locale: Locale;
}) {
  const client = useQueryClient();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const request = useRef<AbortController | null>(null);
  const [state, setState] = useState<'idle' | 'loading' | 'failed' | 'ended'>('idle');
  useEffect(() => () => request.current?.abort(), [client]);

  async function reopen() {
    if (request.current) return;
    const source = historicalReaderSource(client);
    const origin = source.read();
    if (!origin.healthy || origin.state !== 'signed-in' || origin.subject !== accountId) {
      setState('ended');
      return;
    }
    const address = window.location.href;
    const controller = new AbortController();
    request.current = controller;
    setState('loading');
    const fresh = await readOwnedHostedBook({
      data: { accountId, catalogueId, locale },
      signal: controller.signal,
    }).catch(() => null);
    request.current = null;
    if (controller.signal.aborted) return;
    const now = source.read();
    if (
      window.location.href !== address ||
      !now.healthy ||
      now.state !== 'signed-in' ||
      now.subject !== accountId ||
      now.sourceId !== origin.sourceId ||
      now.generation !== origin.generation
    ) {
      setState('ended');
      return;
    }
    if (
      !fresh?.ok ||
      fresh.value.viewer.accountId !== accountId ||
      !Number.isSafeInteger(fresh.value.viewer.authnEpoch) ||
      fresh.value.item.catalogueId !== catalogueId ||
      fresh.value.item.threadId !== null
    ) {
      setState('failed');
      return;
    }
    // Resume the requested editor, never a pending command. The route still verifies
    // the requested occurrence against the original outline revision.
    const ownerEpoch = String(fresh.value.viewer.authnEpoch);
    await navigate({
      to: '/studio',
      replace: true,
      reloadDocument: ownerEpoch === search.ownerEpoch,
      search: {
        catalogueId,
        ownerAccount: accountId,
        ownerEpoch,
        chapter: search.chapter,
        manuscript: search.manuscript,
        outlineRevision: search.outlineRevision,
        cursor,
      },
    }).catch(() => setState('failed'));
  }

  const copy = manuscriptCopy[locale];
  const action =
    search.chapter === 'drafts'
      ? copy.chapters
      : search.chapter === 'new'
        ? copy.newChapter
        : search.chapter || search.manuscript
          ? m.rw_studio_resume({}, { locale })
          : copy.openBook;
  if (state === 'ended') return <p role="alert">{m.studio_books_ended({}, { locale })}</p>;
  return (
    <div>
      <Button className="ui-control" type="button" disabled={state === 'loading'} onClick={() => void reopen()}>
        {state === 'loading' ? m.studio_draft_point_loading({}, { locale }) : action}
      </Button>
      {state === 'failed' ? <p role="alert">{m.studio_workspace_book_unavailable({}, { locale })}</p> : null}
    </div>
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
        <StudioMessage
          message={
            ended
              ? m.studio_books_ended({}, { locale })
              : editorAccount && error?.kind === 'denied'
                ? m.studio_workspace_open_failed({}, { locale })
                : (error?.message ?? m.studio_workspace_book_unavailable({}, { locale }))
          }
        >
          <div className="flex flex-wrap gap-x-5">
            {editorAccount && error?.kind === 'denied' ? (
              <ReopenBook
                key={JSON.stringify([editorAccount, locale, visitIdentity(search)])}
                accountId={editorAccount}
                catalogueId={search.catalogueId}
                cursor={search.cursor}
                locale={locale}
              />
            ) : null}
            {!ended && (!book || error?.kind === 'unavailable' || error?.kind === 'stale') ? (
              <Link className="studio-skip min-h-10" to="/studio" search={search} reloadDocument>
                {m.studio_books_retry({}, { locale })}
              </Link>
            ) : null}
            <Link
              className="studio-skip min-h-10"
              to="/studio"
              search={{ books: '1', ...(editorAccount && search.cursor ? { cursor: search.cursor } : {}) }}
              hash={editorAccount ? hostedBookAnchor(search.catalogueId) : ''}
              hashScrollIntoView={false}
              reloadDocument
            >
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
