import type { BoardItem, SubjectBoard } from '@rezics/document';
import { Button } from '@rezics/ui/shadcn/button';
import { Checkbox } from '@rezics/ui/shadcn/checkbox';
import { Input } from '@rezics/ui/shadcn/input';
import { Download, MessageSquareText } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { reasonLimit, validReason, type Answer, type AnswerEntries } from './challenge-answer';
import { position } from './challenge-comparison';
import { challengeFile, standings, type Standing } from './challenge-model';
import { downloadBoardFile } from './model';
import { answerCopy } from './rank-answer-copy';

export function ApplyOrder({ adopt, review }: { adopt: () => void; review: (() => void) | undefined }) {
  const t = answerCopy();
  return (
    <>
      <p>{t.order}</p>
      <div className="flex flex-wrap gap-2">
        {review ? (
          <Button type="button" className="ui-control" onClick={review}>
            {t.review}
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="ui-control" onClick={adopt}>
          {m.rank_use_order()}
        </Button>
      </div>
    </>
  );
}

export function AnswerChoice({
  entry,
  label,
  passed,
  reason,
  toggle,
  write,
}: {
  entry: Standing;
  label: string;
  passed: boolean;
  reason: string;
  toggle: () => void;
  write: (value: string) => void;
}) {
  const t = answerCopy();
  const [editing, edit] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const eligible = entry.level !== null || passed;
  const invalid = !!reason.trim() && !validReason(reason.trim());
  useLayoutEffect(() => {
    if (editing && eligible) input.current?.focus();
  }, [editing, eligible]);
  return (
    <>
      {entry.level === null ? (
        <Button
          type="button"
          variant="outline"
          className="ui-control-sm h-auto min-h-10 whitespace-normal"
          onClick={toggle}
        >
          {passed ? t.resume : t.pass}
          <span className="sr-only">{label}</span>
        </Button>
      ) : null}
      {eligible ? (
        <Button
          type="button"
          variant={reason.trim() ? 'secondary' : 'ghost'}
          className="ui-control-sm size-10 p-0"
          aria-expanded={editing}
          title={t.reason}
          onClick={() => edit(!editing)}
        >
          <MessageSquareText aria-hidden />
          <span className="sr-only">
            {t.reason} · {label}
          </span>
        </Button>
      ) : null}
      {eligible && editing ? (
        <label className="grid w-full gap-1 pb-2">
          <span className="text-muted-foreground">
            {t.reason} · {reason.length}/{reasonLimit}
          </span>
          <Input
            ref={input}
            value={reason}
            aria-label={t.reason + ' · ' + label}
            aria-invalid={invalid}
            maxLength={reasonLimit}
            onChange={(event) => write(event.currentTarget.value)}
          />
          {invalid ? <span role="alert">{t.invalid}</span> : null}
        </label>
      ) : null}
    </>
  );
}

function download(board: SubjectBoard, answer: Answer) {
  // Answer files preserve item order and replace every key. Never copy a source key or a board note.
  const file = challengeFile(board, false);
  const entries: AnswerEntries = [];
  board.items.forEach(({ key, cell }, i) => {
    const pass = cell < 0 && answer.passed.has(key);
    if (cell < 0 && !pass) return;
    const reason = answer.reasons.get(key);
    if (pass || reason)
      entries.push({ key: file.items[i]!.key, ...(pass && { pass: true as const }), ...(reason && { reason }) });
  });
  downloadBoardFile(file, { answer: entries });
}

export function AnswerReview({
  board,
  name,
  passed,
  reasons,
  approve,
}: Answer & {
  board: SubjectBoard;
  name: (item: BoardItem) => string;
  approve: (answer: Answer) => void;
}) {
  const t = answerCopy();
  // A new review starts with nothing selected, including when resending an imported answer.
  const [selected, select] = useState(new Map<string, string>());
  const answer = { passed, reasons: selected };
  return (
    <>
      <p className="font-medium">{t.privacy}</p>
      <p className="text-muted-foreground">{m.rank_challenge_fields()}</p>
      <ol
        aria-label={t.review}
        tabIndex={0}
        className="max-h-[46dvh] divide-y overflow-auto overscroll-contain border-y focus-visible:ring-2 focus-visible:ring-ring"
      >
        {standings(board).map((entry) => {
          const { key } = entry.item;
          const label = name(entry.item);
          const reason = (entry.level !== null || passed.has(key)) && reasons.get(key)?.trim();
          return (
            <li key={key} className="px-1 py-2">
              <div className="flex justify-between gap-3">
                <bdi className="font-medium">{label}</bdi>
                <span className="max-w-[45%] shrink-0 text-end tabular-nums">
                  {position(board, entry, false, answer)}
                </span>
              </div>
              {reason &&
                (validReason(reason) ? (
                  <label className="flex min-h-11 cursor-pointer items-start gap-2 pt-2">
                    <Checkbox
                      checked={selected.has(key)}
                      onCheckedChange={(checked) => {
                        const next = new Map(selected);
                        if (checked) next.set(key, reason);
                        else next.delete(key);
                        select(next);
                      }}
                    />
                    <span className="min-w-0">
                      <span className="text-muted-foreground">
                        {t.include}
                        <span className="sr-only"> · {label}</span>
                      </span>
                      <bdi className="block">{reason}</bdi>
                    </span>
                  </label>
                ) : (
                  <p role="alert">{t.invalid}</p>
                ))}
            </li>
          );
        })}
      </ol>
      <Button
        className="ui-control justify-self-start"
        type="button"
        onClick={() => {
          download(board, answer);
          approve(answer);
        }}
      >
        <Download aria-hidden />
        {m.rank_challenge_result()}
      </Button>
    </>
  );
}
