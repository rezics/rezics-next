import type { Conversation } from '@rezics/document/conversation';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Textarea } from '@rezics/ui/shadcn/textarea';
import { Check, GitBranch, LockKeyhole } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { answerCopy } from './draft-answer-copy';
import { CataloguePageNavigation } from '../search/catalogue-page-navigation';
import { field, help, row } from './common';
import type { DialogueMemo } from './dialogue-memo';
import type { TranscriptFile } from './transcript-file';

const pageSize = 8;

// Only the worker's redacted words and speaker aliases supply text. Read the
// source graph solely to translate direct edges into original turn numbers.
function review({ text, turns }: TranscriptFile, conversation: Conversation, omitted: Set<number>) {
  const numbers = new Map<string, number>();
  for (const { source } of turns) {
    if (!omitted.has(source)) numbers.set(conversation.messages[source - 1]!.id, source);
  }
  const edge = (id: string) => (numbers.has(id) ? '#' + numbers.get(id) : '[' + m.conversation_txt_omitted() + ']');
  return turns.map(({ bodyStart, bodyEnd, source, speaker }) => {
    const { parentId, replyTo } = conversation.messages[source - 1]!;
    const heading = ['#' + source, speaker];
    if (parentId) heading.push(m.conversation_parent() + ' ' + edge(parentId));
    if (replyTo) heading.push(m.conversation_reply() + ' ' + edge(replyTo));
    const body = text.slice(bodyStart, bodyEnd);
    return { source, heading: heading.join(' · '), body };
  });
}

export function MemoReview({
  file,
  conversation,
  memo,
  back,
}: {
  file: TranscriptFile;
  conversation: Conversation;
  memo: DialogueMemo;
  back: () => void;
}) {
  const { copy, busy } = memo;
  const [title, rename] = useState(() => m.conversation_title());
  const [lead, write] = useState('');
  const [omitted, omit] = useState(new Set<number>());
  const [turn, keep] = useState<number>();
  const shortcuts = answerCopy[getLocale()];
  const selected = turn && !omitted.has(turn) ? conversation.messages[turn - 1] : undefined;
  const answer =
    memo.source && turn && selected
      ? {
          id: memo.source.id,
          revisionId: memo.source.revisionId,
          turn,
          messageId: selected.id,
          parentId: selected.parentId,
        }
      : undefined;
  const [page, move] = useState(1);
  const list = useRef<HTMLUListElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => review(file, conversation, omitted), [file, conversation, omitted]);
  const sections = rows.filter(({ source }) => !omitted.has(source));
  useLayoutEffect(() => {
    input.current?.select();
  }, []);
  useLayoutEffect(() => {
    if (list.current) list.current.scrollTop = 0;
  }, [page]);
  return (
    <div className="grid min-w-0 gap-3 wrap-anywhere">
      <label className={field}>
        {m.library_report_memo_title()}
        <Input
          ref={input}
          autoComplete="off"
          maxLength={160}
          disabled={busy}
          value={title}
          onChange={(e) => rename(e.currentTarget.value)}
        />
      </label>
      <label className={field}>
        {copy.lead}
        <Textarea
          className="max-h-32 min-h-14"
          autoComplete="off"
          maxLength={4096}
          disabled={busy}
          value={lead}
          onChange={(e) => write(e.currentTarget.value)}
        />
      </label>
      <p className={help}>{copy.hint}</p>
      {memo.source && (
        <p className={help}>
          {shortcuts.hint}{' '}
          {answer && (
            <strong role="status">
              {m.conversation_message()} #{answer.turn}
            </strong>
          )}
        </p>
      )}
      <ul ref={list} className="max-h-[36dvh] min-w-0 divide-y overflow-y-auto overscroll-contain px-1">
        {rows.slice((page - 1) * pageSize, page * pageSize).map(({ source, heading, body }) => (
          <li key={source} className="grid min-w-0 gap-1 py-2">
            <label className="flex cursor-pointer items-start gap-2 text-sm font-medium">
              <Checkbox
                className="mt-0.5"
                disabled={busy}
                aria-label={m.conversation_include({ number: String(source) })}
                checked={!omitted.has(source)}
                onCheckedChange={(checked) => {
                  const next = new Set(omitted);
                  if (checked) next.delete(source);
                  else next.add(source);
                  if (!checked && source === turn) keep(undefined);
                  omit(next);
                }}
              />
              <span className={omitted.has(source) ? 'text-muted-foreground line-through' : ''}>{heading}</span>
            </label>
            {!omitted.has(source) && (
              <div className="grid min-w-0 justify-items-start gap-1 ps-6">
                <p className="whitespace-pre-wrap">
                  <bdi>{body}</bdi>
                </p>
                {memo.source && (
                  <Button
                    type="button"
                    size="sm"
                    className="ui-control-sm"
                    disabled={busy}
                    variant={turn === source ? 'secondary' : 'ghost'}
                    aria-pressed={turn === source}
                    onClick={() => keep(turn === source ? undefined : source)}
                  >
                    {turn === source ? <Check aria-hidden /> : <GitBranch aria-hidden />}
                    {shortcuts.keep} #{source}
                  </Button>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
      <CataloguePageNavigation
        page={page}
        pages={Math.ceil(rows.length / pageSize)}
        disabled={busy}
        onPageChange={move}
        labels={{
          navigation: copy.review,
          previous: m.av_previous_page(),
          next: m.av_next_page(),
          page: (number) => m.library_import_numbered_page({ number }),
        }}
      />
      {memo.error && <p role="alert">{memo.error}</p>}
      <div className={row}>
        <Button variant="outline" type="button" disabled={busy} onClick={back}>
          {m.contribute_back()}
        </Button>
        <span className={help + ' me-auto'} role="status">
          {m.conversation_import_selected({ count: String(sections.length), total: String(rows.length) })}
        </span>
        <Button
          type="button"
          className="ui-control shrink"
          disabled={busy || !sections.length || !title.trim()}
          onClick={() => void memo.send({ title, lead, sections, answer })}
        >
          <LockKeyhole aria-hidden />
          {m.library_report_memo_save()}
        </Button>
      </div>
    </div>
  );
}
