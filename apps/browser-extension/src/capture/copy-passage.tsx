import { IndexedPageNavigation } from '@rezics/ui/page-navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Check } from '../controls';
import { excerpt, location, readingParts, savedText, type Highlight } from './highlights';
import type { SavedClip } from './saved';
import { carry, differences, occurrences, type Change, type Transfer } from './snapshots';

function Steps({ noun, page, count, go }: { noun: string; page: number; count: number; go: (page: number) => void }) {
  return (
    <div className="row justify-between">
      <Button
        size="icon-sm"
        className="ui-touch-target"
        variant="outline"
        aria-label={'Previous ' + noun}
        disabled={!page}
        onClick={() => go(page - 1)}
      >
        <ChevronLeft />
      </Button>
      <span role="status">
        {noun} {page + 1} of {count}
      </span>
      <Button
        size="icon-sm"
        className="ui-touch-target"
        variant="outline"
        aria-label={'Next ' + noun}
        disabled={page + 1 >= count}
        onClick={() => go(page + 1)}
      >
        <ChevronRight />
      </Button>
    </div>
  );
}

function Context({ text, range }: { text: string; range: Change }) {
  const { start, end } = range;
  let before = Math.max(0, start - 74);
  let after = Math.min(text.length, end + 74);
  while (before > Math.max(0, start - 92) && !/\s/u.test(text[before - 1]!)) before--;
  while (after < Math.min(text.length, end + 92) && !/\s/u.test(text[after]!)) after++;
  if (before && /[\uDC00-\uDFFF]/.test(text[before]!)) before--;
  if (after < text.length && /[\uDC00-\uDFFF]/.test(text[after]!)) after++;
  return (
    <span className="copy-context block" dir="auto">
      {before > 0 && '…'}
      {text.slice(before, start)}
      {start === end ? (
        <span className="copy-gap" aria-label="No words here">
          ∣
        </span>
      ) : (
        <mark>{text.slice(start, end)}</mark>
      )}
      {text.slice(end, after)}
      {after < text.length && '…'}
    </span>
  );
}

function Difference({ text, range, side }: { text: string; range: Change; side: string }) {
  const parts = useMemo(() => readingParts(text.slice(range.start, range.end)), [text, range]);
  const [page, go] = useState(0);
  const start = range.start + parts.slice(0, page).reduce((sum, s) => sum + s.length, 0);
  return (
    <div className="stack">
      <small>
        {side} · {range.start === range.end ? 'No text here' : location(readingParts(text), start).label}
      </small>
      {parts.length > 1 && <Steps noun={side + ' section'} page={page} count={parts.length} go={go} />}
      <Context text={text} range={{ start, end: start + parts[page]!.length }} />
    </div>
  );
}

export function Changes({ source, target }: { source: SavedClip; target: SavedClip }) {
  const a = savedText(source),
    b = savedText(target);
  const { changes, grouped } = useMemo(() => differences(a, b), [a, b]);
  const [page, go] = useState(0);
  const change = changes[page];
  if (!change) return <p>The saved words are identical. Each copy keeps its own annotations.</p>;
  return (
    <div className="stack">
      {grouped ? (
        <p role="status">Large revision. The marked region spans all changes and can include unchanged words.</p>
      ) : (
        <Steps noun="Difference" page={page} count={changes.length} go={go} />
      )}
      <div className="copy-pair" key={page}>
        <Difference side="From" text={a} range={change[0]} />
        <Difference side="To" text={b} range={change[1]} />
      </div>
    </div>
  );
}

export type Choice = Transfer['choice'];

