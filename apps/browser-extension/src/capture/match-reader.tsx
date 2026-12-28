import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight, ArrowDown } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { type Hit, type openMatch, sample } from './find';
import { location, savedText } from './highlights';
import { readingParts } from './saved';
import { matchAction } from './match-highlight';
import { ClipSource } from './reader';
import { useReadingSize } from './reading-size';

type Copy = Awaited<ReturnType<typeof openMatch>>;

function MatchText({ hit, away }: { hit: Hit; away?: (value: boolean) => void }) {
  const focus = useRef<HTMLElement>(null);
  const parts = useMemo(() => readingParts(hit.text), [hit.text]);
  const origin = location(parts, hit.start);
  const [part, display] = useState(origin.part);
  function turn(next: number) {
    display(next);
    away?.(next !== origin.part);
  }
  const current = origin.part === part;
  const heading = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = current ? focus.current : heading.current;
    el?.focus({ preventScroll: true });
    el?.scrollIntoView({ block: current ? 'center' : 'start' });
  }, [part, current]);
  // A phrase may straddle the reader's preferred paragraph or word break.
  const end = Math.max(origin.offset + parts[origin.part]!.length, hit.end);
  return (
    <div className="stack">
      <div tabIndex={-1} ref={heading} className="clip-match-heading">
        <strong>{hit.label}</strong>
        <small>{current ? origin.label : 'Part ' + (part + 1) + ' of ' + parts.length}</small>
      </div>
      <div className="clip-words" dir="auto">
        {current ? (
          <>
            {hit.text.slice(origin.offset, hit.start)}
            <mark tabIndex={-1} ref={focus} aria-current="location">
              {hit.text.slice(hit.start, hit.end)}
            </mark>
            {hit.text.slice(hit.end, end)}
          </>
        ) : (
          parts[part]
        )}
      </div>
      {parts.length > 1 && (
        <div className="row justify-between">
          <Button className="ui-control-sm" size="sm" variant="outline" disabled={!part} onClick={() => turn(part - 1)}>
            Previous part
          </Button>
          {!current && (
            <Button className="ui-control-sm" size="sm" variant="ghost" onClick={() => turn(origin.part)}>
              Return to match
            </Button>
          )}
          <Button
            className="ui-control-sm"
            size="sm"
            variant="outline"
            disabled={part + 1 >= parts.length}
            onClick={() => turn(part + 1)}
          >
            Next part
          </Button>
        </div>
      )}
    </div>
  );
}

