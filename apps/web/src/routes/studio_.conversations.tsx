import { createFileRoute, isRedirect, Link, useLocation, useRouter, type AnyRouter } from '@tanstack/react-router';
import { ArrowLeft, LogIn } from 'lucide-react';
import { useLayoutEffect, useState } from 'react';
import * as v from 'valibot';
import { readDraft, readPublication, uuid, type Viewer } from '../conversations/actions';
import { studioHref } from '../conversations/addresses';
import { layout, Loading, Read, row, textLink } from '../conversations/common';
import { Drafts, newPosition } from '../conversations/discovery';
import type { DraftLookup } from '../conversations/draft-finder';
import { ImportForm } from '../conversations/import-form';
import { importDeparture } from '../conversations/import-review';
import { Fork, Studio } from '../conversations/studio';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner, cachedBrowserSession, type BrowserSessionOwnerSnapshot } from '../session/browser-state';
import { requireSignedIn } from '../session/guard';
import { useSession } from '../session/query';
import { websiteEntryReturn, websiteSignInHref } from '../session/return-target';
import { productHead } from '../shell/head';
import { pageHeadContext } from '../shell/head-context';
import { PageHeading } from '../shell/page-heading';
import { hostedId } from '../studio/hosted-contract';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

// Search-only navigation can remount the workspace. Retain one finder for this
// browser visit, without writing private terms or cursors to history or URLs.
const finders = new WeakMap<
  BrowserSessionOwnerSnapshot,
  { router: AnyRouter; accountId: string; position: ReturnType<typeof newPosition> }
>();

const address = v.union([
  v.strictObject({ draftId: hostedId }),
  v.strictObject({ fork: uuid, revisionId: uuid, messageId: v.pipe(v.string(), v.regex(/^[\w-]{1,80}$/)) }),
  v.strictObject({ create: v.exactOptional(v.picklist(['1', 'blank'])) }),
]);
export const Route = createFileRoute('/studio_/conversations')({
  staticData: { publicCache: false },
  staleTime: 0,
  gcTime: 0,
  beforeLoad: async (args) => {
    // Only a confirmed guest on the bare address can stay for a local review.
    // Retain the private guard's session checks, errors and deep-link returns.
    try {
      await requireSignedIn(args);
    } catch (error) {
      if (
        args.location.searchStr === '' &&
        isRedirect(error) &&
        cachedBrowserSession(args.context.queryClient).state === 'signed-out'
      )
        return;
      throw error;
    }
  },
  onLeave: () => {
    finders.delete(browserSessionOwner.getSnapshot());
  },
  validateSearch: (input: unknown) => v.parse(address, input),
  head: ({ match }) => productHead('dialogue', pageHeadContext(match.pathname), { robots: 'noindex, nofollow' }),
  component: ConversationStudio,
});

function ConversationStudio() {
  const session = useSession();
  const current = useLocation({ select: (location) => location.publicHref });
  const search = Route.useSearch();
  // An account check in another tab must not take over an open local copy.
  const [reviewing, setReviewing] = useState(false);
  const guest = session.state === 'signed-out';
  if (!Object.keys(search).length && (guest || reviewing)) {
    const home = studioHref(getLocale());
    return (
      <AuthoringDepartureBoundary
        sessionBound={false}
        navigationMessages={{ ...importDeparture(), unsaved: m.conversation_visitor_leave() }}
        navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
      >
        <div className={layout}>
          <header className={row + ' justify-between'}>
            <PageHeading>{m.conversation_visitor_title()}</PageHeading>
            {guest && (
              <a className={textLink} href={websiteSignInHref(home)}>
                <LogIn aria-hidden className="size-4" />
                {m.conversation_visitor_drafts()}
              </a>
            )}
          </header>
          <ImportForm
            visitor={{
              onActive: setReviewing,
              resume: guest ? (
                <a className={textLink} href={websiteSignInHref(home + '?create=1')}>
                  <LogIn aria-hidden className="size-4 shrink-0" />
                  {m.conversation_visitor_sign_in()}
                </a>
              ) : null,
            }}
          />
        </div>
      </AuthoringDepartureBoundary>
    );
  }
  if (session.state === 'unknown')
    return (
      <div className={layout}>
        <Loading />
      </div>
    );
  if (session.state !== 'signed-in' || !session.subject || !session.csrfToken)
    return (
      <div className={layout}>
        <p role="alert">{m.conversation_workspace_access()}</p>
        {session.state === 'signed-out' && (
          <a className={textLink} href={websiteSignInHref(websiteEntryReturn(current))}>
            {m.account_sign_in()}
          </a>
        )}
      </div>
    );
  return <Desk key={session.subject} viewer={{ accountId: session.subject, csrf: session.csrfToken }} />;
}

function Desk({ viewer }: { viewer: Viewer }) {
  const router = useRouter();
  const search = Route.useSearch();
  const [position, remember] = useState(() => {
    const recent = finders.get(browserSessionOwner.getSnapshot());
    return recent?.router === router && recent.accountId === viewer.accountId ? recent.position : newPosition();
  });
  useLayoutEffect(() => {
    const owner = browserSessionOwner.getSnapshot();
    if (owner.client) finders.set(owner, { router, accountId: viewer.accountId, position });
  }, [router, viewer.accountId, position]);
  if (!Object.keys(search).length)
    return (
      <div className={layout}>
        <Drafts accountId={viewer.accountId} position={position} remember={remember} />
      </div>
    );
  return (
    <AuthoringDepartureBoundary
      navigationContext={({ pathname, search }) => JSON.stringify([pathname, search])}
      key={JSON.stringify(search)}
    >
      <div className={layout}>
        {'create' in search && search.create === '1' && (
          <Link preload={false} className={textLink} to="/studio/conversations" search={{ create: 'blank' }}>
            {m.conversation_manual()}
          </Link>
        )}
        {'draftId' in search ? (
          <SavedDraft viewer={viewer} id={search.draftId} lookup={position.lookup} />
        ) : 'fork' in search ? (
          <Read
            load={(signal) => readPublication({ data: { id: search.fork, revisionId: search.revisionId }, signal })}
          >
            {(source) => <Fork viewer={viewer} source={source} messageId={search.messageId} />}
          </Read>
        ) : (
          <Studio viewer={viewer} blank={search.create === 'blank'} />
        )}
      </div>
    </AuthoringDepartureBoundary>
  );
}

function SavedDraft({ viewer, id, lookup }: { viewer: Viewer; id: string; lookup: DraftLookup | undefined }) {
  const match = lookup?.destination?.draftId === id ? lookup.destination : undefined;
  const [withdrawn, reopen] = useState<string>();
  return (
    <>
      <Link preload={false} className={textLink + ' justify-self-start'} to="/studio/conversations" search={{}}>
        <ArrowLeft aria-hidden className="size-4" />
        {m.conversation_workspace_drafts()}
      </Link>
      <Read
        key={withdrawn}
        pending={m.studio_workspace_opening()}
        load={(signal) => readDraft({ data: { accountId: viewer.accountId, id }, signal })}
      >
        {(draft) =>
          match && !withdrawn && draft.revisionId !== match.revisionId ? (
            <p role="alert">{m.conversation_lookup_changed()}</p>
          ) : (
            <Studio
              landing={withdrawn ? undefined : match?.focus}
              viewer={viewer}
              draft={draft}
              withdrawn={reopen}
              showWithdrawal={draft.revisionId === withdrawn && !draft.publicationId}
            />
          )
        }
      </Read>
    </>
  );
}
