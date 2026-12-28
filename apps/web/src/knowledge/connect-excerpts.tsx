import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { ChevronDown, ChevronUp, Plus, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { excerptLabels } from './connect-excerpt-labels';
import type { Excerpt, ReviewedClip } from './connect-clips';
import { knowledgeControl } from './workspace';

type Span = Pick<Excerpt, 'start' | 'end'>;

// Match the original text directly. Lowercasing a copy can shift later offsets.
function find(text: string, phrase: string) {
  const starts: number[] = [];
  if (phrase.trim()) {
    const pattern = new RegExp(phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'giu');
    for (const match of text.matchAll(pattern)) starts.push(match.index);
  }
  return starts;
}

// Changing an unfocused selection leaves the textarea at the previous occurrence.
// Measure the wrapped prefix at the same width without stealing focus from Find.
function locate(input: HTMLTextAreaElement, start: number, end: number) {
  input.setSelectionRange(start, end);
  if (!start || input.scrollHeight <= input.clientHeight) {
    input.scrollTop = 0;
    return;
  }
  const measure = input.cloneNode(false) as HTMLTextAreaElement;
  measure.value = input.value.slice(0, start + 1);
  measure.style.cssText = `position:absolute;visibility:hidden;width:${input.clientWidth}px;height:0;min-height:0;overflow:hidden`;
  input.after(measure);
  const offset = measure.scrollHeight;
  measure.remove();
  input.scrollTop = offset - input.clientHeight / 2;
}

// Native selection uses UTF-16. Show one-based inclusive character numbers in the note.
function characters(text: string) {
  let count = 0;
  for (const _ of text) count++;
  return count;
}

function context(text: string, { start, end }: Span) {
  return (
    <p dir="auto" className="whitespace-normal border-s-2 border-primary ps-3 leading-relaxed">
      {start > 48 && '…'}
      {text.slice(Math.max(0, start - 48), start).replace(/^[\uDC00-\uDFFF]/, '')}
      <mark className="bg-primary text-primary-foreground">
        {text.slice(start, Math.min(start + 100, end)).replace(/[\uD800-\uDBFF]$/, '')}
        {end - start > 100 && '…'}
      </mark>
      {text.slice(end, end + 48).replace(/[\uD800-\uDBFF]$/, '')}
      {end + 48 < text.length && '…'}
    </p>
  );
}

export function ConnectExcerpts({
  clip,
  index,
  locale,
  done,
}: {
  clip: ReviewedClip;
  index: number;
  locale: string;
  done: (excerpts?: Excerpt[]) => void;
}) {
  const labels = excerptLabels(locale);
  const text = clip.passages[0]!.text;
  const [kept, keep] = useState(clip.excerpts ?? []);
  const [phrase, search] = useState('');
  const [current, move] = useState(0);
  const [span, select] = useState<Span>();
  const field = useRef<HTMLTextAreaElement>(null);
  const findBox = useRef<HTMLInputElement>(null);
  const starts = useMemo(() => find(text, phrase), [text, phrase]);
  const match = starts[current];
  const active = span ?? (match === undefined ? undefined : { start: match, end: match + phrase.length });
  const value = active && text.slice(active.start, active.end);
  const valid = value?.trim() && !/[\uD800-\uDFFF]/u.test(value);
  const overlaps = active && kept.some((row) => active.start < row.end && active.end > row.start);
  const issue = kept.length >= 48 ? labels.limit : overlaps && valid ? labels.conflict : '';

  useLayoutEffect(() => {
    findBox.current?.focus();
  }, []);
  useLayoutEffect(() => {
    if (field.current) locate(field.current, match ?? 0, match === undefined ? 0 : match + phrase.length);
  }, [match, phrase]);

  function reveal(range: Span) {
    select(range);
    const input = field.current!;
    input.focus();
    locate(input, range.start, range.end);
  }

  function step(by: number) {
    if (starts[current + by] === undefined) return;
    move(current + by);
    select(undefined);
    findBox.current?.focus();
  }

  function add() {
    if (!active || !value || !valid || issue) return;
    const first = characters(text.slice(0, active.start)) + 1;
    const location = labels.position(first, first + characters(value) - 1);
    keep([...kept, { ...active, location }].sort((a, b) => a.start - b.start));
    select({ start: active.end, end: active.end });
    field.current?.setSelectionRange(active.end, active.end);
    findBox.current?.focus();
    findBox.current?.select();
  }

  return (
    <div className="space-y-3 text-sm [overflow-wrap:anywhere]">
      <p className="font-medium">
        {index + 1}. <bdi>{clip.citation}</bdi>
      </p>
      <div className="space-y-1">
        <div className="flex items-center gap-1">
          <Input
            ref={findBox}
            className="min-w-0 flex-1 max-sm:min-h-11"
            type="search"
            autoComplete="off"
            spellCheck={false}
            dir="auto"
            placeholder={m.editor_workbench_search_for()}
            aria-label={m.editor_workbench_search_for()}
            value={phrase}
            maxLength={1024}
            onChange={(event) => {
              search(event.currentTarget.value);
              move(0);
              select(undefined);
            }}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing) return;
              if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                event.preventDefault();
                step(event.key === 'ArrowDown' ? 1 : -1);
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                if (match !== undefined) reveal({ start: match, end: match + phrase.length });
              }
            }}
          />
          {starts.length > 0 && (
            <span
              className="text-xs tabular-nums"
              role="status"
              aria-label={m.editor_workbench_match_count({
                current: String(current + 1),
                total: String(starts.length),
              })}
            >
              {current + 1} / {starts.length}
            </span>
          )}
          {([-1, 1] as const).map((by) => {
            const label = by === 1 ? m.editor_workbench_next_match() : m.editor_workbench_previous_match();
            return (
              <Button
                key={by}
                type="button"
                size="icon"
                className="ui-touch-target"
                variant="outline"
                title={label}
                aria-label={label}
                disabled={starts[current + by] === undefined}
                onClick={() => step(by)}
              >
                {by === 1 ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
              </Button>
            );
          })}
        </div>
        <p className="text-muted-foreground">{labels.hint}</p>
        <Textarea
          ref={field}
          dir="auto"
          readOnly
          value={text}
          spellCheck={false}
          aria-label={labels.source}
          className="h-[24dvh] min-h-28 max-h-72 resize-y overflow-auto leading-relaxed [field-sizing:fixed] md:text-base"
          onSelect={({ currentTarget }) =>
            select({ start: currentTarget.selectionStart, end: currentTarget.selectionEnd })
          }
          onKeyDown={(event) => {
            if ((event.ctrlKey || event.metaKey) && !event.shiftKey && (event.key === 'End' || event.key === 'Home')) {
              event.preventDefault();
              const end = event.key === 'End' ? text.length : 0;
              reveal({ start: end, end });
              event.currentTarget.scrollTop = end ? event.currentTarget.scrollHeight : 0;
            }
          }}
        />
      </div>
      {active && valid ? (
        context(text, active)
      ) : phrase.trim() && !starts.length ? (
        <p role="status">{m.editor_workbench_no_matches()}</p>
      ) : null}
      {issue && <p role="status">{issue}</p>}
      <Button type="button" className={knowledgeControl} variant="outline" onClick={add} disabled={!valid || !!issue}>
        <Plus aria-hidden />
        {labels.add}
      </Button>
      {!!kept.length && (
        <div className="max-h-[20dvh] divide-y overflow-auto px-1">
          {kept.map((row) => (
            <div key={row.start} className="flex gap-2 items-center">
              <button
                type="button"
                className="min-h-11 min-w-0 flex-1 py-2 text-start hover:underline"
                onClick={() => reveal(row)}
              >
                <span className="block text-xs text-muted-foreground">{row.location}</span>
                <span className="line-clamp-2 whitespace-break-spaces" dir="auto">
                  {text.slice(row.start, row.end)}
                </span>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="ui-touch-target"
                aria-label={labels.remove + ' · ' + row.location}
                onClick={() => {
                  keep(kept.filter((other) => other !== row));
                  reveal(row);
                }}
              >
                <X aria-hidden />
              </Button>
            </div>
          ))}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <Button type="button" className={knowledgeControl} disabled={!kept.length} onClick={() => done(kept)}>
          {labels.apply} ({kept.length})
        </Button>
        <Button type="button" variant="ghost" className={knowledgeControl} onClick={() => done()}>
          {m.action_cancel()}
        </Button>
      </div>
    </div>
  );
}
