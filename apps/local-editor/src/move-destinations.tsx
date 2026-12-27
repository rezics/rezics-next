import { Button } from '@rezics/ui/shadcn/button';
import { DialogFooter } from '@rezics/ui/shadcn/dialog';
import { Input } from '@rezics/ui/shadcn/input';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useManuscriptList } from './manuscript-list.ts';
import { PassageNavigation } from './passage-navigation.tsx';
import type { DestinationPage, DestinationQuery } from './scene-move.ts';

const pageSize = 40;

export type DestinationPosition = { query: string; active: number };

export function MoveDestinations({
  source,
  line,
  initial,
  onPick,
  onBack,
}: {
  source: string;
  line: number;
  initial: DestinationPosition;
  onPick: (line: number, position: DestinationPosition) => void;
  onBack: () => void;
}) {
  const [query, setQuery] = useState(initial.query);
  const [active, choose] = useState(initial.active);
  const [result, setResult] = useState<DestinationPage>();
  const [failed, setFailed] = useState(false);
  const worker = useRef<Worker | null>(null);
  const start = Math.floor(active / pageSize) * pageSize;
  const page = result?.query === query && result.start === start ? result : undefined;
  const total = page?.total ?? 0;
  const end = Math.min(total, start + pageSize);

  useEffect(() => {
    if (failed) return;
    const fail = () => setFailed(true);
    try {
      const task = new Worker(new URL('./outline.worker.ts', import.meta.url), { type: 'module' });
      worker.current = task;
      task.onerror = task.onmessageerror = fail;
      task.onmessage = ({ data }: MessageEvent<DestinationPage>) => setResult(data);
      task.postMessage({ source, destinations: line });
    } catch {
      fail();
    }
    return () => worker.current?.terminate();
  }, [source, line, failed]);

  useEffect(() => {
    if (!failed) worker.current?.postMessage({ query, start, size: pageSize } satisfies DestinationQuery);
  }, [query, start, failed]);

  function pick(index: number) {
    const item = page?.rows[index - start];
    if (item) onPick(item.line, { query, active: index });
  }

  const { search, list, move, navigate } = useManuscriptList({
    active,
    total,
    pageSize,
    results: page?.rows ?? [],
    choose,
    onEnter: () => pick(active),
  });
  useLayoutEffect(() => search.current?.select(), [search, failed]);

  return (
    <>
      <div onKeyDown={navigate} className="flex min-h-0 flex-1 flex-col gap-2">
        <Input
          ref={search}
          className="shrink-0"
          type="search"
          aria-label="Find a destination"
          placeholder="Search headings or opening words"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            choose(0);
          }}
        />
        {failed ? (
          <p role="alert">
            Couldn’t read the outline.{' '}
            <Button variant="link" onClick={() => setFailed(false)}>
              Retry
            </Button>
          </p>
        ) : !page ? (
          <p role="status">Finding headings…</p>
        ) : !total ? (
          <p role="status">
            No matching headings under this parent.{' '}
            <Button
              variant="link"
              onClick={() => {
                setQuery('');
                choose(0);
                search.current?.focus();
              }}
            >
              Show all headings
            </Button>
          </p>
        ) : (
          <ol
            ref={list}
            start={start + 1}
            className="min-h-0 flex-1 overflow-auto overscroll-contain"
            aria-label="Destination headings"
          >
            {page.rows.map((item, index) => (
              <li key={item.line}>
                <Button
                  variant="ghost"
                  className="ui-control grid w-full grid-cols-[minmax(0,1fr)_auto] gap-x-2 gap-y-0 rounded-lg px-3 py-2 text-start font-normal ring-inset aria-current:bg-muted"
                  tabIndex={start + index === active ? 0 : -1}
                  aria-current={start + index === active || undefined}
                  onClick={() => pick(start + index)}
                >
                  <bdi className="truncate font-semibold">{item.title}</bdi>
                  <span className="text-xs text-muted-foreground tabular-nums">Line {item.line}</span>
                  {item.opening && <bdi className="col-span-full truncate text-muted-foreground">{item.opening}</bdi>}
                </Button>
              </li>
            ))}
          </ol>
        )}
      </div>
      <DialogFooter className="flex-row items-center justify-between">
        <Button className="ui-control" variant="outline" onClick={onBack}>
          Back
        </Button>
        {total > pageSize ? (
          <PassageNavigation
            previous="Previous destinations"
            next="Next destinations"
            onPrevious={start ? () => move(start - pageSize) : undefined}
            onNext={end < total ? () => move(end) : undefined}
          >
            {start + 1}–{end} of {total}
          </PassageNavigation>
        ) : (
          page && (
            <span role="status" className="text-xs text-muted-foreground">
              {total} {total === 1 ? 'heading' : 'headings'}
            </span>
          )
        )}
      </DialogFooter>
    </>
  );
}
