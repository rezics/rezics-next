import { FieldLabel } from '@rezics/ui/shadcn/field';
import { NativeSelect, NativeSelectOption } from '@rezics/ui/shadcn/native-select';
import { useRouter, type AnyRouter } from '@tanstack/react-router';
import { useId, useLayoutEffect, useState } from 'react';
import { m } from '../../paraglide/messages.js';
import {
  boardQuestionStatus,
  boardQuestionStatuses,
  type BoardQuestionStatus,
} from '../../threads/board-question-status';
import type { Period } from '../activity';
import type { Discussion, Observation } from './contract';

type Choice = { scope: string; status: BoardQuestionStatus };
type Opener = Choice & { entry: string; threadId: string };
const openers = new WeakMap<AnyRouter, Opener>();

const labels = {
  'no-public-replies': m.board_question_no_public_replies,
  unaccepted: m.board_question_unaccepted,
  answered: m.board_question_answered,
};

export function usePeriodQuestions(
  owner: string,
  page: Observation,
  selected: { period: Period; rows: Discussion[] },
  busy: boolean,
) {
  const router = useRouter({ warn: false });
  const id = useId();
  const rowsId = useId();
  const scope = JSON.stringify([owner, page.selection.cursor, selected.period.from, selected.period.until]);
  const questions = new Map(page.questions?.map(({ threadId, status }) => [threadId, status] as const));
  const available = boardQuestionStatuses.filter((status) =>
    selected.rows.some((row) => questions.get(row.id) === status),
  );
  const [choice, choose] = useState<Choice | undefined>(() => {
    const opener = router && openers.get(router);
    // Let the existing Back handler focus the thread even if its status has changed.
    if (
      opener &&
      opener.scope === scope &&
      opener.entry === router.history.location.state.__TSR_key &&
      selected.rows.some((row) => row.id === opener.threadId && questions.get(row.id) === opener.status)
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
    if (!router || !status) return;
    const entry = router.history.location.state.__TSR_key;
    if (entry && entry === router.state.resolvedLocation?.state.__TSR_key)
      openers.set(router, { scope, status, entry, threadId });
  }

  return {
    remember,
    rowsId,
    statusFor: (threadId: string) => (status ? undefined : questions.get(threadId)),
    rows: status ? selected.rows.filter((row) => questions.get(row.id) === status) : selected.rows,
    control: available.length > 0 && (
      <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 pb-2">
        <FieldLabel htmlFor={id}>{m.rwactivityq_filter()}</FieldLabel>
        <NativeSelect
          id={id}
          aria-controls={rowsId}
          className="w-full max-w-full sm:w-fit pointer-coarse:[&_select]:min-h-11"
          value={status ?? ''}
          disabled={busy}
          onChange={(event) => {
            const next = boardQuestionStatus(event.currentTarget.value);
            choose(next ? { scope, status: next } : undefined);
          }}
        >
          <NativeSelectOption value="">{m.board_discussion_all()}</NativeSelectOption>
          {available.map((value) => (
            <NativeSelectOption key={value} value={value}>
              {labels[value]()}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
    ),
  };
}
