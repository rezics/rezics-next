import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { ChevronDown, ChevronUp, Search, X } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DocumentSnapshot } from '@rezics/document';
import { m } from '../paraglide/messages.js';
import type { AnswerChange } from './answer-change';
import { findAnswerText, queryLimit, searchablePairs, type Hit } from './answer-text';

export function AnswerFind({
  ready,
  body,
  show,
  close,
  jump,
}: {
  ready: AnswerChange;
  body: DocumentSnapshot;
  show: (hit?: Hit) => void;
  close: () => void;
  jump: (() => void) | undefined;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const pairs = useMemo(() => searchablePairs(ready, body), [ready, body]);
  const [result, setResult] = useState<ReturnType<typeof findAnswerText> & { ordinal: number; hit: Hit | undefined }>();
  useLayoutEffect(() => {
    input.current?.focus();
  }, []);
  function move(step: number) {
    if (!query.trim()) return;
    const ordinal = result?.count ? (result.ordinal + step + result.count) % result.count : 0;
    const { count, at } = result ?? findAnswerText(pairs, query);
    const hit = at(ordinal);
    setResult({ count, at, ordinal, hit });
    show(hit);
  }
  const next = result?.count ? m.reader_find_next() : m.search_submit();
  return (
    <form
      role="search"
      className="space-y-1"
      aria-label={m.answer_find_title()}
      onSubmit={(event) => {
        event.preventDefault();
        move(1);
      }}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          close();
        }
        if (event.key === 'Enter' && event.shiftKey) {
          event.preventDefault();
          move(-1);
        }
      }}
    >
      <div className="flex items-center gap-1">
        <Input
          ref={input}
          type="search"
          className="ui-control min-w-0 flex-1"
          aria-label={m.answer_find_title()}
          placeholder={m.answer_find_title()}
          spellCheck={false}
          autoComplete="off"
          maxLength={queryLimit}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setResult(undefined);
            show();
          }}
        />
        {!!result?.count && (
          <Button
            className="ui-touch-target"
            type="button"
            variant="ghost"
            size="icon"
            title={m.reader_find_previous()}
            aria-label={m.reader_find_previous()}
            onClick={() => move(-1)}
          >
            <ChevronUp />
          </Button>
        )}
        <Button
          className="ui-touch-target"
          type="submit"
          variant="ghost"
          size="icon"
          aria-label={next}
          title={next}
          disabled={!query.trim()}
        >
          {result?.count ? <ChevronDown /> : <Search />}
        </Button>
        <Button
          className="ui-touch-target"
          type="button"
          variant="ghost"
          size="icon"
          aria-label={m.header_search_close()}
          title={m.header_search_close()}
          onClick={close}
        >
          <X />
        </Button>
      </div>
      <div className="flex flex-wrap items-center gap-x-3">
        <p role="status" className="text-sm font-medium empty:hidden">
          {result &&
            (result.hit ? (
              <>
                {m.reader_find_position({ position: result.ordinal + 1, count: result.count })} ·{' '}
                {result.hit.side === 0 ? m.exact_revision_heading() : m.library_copy_compare_current_revision()}
              </>
            ) : (
              m.editor_workbench_no_matches()
            ))}
        </p>
        {jump && (
          <Button
            type="button"
            className="ui-control h-auto whitespace-normal px-0 text-sm underline"
            variant="link"
            onClick={jump}
          >
            {m.answer_find_jump()}
          </Button>
        )}
      </div>
    </form>
  );
}
