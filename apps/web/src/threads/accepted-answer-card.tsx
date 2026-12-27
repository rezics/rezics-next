import { useId, type ReactNode } from 'react';
import { CircleCheckIcon } from 'lucide-react';
import { ContentItemHeading } from '@rezics/ui/content-item';
import { m } from '../paraglide/messages.js';
import { useAnswerOpening } from './answer-origin';
import { AcceptedAnswerLinks } from './accepted-answer-links';
import type { ExactRevisionIdentity } from './exact-revision';
import { exactRevisionHref, isExactRevisionCitation } from './exact-revision-href';
import type { AcceptedAnswerPreview } from './thread-page';

const english = {
  heading: 'Accepted answer',
  open: 'Open accepted reply',
  version: 'The link opens the version that was accepted, even if the reply has since changed.',
};
const copy: Readonly<Record<string, typeof english>> = {
  'zh-Hant': {
    heading: '已採納的回答',
    open: '開啟已採納的回覆',
    version: '連結會開啟回覆獲採納時的版本，即使之後有過編輯。',
  },
  'zh-Hans': {
    heading: '已采纳的回答',
    open: '打开已采纳的回复',
    version: '链接会打开回复被采纳时的版本，即使之后有过编辑。',
  },
  ja: {
    heading: '採用された回答',
    open: '採用された返信を開く',
    version: '返信が後から編集されても、リンク先には採用時の内容が表示されます。',
  },
  ko: {
    heading: '채택된 답변',
    open: '채택된 답글 열기',
    version: '답글이 나중에 수정되어도 링크를 열면 채택 당시의 내용이 표시됩니다.',
  },
  de: {
    heading: 'Akzeptierte Antwort',
    open: 'Akzeptierte Antwort öffnen',
    version: 'Der Link öffnet die akzeptierte Version, auch wenn die Antwort später bearbeitet wurde.',
  },
  fr: {
    heading: 'Réponse acceptée',
    open: 'Ouvrir la réponse acceptée',
    version: 'Le lien ouvre la version acceptée, même si la réponse a été modifiée depuis.',
  },
  es: {
    heading: 'Respuesta aceptada',
    open: 'Abrir la respuesta aceptada',
    version: 'El enlace abre la versión aceptada, aunque la respuesta se haya editado después.',
  },
};

export function acceptedAnswerLabel(locale: string) {
  return (copy[locale] ?? english).heading;
}

export function AcceptedAnswerCard({
  answer,
  locale,
  action,
  onPage,
  opening,
  isCurrent,
  origin,
}: {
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
  const labels = copy[locale] ?? english;
  const href = exactRevisionHref(answer, locale);
  const question = opening && opening.postId !== answer.postId ? exactRevisionHref(opening, locale) : undefined;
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
