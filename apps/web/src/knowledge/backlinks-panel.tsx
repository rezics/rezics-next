import { Button } from '@rezics/ui/shadcn/button';
import { Link } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import type { OperationAdmission } from '../kernel/exposure';
import { createAuthoringNavigationFocus } from '../editor/authoring-navigation-focus';
import { m } from '../paraglide/messages.js';
import { readerSessionSource } from '../reader/lifetime';
import type { KnowledgeBacklinksRead, KnowledgeBacklinksRequest } from './backlinks-read';
import type { KnowledgeHistoryBinding, KnowledgeHistoryRow } from './history';
import {
  firstKnowledgeHistoryPage,
  nextKnowledgeHistoryPage,
  previousKnowledgeHistoryPage,
  retainKnowledgeHistoryNavigation,
  type KnowledgeHistoryNavigation,
} from './history-navigation';
import type { KnowledgeNavigationPage, KnowledgeNavigationResult, KnowledgeNotebookRow } from './navigation-read';
import type { KnowledgePrivateAddress } from './private-knowledge';
import { referenceCopy } from './reference-copy';
import { rememberReferenceRepair, type ReferenceRepairSelection } from './reference-repair-selection';
import { KnowledgeDetails, knowledgeControl, knowledgeLink } from './workspace';

export type KnowledgeHistoryBacklinks = Readonly<{
  admission: OperationAdmission;
  ownedAdmission: OperationAdmission;
  repairAdmission?: OperationAdmission;
  read(
    address: KnowledgePrivateAddress,
    request: KnowledgeBacklinksRequest,
    expected: KnowledgeHistoryBinding,
  ): Promise<KnowledgeBacklinksRead>;
  readNotebooks(cursor: string | null, expected: KnowledgeHistoryBinding): Promise<KnowledgeNavigationResult>;
}>;

type Selection = Pick<KnowledgeNotebookRow, 'notebookId' | 'title'>;
type ReadView =
  | { state: 'idle' | 'loading' }
  | Exclude<KnowledgeBacklinksRead, { state: 'ready' | 'unavailable' }>
  | (Extract<KnowledgeBacklinksRead, { state: 'ready' }> & { navigation: KnowledgeHistoryNavigation })
  | { state: 'unavailable'; navigation: KnowledgeHistoryNavigation };
type NotebookRead =
  | Exclude<KnowledgeNavigationResult, { state: 'ready' }>
  | { state: 'ready'; page: Extract<KnowledgeNavigationPage, { kind: 'owned' }> };
type NotebookView = ({ state: 'loading' } | NotebookRead) & { cursor: string | null };

function ReferenceRepairLink({
  selection,
  expected,
  locale,
  current,
}: {
  selection: ReferenceRepairSelection;
  expected: { viewer: string; csrfToken: string };
  locale: string;
  current: () => boolean;
}) {
  const client = useQueryClient();
  const [token] = useState(() => crypto.randomUUID());
  return (
    <Link
      to="/knowledge/notebooks/$notebookId/documents/$documentId"
      params={selection.address}
      search={{ referenceRepair: token }}
      preload={false}
      className={knowledgeLink}
      onClick={(event) => {
        if (!current()) {
          event.preventDefault();
          return;
        }
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
        const remembered = rememberReferenceRepair(client, {
          token,
          selection,
          expected,
          sessionRevision: readerSessionSource(client).snapshot(),
          locale,
        });
        if (!remembered) event.preventDefault();
      }}
    >
      {m.knowledge_reference_repair_action({}, { locale: locale as never })}
    </Link>
  );
}

