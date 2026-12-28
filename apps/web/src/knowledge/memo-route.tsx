import { NotebookPen, NotebookTabs, Table2 } from 'lucide-react';
import { useMemo } from 'react';
import { useMemoAccess } from './memo-access';
import { Link, useRouter } from '@tanstack/react-router';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { useOperation } from '../kernel/exposure';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { websiteSignInHref } from '../session/return-target';
import { ProductHeading } from '../shell/page-heading';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import { KnowledgeNavigationRoute } from './navigation-route';
import { usePrivateNoteEntry } from './note-entry';
import { isKnowledgeId } from './private-knowledge';
import { selectionFallbackFocus } from './public-selection';
import { knowledgeActionLink, knowledgeControl, memoShortcut } from './workspace';
import { tableCopy } from './table/copy';
import { memoOwner, memoReturn } from './memo-return';
import { MemoVisitor } from './memo-visitor';
import { MemoWorkspace, type MemoStart } from './memo-workspace';

/** No memo content, IDs or cursors in route state. Only the browser's admitted owner mounts a workspace. */
export function KnowledgeHome({
  view,
  capture = false,
}: {
  view?: MemoStart | 'notebooks' | undefined;
  capture?: boolean;
}) {
  const { client, session, source, revision, value, exposure, locale, viewer, csrfToken, owner, retired, access } =
    useMemoAccess(capture);
  const directory = useOperation('knowledge_notebook.owned_list');
  const choose = usePrivateNoteEntry();
  const [canCapture, canList] = value.allowed;
  const router = useRouter();
  // A fresh Journal link starts today. Back to the same entry can still restore its short-lived position.
  const returning = useMemo(() => {
    const entry = view ? router.history.location.state.__TSR_key : undefined;
    return access && memoReturn(client, memoOwner(value.observation?.id, locale, view, entry), access.current);
  }, [access, client, value.observation, locale, view, router]);
  const retry = () => {
    void client.invalidateQueries({ queryKey: ['session'], exact: true });
    void exposure.refetch();
  };
  if (view === 'notebooks' || (!view && directory && !canList && !canCapture)) {
    return (
      <KnowledgeNavigationRoute
        collaborationActions={
          canList || canCapture ? (
            <Link to="/knowledge" search={{}} preload={false} className={knowledgeActionLink}>
              {m.knowledge_memo_recent()}
            </Link>
          ) : null
        }
      />
    );
  }
  const destinationClass =
    canList && !capture && access
      ? shellNavigationLinkClass
      : buttonVariants({ variant: 'ghost', className: memoShortcut });
  const notebookAction = (
    <>
      {choose && (
        <Link to="/knowledge/new" search={{ destination: 'notebook' }} preload={false} className={destinationClass}>
          <NotebookPen aria-hidden />
          {m.knowledge_private_create_kind()}
        </Link>
      )}
      {directory && (
        <Link to="/knowledge" search={{ view: 'notebooks' }} preload={false} className={destinationClass}>
          <NotebookTabs aria-hidden />
          {m.rw_knowledge_notebooks()}
        </Link>
      )}
    </>
  );
  const tableAction = !capture && (
    <Link to="/knowledge" search={{ view: 'table' }} preload={false} className={destinationClass}>
      <Table2 aria-hidden />
      {tableCopy[locale].name}
    </Link>
  );
  const failed =
    session.state === 'unavailable' ||
    (session.state === 'signed-in' && (!isKnowledgeId(viewer) || !csrfToken)) ||
    value.rejected ||
    exposure.isError ||
    exposure.data?.state === 'unavailable';
  const visitor =
    (!view || view === 'templates') &&
    !capture &&
    session.state === 'signed-out' &&
    !failed &&
    source.read()?.state === 'signed-out';
  const admitted =
    view === 'tasks'
      ? canList && access?.can('search') && access.can('read')
      : view === 'journal'
        ? canList && access?.can('search')
        : view === 'templates'
          ? canCapture
          : canCapture || canList;
  const destination = `/${locale}/knowledge${capture ? '/new' : view ? '?view=' + view : ''}`;
  return (
    <div
      className={`mx-auto w-full min-w-0 space-y-4 pb-12 [overflow-wrap:anywhere] ${visitor ? 'max-w-3xl' : 'max-w-6xl'}`}
    >
      {(!access || failed || retired === owner || !admitted) && (
        <header className="flex flex-wrap items-center justify-between gap-2">
          <ProductHeading product="notes" />
          {view && !visitor && (
            <h2 className="text-lg font-semibold">
              {view === 'journal'
                ? m.notes_daily_journal()
                : view === 'tasks'
                  ? m.notes_tasks_title()
                  : m.notes_form_title()}
            </h2>
          )}
          {session.state === 'signed-in' && notebookAction}
          {visitor && tableAction}
        </header>
      )}
      {visitor ? (
        <MemoVisitor
          key={owner + (view ?? '')}
          startWithTemplates={view === 'templates'}
          locale={locale}
          current={() =>
            source.snapshot() === revision && source.read()?.state === 'signed-out' && getLocale() === locale
          }
        />
      ) : session.state === 'signed-out' ? (
        <a href={websiteSignInHref(destination)} className={buttonVariants({ className: knowledgeControl })}>
          {m.account_sign_in()}
        </a>
      ) : failed || retired === owner ? (
        <div className="space-y-2">
          <p role="alert">{retired === owner ? m.knowledge_private_retired() : m.knowledge_private_unavailable()}</p>
          <Button className={knowledgeControl} onClick={retry}>
            {m.knowledge_navigation_retry()}
          </Button>
        </div>
      ) : !access || !returning || !viewer || exposure.isPending ? (
        <p role="status">{m.knowledge_private_preparing()}</p>
      ) : !admitted ? (
        <p role="status">{m.knowledge_navigation_denied()}</p>
      ) : (
        <AuthoringDepartureBoundary key={owner + (view ?? '')} sessionBound fallbackFocus={selectionFallbackFocus}>
          <MemoWorkspace
            accountId={viewer}
            entry={router.history.location.state.__TSR_key}
            operations={access}
            locale={locale}
            returning={returning}
            capture={capture}
            start={view}
            notebooks={
              <>
                {notebookAction}
                {tableAction}
              </>
            }
            canDevelop={choose && !!canList && access.can('read')}
          />
        </AuthoringDepartureBoundary>
      )}
    </div>
  );
}