function Destination({
  parts,
  near,
  chooseWords,
}: {
  parts: string[];
  near: number;
  chooseWords: (value: string, start: number) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [page, go] = useState(() => location(parts, near).part);
  const [error, fail] = useState('');
  return (
    <div className="stack">
      <label className="field">
        Select corrected words in the open copy
        {/* Native readOnly disables caret navigation in Chromium. Keep the value fixed while allowing Shift+Arrow. */}
        <Textarea
          className="max-h-64"
          ref={area}
          aria-readonly="true"
          spellCheck={false}
          onBeforeInput={(event) => event.preventDefault()}
          onChange={(event) => {
            event.currentTarget.value = parts[page]!;
          }}
          key={page}
          dir="auto"
          value={parts[page]}
        />
      </label>
      {parts.length > 1 && (
        <Steps
          noun="Part"
          page={page}
          count={parts.length}
          go={(n) => {
            fail('');
            go(n);
          }}
        />
      )}
      {error && <p role="alert">{error}</p>}
      <Button
        size="sm"
        variant="outline"
        className="ui-control-sm"
        onClick={() => {
          const text = area.current!;
          const value = text.value.slice(text.selectionStart, text.selectionEnd);
          if (!value.trim()) return fail('Select words in the open copy first.');
          const offset = parts.slice(0, page).reduce((sum, part) => sum + part.length, 0);
          chooseWords(value, offset + text.selectionStart);
        }}
      >
        Use selected words
      </Button>
    </div>
  );
}

export function PlaceHighlight({
  source,
  target,
  mark,
  submit,
  busy,
}: {
  source: SavedClip;
  target: SavedClip;
  mark: Highlight;
  submit: (choice: Choice) => void;
  busy: boolean;
}) {
  const body = savedText(target);
  const original = excerpt(savedText(source), mark);
  const [words, setWords] = useState(original);
  const input = useRef<HTMLTextAreaElement>(null);
  const [browse, showText] = useState(() => !body.includes(original));
  const near = useMemo(
    () =>
      differences(savedText(source), body).changes.find(
        ([range]) => range.start < mark.end && range.end > mark.start,
      )?.[1].start ?? mark.start,
    [body, source, mark],
  );
  const [note, include] = useState(false);
  const [page, go] = useState(0);
  const [start, choose] = useState<number>();
  const action = useRef<HTMLDivElement>(null);
  useEffect(() => {
    action.current?.scrollIntoView({ block: 'nearest' });
  }, [start]);
  const starts = useMemo(() => occurrences(body, words), [body, words]);
  const parts = useMemo(() => readingParts(body), [body]);
  const choice: Choice | undefined =
    start === undefined ? undefined : { kind: 'highlight', original: mark.start, start, words, note };
  let warning = '';
  if (choice) {
    try {
      carry({ source, target, choice }, source, target);
    } catch (error) {
      warning = (error as Error).message;
    }
  }
  function reset() {
    choose(undefined);
    include(false);
  }
  return (
    <fieldset disabled={busy} className="stack">
      <div className="copy-pair">
        <div className="stack">
          <small>From · {location(readingParts(savedText(source)), mark.start).label}</small>
          <Context text={savedText(source)} range={mark} />
          {mark.note && (
            <div>
              <small>Private highlight note</small>
              <div className="whitespace-pre-wrap" dir="auto">
                {mark.note}
              </div>
            </div>
          )}
        </div>
        <div className="stack">
          <label className="field">
            Words in the destination
            <Textarea
              dir="auto"
              ref={input}
              rows={2}
              value={words}
              maxLength={1200}
              onChange={(event) => {
                showText(false);
                setWords(event.currentTarget.value);
                reset();
                go(0);
              }}
            />
          </label>
          {!starts.length ? (
            <p role="status">
              No exact match. Enter or select corrected words, or keep the highlight on its original copy.
            </p>
          ) : (
            <p role="status">
              {starts.length === 1 ? 'One exact match.' : starts.length + ' exact matches.'} Choose the intended
              passage.
            </p>
          )}
          <Button
            size="sm"
            variant="outline"
            className="ui-control-sm self-start"
            aria-expanded={browse}
            onClick={() => {
              reset();
              showText(!browse);
            }}
          >
            {browse ? 'Hide destination text' : 'Browse destination text'}
          </Button>
          {browse && (
            <Destination
              parts={parts}
              near={near}
              chooseWords={(value, at) => {
                reset();
                setWords(value);
                // Reveal the page containing the reader's selection. Still require a choice.
                const index = occurrences(body, value).indexOf(at);
                go(index < 0 ? 0 : Math.floor(index / 4));
                showText(false);
                input.current?.focus();
              }}
            />
          )}
          {starts.slice(page * 4, page * 4 + 4).map((at, index) => (
            <div className="listing" key={at} hidden={start !== undefined && start !== at}>
              <Button
                className="entry"
                variant="ghost"
                aria-pressed={start === at}
                onClick={() => {
                  showText(false);
                  include(false);
                  choose(start === at ? undefined : at);
                }}
              >
                <span className="min-w-0">
                  <small>
                    Match {page * 4 + index + 1} · {location(parts, at).label}
                  </small>
                  <Context text={body} range={{ start: at, end: at + words.length }} />
                </span>
              </Button>
            </div>
          ))}
          {choice && starts.length > 1 && (
            <Button className="ui-control-sm self-start" size="sm" variant="outline" onClick={reset}>
              Choose another match
            </Button>
          )}
          {!choice && starts.length > 4 && (
            <IndexedPageNavigation
              labels={{ navigation: 'Matches' }}
              page={page + 1}
              pages={Math.ceil(starts.length / 4)}
              onPageChange={(target) => {
                reset();
                go(target - 1);
              }}
            />
          )}
        </div>
      </div>
      {warning ? (
        <div ref={action} role="alert">
          {warning}
        </div>
      ) : (
        choice && (
          <div className="stack copy-action" ref={action}>
            <strong>To · {location(parts, choice.start).label}</strong>
            {words !== original && <p>The wording changed. The original highlight stays on its saved copy.</p>}
            {mark.note && (
              <Check checked={note} disabled={busy} set={include}>
                Include the private highlight note
              </Check>
            )}
            <Button className="ui-control-sm" size="sm" onClick={() => submit(choice)}>
              {note ? 'Copy highlight and note' : 'Copy highlight only'}
            </Button>
          </div>
        )
      )}
    </fieldset>
  );
}
