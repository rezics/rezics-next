import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { type Hit, type openMatch, sample } from './find';
import { location, savedText } from './highlights';
import { readingParts } from './saved';
import { ClipSource } from './reader';
import { useReadingSize } from './reading-size';

type Copy = Awaited<ReturnType<typeof openMatch>>;

function MatchText({ hit }: { hit: Hit }) {
  const focus = useRef<HTMLElement>(null);
  const parts = useMemo(() => readingParts(hit.text), [hit.text]);
  const origin = location(parts, hit.start);
  const [part, turn] = useState(origin.part);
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

export function MatchReader({ copy, initial, back }: { copy: Copy; initial: number; back: (index: number) => void }) {
  const { item, row, at } = copy;
  const [index, go] = useState(initial);
  const hit = at(index);
  const size = useReadingSize();
  const body = savedText(item);
  const anchor = hit.highlight;
  const start = Math.max(0, Math.min(index - 2, row.count - 5));
  return (
    <div
      className="stack clip-matches"
      onKeyDown={(event) => {
        if (event.key === 'Escape' && !size.options) back(index);
      }}
    >
      <header className="clip-status">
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
        {size.options}
      </header>
      <ClipSource item={item} />
      <small>Saved {new Date(item.captured).toLocaleString()} · Reading place unchanged</small>
      <div className="clip-desk">
        <article className="stack" style={{ '--match-size': size.size } as React.CSSProperties}>
          <MatchText hit={hit} key={index} />
          {anchor && (
            <div className="stack">
              <small>Highlighted in saved text · {location(readingParts(body), anchor.start).label}</small>
              <blockquote className="clip-passage" dir="auto">
                {body.slice(Math.max(0, anchor.start - 90), anchor.start)}
                <mark>{body.slice(anchor.start, anchor.end)}</mark>
                {body.slice(anchor.end, anchor.end + 90)}
              </blockquote>
            </div>
          )}
        </article>
        {row.count > 1 && (
          <aside className="clip-marks" aria-label="Matches in this copy">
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
