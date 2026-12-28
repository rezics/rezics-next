import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button } from '@rezics/ui/shadcn/button';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { ComparedText, comparePassages } from '../studio/manuscript-text-diff';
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
    const section = panel.current;
    if (section && section.offsetHeight < window.innerHeight - 192) section.scrollIntoView({ block: 'nearest' });
    else status.current?.scrollIntoView({ block: 'start' });
  }, [result, index]);
  if (failure) throw failure;

  async function compare() {
    if (!current() || pending.current) return;
    const request = new AbortController();
    pending.current = request;
    setIndex(0);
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
    setResult(undefined);
    trigger.current?.focus();
  }

  const locale = getLocale();
  const ready = typeof result === 'object' ? result : undefined;
  const pair = ready?.changes[index];
  const text = pair && comparePassages(pair.left?.block ?? '', pair.right?.block ?? '', locale, true, 420);
  return (
    <div ref={panel} className="min-w-0 scroll-my-24 space-y-2 text-sm">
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
              <p>
                {pair
                  ? m.rwkbblocks_difference({ current: index + 1, total: ready.changes.length })
                  : ready.revisionId === recorded.revisionId
                    ? m.answer_change_same()
                    : m.knowledge_public_compare_match()}
                {pair?.reordered && <> · {m.rwkbblocks_order()}</>}
              </p>
            </>
          )}
        </div>
        {ready && (
          <>
            <div className="grid min-w-0 gap-3 sm:grid-cols-2 sm:gap-6">
              {([recorded.revisionId, ready.revisionId] as const).map((revisionId, i) => {
                const entry = i === 0 ? pair?.left : pair?.right;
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
                        <ComparedText runs={i === 0 ? text.before : text.after} />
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
              <Button className={control} variant="outline" type="button" onClick={() => setIndex(index - 1)}>
                {m.knowledge_public_compare_previous()}
              </Button>
            )}
            {ready && index + 1 < ready.changes.length && (
              <Button className={control} variant="outline" type="button" onClick={() => setIndex(index + 1)}>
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
