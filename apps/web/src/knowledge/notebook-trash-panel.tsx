import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Link } from '@tanstack/react-router';
import { ChevronDown } from 'lucide-react';
import { useCallback, useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import {
  KNOWLEDGE_NOTEBOOK_TRASH_QUERY_MAX,
  type KnowledgeNotebookTrashRead,
  type KnowledgeNotebookTrashRequest,
} from './notebook-trash-read';
import { knowledgeControl, knowledgeLink } from './workspace';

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

type View =
  | { state: 'closed' | 'retired' }
  | ({ state: 'loading' } & { request: KnowledgeNotebookTrashRequest })
  | (KnowledgeNotebookTrashRead & { request: KnowledgeNotebookTrashRequest });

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
  const attempt = useRef(0);
  const results = useRef<HTMLDivElement>(null);
  const dismiss = useCallback((state: 'closed' | 'retired') => {
    attempt.current += 1;
    setDraft('');
    setView({ state });
  }, []);
  useLayoutEffect(() => {
    const retire = () => dismiss('retired');
    const stop = operations.subscribeRetirement(retire);
    if (!operations.current()) retire();
    return () => {
      attempt.current += 1;
      stop();
    };
  }, [operations, dismiss]);

  async function load(request: KnowledgeNotebookTrashRequest) {
    if (!operations.current()) {
      dismiss('retired');
      return;
    }
    const current = ++attempt.current;
    setView({ state: 'loading', request });
    const result = await operations
      .read(request)
      .catch((): KnowledgeNotebookTrashRead => ({ state: 'unavailable', status: 503 }));
    if (attempt.current !== current) return;
    if (!operations.current()) {
      dismiss('retired');
      return;
    }
    setView({ ...result, request });
  }

  if (view.state === 'retired') return null;
  const open = view.state !== 'closed';
  const date = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeStyle: 'short' });
  const heading = m.knowledge_notebook_trash_heading({}, options);
  const page = view.state === 'ready' ? view.page : null;
  return (
    <section aria-labelledby={headingId} className="min-w-0 border-t border-border py-2">
      <h2 id={headingId}>
        <Button
          type="button"
          variant="ghost"
          className={knowledgeControl}
          aria-expanded={open}
          aria-controls={region}
          onClick={() => (open ? dismiss('closed') : void load({ q: '', cursor: null }))}
        >
          <ChevronDown aria-hidden="true" className={open ? 'rotate-180' : undefined} />
          {heading}
        </Button>
      </h2>
      <div id={region} hidden={!open} className="min-w-0 space-y-4 pb-3 pt-2">
        {open && (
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
        <div ref={results} tabIndex={-1} className="space-y-3" aria-busy={view.state === 'loading'}>
          {view.state === 'loading' && <p role="status">{m.knowledge_navigation_preparing({}, options)}</p>}
          {view.state === 'ready' && page && (
            <>
              {view.request.q && (
                <div className="space-y-2">
                  <p className="text-sm">{m.knowledge_notebook_trash_parent({}, options)}</p>
                  <Button
                    type="button"
                    variant="outline"
                    className={knowledgeControl}
                    onClick={() => {
                      results.current?.focus();
                      setDraft('');
                      void load({ q: '', cursor: null });
                    }}
                  >
                    {m.knowledge_notebook_trash_unfiltered({}, options)}
                  </Button>
                </div>
              )}
              {page.documents.length ? (
                <ul className="min-w-0 divide-y divide-border">
                  {page.documents.map((row) => (
                    <li key={row.documentId} className="min-w-0 space-y-1 py-3">
                      <Link
                        to="/knowledge/notebooks/$notebookId/documents/$documentId"
                        params={{ notebookId, documentId: row.documentId }}
                        preload={false}
                        className={`${knowledgeLink} text-base font-medium`}
                      >
                        {row.title}
                      </Link>
                      <p className="text-sm text-muted-foreground">
                        {m.knowledge_notebook_trash_date({}, options)}{' '}
                        <time dateTime={row.trashedAt}>{date.format(new Date(row.trashedAt))}</time>
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {m.knowledge_lifecycle_window({}, options)}{' '}
                        <time dateTime={row.restoreUntil}>{date.format(new Date(row.restoreUntil))}</time>
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p role="status">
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
                      className={knowledgeControl}
                      onClick={() => {
                        results.current?.focus();
                        void load({ ...view.request, cursor: page.next });
                      }}
                    >
                      {m.knowledge_navigation_more({}, options)}
                    </Button>
                  )}
                  {view.request.cursor !== null && (
                    <Button
                      variant="outline"
                      className={knowledgeControl}
                      onClick={() => {
                        results.current?.focus();
                        void load({ ...view.request, cursor: null });
                      }}
                    >
                      {m.knowledge_notebook_trash_restart({}, options)}
                    </Button>
                  )}
                </div>
              )}
            </>
          )}
          {view.state === 'denied' && <p role="alert">{m.knowledge_navigation_denied({}, options)}</p>}
          {view.state === 'not-found' && <p role="alert">{m.knowledge_notebook_trash_missing({}, options)}</p>}
          {view.state === 'stale' && (
            <>
              <p role="alert">{m.knowledge_notebook_trash_changed({}, options)}</p>
              <Button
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
              <p role="alert">{m.knowledge_navigation_unavailable({}, options)}</p>
              <Button variant="outline" className={knowledgeControl} onClick={() => void load(view.request)}>
                {m.knowledge_navigation_retry({}, options)}
              </Button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
