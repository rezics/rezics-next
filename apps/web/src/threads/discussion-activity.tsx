import { ActivityTime, fullDateTime } from '@rezics/ui/relative-time';
import { CircleCheck, MessageCircle } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { exactRevisionHref } from './exact-revision-href';
import { threadLocation } from './thread-href';

type Activity = {
  replyStatus: 'no-replies' | 'unaccepted' | 'answered' | 'unknown';
  latestReply?: { postId: string; at: string };
};

export function replyLabel(status: Activity['replyStatus'], answersEnabled = true) {
  switch (status) {
    case 'answered':
      return m.rcm_accepted();
    case 'unaccepted':
      return answersEnabled ? m.discussion_with_replies() : m.board_visible_replies();
    case 'no-replies':
      return m.discussion_no_replies();
    case 'unknown':
      return m.discussion_activity_unknown();
  }
}

const link =
  'ui-touch-target inline-flex scroll-my-24 items-center gap-1 rounded-sm text-[13px] underline decoration-border underline-offset-4 hover:text-foreground hover:decoration-current focus-visible:outline-2 focus-visible:outline-ring';

export function DiscussionActivity({
  thread,
  activity,
  question,
  activityNow,
  acceptedAnswer,
  answerInPreview = false,
  answersEnabled = true,
  placeReturn,
  subjectReturn,
}: {
  thread: { id: string; title?: string | null };
  activity?: Activity | undefined;
  question: boolean;
  activityNow: string | undefined;
  answerInPreview?: boolean;
  answersEnabled?: boolean;
  acceptedAnswer?: { postId: string; revisionId: string } | undefined;
  placeReturn?: string | undefined;
  subjectReturn?: string | undefined;
}) {
  if (!activity) return null;
  const locale = getLocale();
  const { replyStatus, latestReply } = activity;
  const title = thread.title ?? m.threads_untitled();
  const replyTime = latestReply && !activityNow ? fullDateTime(latestReply.at, locale) : undefined;
  const replyExplainsStatus = latestReply && replyStatus === 'unaccepted' && !(question && answersEnabled);
  const accepted = (
    <>
      <CircleCheck aria-hidden className="size-3.5 shrink-0" />
      {m.board_question_answered()}
    </>
  );
  return (
    <>
      {latestReply && (
        <span className="inline-flex max-w-full items-center gap-1.5">
          <a
            className={link}
            data-discussion-activity={thread.id}
            title={replyTime}
            data-history-return-key={'activity-' + thread.id}
            href={threadLocation(
              locale,
              thread,
              undefined,
              latestReply.postId,
              undefined,
              placeReturn,
              undefined,
              subjectReturn,
            )}
          >
            <MessageCircle className="size-3.5 shrink-0" aria-hidden />
            {m.discussion_latest_reply()}
            <span className="sr-only">
              {' '}
              · {title}
              {replyTime && ' · ' + replyTime}
            </span>
          </a>
          {activityNow && (
            <ActivityTime value={latestReply.at} now={activityNow} locale={locale} inspect className="text-xs" />
          )}
        </span>
      )}
      {answerInPreview || replyExplainsStatus ? null : replyStatus === 'answered' ? (
        acceptedAnswer ? (
          <a
            className={link}
            href={exactRevisionHref(acceptedAnswer, locale)}
            data-history-return-key={'answer-' + thread.id}
            title={m.rw_discussion_answer_jump()}
          >
            {accepted}
            <span className="sr-only"> · {title}</span>
          </a>
        ) : (
          <span className="inline-flex items-center gap-1 text-[13px]">{accepted}</span>
        )
      ) : (
        <span className="text-[13px]">{replyLabel(replyStatus, answersEnabled)}</span>
      )}
    </>
  );
}
