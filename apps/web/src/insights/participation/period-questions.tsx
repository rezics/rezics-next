import { FieldLabel } from '@rezics/ui/shadcn/field';
import {
  Select,
  SelectGroup,
  SelectLabel,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@rezics/ui/shadcn/select';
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
  const groups = [
    { label: m.rwreplies_scope(), options: replyOptions },
    { label: m.rwactivityq_filter(), options: questionOptions },
  ];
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
      const question = questions.get(threadId);
      const samePresence =
        question &&
        question !== 'incomplete' &&
        response !== 'unavailable' &&
        (question === 'no-public-replies') === (response === 'none');
      return samePresence ? undefined : response;
    },
    rows: status ? selected.rows.filter((row) => matches(row.id, status)) : selected.rows,
    control: available.length > 0 && (
      <div role="group" aria-controls={rowsId} className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pb-2">
        <FieldLabel id={id + '-label'} htmlFor={id}>
          {hasReplyFilter ? m.gapresponse_filter() : m.rwactivityq_filter()}
        </FieldLabel>
        <Select<Status, false>
          items={[
            { value: null, label: m.board_discussion_all() },
            ...available.map((value) => ({ value, label: labels[value]() })),
          ]}
          value={status ?? null}
          disabled={busy}
          onValueChange={(next) => {
            if (busy || !current()) return;
            choose(next ? { scope, status: next } : undefined);
          }}
        >
          <SelectTrigger
            id={id}
            aria-labelledby={id + '-label'}
            aria-describedby={hasReplyFilter ? scopeId : undefined}
            className="w-full min-w-0 max-w-full sm:w-fit"
          >
            <SelectValue className="block! min-w-0 truncate" />
          </SelectTrigger>
          <SelectContent align="start" alignItemWithTrigger={false} className="w-max max-w-(--available-width)">
            <SelectGroup>
              <SelectItem value={null}>{m.board_discussion_all()}</SelectItem>
            </SelectGroup>
            {groups.map(
              ({ label, options }) =>
                options.length > 0 && (
                  <SelectGroup key={label}>
                    <SelectLabel>{label}</SelectLabel>
                    {options.map((value) => (
                      <SelectItem key={value} value={value}>
                        {labels[value]()}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                ),
            )}
          </SelectContent>
        </Select>
        {hasReplyFilter && (
          <p id={scopeId} className="basis-full text-sm text-muted-foreground">
            {m.gapresponse_scope()}
          </p>
        )}
      </div>
    ),
  };
}
