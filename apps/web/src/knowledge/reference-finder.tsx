import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { ArrowLeft, Search } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type MouseEvent } from 'react';
import { readWithin } from '../kernel/read-deadline';
import { m } from '../paraglide/messages.js';
import { advanceTrail, startTrail, type PageTrail } from '../search/visited-pages';
import { VisitedPageNavigation } from '../search/visited-page-navigation';
import { validBodyQuery, type BodyPosition, type BodyRead, type BodyRow } from './body-read';
import type { KnowledgeNavigationOperations } from './navigation-page';
import type { LocalReferenceSource } from './reference-local';
import type { TitleRead } from './title-read';
import { knowledgeControl } from './workspace';

export type ReferenceSearch = Pick<KnowledgeNavigationOperations, 'findBodies' | 'findTitles'>;
export type ReferenceHit = BodyRow | Extract<TitleRead, { state: 'ready' }>['rows'][number];
export type ReferencePosition = {
  mode: 'body' | 'title';
  query: string;
  submitted: boolean;
  cursor: string | null;
  trail: PageTrail;
  resume?: BodyPosition['resume'];
  structure?: string;
  titles?: string;
};
type Result = {
  position: ReferencePosition;
  examined: number;
  page: BodyRead | TitleRead | { state: 'pending' | 'paused' };
};

export function firstReferencePage(mode: ReferencePosition['mode'], query: string, submit = true): ReferencePosition {
  return {
    mode,
    query,
    submitted: submit && (mode === 'body' ? validBodyQuery(query) : !!query.trim()),
    cursor: null,
    trail: startTrail(undefined),
  };
}

