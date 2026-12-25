import { ContentItemFrame, ContentItemTitleLink } from '@rezics/ui/content-item';
import { Cover } from '@rezics/ui/cover';
import { ChevronRight } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { coverSrc } from '../../media/cover-src';
import { coverOf, coverSubject, type SubjectSummary } from '../../media/summary';
import { defaultReader } from '../../subject/reader';

export type CorrectionSubjectIdentity = {
  id: string;
  typeId: string;
  label: string;
  lang?: string | undefined;
  type?: string | undefined;
  typeLang?: string | undefined;
  href: string;
  summary?: SubjectSummary | undefined;
};

/** One linked public identity for a correction. Never use a pending draft as the title or cover. */
export function CorrectionSubject({
  identity,
  heading: Heading = 'div',
  headingRef,
  children,
  actions,
}: {
  identity: CorrectionSubjectIdentity;
  heading?: 'h1' | 'h2' | 'div';
  headingRef?: Ref<HTMLHeadingElement>;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  const { id, typeId, label, lang, type, href } = identity;
  const summary = identity.summary?.id === id ? identity.summary : null;
  return (
    <ContentItemFrame as="div" className="flex min-w-0 items-center gap-3 sm:gap-4" data-slot="correction-subject">
      <Cover
        size="sm"
        decorative
        subject={coverSubject(id, label, summary, typeId)}
        cover={coverOf(summary)}
        suitability={defaultReader.suitability}
        src={coverSrc}
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-start justify-between gap-2">
          <Heading
            ref={headingRef}
            tabIndex={headingRef ? -1 : undefined}
            className="min-w-0 text-xl font-semibold leading-tight tracking-tight wrap-anywhere sm:text-2xl"
          >
            <ContentItemTitleLink
              stretch={false}
              href={href}
              className="ui-touch-target inline-flex max-w-full items-center gap-1 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
            >
              <bdi className="min-w-0" lang={lang}>
                {label}
              </bdi>
              <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            </ContentItemTitleLink>
          </Heading>
          {actions}
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-sm wrap-anywhere">
          {type && (
            <span className="text-muted-foreground" lang={identity.typeLang}>
              {type}
            </span>
          )}
          {children}
        </div>
      </div>
    </ContentItemFrame>
  );
}
