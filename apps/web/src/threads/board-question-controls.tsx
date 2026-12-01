import { Badge } from '@rezics/ui/shadcn/badge';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { getLocale } from '../paraglide/runtime.js';
import { m } from '../paraglide/messages.js';
import { boardRequestHref, type BoardSearch } from './board-navigation';
import { boardQuestionStatuses, type BoardQuestionStatus } from './board-question-status';

function statusLabel(status: BoardQuestionStatus) {
  if (status === 'answered') return m.board_question_answered();
  if (status === 'unaccepted') return m.board_question_unaccepted();
  return m.board_question_no_public_replies();
}

export function BoardQuestionBadge({ status }: { status: BoardQuestionStatus }) {
  return (
    <Badge variant="secondary" className="h-auto max-w-full whitespace-normal">
      {statusLabel(status)}
    </Badge>
  );
}

export function BoardQuestionStatusNav({ boardId, search }: { boardId: string; search: BoardSearch }) {
  const { cursor: _cursor, questionStatus, ...start } = search;
  const locale = getLocale();
  return (
    <nav aria-label={m.board_question_filter()} className="flex min-w-0 flex-wrap items-center gap-1">
      {[undefined, ...boardQuestionStatuses].map((option) => {
        const current = questionStatus === option;
        return (
          <a
            key={option ?? 'all'}
            href={boardRequestHref(locale, boardId, { ...start, ...(option ? { questionStatus: option } : {}) })}
            aria-current={current ? 'page' : undefined}
            className={buttonVariants({
              variant: current ? 'secondary' : 'ghost',
              size: 'sm',
              className: 'h-auto min-h-7 max-w-full whitespace-normal',
            })}
          >
            {option ? statusLabel(option) : m.board_question_all()}
          </a>
        );
      })}
    </nav>
  );
}
