import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ArrowLeft, ChevronRight, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { ReaderFailure } from './contract';
import { narrataReaderCopy } from './reader-copy';
import type { GamebookSession, Reading } from './session';
import { findDecisions, reviewDecision, type DecisionPage } from './visit-search';
import { visitSearchCopy } from './visit-search-copy';

type Request = { query: string; end: number; newer: number[]; step?: number };
type Result =
  | { page: DecisionPage }
  | Awaited<ReturnType<typeof reviewDecision>>
  | { error: 'conflict' | 'denied' | 'unavailable' };

export function VisitSearch({ session, reading }: { session: GamebookSession; reading: Reading }) {
  const { locale } = session.scope;
  const copy = narrataReaderCopy(locale);
  const labels = visitSearchCopy(locale);
  const [words, setWords] = useState('');
  const [request, setRequest] = useState<Request>();
  const [result, setResult] = useState<Result>();
  const scan = useRef<AbortController>(null);
  const [partial, setPartial] = useState<DecisionPage>();
  const back = useRef<HTMLButtonElement>(null);
  const focus = useRef<number | undefined>(undefined);
  const results = useRef<HTMLDivElement>(null);
  const count = reading.timeline.page.count;
  function change(next?: Request) {
    scan.current?.abort();
    setPartial(undefined);
    setResult(undefined);
    setRequest(next);
  }
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    scan.current = controller;
    const { signal } = controller;
    const { step, end, query } = request;
    if (step) back.current?.focus();
    const pending = step
      ? reviewDecision(session, reading, step, signal)
      : findDecisions(session, reading, query, end, signal, (page) => {
          if (!signal.aborted) setPartial(page);
        }).then((page) => ({ page }));
    void pending.then(
      (value) => {
        if (!signal.aborted) setResult(value);
      },
      (error) => {
        if (!signal.aborted)
          setResult({
            error:
              error instanceof ReaderFailure && (error.kind === 'conflict' || error.kind === 'denied')
                ? error.kind
                : 'unavailable',
          });
      },
    );
    return () => controller.abort();
  }, [session, reading, request]);
  useEffect(() => {
    if (!result || request?.step) return;
    const prior = focus.current;
    focus.current = undefined;
    const row = prior && results.current?.querySelector<HTMLButtonElement>('button[data-step="' + prior + '"]');
    (row || results.current)?.focus();
  }, [result, request]);
  return (
    <div className="grid min-w-0 grid-cols-1 gap-3 text-sm">
      {request?.step ? (
        <Button
          ref={back}
          type="button"
          variant="ghost"
          className="ui-control justify-self-start"
          onClick={() => {
            focus.current = request.step;
            change({ query: request.query, end: request.end, newer: request.newer });
          }}
        >
          <ArrowLeft aria-hidden />
          {labels.results}
        </Button>
      ) : (
        <form
          role="search"
          className="grid min-w-0 gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (words.trim()) change({ query: words.trim(), end: count, newer: [] });
          }}
        >
          <p className="text-muted-foreground">{labels.scope}</p>
          <div className="flex min-w-0 gap-2">
            <Input
              autoFocus
              type="search"
              autoComplete="off"
              aria-label={labels.words}
              placeholder={labels.words}
              value={words}
              className="ui-control min-w-0 flex-1"
              onChange={(event) => {
                setWords(event.target.value);
                change();
              }}
            />
            <Button
              type="submit"
              size="icon"
              className="ui-touch-target"
              aria-label={labels.find}
              disabled={!words.trim() || (!!request && !result)}
            >
              <Search aria-hidden />
            </Button>
          </div>
        </form>
      )}
      <div
        ref={results}
        tabIndex={-1}
        className="grid min-w-0 grid-cols-1 gap-2 outline-none"
        aria-busy={!!request && !result}
      >
        {request && !result && (
          <div className="flex flex-wrap gap-2 items-center">
            <p role="status">
              {copy.loading}
              {partial && (
                <>
                  {' '}
                  · {copy.visit} {partial.next + 2}–{request.end + 1}
                </>
              )}
            </p>
            {!request.step && (
              <Button
                type="button"
                variant="outline"
                className="ui-control"
                onClick={() => {
                  scan.current?.abort();
                  if (partial) setResult({ page: partial });
                  else change();
                }}
              >
                {labels.stop}
              </Button>
            )}
          </div>
        )}
        {request &&
          result &&
          ('error' in result ? (
            <div role="alert">
              {copy[result.error]}
              {result.error === 'unavailable' && (
                <Button type="button" variant="link" className="ui-control" onClick={() => change({ ...request })}>
                  {copy.retry}
                </Button>
              )}
            </div>
          ) : 'page' in result ? (
            <>
              <p role="status" className="text-xs text-muted-foreground tabular-nums">
                {copy.visit} {result.page.next + 2}–{request.end + 1} · {copy.current} {reading.step + 1}
              </p>
              {result.page.omitted && <p>{labels.omitted}</p>}
              {result.page.interrupted && <p role="alert">{copy.unavailable}</p>}
              {!result.page.hits.length && !result.page.omitted && <p>{labels.none}</p>}
              <ol className="min-w-0 divide-y">
                {result.page.hits.map((hit) => (
                  <li key={hit.step}>
                    <Button
                      variant="ghost"
                      type="button"
                      data-step={hit.step}
                      className="ui-control h-auto w-full min-w-0 justify-start gap-2 rounded-lg px-2 py-3 text-start whitespace-normal"
                      onClick={() => change({ ...request, step: hit.step })}
                    >
                      <span className="grid min-w-0 flex-1 gap-1 wrap-anywhere">
                        <span className="text-xs text-muted-foreground tabular-nums">
                          <span className="sr-only">{labels.review} · </span>
                          {copy.visit} {hit.parent + 1} → {hit.step + 1} · <bdi>{hit.from}</bdi>
                          {hit.from !== hit.to && (
                            <>
                              {' '}
                              → <bdi>{hit.to}</bdi>
                            </>
                          )}
                        </span>
                        <bdi className="line-clamp-2">{hit.match}</bdi>
                      </span>
                      <ChevronRight aria-hidden className="rtl:rotate-180" />
                    </Button>
                  </li>
                ))}
              </ol>
              <div className="flex flex-wrap justify-between gap-2">
                {result.page.next > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control"
                    onClick={() =>
                      change({
                        query: request.query,
                        end: result.page.next,
                        newer: result.page.hits.length ? [...request.newer, request.end] : request.newer,
                      })
                    }
                  >
                    {result.page.interrupted ? copy.retry : copy.older}
                  </Button>
                )}
                {!!request.newer.length && (
                  <Button
                    type="button"
                    variant="outline"
                    className="ui-control ms-auto"
                    onClick={() =>
                      change({ query: request.query, end: request.newer.at(-1)!, newer: request.newer.slice(0, -1) })
                    }
                  >
                    {copy.newer}
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              {result.omitted && <p role="status">{labels.omitted}</p>}
              <ol className="grid min-w-0 grid-cols-1 gap-4 wrap-anywhere">
                {result.rows.map((row) => (
                  <li
                    key={row.step}
                    className={
                      row.step === request.step
                        ? 'grid gap-2 border-s-2 border-teal-700 ps-3 dark:border-teal-300'
                        : 'grid gap-1 ps-3.5'
                    }
                  >
                    <p className="text-xs text-muted-foreground">
                      {copy.visit} {row.parent + 1} · <bdi>{row.from}</bdi>
                    </p>
                    {row.choices.length ? (
                      row.choices.map((choice, i) => (
                        <div key={i}>
                          <p className="font-medium">
                            <span className="sr-only">{copy.selected} · </span>
                            <bdi>{choice.label}</bdi>
                          </p>
                          {choice.reply && <p className="whitespace-pre-wrap">{choice.reply}</p>}
                        </div>
                      ))
                    ) : (
                      <p>{copy.detour}</p>
                    )}
                    {row.step === request.step && (
                      <p className="text-xs text-muted-foreground">
                        → {copy.visit} {row.step + 1} · <bdi>{row.to}</bdi>
                      </p>
                    )}
                  </li>
                ))}
              </ol>
              <p className="text-muted-foreground">
                {copy.current} · {copy.visit} {reading.step + 1}
              </p>
            </>
          ))}
      </div>
    </div>
  );
}
