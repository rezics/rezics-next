import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { CaseSensitive, ChevronDown, ChevronUp, Search } from 'lucide-react';
import { useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { archiveExcerpt } from './archive-occurrence';
import type { TranscriptFile } from './transcript-file';

// Search the finished string, including aliases and headings. Archive search
// collapses whitespace, which would move offsets inside code and table rows.
function locate(text: string, query: string, matchCase: boolean) {
  if (!query || query.length > 256) return;
  const pattern = new RegExp(RegExp.escape(query), matchCase ? 'gu' : 'giu');
  if (!pattern.test(text)) return;
  // One offset per non-overlapping literal, even for a frequent single character.
  const offsets = new Uint32Array(Math.floor(text.length / query.length));
  let count = 0;
  do {
    offsets[count++] = pattern.lastIndex - query.length;
  } while (pattern.test(text));
  return offsets.subarray(0, count);
}

export function TranscriptFind({
  text,
  turns,
  choose,
}: TranscriptFile & { choose?: ((source: number) => void) | undefined }) {
  const [query, setQuery] = useState('');
  const [matchCase, setMatchCase] = useState(false);
  const [index, setIndex] = useState(0);
  const matches = useMemo(() => locate(text, query, matchCase), [text, query, matchCase]);
  const start = matches?.[index];
  const turn = start === undefined ? -1 : turns.findLastIndex((item) => item.start <= start);
  const excerpt = start === undefined ? undefined : archiveExcerpt(text, start, query.length);
  const box = useRef<HTMLPreElement>(null);
  const active = useRef<HTMLElement>(null);
  const status = useId();
  const numbers = useMemo(() => turns.map(({ source }) => '#' + source).join(' · '), [turns]);

  function move(direction: number) {
    if (matches) setIndex((current) => (current + direction + matches.length) % matches.length);
  }
  useLayoutEffect(() => {
    const area = box.current;
    const firstLine = active.current?.getClientRects()[0];
    if (area && firstLine) {
      area.scrollTop += firstLine.top - area.getBoundingClientRect().top - area.clientHeight / 3;
    }
  }, [start, query, matchCase]);

  return (
    <div className="grid min-w-0 gap-2">
      <div className="flex min-w-0 items-center gap-1">
        <label className="relative min-w-0 flex-1">
          <Search
            aria-hidden
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            className="ps-9"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            aria-label={m.conversation_txt_find()}
            aria-describedby={status}
            placeholder={m.conversation_txt_find()}
            value={query}
            onChange={(event) => {
              setQuery(event.currentTarget.value);
              setIndex(0);
            }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                event.preventDefault();
                move(event.shiftKey ? -1 : 1);
              }
            }}
          />
        </label>
        <Button
          type="button"
          size="icon"
          className="ui-control"
          variant={matchCase ? 'default' : 'ghost'}
          aria-label={m.editor_workbench_case_sensitive()}
          title={m.editor_workbench_case_sensitive()}
          aria-pressed={matchCase}
          onClick={() => {
            setMatchCase(!matchCase);
            setIndex(0);
          }}
        >
          <CaseSensitive aria-hidden />
        </Button>
        {([-1, 1] as const).map((direction) => {
          const label = direction === 1 ? m.editor_workbench_next_match() : m.editor_workbench_previous_match();
          return (
            <Button
              key={direction}
              type="button"
              variant="ghost"
              size="icon"
              className="ui-control"
              aria-label={label}
              title={label}
              disabled={!matches || matches.length < 2}
              onClick={() => move(direction)}
            >
              {direction === 1 ? <ChevronDown aria-hidden /> : <ChevronUp aria-hidden />}
            </Button>
          );
        })}
      </div>
      <div id={status} role="status" aria-atomic="true" className="text-sm tabular-nums empty:hidden">
        {query &&
          (query.length > 256 ? (
            m.knowledge_body_invalid()
          ) : !matches || !excerpt ? (
            matchCase ? (
              m.conversation_txt_case_empty()
            ) : (
              m.editor_workbench_no_matches()
            )
          ) : (
            <>
              {matches.length === 1
                ? m.conversation_txt_single()
                : m.editor_workbench_match_count({ current: String(index + 1), total: String(matches.length) })}
              {' · '}
              {turn < 0
                ? m.conversation_txt_heading()
                : m.conversation_txt_location({ file: String(turn + 1), source: String(turns[turn]!.source) })}
              <span className="sr-only">
                {' '}
                {excerpt.before}
                {excerpt.match}
                {excerpt.after}
              </span>
            </>
          ))}
      </div>
      {!query &&
        (turns.length <= 6 ? (
          <p className="text-sm">
            {m.conversation_txt_source()} · <bdi>{numbers}</bdi>
          </p>
        ) : (
          <NativeDisclosure label={m.conversation_txt_source()}>
            <bdi>{numbers}</bdi>
          </NativeDisclosure>
        ))}
      <pre
        ref={box}
        tabIndex={0}
        aria-label="transcript.txt"
        className="max-h-[36dvh] min-w-0 overflow-y-auto rounded-lg bg-muted p-4 font-mono text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere sm:max-h-[42dvh]"
      >
        {start === undefined ? (
          text
        ) : (
          <>
            {text.slice(0, start)}
            <mark ref={active} className="bg-primary text-primary-foreground underline underline-offset-2">
              {text.slice(start, start + query.length)}
            </mark>
            {text.slice(start + query.length)}
          </>
        )}
      </pre>
      {choose && (
        <Button
          type="button"
          variant="outline"
          className="ui-control justify-self-start"
          onClick={() => choose(turns[turn]?.source ?? turns[0]!.source)}
        >
          {m.conversation_txt_pick()}
          {turn >= 0 && ' · #' + turns[turn]!.source}
        </Button>
      )}
    </div>
  );
}
