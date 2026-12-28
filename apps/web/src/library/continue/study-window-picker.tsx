import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeftIcon, ChevronRightIcon } from 'lucide-react';
import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { m } from '../../paraglide/messages.js';

type Props = {
  section: { excerpt: string; language?: string; total: number } | undefined;
  status: ReactNode;
  start: number;
  limit: number;
  move: (start: number) => void;
  cancel: () => void;
  choose: (start: number, end: number) => void;
};

const control = 'h-auto min-h-9 max-w-full py-1 whitespace-normal';

// Keep overlapping matches. Convert only the chosen DOM offset to a count of Unicode code points.
function find(text: string, phrase: string) {
  const matches: number[] = [];
  if (phrase.trim() && phrase.isWellFormed()) {
    for (let index = text.indexOf(phrase); index !== -1; index = text.indexOf(phrase, index + 1)) matches.push(index);
  }
  return matches;
}

export function StudyWindowPicker({ section, status, start, limit, move, cancel, choose }: Props) {
  const [phrase, setPhrase] = useState('');
  const [index, setIndex] = useState(0);
  const text = section?.excerpt ?? '';
  const matches = find(text, phrase);
  const offset = matches[index];
  const before = offset === undefined ? '' : text.slice(0, offset);
  const from = start + Array.from(before).length;
  const to = from + Array.from(phrase || text).length;
  const selected = phrase ? offset !== undefined : !!text.trim();
  const mark = useRef<HTMLElement>(null);
  const preview = useRef<HTMLQuoteElement>(null);
  useLayoutEffect(() => {
    const box = preview.current;
    const child = mark.current;
    if (!box) return;
    box.scrollTop = child ? child.offsetTop - Math.max(0, (box.clientHeight - child.offsetHeight) / 2) : 0;
  }, [text, phrase, index]);

  function jump(value: number) {
    setIndex(0);
    move(value);
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-lg font-semibold">{m.study_window_choose()}</h3>
        <Button variant="ghost" onClick={cancel}>
          {m.action_cancel()}
        </Button>
      </div>
      {section ? (
        <>
          {section.total > limit && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  className={control}
                  disabled={!start}
                  onClick={() => jump(Math.max(0, start - limit))}
                >
                  <ChevronLeftIcon aria-hidden />
                  {m.study_window_earlier()}
                </Button>
                <Button
                  variant="outline"
                  className={control}
                  disabled={start + limit >= section.total}
                  onClick={() => jump(start + limit)}
                >
                  {m.study_window_later()}
                  <ChevronRightIcon aria-hidden />
                </Button>
              </div>
              <form
                className="flex items-center gap-2"
                onSubmit={(event) => {
                  event.preventDefault();
                  const position = Number(new FormData(event.currentTarget).get('position'));
                  if (Number.isSafeInteger(position) && position > 0 && position <= section.total) jump(position - 1);
                }}
              >
                <label className="flex min-w-0 items-center gap-2">
                  {m.study_window_position({ total: section.total })}
                  <Input
                    className="w-24 shrink-0 bg-background"
                    type="number"
                    name="position"
                    required
                    min={1}
                    max={section.total}
                    defaultValue={start + 1}
                    key={start}
                  />
                </label>
                <Button variant="outline" type="submit">
                  {m.study_window_jump()}
                </Button>
              </form>
            </div>
          )}
          <blockquote
            ref={preview}
            dir="auto"
            lang={section.language}
            tabIndex={0}
            className="relative max-h-44 overflow-auto border-s-2 border-primary ps-3 text-base leading-relaxed whitespace-pre-wrap"
            onMouseUp={() => {
              const selection = window.getSelection();
              if (!selection?.rangeCount || selection.isCollapsed) return;
              const range = selection.getRangeAt(0);
              const node = preview.current;
              if (!node?.contains(range.commonAncestorContainer)) return;
              const prefix = range.cloneRange();
              prefix.selectNodeContents(node);
              prefix.setEnd(range.startContainer, range.startOffset);
              const value = range.toString();
              const match = find(text, value).indexOf(prefix.toString().length);
              if (match < 0) return;
              setPhrase(value);
              setIndex(match);
            }}
          >
            {offset === undefined ? (
              text
            ) : (
              <>
                {before}
                <mark className="bg-primary text-primary-foreground" ref={mark}>
                  {phrase}
                </mark>
                {text.slice(offset + phrase.length)}
              </>
            )}
          </blockquote>
          <label className="grid gap-1 font-medium">
            {m.study_window_query()}
            <Textarea
              className="max-h-28 min-h-10 bg-background font-normal"
              autoComplete="off"
              spellCheck={false}
              rows={1}
              dir="auto"
              maxLength={2 * limit}
              value={phrase}
              onChange={(event) => {
                setPhrase(event.target.value);
                setIndex(0);
              }}
            />
          </label>
          {!phrase && <p className="text-muted-foreground">{m.study_window_hint()}</p>}
          <div className="flex items-center gap-2">
            <span role="status" className="min-w-0 tabular-nums">
              {phrase &&
                (selected ? (
                  <span className="block font-medium">
                    {m.study_window_match({ index: index + 1, total: matches.length })}
                  </span>
                ) : (
                  m.search_no_results()
                ))}
              {selected && m.study_window_range({ start: from + 1, end: to })}
            </span>
            {matches.length > 1 && (
              <div className="flex shrink-0 gap-1">
                <Button
                  variant="outline"
                  aria-label={m.study_window_prev()}
                  disabled={!index}
                  onClick={() => setIndex(index - 1)}
                >
                  <ChevronLeftIcon aria-hidden />
                </Button>
                <Button
                  variant="outline"
                  aria-label={m.study_window_next()}
                  disabled={index + 1 === matches.length}
                  onClick={() => setIndex(index + 1)}
                >
                  <ChevronRightIcon aria-hidden />
                </Button>
              </div>
            )}
          </div>
          <Button disabled={!selected} className={control} onClick={() => choose(from, to)}>
            {m.study_window_use()}
          </Button>
        </>
      ) : (
        status
      )}
    </>
  );
}
