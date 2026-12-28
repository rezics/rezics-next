import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type { Locale } from '../../../paraglide/runtime.js';
import { Editor, type Draft } from './editor';
import { editionLength } from './format';
import { readSources, type Author, type ReadSource, type Row, type Source } from './project';

export function EditionIntake({
  ids,
  locale,
  read,
  origin,
  rows,
  draft,
  choose,
  change,
  save,
  close,
}: {
  ids: string[];
  locale: Locale;
  read: ReadSource;
  origin: string;
  rows: Row[];
  draft: Draft | undefined;
  choose: (source: Source) => void;
  change: (draft: Draft | undefined) => void;
  save: (source: Source, location: string, authors: Author[]) => void;
  close: () => void;
}) {
  const o = { locale };
  const [sources, setSources] = useState(new Map<string, Source | null>());
  const [retry, setRetry] = useState<{ id: string }>();
  const retrying = !!retry && !sources.has(retry.id);
  const [last, setLast] = useState<string>();
  const body = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const returning = useRef<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const requested = retry ? [retry.id] : ids;
    void readSources(requested, read, controller.signal)
      .then((fresh) => {
        if (!controller.signal.aborted) setSources((previous) => new Map([...previous, ...fresh]));
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSources((previous) => {
            const failed = new Map(previous);
            for (const id of requested) failed.set(id, null);
            return failed;
          });
      });
    return () => controller.abort();
  }, [ids, retry]);
  useLayoutEffect(() => {
    const root = body.current;
    // Let the author continue with the other printing while one row retries.
    if (returning.current && !retrying) {
      const refocus = returning.current === last && document.activeElement === heading.current;
      returning.current = null;
      if (!refocus) return;
    }
    const previous = last && root?.querySelector<HTMLButtonElement>(`button[data-edition="${last}"]`);
    const target =
      draft || retrying
        ? heading.current
        : previous || (last && root?.querySelector<HTMLButtonElement>('li button')) || heading.current;
    target?.focus({ preventScroll: true });
    target?.scrollIntoView({ block: target === heading.current ? 'start' : 'nearest' });
  }, [draft?.id, last, retrying]);
  return (
    <section ref={body} className="mx-auto grid max-w-2xl gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2
          ref={heading}
          tabIndex={-1}
          className="scroll-mt-36 text-lg font-semibold tracking-tight outline-none lg:scroll-mt-24"
        >
          {m.cite_editions_title({}, o)}
          {draft && (
            <>
              {' '}
              · {ids.indexOf(draft.id) + 1} / {ids.length}
            </>
          )}
        </h2>
        {!draft && (
          <Button type="button" className="ui-control-sm" variant="outline" onClick={close}>
            {rows.length ? m.cite_bibliography({}, o) + ' (' + rows.length + ')' : m.action_cancel({}, o)}
          </Button>
        )}
      </div>
      {draft ? (
        <Editor
          locale={locale}
          origin={origin}
          rows={rows}
          draft={draft}
          change={(location) => change({ ...draft, location })}
          changeAuthors={(authors) => change({ ...draft, authors })}
          cancel={() => change(undefined)}
          retry={() => change(undefined)}
          save={save}
        />
      ) : (
        <>
          <p className="text-sm text-muted-foreground">{m.cite_editions_hint({}, o)}</p>
          <ol className="divide-y border-y">
            {ids.map((id, index) => {
              const item = sources.get(id);
              const source = item?.subjectType === 'bf:Instance' ? item : undefined;
              const added = rows.find((row) => row.id === id);
              return (
                <li key={id} className="flex min-w-0 gap-3 py-4">
                  <span className="pt-0.5 text-sm text-muted-foreground tabular-nums">{index + 1}</span>
                  <div className="flex min-w-0 flex-1 flex-wrap items-start justify-between gap-3">
                    <div className="grid min-w-0 flex-[1_1_16rem] gap-1">
                      {source && (
                        <h3 className="font-medium">
                          <bdi>{source.title}</bdi>
                        </h3>
                      )}
                      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                        {source && editionLength(source, locale)}
                        <bdi className="font-mono text-xs text-muted-foreground">{shortenIdentifier(id, ids)}</bdi>
                      </div>
                      {source ? (
                        <bdi className="whitespace-pre-line text-sm text-muted-foreground">{source.details}</bdi>
                      ) : (
                        <span role="status" className="text-sm">
                          {item === undefined ? m.cite_checking({}, o) : m.cite_unavailable({}, o)}
                        </span>
                      )}
                    </div>
                    {added ? (
                      <span className="text-sm font-medium">
                        {m.cite_editions_added({}, o)}
                        {added.location && (
                          <>
                            {' '}
                            · <bdi>{added.location}</bdi>
                          </>
                        )}
                      </span>
                    ) : source ? (
                      <Button
                        type="button"
                        className="ui-control"
                        variant="outline"
                        data-edition={id}
                        onClick={() => {
                          setLast(id);
                          choose(source);
                        }}
                      >
                        {m.cite_intake_use({}, o)}
                        <span className="sr-only">
                          {' '}
                          {index + 1} · {shortenIdentifier(id, ids)}
                        </span>
                      </Button>
                    ) : (
                      item !== undefined && (
                        <Button
                          type="button"
                          variant="outline"
                          className="ui-control"
                          data-edition={id}
                          disabled={retrying}
                          onClick={() => {
                            setLast(id);
                            setSources((previous) => {
                              const next = new Map(previous);
                              next.delete(id);
                              return next;
                            });
                            returning.current = id;
                            setRetry({ id });
                          }}
                        >
                          {m.asset_model_retry({}, o)}
                          <span className="sr-only"> {index + 1}</span>
                        </Button>
                      )
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </section>
  );
}
