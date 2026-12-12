import { useId, type ReactNode } from 'react';
import { CircleCheckIcon } from 'lucide-react';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../paraglide/messages.js';
import { exactRevisionHref } from './exact-revision-href';
import type { AcceptedAnswerPreview } from './thread-page';

const english = { heading: 'Accepted answer', open: 'Open accepted reply' };
const copy: Readonly<Record<string, typeof english>> = {
  'zh-Hant': { heading: '已採納的回答', open: '開啟已採納的回覆' },
  'zh-Hans': { heading: '已采纳的回答', open: '打开已采纳的回复' },
  ja: { heading: '採用された回答', open: '採用された返信を開く' },
  ko: { heading: '채택된 답변', open: '채택된 답글 열기' },
  de: { heading: 'Akzeptierte Antwort', open: 'Akzeptierte Antwort öffnen' },
  fr: { heading: 'Réponse acceptée', open: 'Ouvrir la réponse acceptée' },
  es: { heading: 'Respuesta aceptada', open: 'Abrir la respuesta aceptada' },
};

export function acceptedAnswerLabel(locale: string) {
  return (copy[locale] ?? english).heading;
}

export function AcceptedAnswerCard({
  answer,
  locale,
  action,
  onPage,
}: {
  answer: AcceptedAnswerPreview;
  locale: string;
  action?: ReactNode;
  onPage?: boolean;
}) {
  const headingId = useId();
  const labels = copy[locale] ?? english;
  const href = exactRevisionHref(answer, locale);
  return (
    <aside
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
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a
          href={href}
          className="inline-flex min-h-9 items-center text-sm font-medium underline underline-offset-4 pointer-coarse:min-h-11"
        >
          {labels.open}
        </a>
        {onPage ? (
          <a
            href={`#post-${answer.postId}`}
            className="inline-flex min-h-9 items-center text-sm font-medium text-primary underline-offset-4 hover:underline pointer-coarse:min-h-11"
          >
            {m.rw_discussion_answer_jump()}
          </a>
        ) : null}
        {action}
      </div>
    </aside>
  );
}