/** The containing editor already owns a form. Results open a checked selection, never a route. */
export function ReferenceFinder({
  source,
  locale,
  initial,
  remember,
  close,
  inspect,
}: {
  source: LocalReferenceSource;
  locale: string;
  initial: ReferencePosition;
  remember: (position: ReferencePosition) => void;
  close: () => void;
  inspect: (event: MouseEvent<HTMLButtonElement>, row: ReferenceHit, suffix: string) => void;
}) {
  const [position, move] = useState(initial);
  const { mode, query } = position;
  const body = mode === 'body';
  const options = { locale: locale as never };
  const label = body ? m.knowledge_body_open({}, options) : m.knowledge_find_open({}, options);
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const results = useRef<HTMLDivElement>(null);
  const request = useRef<AbortController | null>(null);
  const [result, set] = useState<Result>();
  const current = useRef(source);
  current.current = source;

  // A group crosses at most eight empty scan windows. Resume the interrupted window, not the tree.
  async function run(start: ReferencePosition) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const active = () => !controller.signal.aborted && current.current.current();
    let at = start;
    const seen = new Set(at.trail.prior);
    seen.add(at.cursor ?? undefined);
    let examined = at.resume?.examined ?? 0;
    let windows = at.resume?.windows ?? 0;
    while (active()) {
      const { query } = at;
      const cursor = at.resume?.cursor ?? at.cursor;
      seen.add(cursor ?? undefined);
      set({ position: at, examined, page: { state: 'pending' } });
      const page = await readWithin<BodyRead | TitleRead>(
        async (signal) => {
          const { findBodies, findTitles } = current.current;
          if (at.mode === 'body' && findBodies) return findBodies({ q: query.trim(), cursor }, signal);
          if (at.mode === 'title' && findTitles) return findTitles({ titlePrefix: query.trim(), cursor });
          return { state: 'denied' };
        },
        controller.signal,
        20_000,
      ).catch(() => ({ state: 'unavailable' as const }));
      if (!active()) return;
      if (page.state === 'signed-out' || page.state === 'retired') return current.current.retire(page.state);
      if (page.state !== 'ready') return set({ position: at, examined, page });
      const structure = 'revision' in page ? page.revision.structureRevisionId : page.structureRevisionId;
      if (
        (at.structure && at.structure !== structure) ||
        ('revision' in page && at.titles && page.revision.titleRevisionId !== at.titles) ||
        (page.next && seen.has(page.next))
      ) {
        return set({ position: at, examined, page: { state: 'changed' } });
      }
      at = { ...at, structure, ...('revision' in page && { titles: page.revision.titleRevisionId }) };
      if ('examined' in page) examined += page.examined;
      windows++;
      if ('revision' in page || page.rows.length || !page.next || windows === 8) {
        return set({ position: at, examined, page });
      }
      at = { ...at, resume: { cursor: page.next, examined, windows } };
    }
  }

  useLayoutEffect(() => {
    input.current?.focus();
    return () => request.current?.abort();
  }, []);
  useLayoutEffect(() => {
    set(undefined);
    if (position.submitted) void run(position);
    return () => request.current?.abort();
  }, [position]);

  // Keep the group address for pagination and the last window for a fresh read after a detour.
  useLayoutEffect(() => {
    remember(result?.position ?? position);
  }, [result, position, remember]);

  const page = result?.page;
  const pending = page?.state === 'pending';
  const first = firstReferencePage(mode, query);
  function status() {
    if (pending) return m.notes_find_searching({}, options);
    if (page?.state === 'paused') return m.notes_find_incomplete({}, options);
    if (page?.state !== 'ready') return;
    if (page.rows.length) return page.next ? m.notes_find_incomplete({}, options) : m.knowledge_find_end({}, options);
    if (!body) {
      if (page.next) return m.knowledge_find_more({}, options);
      return position.cursor ? m.knowledge_find_end({}, options) : m.knowledge_find_none({}, options);
    }
    return position.cursor || page.next ? m.knowledge_body_empty({}, options) : m.knowledge_body_none({}, options);
  }

  function submit() {
    if (!pending && first.submitted) {
      move(first);
      results.current?.focus();
    }
  }
  return (
    <section className="min-w-0 space-y-3" aria-label={label}>
      <Button type="button" variant="outline" className={knowledgeControl} onClick={close}>
        <ArrowLeft aria-hidden />
        {m.knowledge_navigation_outline({}, options)}
      </Button>
      <div role="search" aria-label={label} className="space-y-2">
        <label className="block text-sm font-medium" htmlFor={id}>
          {body ? m.knowledge_body_scope({}, options) : m.knowledge_find_prefix({}, options)}
        </label>
        <div className="flex flex-wrap gap-2">
          <Input
            ref={input}
            id={id}
            type="search"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            maxLength={body ? 256 : 512}
            className="ui-control min-w-0 flex-1 basis-40"
            value={query}
            onChange={(event) => move(firstReferencePage(mode, event.currentTarget.value, false))}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                submit();
              }
            }}
          />
          <Button type="button" className={knowledgeControl} disabled={pending || !first.submitted} onClick={submit}>
            <Search aria-hidden />
            {m.search_submit({}, options)}
          </Button>
        </div>
        {body && (
          <p className="text-sm text-muted-foreground">
            {query.trim() && !first.submitted
              ? m.knowledge_body_invalid({}, options)
              : m.knowledge_body_hint({}, options)}
          </p>
        )}
      </div>
      <div ref={results} tabIndex={-1} className="min-w-0 space-y-3 focus-visible:outline-2 focus-visible:outline-ring">
        {result && page && (
          <>
            <p role="status" className="text-sm text-muted-foreground">
              {[body && m.knowledge_body_checked({ count: result.examined }, options), status()]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {pending && body && (
              <Button
                type="button"
                className={knowledgeControl}
                variant="outline"
                onClick={() => {
                  request.current?.abort();
                  set({ ...result, page: { state: 'paused' } });
                  results.current?.focus();
                }}
              >
                {m.notes_find_pause({}, options)}
              </Button>
            )}
            {page.state === 'denied' && <p role="alert">{m.knowledge_navigation_denied({}, options)}</p>}
            {(page.state === 'changed' || page.state === 'unavailable' || page.state === 'paused') && (
              <>
                {page.state !== 'paused' && (
                  <p role="alert">
                    {page.state === 'changed'
                      ? m.knowledge_find_changed({}, options)
                      : m.knowledge_navigation_unavailable({}, options)}
                  </p>
                )}
                <Button
                  type="button"
                  className={knowledgeControl}
                  onClick={() => {
                    if (page.state === 'changed') move(first);
                    else void run(result.position);
                    results.current?.focus();
                  }}
                >
                  {page.state === 'changed'
                    ? m.knowledge_find_restart({}, options)
                    : page.state === 'paused'
                      ? m.notes_find_continue({}, options)
                      : m.knowledge_navigation_retry({}, options)}
                </Button>
              </>
            )}
            {page.state === 'ready' && (
              <>
                <ul className="min-w-0 divide-y divide-border">
                  {page.rows.map((row) => {
                    const peers = page.rows.filter((item) => item.title === row.title).map((item) => item.documentId);
                    const suffix = peers.length > 1 ? ' · ' + shortenIdentifier(row.documentId, peers) : '';
                    return (
                      <li key={row.documentId}>
                        <Button
                          type="button"
                          variant="ghost"
                          disabled={row.documentId === source.documentId}
                          className={`${knowledgeControl} h-auto w-full flex-col items-start gap-1 whitespace-normal px-2 py-3 text-start`}
                          onClick={(event) => inspect(event, row, suffix)}
                        >
                          <bdi className="font-semibold">{row.title + suffix}</bdi>
                          {'ancestors' in row ? (
                            row.ancestors.length > 0 && (
                              <bdi className="text-muted-foreground">{row.ancestors.join(' › ')}</bdi>
                            )
                          ) : (
                            <bdi className="whitespace-pre-wrap">
                              {row.before}
                              <mark className="rounded-sm bg-primary px-0.5 text-primary-foreground">{row.text}</mark>
                              {row.after}
                            </bdi>
                          )}
                        </Button>
                      </li>
                    );
                  })}
                </ul>
                <VisitedPageNavigation
                  current={position.cursor ?? undefined}
                  offered={page.next}
                  trail={position.trail}
                  section={label}
                  locale={locale}
                  onSelect={(cursor, direction) => {
                    move({
                      ...result.position,
                      cursor: cursor ?? null,
                      resume: undefined,
                      trail: advanceTrail(position.trail, position.cursor ?? undefined, cursor, direction),
                    });
                    results.current?.focus();
                    input.current?.scrollIntoView({ block: 'center' });
                  }}
                />
              </>
            )}
          </>
        )}
      </div>
    </section>
  );
}
