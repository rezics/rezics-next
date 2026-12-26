import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link } from '@tanstack/react-router';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { m } from '../paraglide/messages.js';
import {
  KNOWLEDGE_NOTEBOOK_TRASH_QUERY_MAX,
  type KnowledgeNotebookTrashRead,
  type KnowledgeNotebookTrashRequest,
} from './notebook-trash-read';
import { knowledgeActionLink, knowledgeControl } from './workspace';

export type KnowledgeNotebookTrashOperations = Readonly<{
  read(request: KnowledgeNotebookTrashRequest): Promise<KnowledgeNotebookTrashRead>;
  current(): boolean;
  subscribeRetirement(retire: () => void): () => void;
}>;

type Props = Readonly<{
  binding: string;
  notebookId: string;
  locale: string;
  operations: KnowledgeNotebookTrashOperations;
}>;

type Terminal = Extract<KnowledgeNotebookTrashRead, { state: 'denied' | 'not-found' }>;
type View =
  | { state: 'closed' | 'retired' }
  | Terminal
  | (({ state: 'loading' } | Exclude<KnowledgeNotebookTrashRead, Terminal>) & {
      request: KnowledgeNotebookTrashRequest;
    });

export function KnowledgeNotebookTrashPanel({ binding, ...props }: Props) {
  return <NotebookTrashOwner key={JSON.stringify([binding, props.notebookId, props.locale])} {...props} />;
}