export function KnowledgeBacklinksPanel({
  address,
  target,
  binding,
  operations,
  locale,
  isCurrent,
  onRetire,
  region,
}: {
  address: KnowledgePrivateAddress;
  target: Pick<KnowledgeHistoryRow, 'revisionId' | 'sha256'>;
  binding: KnowledgeHistoryBinding;
  operations: KnowledgeHistoryBacklinks;
  locale: string;
  isCurrent: () => boolean;
  onRetire: (state: 'retired' | 'signed-out') => void;
  region: string;
}) {
  const heading = useId();
  const pickerHeading = useId();
  const options = { locale: locale as never };
  const [view, setView] = useState<ReadView>({ state: 'idle' });
  const [notebooks, setNotebooks] = useState<NotebookView | null>(null);
  const [selection, setSelection] = useState<Selection | null>(null);
  const [focus] = useState(createAuthoringNavigationFocus);
  const results = useRef<HTMLDivElement>(null);
  const notebookHeading = useRef<HTMLHeadingElement>(null);
  const chooseNotebook = useRef<HTMLButtonElement>(null);
  const arrive = useRef<'results' | 'notebooks' | 'choose-notebook' | null>(null);
  const active = useRef(false);
  const running = useRef(false);
  const sequence = useRef(0);
  const currentOwner = useRef(isCurrent);
  currentOwner.current = isCurrent;

  useLayoutEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      sequence.current++;
      running.current = false;
      focus.cancel();
      arrive.current = null;
    };
  }, [focus]);
  useLayoutEffect(() => {
    const target = arrive.current;
    if (target === null) return;
    arrive.current = null;
    focus.arrive(
      target === 'results'
        ? results.current
        : target === 'notebooks'
          ? notebookHeading.current
          : chooseNotebook.current,
    );
  });

  const sourceNotebookId = selection?.notebookId ?? address.notebookId;
  const expected = { viewer: binding.viewer, csrfToken: binding.csrfToken };
  const current = () => active.current && currentOwner.current();
  function begin(event: MouseEvent<HTMLElement>) {
    if (!current() || running.current) return null;
    const ticket = ++sequence.current;
    running.current = true;
    focus.request(event.currentTarget, event.detail === 0, () => current() && sequence.current === ticket);
    return ticket;
  }
  function complete(ticket: number, state: KnowledgeBacklinksRead['state'] | NotebookRead['state']) {
    if (ticket !== sequence.current || !current()) return false;
    running.current = false;
    if (state === 'retired' || state === 'signed-out') {
      setView({ state: 'idle' });
      setNotebooks(null);
      setSelection(null);
      focus.cancel();
      onRetire(state);
      return false;
    }
    return true;
  }
  async function read(navigation: KnowledgeHistoryNavigation, event: MouseEvent<HTMLElement>) {
    const ticket = begin(event);
    if (ticket === null) return;
    const request: KnowledgeBacklinksRequest = {
      revisionId: target.revisionId,
      sha256: target.sha256,
      sourceNotebookId,
      cursor: navigation.cursor,
    };
    setView({ state: 'loading' });
    const result = await operations
      .read(address, request, expected)
      .catch((): KnowledgeBacklinksRead => ({ state: 'unavailable' }));
    if (!complete(ticket, result.state)) return;
    if (result.state === 'denied') setSelection(null);
    arrive.current = 'results';
    if (result.state === 'ready') {
      setView({ ...result, navigation: retainKnowledgeHistoryNavigation(navigation, result.page.next) });
    } else if (result.state === 'unavailable') {
      setView({ state: 'unavailable', navigation });
    } else {
      setView(result);
    }
  }
  async function readNotebooks(cursor: string | null, event: MouseEvent<HTMLElement>) {
    const ticket = begin(event);
    if (ticket === null) return;
    setNotebooks({ state: 'loading', cursor });
    const result = await operations
      .readNotebooks(cursor, expected)
      .catch((): KnowledgeNavigationResult => ({ state: 'unavailable' }));
    if (!complete(ticket, result.state)) return;
    if (result.state === 'denied') {
      setView({ state: 'idle' });
      setSelection(null);
    }
    arrive.current = 'notebooks';
    setNotebooks(
      result.state !== 'ready'
        ? { ...result, cursor }
        : result.page.kind === 'owned' && (cursor === null || result.page.next !== cursor)
          ? { state: 'ready', page: result.page, cursor }
          : { state: 'unavailable', cursor },
    );
  }
  function dismissNotebooks(event: MouseEvent<HTMLElement>) {
    if (!current()) return;
    const ticket = ++sequence.current;
    running.current = false;
    focus.request(event.currentTarget, event.detail === 0, () => current() && sequence.current === ticket);
    arrive.current = 'choose-notebook';
    setNotebooks(null);
  }
  function selectNotebook(row: Selection | null, event: MouseEvent<HTMLElement>) {
    if (!current()) return;
    dismissNotebooks(event);
    setView({ state: 'idle' });
    setSelection(row?.notebookId === address.notebookId ? null : row);
  }

  const common = { type: 'button' as const, variant: 'outline' as const, className: knowledgeControl };
  const roleCopy = referenceCopy(locale);
  const { page, navigation } = view.state === 'ready' ? view : { page: null, navigation: null };
  const next = page?.next ?? null;
  return (
    <section id={region} aria-labelledby={heading} className="min-w-0 space-y-4 border-t border-border pt-4">
      <h4 id={heading} className="font-semibold">
        {m.knowledge_backlinks_heading({}, options)}
      </h4>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <span className="font-medium">{m.knowledge_backlinks_scope({}, options)}</span>
        <bdi>{selection?.title ?? m.knowledge_backlinks_current_notebook({}, options)}</bdi>
      </p>
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button
          {...common}
          aria-disabled={view.state === 'loading' || notebooks !== null}
          className={`${knowledgeControl} aria-disabled:opacity-60`}
          onClick={(event) => {
            if (notebooks === null) void read(firstKnowledgeHistoryPage(), event);
          }}
        >
          {view.state === 'stale'
            ? m.knowledge_backlinks_restart({}, options)
            : m.knowledge_backlinks_search({}, options)}
        </Button>
        {operations.ownedAdmission === 'available' && (
          <Button
            {...common}
            ref={chooseNotebook}
            aria-expanded={notebooks !== null}
            aria-controls={notebooks === null ? undefined : pickerHeading}
            aria-disabled={view.state === 'loading' || notebooks !== null}
            className={`${knowledgeControl} aria-disabled:opacity-60`}
            onClick={(event) => {
              if (notebooks === null) void readNotebooks(null, event);
            }}
          >
            {m.knowledge_backlinks_other_notebook({}, options)}
          </Button>
        )}
      </div>
      {notebooks !== null ? (
        <div id={pickerHeading} aria-busy={notebooks.state === 'loading'} className="min-w-0 space-y-3">
          <h5 ref={notebookHeading} tabIndex={-1} className="text-sm font-medium">
            {m.knowledge_backlinks_other_notebook({}, options)}
          </h5>
          {notebooks.state === 'loading' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
          {notebooks.state === 'ready' && (
            <>
              <ul className="divide-y divide-border">
                {notebooks.page.notebooks.map((row) => (
                  <li key={row.notebookId}>
                    <Button {...common} variant="ghost" onClick={(event) => selectNotebook(row, event)}>
                      <bdi>{row.title}</bdi>
                    </Button>
                  </li>
                ))}
              </ul>
              {!notebooks.page.notebooks.length && (
                <p role="status">
                  {notebooks.page.next
                    ? m.knowledge_navigation_sparse({}, options)
                    : m.knowledge_navigation_empty({}, options)}
                </p>
              )}
            </>
          )}
          {notebooks.state === 'denied' && <p role="alert">{m.knowledge_private_denied({}, options)}</p>}
          {notebooks.state === 'changed' && <p role="alert">{m.knowledge_backlinks_changed({}, options)}</p>}
          {notebooks.state === 'unavailable' && <p role="alert">{m.knowledge_navigation_unavailable({}, options)}</p>}
          <div className="flex flex-wrap gap-2">
            {notebooks.state === 'ready' && notebooks.page.next !== null && (
              <Button {...common} onClick={(event) => void readNotebooks(notebooks.page.next, event)}>
                {m.knowledge_navigation_more({}, options)}
              </Button>
            )}
            {notebooks.state === 'unavailable' && (
              <Button {...common} onClick={(event) => void readNotebooks(notebooks.cursor, event)}>
                {m.knowledge_navigation_retry({}, options)}
              </Button>
            )}
            {notebooks.state === 'changed' && (
              <Button {...common} onClick={(event) => void readNotebooks(null, event)}>
                {m.knowledge_backlinks_restart({}, options)}
              </Button>
            )}
            {selection !== null && (
              <Button {...common} onClick={(event) => selectNotebook(null, event)}>
                {m.knowledge_backlinks_current_notebook({}, options)}
              </Button>
            )}
            <Button {...common} onClick={dismissNotebooks}>
              {m.editor_cancel({}, options)}
            </Button>
          </div>
        </div>
      ) : (
        view.state !== 'idle' && (
          <div
            ref={results}
            tabIndex={-1}
            className="min-w-0 space-y-3 focus-visible:outline-2 focus-visible:outline-ring"
            aria-busy={view.state === 'loading'}
          >
            {view.state === 'loading' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
            {page && navigation && (
              <>
                {page.items.length ? (
                  <>
                    <p className="text-sm text-muted-foreground">{m.knowledge_backlinks_source_current({}, options)}</p>
                    <ul className="min-w-0 divide-y divide-border">
                      {page.items.map((item) => (
                        <li key={item.documentId} className="min-w-0 space-y-2 py-3">
                          <Link
                            to="/knowledge/notebooks/$notebookId/documents/$documentId"
                            params={{ notebookId: sourceNotebookId, documentId: item.documentId }}
                            preload={false}
                            className={knowledgeLink}
                          >
                            <bdi>{item.title}</bdi>
                          </Link>
                          {item.copiedFromTarget && (
                            <p className="text-sm">{m.knowledge_backlinks_copy({}, options)}</p>
                          )}
                          {item.references.length > 0 && (
                            <ul className="min-w-0 space-y-1 text-sm">
                              {item.references.map((reference) => (
                                <li key={reference.referenceId} className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                  <span>{roleCopy.roles[reference.role]}</span>
                                  {item.references.length > 1 ? (
                                    <bdi dir="ltr" className="font-mono [overflow-wrap:anywhere]">
                                      {reference.referenceId}
                                    </bdi>
                                  ) : null}
                                  {operations.repairAdmission === 'available' ? (
                                    <ReferenceRepairLink
                                      selection={{
                                        address: { notebookId: sourceNotebookId, documentId: item.documentId },
                                        sourceRevisionId: item.revisionId,
                                        sourceSha256: item.sha256,
                                        ...reference,
                                        target: {
                                          kind: 'revision',
                                          documentId: address.documentId,
                                          revisionId: target.revisionId,
                                          sha256: target.sha256,
                                        },
                                      }}
                                      expected={expected}
                                      locale={locale}
                                      current={current}
                                    />
                                  ) : null}
                                </li>
                              ))}
                            </ul>
                          )}
                          <KnowledgeDetails label={m.knowledge_backlinks_source_revision({}, options)}>
                            <dl className="min-w-0 space-y-2 text-sm">
                              <div>
                                <dt>{m.knowledge_private_revision({}, options)}</dt>
                                <dd className="break-all">
                                  <bdi dir="ltr">{item.revisionId}</bdi>
                                </dd>
                              </div>
                              <div>
                                <dt>{m.knowledge_history_digest({}, options)}</dt>
                                <dd className="break-all">
                                  <bdi dir="ltr">{item.sha256}</bdi>
                                </dd>
                              </div>
                              {item.references.some((reference) => reference.sourceBlockId !== undefined) && (
                                <div>
                                  <dt>{roleCopy.sourceBlock}</dt>
                                  {item.references.map(
                                    (reference) =>
                                      reference.sourceBlockId !== undefined && (
                                        <dd key={reference.referenceId} className="break-all">
                                          {roleCopy.roles[reference.role]}{' '}
                                          <bdi dir="ltr">{reference.sourceBlockId}</bdi>
                                        </dd>
                                      ),
                                  )}
                                </div>
                              )}
                            </dl>
                          </KnowledgeDetails>
                        </li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <p role="status">
                    {next !== null
                      ? m.knowledge_backlinks_sparse({}, options)
                      : navigation.cursor === null
                        ? m.knowledge_backlinks_empty({}, options)
                        : m.knowledge_backlinks_end({}, options)}
                  </p>
                )}
                <div className="flex flex-wrap gap-2">
                  {navigation.previous.length > 0 ? (
                    <Button
                      {...common}
                      onClick={(event) => void read(previousKnowledgeHistoryPage(navigation), event)}
                    >
                      {m.knowledge_backlinks_previous({}, options)}
                    </Button>
                  ) : navigation.truncated ? (
                    <Button {...common} onClick={(event) => void read(firstKnowledgeHistoryPage(), event)}>
                      {m.knowledge_backlinks_restart({}, options)}
                    </Button>
                  ) : null}
                  {next !== null && (
                    <Button
                      {...common}
                      onClick={(event) => void read(nextKnowledgeHistoryPage(navigation, next), event)}
                    >
                      {m.knowledge_navigation_more({}, options)}
                    </Button>
                  )}
                </div>
              </>
            )}
            {view.state === 'denied' && <p role="alert">{m.knowledge_private_denied({}, options)}</p>}
            {view.state === 'not-found' && <p role="alert">{m.knowledge_private_not_found({}, options)}</p>}
            {view.state === 'stale' && <p role="alert">{m.knowledge_backlinks_changed({}, options)}</p>}
            {view.state === 'unavailable' && (
              <>
                <p role="alert">{m.knowledge_backlinks_unavailable({}, options)}</p>
                <Button {...common} onClick={(event) => void read(view.navigation, event)}>
                  {m.knowledge_navigation_retry({}, options)}
                </Button>
              </>
            )}
          </div>
        )
      )}
    </section>
  );
}
