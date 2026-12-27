import { CircleCheckIcon, MessageCircleIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { BoardQuestion } from './board-question-status';

export function QuestionStatus({
  status,
  answersEnabled = true,
}: {
  status: BoardQuestion['status'];
  answersEnabled?: boolean;
}) {
  if (status === 'unknown')
    return <span className="text-xs text-muted-foreground">{m.board_question_incomplete()}</span>;
  const answered = status === 'answered';
  const Icon = answered ? CircleCheckIcon : MessageCircleIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {answered
        ? m.board_question_answered()
        : status === 'no-replies'
          ? m.discussion_no_replies()
          : answersEnabled
            ? m.discussion_with_replies()
            : m.board_visible_replies()}
    </span>
  );
}
