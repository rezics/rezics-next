import { useDeviceVersion } from '../device-changes';
import { Popover, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { LocalPopoverContent } from '@rezics/ui/local-popover-content';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Folders, Search as SearchIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { findCopies, indexMatch, openMatch, sample, type Match, type Search } from './find';
import { MatchHighlight } from './match-highlight';
import { MatchReader } from './match-reader';
import type { ClipCursor, ResearchSet } from './saved';
import { useCapture } from './services';
import { SetList } from './sets';

const scopes = [
  ['all', 'All'],
  ['text', 'Saved text'],
  ['notes', 'My notes'],
] as const;

export function FindCopies({ initial, back }: { initial: string; back: () => void }) {
  const port = useCapture();
  const [query, change] = useState<Search>({ phrase: initial, scope: 'all' });
  const [history, page] = useState<ClipCursor[]>([]);
  const [result, show] = useState<Awaited<ReturnType<typeof findCopies>>>();
  const [error, fail] = useState('');
  const [choosing, choose] = useState(false);
  const [opening, open] = useState<Match>();
  const [copy, read] = useState<Awaited<ReturnType<typeof openMatch>>>();
  const [editing, edit] = useState<number>();
  const [last, remember] = useState<{ row: Match; index: number }>();
  const clips = useDeviceVersion('clips');
  const sets = useDeviceVersion('sets');
  const setVersion = query.set ? sets : 0;
  const search = useRef<HTMLInputElement>(null);
  const host = useRef<HTMLElement>(null);
  const target = useRef<HTMLButtonElement>(null);
  const focus = useRef(false);
  const { phrase, scope, set } = query;
  const term = phrase.trim();

  useEffect(() => {
    if (!query.phrase.trim()) return;
    fail('');
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(() => {
      void findCopies(port, query, history.at(-1), signal).then(
        (value) => {
          if (!signal.aborted) show(value);
        },
        (error) => {
          if (!signal.aborted) fail(error.message);
        },
      );
    }, 150);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [port, query, history, clips, setVersion]);

  const unavailable = useCallback((message: string) => {
    edit(undefined);
    read(undefined);
    remember(undefined);
    show(undefined);
    fail(message);
    window.scrollTo(0, 0);
  }, []);

  useEffect(() => {
    if (!opening) return;
    let current = true;
    void openMatch(port, query, opening).then(
      (value) => {
        if (!current) return;
        open(undefined);
        read(value);
      },
      (error) => {
        if (!current) return;
        open(undefined);
        unavailable(error.message);
      },
    );
    return () => {
      current = false;
    };
  }, [port, query, opening, unavailable]);

  useLayoutEffect(() => {
    if (!focus.current || copy || !result) return;
    const row = target.current ?? search.current;
    row?.focus();
    row?.scrollIntoView({ block: 'nearest' });
    focus.current = false;
  }, [result, copy]);

  function reset(next: Search) {
    open(undefined);
    remember(undefined);
    focus.current = false;
    show(undefined);
    fail('');
    page([]);
    change(next);
  }

  function turn(next: ClipCursor[]) {
    reset(query);
    focus.current = true;
    page(next);
  }

  function applySet(set?: ResearchSet) {
    choose(false);
    reset({ ...query, set });
    search.current?.focus();
  }

  if (copy && editing !== undefined)
    return (
      <MatchHighlight
        source={copy.item}
        hit={copy.at(editing)}
        set={set}
        unavailable={unavailable}
        done={(item) => {
          const next = item.revision === copy.item.revision ? copy : indexMatch(item, query, copy.row);
          if (next !== copy)
            show(
              (page) =>
                page && { ...page, matches: page.matches.map((match) => (match.id === item.id ? next.row : match)) },
            );
          remember({ row: next.row, index: editing });
          read(next);
          edit(undefined);
        }}
      />
    );

  if (copy)
    return (
      <MatchReader
        copy={copy}
        highlight={edit}
        initial={last?.row.id === copy.item.id && last.row.revision === copy.item.revision ? last.index : 0}
        back={(index) => {
          const hit = copy.at(index);
          remember({ row: { ...copy.row, ...sample(hit), label: hit.label }, index });
          focus.current = true;
          read(undefined);
        }}
      />
    );

  return (
    <section ref={host} className="stack clip-find-copies">
      <header className="row justify-between">
        <Button size="sm" variant="ghost" className="ui-control-sm" onClick={back}>
          <ArrowLeft aria-hidden /> Clip library
        </Button>
      </header>
      <h1>Find in saved copies</h1>
      <div className="search">
        <SearchIcon size={16} aria-hidden />
        <Input
          autoFocus
          ref={search}
          type="search"
          aria-label="Find a phrase"
          placeholder="Find a phrase"
          maxLength={4096}
          value={phrase}
          onChange={(event) => reset({ ...query, phrase: event.currentTarget.value })}
        />
      </div>
      <div className="row justify-between">
        <div className="row" role="group" aria-label="Search in">
          {scopes.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant="ghost"
              className="ui-control-sm"
              aria-pressed={scope === value}
              onClick={() => reset({ ...query, scope: value })}
            >
              {label}
            </Button>
          ))}
        </div>
        <Popover
          open={choosing}
          onOpenChange={(next) => {
            if (next) open(undefined);
            choose(next);
          }}
        >
          <PopoverTrigger render={<Button size="sm" variant="outline" className="ui-control-sm" />}>
            <Folders aria-hidden /> {set ? 'Change set' : 'Choose set'}
          </PopoverTrigger>
          <LocalPopoverContent
            container={host}
            align="end"
            className="w-80"
            aria-label="Research sets"
            finalFocus={() => search.current !== document.activeElement}
          >
            <SetList picking replace={false} select={applySet} />
          </LocalPopoverContent>
        </Popover>
      </div>
      {set && (
        <div className="row justify-between">
          <strong dir="auto">{set.name}</strong>
          <Button size="sm" variant="ghost" className="ui-control-sm" onClick={() => applySet()}>
            All copies
          </Button>
        </div>
      )}
      {!term && (
        <p>
          Search the words on this device, including clip annotations and highlight notes. Unfinished drafts stay out.
        </p>
      )}
      {error && (
        <div className="row">
          <p role="alert">{error}</p>
          <Button size="sm" variant="outline" onClick={() => turn([...history])}>
            Retry search
          </Button>
        </div>
      )}
      {!!term && !result && !error && <p role="status">Searching saved copies…</p>}
      {result && (
        <>
          {!!result.missing.length && (
            <p className="notice">
              Missing from this set at positions {result.missing.join(', ')}. Only available copies were searched.
            </p>
          )}
          {!result.matches.length ? (
            <p role="status">
              {history.length ? 'No more matches.' : 'No matches. Try fewer words or change where you search.'}
            </p>
          ) : (
            <div>
              <small role="status">
                {set ? 'In set order' : 'Newest copies first'} · {result.matches.length}{' '}
                {result.matches.length === 1 ? 'copy' : 'copies'} on this page
              </small>
              {result.matches.map((entry, i) => {
                const resumed = last?.row.id === entry.id && last.row.revision === entry.revision ? last : undefined;
                const item = resumed?.row ?? entry;
                return (
                  <div className="listing" key={item.id}>
                    <Button
                      className="entry"
                      variant="ghost"
                      disabled={!!opening || !!error}
                      ref={(last ? !!resumed : i === 0) ? target : undefined}
                      onClick={() => open(item)}
                    >
                      <span className="min-w-0 flex-1">
                        <strong dir="auto">
                          {item.position && item.position + '. '}
                          {item.title}
                        </strong>
                        <small className="clip-address" dir="ltr">
                          {item.url}
                        </small>
                        <small>
                          {new Date(item.captured).toLocaleString()} · {item.label} · {item.count}{' '}
                          {item.count === 1 ? 'match' : 'matches'}
                          {resumed && item.count > 1 && ' · Last viewed ' + (resumed.index + 1)}
                        </small>
                        <span dir="auto" className="clip-excerpt">
                          {item.before}
                          <mark>{item.words}</mark>
                          {item.after}
                        </span>
                      </span>
                      <ArrowRight aria-hidden />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
          {(!!history.length || !!result.next) && (
            <div className="row justify-between">
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                disabled={!history.length}
                onClick={() => turn(history.slice(0, -1))}
              >
                <ChevronLeft aria-hidden /> Previous
              </Button>
              <small>Page {history.length + 1}</small>
              <Button
                size="sm"
                variant="outline"
                className="ui-control-sm"
                disabled={!result.next}
                onClick={() => turn([...history, result.next!])}
              >
                Next <ChevronRight aria-hidden />
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
