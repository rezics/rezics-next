import { Popover, PopoverContent, PopoverTrigger } from '@rezics/ui/shadcn/popover';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, useMemo } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { AnswerFind } from './answer-find';
import { alignedEdits, AnswerExcerpt, excerptFocus } from './answer-excerpt';
import type { Hit } from './answer-text';
import { comparePassages } from '../studio/manuscript-text-diff';
import type { AnswerChange } from './answer-change';
import type { ExactRevision, ExactRevisionState } from './exact-revision';
import { exactRevisionHref } from './exact-revision-href';

function decisionText(decision: AnswerChange['decision']) {
  switch (decision) {
    case 'selected':
      return m.answer_change_selected();
    case 'current':
      return m.answer_change_current();
    case 'replaced':
      return m.answer_change_replaced();
    case 'cleared':
      return m.answer_change_cleared();
    case 'concealed':
      return m.answer_change_concealed();
    case 'unknown':
      return m.answer_change_unknown();
  }
}

const control = 'ui-control h-auto whitespace-normal text-start';

export function AnswerChangeView({
  recorded,
  read,
  current,
  lost,
}: {
  recorded: ExactRevision;
  read: (signal: AbortSignal) => Promise<ExactRevisionState>;
  current: () => boolean;
  lost: () => void;
}) {
  const [result, setResult] = useState<AnswerChange | 'loading' | 'failed'>();
  const [index, setIndex] = useState(0);
  const [find, setFind] = useState(false);
  const [hit, setHit] = useState<Hit>();
  const findButton = useRef<HTMLButtonElement>(null);
  const jumping = useRef(false);
  const [edit, setEdit] = useState(0);
  function reset() {
    setFind(false);
    setHit(undefined);
    setEdit(0);
  }
  function difference(next: number) {
    reset();
    setIndex(next);
  }
  const [failure, setFailure] = useState<unknown>();
  const pending = useRef<AbortController | null>(null);
  const panel = useRef<HTMLDivElement>(null);
  const status = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const id = useId();
  useLayoutEffect(() => () => pending.current?.abort(), []);
  useLayoutEffect(() => {
    if (!result || result === 'loading') return;
    status.current?.focus({ preventScroll: true });
  }, [result, index]);
  useLayoutEffect(() => {
    if (!result || result === 'loading') return;
    const section = panel.current;
    if (section && section.offsetHeight < window.innerHeight - 160) section.scrollIntoView({ block: 'nearest' });
    else status.current?.scrollIntoView({ block: 'start' });
  }, [result, index, hit, edit]);

  async function compare() {
    if (!current() || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    difference(0);
    setResult('loading');
    try {
      const page = await read(request.signal);
      if (request.signal.aborted || !current()) return;
      if (page.state === 'problem') return setResult('failed');
      if (
        page.state !== 'ready' ||
        page.revision.id !== recorded.id ||
        page.revision.revisionId !== recorded.revisionId ||
        page.revision.threadId !== recorded.threadId ||
        page.revision.authorId !== recorded.authorId ||
        page.revision.sha256 !== recorded.sha256 ||
        !page.discussionReply
      )
        return lost();
      setResult(page.answerChange ?? 'failed');
    } catch (error) {
      if (!request.signal.aborted && current()) setFailure(error);
    } finally {
      if (pending.current === request) pending.current = null;
    }
  }

  function close() {
    pending.current?.abort();
    pending.current = null;
    reset();
    setResult(undefined);
    trigger.current?.focus();
  }

  const locale = getLocale();
  const ready = typeof result === 'object' ? result : undefined;
  const pair = hit?.pair ?? ready?.changes[index];
  const text = useMemo(
    () => pair && comparePassages(pair.left?.block ?? '', pair.right?.block ?? '', locale),
    [pair, locale],
  );
  const edits = useMemo(() => (text ? alignedEdits(text) : []), [text]);
  const matchedIndex = hit && ready ? ready.changes.indexOf(hit.pair) : -1;
  function jump() {
    if (!current() || !hit || matchedIndex < 0) return;
    const near = edits.findIndex((ranges) => ranges[hit.side].end > hit.start);
    jumping.current = true;
    difference(matchedIndex);
    setEdit(near < 0 ? Math.max(0, edits.length - 1) : near);
    status.current?.focus({ preventScroll: true });
  }
  if (failure) throw failure;
  return (
    <div ref={panel} className="min-w-0 scroll-my-20 space-y-2 text-sm">
      <Button
        ref={trigger}
        type="button"
        variant="outline"
        className={control}
        aria-expanded={!!result}
        aria-controls={id}
        onClick={result ? close : compare}
      >
        {result ? m.post_history_comparison_done() : m.answer_change_compare()}
      </Button>
      <div id={id} hidden={!result} className="space-y-2 border-s-2 ps-3">
        <div
          role="status"
          ref={status}
          tabIndex={-1}
          className="scroll-mt-24 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
          {result === 'loading' && m.exact_revision_loading()}
          {result === 'failed' && m.answer_change_failed()}
          {ready && (
            <>
              <p className="font-medium">{decisionText(ready.decision)}</p>
              {!hit && (
                <p>
                  {pair
                    ? m.rwkbblocks_difference({ current: index + 1, total: ready.changes.length })
                    : ready.revisionId === recorded.revisionId
                      ? m.answer_change_same()
                      : m.knowledge_public_compare_match()}
                  {pair?.reordered && <> · {m.rwkbblocks_order()}</>}
                </p>
              )}
            </>
          )}
        </div>
        {ready && (
          <>
            <div className="flex flex-wrap items-center gap-1">
              <Popover
                open={find}
                onOpenChange={(next) => {
                  if (next) jumping.current = false;
                  else setHit(undefined);
                  setFind(next);
                }}
              >
                <PopoverTrigger render={<Button type="button" variant="ghost" className={control} ref={findButton} />}>
                  <Search />
                  {m.answer_find_title()}
                </PopoverTrigger>
                <PopoverContent
                  align="start"
                  side="top"
                  aria-label={m.answer_find_title()}
                  finalFocus={() => (jumping.current ? status.current : findButton.current) ?? false}
                  className="max-h-[var(--available-height)] w-sm max-w-[calc(100vw-2rem)] overflow-y-auto p-2"
                >
                  <AnswerFind
                    body={recorded.body}
                    ready={ready}
                    show={setHit}
                    jump={matchedIndex >= 0 && !text?.limited ? jump : undefined}
                    close={() => {
                      setHit(undefined);
                      setFind(false);
                    }}
                  />
                </PopoverContent>
              </Popover>
              {edits.length > 1 && (
                <>
                  <span className="ms-auto text-sm" role="status">
                    {m.answer_find_edit({ position: edit + 1, count: edits.length })}
                  </span>
                  <Button
                    variant="ghost"
                    className="ui-touch-target"
                    size="icon"
                    type="button"
                    title={m.answer_find_before()}
                    aria-label={m.answer_find_before()}
                    onClick={() => setEdit((edit + edits.length - 1) % edits.length)}
                  >
                    <ChevronLeft className="rtl:rotate-180" />
                  </Button>
                  <Button
                    variant="ghost"
                    className="ui-touch-target"
                    size="icon"
                    type="button"
                    title={m.answer_find_after()}
                    aria-label={m.answer_find_after()}
                    onClick={() => setEdit((edit + 1) % edits.length)}
                  >
                    <ChevronRight className="rtl:rotate-180" />
                  </Button>
                </>
              )}
            </div>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-6">
              {([recorded.revisionId, ready.revisionId] as const).map((revisionId, i) => {
                const entry = i === 0 ? pair?.left : pair?.right;
                const side = i === 0 ? 0 : 1;
                const focus = text && excerptFocus(side, text, edits, edit, hit);
                const date = i === 0 ? (recorded.revisedAt ?? recorded.createdAt) : ready.date;
                return (
                  <div key={i} className="min-w-0 space-y-1">
                    <a
                      href={exactRevisionHref({ postId: recorded.id, revisionId }, locale)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="ui-control inline-flex max-w-full flex-wrap items-center gap-x-2 font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
                    >
                      {i === 0 ? m.exact_revision_heading() : m.library_copy_compare_current_revision()}
                      <bdi className="font-mono text-xs">{shortenIdentifier(revisionId)}</bdi>
                      <span className="sr-only">{m.revision_history_new_tab()}</span>
                    </a>
                    <p className="text-xs text-muted-foreground">
                      {entry && <>{m.rwkbblocks_position({ position: entry.position })} · </>}
                      <time dateTime={date}>
                        {new Date(date).toLocaleDateString(locale, { dateStyle: 'medium', timeZone: 'UTC' })}
                      </time>
                      {' · '}
                      {i === 0 ? recorded.licence : ready.licence}
                    </p>
                    {text &&
                      (entry ? (
                        focus === undefined ? (
                          <p>{m.answer_find_unaligned()}</p>
                        ) : (
                          <AnswerExcerpt
                            fullContext={!hit && edits.length < 2}
                            text={entry.block}
                            runs={i === 0 ? text.before : text.after}
                            focus={focus}
                            match={hit?.side === side ? hit : undefined}
                          />
                        )
                      ) : (
                        <p>{m.knowledge_public_compare_no_text()}</p>
                      ))}
                  </div>
                );
              })}
            </div>
            {text?.limited && <p>{m.answer_change_limit()}</p>}
            <p className="text-muted-foreground">{m.answer_change_scope()}</p>
          </>
        )}
        {result && result !== 'loading' && (
          <div className="flex flex-wrap gap-2">
            {index > 0 && (
              <Button className={control} variant="outline" type="button" onClick={() => difference(index - 1)}>
                {m.knowledge_public_compare_previous()}
              </Button>
            )}
            {ready && index + 1 < ready.changes.length && (
              <Button className={control} variant="outline" type="button" onClick={() => difference(index + 1)}>
                {m.rwkbblocks_next()}
              </Button>
            )}
            <Button className={control} variant="ghost" type="button" onClick={compare}>
              {result === 'failed' ? m.exact_revision_retry() : m.thread_media_check_again()}
            </Button>
          </div>
        )}
      </div>
    </div>
  );
}
