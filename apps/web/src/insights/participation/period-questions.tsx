import { FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import { boardQuestionStatuses, type BoardQuestionStatus } from '../../threads/board-question-status';
import type { Period } from '../activity';
import type { Discussion, Observation, PublicReply } from './contract';

type Status = BoardQuestionStatus | PublicReply['status'];
type Choice = { scope: string; status: Status };
type Opener = Choice & { entry: string; threadId: string };
const openers = new WeakMap<AnyRouter, Opener>();

const labels = {
  none: m.gapresponse_none,
  present: m.rwreplies_with,
  unavailable: m.rwreplies_unconfirmed,
  'no-public-replies': m.board_question_no_public_replies,
  unaccepted: m.board_question_unaccepted,
  answered: m.board_question_answered,
};

export function usePeriodQuestions(
  owner: string,
  page: Observation,
  selected: { period: Period; rows: Discussion[] },
  busy: boolean,
  current: () => boolean,
) {
  const router = useRouter({ warn: false });
  const id = useId();
  const scopeId = useId();
  const rowsId = useId();
  const scope = JSON.stringify([owner, page.selection.cursor, selected.period.from, selected.period.until]);
  const questions = new Map(page.questions?.map(({ threadId, status }) => [threadId, status] as const));
  const replies = new Map(page.publicReplies?.map(({ threadId, status }) => [threadId, status] as const));
  const hasReplyFilter = page.publicReplies !== undefined && selected.rows.length > 0;
  function matches(threadId: string, status: Status) {
    if (status === 'none' || status === 'present' || status === 'unavailable')
      return hasReplyFilter && (replies.get(threadId) ?? 'unavailable') === status;
    return questions.get(threadId) === status;
  }
  const questionOptions = boardQuestionStatuses.filter((status) =>
    selected.rows.some((row) => questions.get(row.id) === status),
  );
  const replyOptions = (['none', 'present', 'unavailable'] as const).filter(
    (status) => hasReplyFilter && (status === 'none' || selected.rows.some((row) => matches(row.id, status))),
  );
  const available: Status[] = [...replyOptions, ...questionOptions];
  const [choice, choose] = useState<Choice | undefined>(() => {
    const opener = router && openers.get(router);
    // Let the existing Back handler focus the thread even if its status has changed.
    if (
      opener &&
      opener.scope === scope &&
      opener.entry === router.history.location.state.__TSR_key &&
      selected.rows.some((row) => row.id === opener.threadId && matches(row.id, opener.status))
    )
      return { scope, status: opener.status };
    return undefined;
  });
  useLayoutEffect(() => {
    if (router) openers.delete(router);
  }, [router]);
  const status = choice?.scope === scope && available.includes(choice.status) ? choice.status : undefined;
  if (choice && !status) choose(undefined);

  function remember(threadId: string) {
    if (!router || !status || !current() || !matches(threadId, status)) return;
    const entry = router.history.location.state.__TSR_key;
    if (entry && entry === router.state.resolvedLocation?.state.__TSR_key)
      openers.set(router, { scope, status, entry, threadId });
  }

  return {
    remember,
    rowsId,
    statusFor: (threadId: string) => (status ? undefined : questions.get(threadId)),
    replyFor: (threadId: string) => {
      if (status || !hasReplyFilter) return undefined;
      const response = replies.get(threadId) ?? 'unavailable';
      return questions.has(threadId) && response !== 'unavailable' ? undefined : response;
    },
    rows: status ? selected.rows.filter((row) => matches(row.id, status)) : selected.rows,
    control: available.length > 0 && (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pb-2">
        <FieldLabel htmlFor={id}>{hasReplyFilter ? m.gapresponse_filter() : m.rwactivityq_filter()}</FieldLabel>
        <NativeSelect
          id={id}
          aria-controls={rowsId}
          aria-describedby={hasReplyFilter ? scopeId : undefined}
          className="w-full max-w-full sm:w-fit pointer-coarse:[&_select]:min-h-11"
          value={status ?? ''}
          disabled={busy}
          onChange={(event) => {
            if (busy || !current()) return;
            const next = available.find((value) => value === event.currentTarget.value);
            choose(next ? { scope, status: next } : undefined);
          }}
        >
          <NativeSelectOption value="">{m.board_discussion_all()}</NativeSelectOption>
          {hasReplyFilter && (
            <NativeSelectOptGroup label={m.rwreplies_scope()}>
              {replyOptions.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {labels[value]()}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          )}
          {questionOptions.length > 0 && (
            <NativeSelectOptGroup label={m.rwactivityq_filter()}>
              {questionOptions.map((value) => (
                <NativeSelectOption key={value} value={value}>
                  {labels[value]()}
                </NativeSelectOption>
              ))}
            </NativeSelectOptGroup>
          )}
        </NativeSelect>
        {hasReplyFilter && (
          <p id={scopeId} className="basis-full text-sm text-muted-foreground">
            {m.gapresponse_scope()}
          </p>
        )}
      </div>
    ),
  };
}
