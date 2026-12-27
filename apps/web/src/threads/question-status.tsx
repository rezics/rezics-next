import { CircleCheckIcon, MessageCircleQuestionIcon } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import type { BoardQuestion } from './board-question-status';

export function QuestionStatus({ status }: { status: BoardQuestion['status'] }) {
  if (status === 'incomplete')
    return <span className="text-xs text-muted-foreground">{m.board_question_incomplete()}</span>;
  const answered = status === 'answered';
  const Icon = answered ? CircleCheckIcon : MessageCircleQuestionIcon;
  return (
    <span className="inline-flex items-center gap-1 text-xs font-medium">
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {answered
        ? m.board_question_answered()
        : status === 'no-public-replies'
          ? m.board_question_no_public_replies()
          : m.board_question_unaccepted()}
    </span>
  );
}
