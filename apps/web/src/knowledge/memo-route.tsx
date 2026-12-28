import { NotebookPen, NotebookTabs, Table2 } from 'lucide-react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useRouter } from '@tanstack/react-router';
import { useMemo, useState, useSyncExternalStore } from 'react';
import { buttonVariants, Button } from '@rezics/ui/shadcn/button';
import { shellNavigationLinkClass } from '@rezics/ui/platform-bar';
import { useOperation } from '../kernel/exposure';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { readerSessionSource } from '../reader/lifetime';
import { useWorkspaceAdmission } from '../reader/workspace-admission';
import { useSession } from '../session/query';
import { websiteSignInHref } from '../session/return-target';
import { ProductHeading } from '../shell/page-heading';
import { AuthoringDepartureBoundary } from '../threads/authoring-departure';
import { KnowledgeNavigationRoute } from './navigation-route';
import { usePrivateNoteEntry } from './note-entry';
import { isKnowledgeId } from './private-knowledge';
import { prepareKnowledgeOrganizationVisit, readKnowledgeMemoVisit, writeKnowledgeMemoVisit } from './private-server';
import { selectionFallbackFocus } from './public-selection';
import { knowledgeActionLink, knowledgeControl, memoShortcut } from './workspace';
import { tableCopy } from './table/copy';
import { memoReturn } from './memo-return';
import { MemoVisitor } from './memo-visitor';
import { MemoWorkspace, type MemoOperations, type MemoStart } from './memo-workspace';

const operations = [
  'knowledge_memo.create',
  'knowledge_memo.list',
  'knowledge_memo.read',
  'knowledge_memo.revise',
  'knowledge_memo.history',
  'knowledge_memo.trash',
  'knowledge_memo.restore',
  'knowledge_memo.search',
] as const;

/** No memo content, IDs or cursors in route state. Only the browser's admitted owner mounts a workspace. */
export function KnowledgeHome({
  view,
  capture = false,
}: {
  view?: MemoStart | 'notebooks' | undefined;
  capture?: boolean;
}) {
  const client = useQueryClient();
  const session = useSession();
  const source = readerSessionSource(client);
  const revision = useSyncExternalStore(source.subscribe, source.snapshot, source.serverSnapshot);
  const { store, value, exposure } = useWorkspaceAdmission(operations);
  const directory = useOperation('knowledge_notebook.owned_list');
  const choose = usePrivateNoteEntry();
  const locale = getLocale();
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const csrfToken = session.state === 'signed-in' ? session.csrfToken : null;
  const [canCapture, canList] = value.allowed;
  const router = useRouter();
  const [retired, setRetired] = useState<string>();
  // The reader revision also retires a replaced CSRF token. Keep credentials out of React keys.
  const owner = JSON.stringify([value.observation?.id, revision, locale, value.dispatch, capture]);
  const access = useMemo<MemoOperations | null>(() => {
    if (!isKnowledgeId(viewer) || !csrfToken || value.subject !== viewer || !value.observation) return null;
    const expected = { viewer, csrfToken };
    const headers = { 'X-CSRF-Token': csrfToken };
    let active = true;
    const current = () =>
      active &&
      source.snapshot() === revision &&
      getLocale() === locale &&
      store.read() === value &&
      store.headers(viewer)?.['x-csrf-token'] === csrfToken;
    function check<T extends { state: string }>(result: T) {
      if (!current()) return { state: 'retired' } as const;
      if (result.state === 'retired' || result.state === 'signed-out') {
        active = false;
        setRetired(owner);
        return { state: 'retired' } as const;
      }
      return result;
    }
    return {
      current,
      can: (action) => store.allowed(`knowledge_memo.${action}`),
      read: async (request, signal) => {
        if (!current()) return { state: 'retired' };
        return check(
          await readKnowledgeMemoVisit({ data: { expected, request }, headers, ...(signal ? { signal } : {}) }).catch(
            () => ({
              state: 'unavailable' as const,
            }),
          ),
        );
      },
      prepare: async () => {
        if (!current()) return { state: 'retired' };
        const result = await prepareKnowledgeOrganizationVisit({ data: expected, headers }).catch(() => ({
          state: 'unavailable' as const,
        }));
        if (result.state !== 'ready')
          return check({ state: result.state === 'unavailable' ? ('unavailable' as const) : ('retired' as const) });
        if (result.binding.viewer !== viewer || result.binding.csrfToken !== csrfToken)
          return check({ state: 'retired' as const });
        return check(result);
      },
      write: async (intent) => {
        if (!current()) return { state: 'retired' };
        return check(
          await writeKnowledgeMemoVisit({ data: intent, headers }).catch(() => ({ state: 'uncertain' as const })),
        );
      },
    };
  }, [viewer, csrfToken, value, store, source, revision, locale, owner]);

  // A fresh Journal link starts today. Back to the same entry can still restore its short-lived position.
  const returning = useMemo(() => {
    const entry = view ? router.history.location.state.__TSR_key : undefined;
    return access && memoReturn(client, JSON.stringify([value.observation?.id, locale, view, entry]), access.current);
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