function NotebookTrashOwner({ notebookId, locale, operations }: Omit<Props, 'binding'>) {
  const region = useId();
  const headingId = `${region}-title`;
  const input = `${region}-search`;
  const options = { locale: locale as never };
  const [view, setView] = useState<View>({ state: 'closed' });
  const [draft, setDraft] = useState('');
  const [now, setNow] = useState(Date.now);
  const attempt = useRef(0);
  const owner = useRef(operations);
  const toggle = useRef<HTMLButtonElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const page = view.state === 'ready' ? view.page : null;
  const terminal = view.state === 'denied' || view.state === 'not-found';
  const message = `${region}-message`;
  const dismiss = useCallback((state: 'closed' | 'retired') => {
    attempt.current += 1;
    setDraft('');
    setView({ state });
  }, []);
  useLayoutEffect(() => {
    if (owner.current !== operations) {
      owner.current = operations;
      dismiss('closed');
    }
    const retire = () => dismiss('retired');
    const stop = operations.subscribeRetirement(retire);
    if (!operations.current()) retire();
    return () => {
      attempt.current += 1;
      stop();
    };
  }, [operations, dismiss]);

  // Only the displayed deadline changes. The exact document visit owns eligibility and all commands.
  useEffect(() => {
    if (!page) return;
    const next = Math.min(...page.documents.map((row) => Date.parse(row.restoreUntil)).filter((time) => time > now));
    if (!Number.isFinite(next)) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.min(2_147_483_647, Math.max(0, next - Date.now())));
    return () => window.clearTimeout(timer);
  }, [now, page]);

  useLayoutEffect(() => {
    const root = results.current;
    if (!root || view.state === 'loading' || !operations.current()) return;
    if (root.ownerDocument.activeElement !== root || root.closest('[hidden], [inert]')) return;
    const next = terminal
      ? toggle.current
      : (root.querySelector<HTMLElement>('[data-trash-next]') ?? root.querySelector('a'));
    next?.focus();
  }, [view, terminal, operations]);

  async function load(request: KnowledgeNotebookTrashRequest, opening = false) {
    if (!operations.current()) {
      dismiss('retired');
      return;
    }
    const current = ++attempt.current;
    if (!opening) results.current?.focus();
    setView({ state: 'loading', request });
    const result = await operations
      .read(request)
      .catch((): KnowledgeNotebookTrashRead => ({ state: 'unavailable', status: 503 }));
    if (attempt.current !== current) return;
    if (!operations.current()) {
      dismiss('retired');
      return;
    }
    if (result.state === 'denied' || result.state === 'not-found') {
      const root = results.current;
      if (root?.parentElement?.contains(root.ownerDocument.activeElement)) root.focus();
      setDraft('');
      setView(result);
      return;
    }
    if (result.state === 'ready') setNow(Date.now());
    setView({ ...result, request });
  }

  function guardDocument(event: MouseEvent<HTMLAnchorElement>) {
    if (operations.current() && owner.current === operations) return;
    event.preventDefault();
    dismiss('retired');
  }

  if (view.state === 'retired' || !operations.current()) return null;
  const open = view.state !== 'closed';
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'medium' });
  const heading = m.knowledge_notebook_trash_heading({}, options);
  const applied = 'request' in view ? view.request.q : '';
  const duplicates = identityPeers(
    page?.documents ?? [],
    (row) => row.documentId,
    (row) => [row.title, date.format(new Date(row.trashedAt)), date.format(new Date(row.restoreUntil))],
  );
  return (
    <section aria-labelledby={headingId} className="min-w-0 border-t border-border py-2">
      <h2 id={headingId}>
        <Button
          ref={toggle}
          type="button"
          variant="ghost"
          className={knowledgeControl}
          aria-expanded={open}
          aria-controls={region}
          aria-describedby={terminal ? message : undefined}
          onClick={() => (open ? dismiss('closed') : void load({ q: '', cursor: null }, true))}
        >
          <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : undefined} />
          {heading}
        </Button>
      </h2>
      <div id={region} hidden={!open} className="min-w-0 space-y-4 pb-3 pt-2">
        {open && !terminal && (
          <form
            className="min-w-0 space-y-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (view.state !== 'loading') void load({ q: draft.trim(), cursor: null });
            }}
          >
            <label htmlFor={input} className="text-sm font-medium">
              {m.knowledge_notebook_trash_search({}, options)}
            </label>
            <div className="flex min-w-0 flex-wrap gap-2">
              <Input
                type="search"
                autoComplete="off"
                spellCheck={false}
                id={input}
                value={draft}
                maxLength={KNOWLEDGE_NOTEBOOK_TRASH_QUERY_MAX}
                onChange={(event) => setDraft(event.currentTarget.value)}
                className="min-w-0 flex-1"
              />
              <Button
                className={`${knowledgeControl} aria-disabled:opacity-60`}
                type="submit"
                aria-disabled={view.state === 'loading'}
              >
                {m.search_submit({}, options)}
              </Button>
            </div>
          </form>
        )}
        <div
          ref={results}
          tabIndex={-1}
          className="min-w-0 scroll-mt-20 space-y-3 wrap-anywhere"
          aria-busy={view.state === 'loading'}
        >
          {applied && (
            <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3">
              <p className="min-w-0 text-sm text-muted-foreground">
                {m.rwkbtrash_applied({}, options)} <bdi className="font-medium text-foreground">{applied}</bdi>
              </p>
              {view.state === 'ready' && page && (
                <Button
                  type="button"
                  variant="link"
                  data-trash-next={(!page.documents.length && !page.next && !view.request.cursor) || undefined}
                  aria-describedby={page.documents.length ? undefined : message}
                  className={`${knowledgeControl} px-0`}
                  onClick={() => {
                    setDraft('');
                    void load({ q: '', cursor: null });
                  }}
                >
                  {m.knowledge_notebook_trash_unfiltered({}, options)}
                </Button>
              )}
            </div>
          )}
          {view.state === 'loading' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
          {view.state === 'ready' && page && (
            <>
              {page.documents.length ? (
                <>
                  <p className="text-sm text-muted-foreground">{m.rwkbtrash_review({}, options)}</p>
                  <ul className="min-w-0 divide-y divide-border border-y border-border" aria-label={heading}>
                    {page.documents.map((row, index) => {
                      const details = `${region}-document-${index}`;
                      const expired = Date.parse(row.restoreUntil) <= now;
                      const peers = duplicates.get(row.documentId);
                      return (
                        <li key={row.documentId} className="min-w-0 pb-3 pt-1">
                          <Link
                            to="/knowledge/notebooks/$notebookId/documents/$documentId"
                            params={{ notebookId, documentId: row.documentId }}
                            preload={false}
                            onClickCapture={guardDocument}
                            onAuxClickCapture={guardDocument}
                            aria-describedby={details}
                            data-trash-next={!expired || undefined}
                            className={`${knowledgeActionLink} w-full scroll-mt-20 justify-between gap-2 py-2 text-base font-medium`}
                          >
                            <span className="min-w-0 whitespace-pre-wrap">
                              <bdi>{row.title.trim() || shortenIdentifier(row.documentId, peers)}</bdi>
                              {peers && row.title.trim() && (
                                <code dir="ltr" className="ms-2 font-mono text-xs font-normal text-muted-foreground">
                                  {shortenIdentifier(row.documentId, peers)}
                                </code>
                              )}
                            </span>
                            <ChevronRight aria-hidden="true" className="size-4 shrink-0 rtl:rotate-180" />
                          </Link>
                          <div id={details} className="space-y-1 text-sm leading-relaxed text-muted-foreground">
                            <div className="flex flex-wrap gap-x-5 gap-y-1">
                              <p>
                                {m.knowledge_notebook_trash_date({}, options)}{' '}
                                <time dateTime={row.trashedAt}>{date.format(new Date(row.trashedAt))}</time>
                              </p>
                              <p className={expired ? undefined : 'font-medium text-foreground'}>
                                {m.knowledge_lifecycle_window({}, options)}{' '}
                                <time dateTime={row.restoreUntil}>{date.format(new Date(row.restoreUntil))}</time>
                              </p>
                            </div>
                            {expired && (
                              <p className="font-medium text-foreground">
                                {m.knowledge_lifecycle_expired({}, options)}
                              </p>
                            )}
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </>
              ) : (
                <p
                  id={message}
                  role="status"
                  tabIndex={-1}
                  data-trash-next={(!page.next && !applied && view.request.cursor === null) || undefined}
                >
                  {page.next
                    ? m.knowledge_navigation_sparse({}, options)
                    : view.request.q || view.request.cursor !== null
                      ? m.knowledge_notebook_trash_no_matches({}, options)
                      : m.knowledge_notebook_trash_empty({}, options)}
                </p>
              )}
              {(view.request.cursor !== null || page.next !== null) && (
                <div className="flex flex-wrap gap-2">
                  {page.next !== null && (
                    <Button
                      data-trash-next
                      aria-describedby={page.documents.length ? undefined : message}
                      className={knowledgeControl}
                      onClick={() => void load({ ...view.request, cursor: page.next })}
                    >
                      {m.knowledge_navigation_more({}, options)}
                    </Button>
                  )}
                  {view.request.cursor !== null && (
                    <Button
                      variant="outline"
                      data-trash-next={(!page.documents.length && !page.next) || undefined}
                      aria-describedby={page.documents.length ? undefined : message}
                      className={knowledgeControl}
                      onClick={() => void load({ ...view.request, cursor: null })}
                    >
                      {m.knowledge_notebook_trash_restart({}, options)}
                    </Button>
                  )}
                </div>
              )}
              {applied && (
                <p className="text-sm text-muted-foreground">{m.knowledge_notebook_trash_parent({}, options)}</p>
              )}
            </>
          )}
          {terminal && (
            <p id={message} role="alert">
              {view.state === 'denied'
                ? m.knowledge_navigation_denied({}, options)
                : m.knowledge_notebook_trash_missing({}, options)}
            </p>
          )}
          {view.state === 'stale' && (
            <>
              <p id={message} role="alert">
                {m.knowledge_notebook_trash_changed({}, options)}
              </p>
              <Button
                data-trash-next
                aria-describedby={message}
                variant="outline"
                className={knowledgeControl}
                onClick={() => void load({ ...view.request, cursor: null })}
              >
                {m.knowledge_notebook_trash_restart({}, options)}
              </Button>
            </>
          )}
          {view.state === 'unavailable' && (
            <>
              <p id={message} role="alert">
                {m.knowledge_navigation_unavailable({}, options)}
              </p>
              <Button
                data-trash-next
                aria-describedby={message}
                variant="outline"
                className={knowledgeControl}
                onClick={() => void load(view.request)}
              >
                {m.knowledge_navigation_retry({}, options)}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
