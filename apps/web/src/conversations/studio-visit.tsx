import { Link, useLocation, useRouter, useSearch, type AnyRouter } from '@tanstack/react-router';
import { ArrowLeft, LogIn } from 'lucide-react';
import { useLayoutEffect, useState, useSyncExternalStore } from 'react';
import { readDraft, readPublication, type Viewer } from './actions';
import { studioHref } from './addresses';
import { layout, Loading, Read, row, textLink } from './common';
import { Drafts, newPosition } from './discovery';
import type { DraftLookup } from './draft-finder';
import { ImportForm } from './import-form';
import { importDeparture } from './import-review';
import { Fork, Studio } from './studio';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { browserSessionOwner, type BrowserSessionOwnerSnapshot } from '../session/browser-state';
import { useSession } from '../session/query';
import { websiteEntryReturn, websiteSignInHref } from '../session/return-target';
import { PageHeading } from '../shell/page-heading';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';

export type DraftFinders = WeakMap<
  BrowserSessionOwnerSnapshot,
  { router: AnyRouter; accountId: string; position: ReturnType<typeof newPosition> }
>;

export function ConversationWorkspace({ finders }: { finders: DraftFinders }) {
  const session = useSession();
  const owner = useSyncExternalStore(
    browserSessionOwner.subscribe,
    browserSessionOwner.getSnapshot,
    browserSessionOwner.getServerSnapshot,
  );
  const current = useLocation({ select: (location) => location.publicHref });
  const search = useSearch({ from: '/studio_/conversations' });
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
  return (
    <Desk
      key={JSON.stringify([session.subject, owner.revision])}
      finders={finders}
      viewer={{ accountId: session.subject, csrf: session.csrfToken }}
    />
  );
}

function Desk({ viewer, finders }: { viewer: Viewer; finders: DraftFinders }) {
  const router = useRouter();
  const search = useSearch({ from: '/studio_/conversations' });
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
