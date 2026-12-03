import { useId, type MouseEventHandler, type ReactNode } from 'react';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { admittedBoardReturn } from './board-navigation';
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

export function AcceptedAnswerCard({
  answer,
  locale,
  boardReturn,
  action,
  onOpen,
}: {
  answer: AcceptedAnswerPreview;
  locale: string;
  boardReturn?: string;
  action?: ReactNode;
  onOpen?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const headingId = useId();
  const labels = copy[locale] ?? english;
  const origin = admittedBoardReturn(boardReturn);
  const exactHref = exactRevisionHref(answer, locale);
  const href = origin ? `${exactHref}?boardReturn=${encodeURIComponent(origin)}` : exactHref;
  return (
    <aside
      aria-labelledby={headingId}
      data-slot="thread-accepted-answer"
      className="space-y-2 rounded-xl bg-muted/40 p-4 [overflow-wrap:anywhere]"
    >
      <ContentItemHeading level={2} id={headingId} className="text-sm font-semibold">
        {labels.heading}
      </ContentItemHeading>
      {answer.excerpt ? (
        <p className="text-sm text-muted-foreground">
          <bdi>{answer.excerpt}</bdi>
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <a href={href} onClick={onOpen} className="text-sm font-medium underline underline-offset-4">
          {labels.open}
        </a>
        {action}
      </div>
    </aside>
  );
}