export function MatchReader({
  copy,
  initial,
  back,
  highlight,
}: {
  copy: Copy;
  highlight: (index: number) => void;
  initial: number;
  back: (index: number) => void;
}) {
  const { item, row, at } = copy;
  const [{ index, visit }, setMatch] = useState({ index: initial, visit: 0 });
  const [away, browse] = useState(false);
  const [showSource, show] = useState(false);
  const list = useRef<HTMLElement>(null);
  function go(next: number) {
    setMatch({ index: next, visit: visit + 1 });
    show(false);
    browse(false);
  }
  const hit = at(index);
  const size = useReadingSize();
  const body = savedText(item);
  const anchor = hit.highlight;
  const parts = useMemo(() => readingParts(body), [body]);
  const marking = !away && matchAction(hit, item, parts);
  const start = Math.max(0, Math.min(index - 2, row.count - 5));
  return (
    <div
      className="stack clip-matches"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !size.options) {
          if (showSource) show(false);
          else back(index);
        }
      }}
    >
      <header className="clip-status" data-marking={!!marking}>
        <div className="row justify-between">
          <Button className="ui-control-sm" size="sm" variant="ghost" onClick={() => back(index)}>
            <ArrowLeft aria-hidden /> Results
          </Button>
          <div className="row">
            <Button
              className="ui-touch-target"
              size="icon-sm"
              variant="outline"
              title="Previous match"
              aria-label="Previous match"
              disabled={!index}
              onClick={() => go(index - 1)}
            >
              <ChevronLeft />
            </Button>
            <span role="status">
              {index + 1} / {row.count}
            </span>
            <Button
              className="ui-touch-target"
              size="icon-sm"
              variant="outline"
              title="Next match"
              aria-label="Next match"
              disabled={index + 1 === row.count}
              onClick={() => go(index + 1)}
            >
              <ChevronRight />
            </Button>
          </div>
          {size.toggle}
        </div>
        {marking && (
          <div className="row justify-between clip-match-action">
            <small>{marking.label}</small>
            {marking.action ? (
              <Button size="sm" variant="outline" className="ui-control-sm" onClick={() => highlight(index)}>
                {marking.action}
              </Button>
            ) : (
              <small>Find a shorter phrase within one part to highlight it.</small>
            )}
          </div>
        )}
        {size.options}
      </header>
      <ClipSource item={item} />
      <div className="row justify-between">
        <small>Saved {new Date(item.captured).toLocaleString()} · Reading place unchanged</small>
        {row.count > 1 && (
          <Button
            className="ui-control-sm clip-jump"
            size="sm"
            variant="ghost"
            onClick={() => {
              list.current?.focus({ preventScroll: true });
              list.current?.scrollIntoView({ block: 'start' });
            }}
          >
            Matches in this copy <ArrowDown aria-hidden />
          </Button>
        )}
      </div>
      <div className="clip-desk">
        <article className="stack" style={{ '--match-size': size.size } as CSSProperties}>
          {showSource && anchor ? (
            <>
              <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => show(false)}>
                Back to note
              </Button>
              <MatchText
                key={'source-' + index}
                hit={{ label: 'Highlighted in saved text', text: body, start: anchor.start, end: anchor.end }}
              />
            </>
          ) : (
            <MatchText hit={hit} key={visit} away={browse} />
          )}
          {anchor && !showSource && (
            <div className="stack">
              <small>Highlighted in saved text · {location(parts, anchor.start).label}</small>
              <blockquote className="clip-passage" dir="auto">
                {anchor.start > 90 && '…'}
                {body.slice(Math.max(0, anchor.start - 90), anchor.start)}
                <mark>{body.slice(anchor.start, anchor.end)}</mark>
                {body.slice(anchor.end, anchor.end + 90)}
                {body.length > anchor.end + 90 && '…'}
              </blockquote>
              <Button className="ui-control-sm" size="sm" variant="outline" onClick={() => show(true)}>
                Read in context
              </Button>
            </div>
          )}
        </article>
        {row.count > 1 && (
          <aside tabIndex={-1} ref={list} className="clip-marks" aria-label="Matches in this copy">
            <h2>Matches in this copy</h2>
            {row.count > 5 && (
              <form
                className="row"
                onSubmit={(event) => {
                  event.preventDefault();
                  const number = Number(new FormData(event.currentTarget).get('number'));
                  if (Number.isInteger(number) && number >= 1 && number <= row.count) go(number - 1);
                }}
              >
                <Input
                  key={index}
                  type="number"
                  name="number"
                  aria-label="Match number"
                  min={1}
                  max={row.count}
                  required
                  defaultValue={index + 1}
                  className="min-w-0 flex-1"
                />
                <Button className="ui-control-sm" size="sm" variant="outline" type="submit">
                  Go to match
                </Button>
              </form>
            )}
            {Array.from({ length: Math.min(5, row.count) }, (_, i) => {
              const number = start + i;
              const other = at(number);
              const { before, words, after } = sample(other);
              return (
                <div className="listing" key={number}>
                  <Button
                    variant="ghost"
                    className="entry"
                    aria-current={index === number || undefined}
                    onClick={() => go(number)}
                  >
                    <span>
                      <small>
                        {number + 1} · {other.label}
                      </small>
                      <span className="clip-mark-preview" dir="auto">
                        {before}
                        <b>{words}</b>
                        {after}
                      </span>
                    </span>
                  </Button>
                </div>
              );
            })}
          </aside>
        )}
      </div>
    </div>
  );
}
