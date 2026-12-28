import { useQueryClient } from '@tanstack/react-query';
import type { Conversation } from '@rezics/document/conversation';
import { ResponsiveDialog } from '@rezics/ui/responsive-dialog';
import { Button } from '@rezics/ui/shadcn/button';
import { GitBranch } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { MemoReceipt } from '../knowledge/memo';
import type { MemoOperations } from '../knowledge/memo-workspace';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { archiveAnswer } from './archive-answer';
import { failure, help, Loading, row } from './common';
import { checkedAnswer, sameMemo, savedAnswer, type Answer } from './draft-answer';
import { answerCopy } from './draft-answer-copy';

type Props = { accountId: string; memo: MemoReceipt; operations: MemoOperations };
type Shortcut = NonNullable<ReturnType<typeof savedAnswer>>;

// The existing writer stays mounted. Only the exact, clean memo can offer the shortcut.
export function DraftAnswerSource(props: Props) {
  const shortcut = savedAnswer(useQueryClient(), props.memo);
  if (!shortcut || !props.operations.can('read')) return null;
  return <ReturnControl key={props.memo.versionId} {...props} shortcut={shortcut} />;
}

function ReturnControl({ accountId, operations, shortcut }: Props & { shortcut: Shortcut }) {
  const current = useSyncExternalStore(shortcut.subscribe, shortcut.current, () => false);
  const [open, show] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const copy = answerCopy[getLocale()];
  const label = copy.source + ' #' + shortcut.answer.turn;
  if (!current) return null;
  return (
    <>
      <Button ref={button} type="button" variant="outline" className="ui-control" onClick={() => show(true)}>
        <GitBranch aria-hidden />
        {label}
      </Button>
      <ResponsiveDialog
        open={open}
        onOpenChange={show}
        title={label}
        description={null}
        closeLabel={m.conversation_close()}
        finalFocus={() => button.current ?? false}
        className="sm:max-w-2xl"
      >
        {open && <CheckedBranch accountId={accountId} operations={operations} shortcut={shortcut} />}
        <div className={row + ' justify-between pt-4'}>
          <Button type="button" variant="ghost" onClick={shortcut.clear}>
            {copy.clear}
          </Button>
          <Button type="button" onClick={() => show(false)}>
            {copy.back}
          </Button>
        </div>
      </ResponsiveDialog>
    </>
  );
}

function CheckedBranch({ accountId, operations, shortcut }: Omit<Props, 'memo'> & { shortcut: Shortcut }) {
  const [result, setResult] = useState<Conversation | { error: string; retryable?: boolean }>();
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const active = () => !signal.aborted && operations.current() && operations.can('read') && shortcut.current();
    const { receipt, answer } = shortcut;
    async function read() {
      if (!active()) return;
      const memo = await operations.read({ kind: 'read', memoId: receipt.memoId, resolveLinks: false }, signal);
      if (!active()) return;
      if (memo.state !== 'detail')
        return setResult({
          error: memo.state === 'missing' ? m.knowledge_memo_missing() : m.knowledge_private_unavailable(),
          retryable: memo.state === 'unavailable',
        });
      if (!sameMemo(memo.detail, receipt)) return setResult({ error: answerCopy[getLocale()].changed });
      const source = await checkedAnswer(accountId, answer, signal);
      if (active())
        setResult(
          source.ok
            ? source.value.conversation
            : {
                error: failure(source.reason),
                retryable: source.reason === 'unavailable',
              },
        );
    }
    void read();
    return () => controller.abort();
  }, [accountId, operations, shortcut, attempt]);
  if (!result) return <Loading />;
  if ('error' in result)
    return (
      <div className={row}>
        <p role="alert">{result.error}</p>
        {result.retryable && (
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              setResult(undefined);
              retry(attempt + 1);
            }}
          >
            {m.knowledge_retry()}
          </Button>
        )}
      </div>
    );
  return <Branch conversation={result} answer={shortcut.answer} />;
}

function Branch({ conversation, answer }: { conversation: Conversation; answer: Answer }) {
  const leaf = useMemo(
    () => archiveAnswer({ conversation, media: 0, warnings: [] }, answer.turn - 1),
    [conversation, answer],
  );
  const { path } = leaf;
  const [index, move] = useState(path.length - 1);
  const current =
    index === path.length - 1 ? leaf : archiveAnswer({ conversation, media: 0, warnings: [] }, path[index]!);
  const parent = path[index - 1];
  const next = path[index + 1];
  return (
    <section className="grid min-w-0 gap-3 wrap-anywhere">
      <h3 className="font-medium">
        <bdi>{current.title}</bdi>
      </h3>
      <div className={row}>
        {parent !== undefined && (
          <Button type="button" variant="outline" onClick={() => move(index - 1)}>
            {m.conversation_parent()} #{parent + 1}
          </Button>
        )}
        {next !== undefined && (
          <Button type="button" variant="outline" onClick={() => move(index + 1)}>
            {m.conversation_next()} #{next + 1}
          </Button>
        )}
        {index < path.length - 2 && (
          <Button type="button" variant="ghost" onClick={() => move(path.length - 1)}>
            {m.conversation_jump()} #{answer.turn}
          </Button>
        )}
      </div>
      <div aria-live="polite" className="grid gap-2">
        <p className={help}>
          #{current.turn + 1} · <bdi>{current.speaker}</bdi>
          {current.model && (
            <>
              {' '}
              · <bdi>{current.model}</bdi>
            </>
          )}
          {current.source && (
            <>
              {' '}
              · <bdi>{current.source}</bdi>
            </>
          )}
          {current.date && (
            <>
              {' '}
              · <time dateTime={current.date}>{new Date(current.date).toLocaleString(getLocale())}</time>
            </>
          )}
          {current.reply !== undefined && (
            <>
              {' '}
              · {m.conversation_reply()} #{current.reply + 1}
            </>
          )}
        </p>
        <p key={index} className="max-h-[42dvh] overflow-y-auto whitespace-pre-wrap" dir="auto">
          {current.text}
        </p>
        {current.omitted && (
          <p className={help}>
            {m.editor_behavior_spoiler()} · {m.conversation_txt_omitted()}
          </p>
        )}
      </div>
    </section>
  );
}
