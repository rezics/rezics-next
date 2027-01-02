import { useId, type ComponentProps, type ReactNode } from 'react';
import { CircleCheckIcon } from 'lucide-react';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../paraglide/messages.js';
import { useAnswerOpening } from './answer-origin';
import { AcceptedAnswerLinks } from './accepted-answer-links';
import type { ExactRevisionIdentity } from './exact-revision';
import { exactRevisionHref, isExactRevisionCitation } from './exact-revision-href';
import type { AcceptedAnswerPreview } from './thread-page';
import { acceptedAnswerLabels } from './accepted-answer-labels';

export function AcceptedAnswerCard({
  answer,
  locale,
  action,
  onPage,
  opening,
  isCurrent,
  origin,
  card,
}: {
  card: Pick<ComponentProps<'aside'>, 'ref' | 'onFocus'>;
  origin?: { threadId: string; subjectReturn: string } | undefined;
  answer: AcceptedAnswerPreview;
  locale: string;
  action?: ReactNode;
  onPage?: boolean;
  opening?: ExactRevisionIdentity | undefined;
  isCurrent?: (() => boolean) | undefined;
}) {
  const remember = useAnswerOpening();
  const headingId = useId();
  const labels = acceptedAnswerLabels(locale);
  const href = exactRevisionHref(answer, locale);
  const question = opening && opening.postId !== answer.postId ? exactRevisionHref(opening, locale) : undefined;
  return (
    <aside
      {...card}
      aria-labelledby={headingId}
      data-slot="thread-accepted-answer"
      className="my-3 min-w-0 space-y-2 border-s-2 border-primary ps-4 [overflow-wrap:anywhere]"
    >
      <ContentItemHeading level={2} id={headingId} className="flex items-center gap-2 text-sm font-semibold">
        <CircleCheckIcon aria-hidden="true" className="size-4 shrink-0 text-primary" />
        {labels.heading}
      </ContentItemHeading>
      {answer.excerpt ? (
        <p className="max-w-[65ch] text-sm leading-relaxed">
          <bdi>{answer.excerpt}</bdi>
        </p>
      ) : null}
      {onPage === false ? <p className="text-sm text-muted-foreground">{labels.version}</p> : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a
          href={href}
          onClick={(event) => {
            if (origin && isCurrent?.()) remember(event, origin.threadId, origin.subjectReturn, locale);
          }}
          className="ui-touch-target inline-flex min-h-9 items-center text-sm font-medium underline underline-offset-4"
        >
          {labels.open}
        </a>
        {onPage ? (
          <a
            href={`#post-${answer.postId}`}
            className="ui-touch-target inline-flex min-h-9 items-center text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            {m.rw_discussion_answer_jump()}
          </a>
        ) : null}
        {action}
      </div>
      {isCurrent?.() && isExactRevisionCitation(href, '') && (!question || isExactRevisionCitation(question, '')) ? (
        <AcceptedAnswerLinks
          key={JSON.stringify([question, href])}
          question={question}
          answer={href}
          locale={locale}
          isCurrent={isCurrent}
        />
      ) : null}
    </aside>
  );
}
