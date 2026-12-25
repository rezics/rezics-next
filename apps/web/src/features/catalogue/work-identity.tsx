import { ChevronRight } from 'lucide-react';
import { ContentItemTitleLink } from '@rezics/ui/content-item';
import { pickText } from '@rezics/composition';
import type { SubjectRead } from '@rezics/client';
import type { Release } from '@rezics/definitions';
import type { ReactNode } from 'react';
import { NativeDisclosure } from '@rezics/ui/native-disclosure';
import { m } from '../../paraglide/messages.js';
import { locales } from '../../paraglide/runtime.js';
import { SubjectTermsEntry } from './subject-terms-entry';
import { CorrectionIdentityDetails } from './correction-identity-details';
import { DefinitionGuideLink } from './definition-guide-view';
import { correctionProposalAvailability } from './statement-editor';
import type { FactsCurrent } from './subject-facts';

export const workLink =
  'inline-flex ui-touch-target min-h-9 max-w-full items-center text-start whitespace-normal underline decoration-border underline-offset-4 wrap-anywhere hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Render only the caller's current released identity. Recovery holders never supply this summary. */
export function WorkIdentity({
  subject,
  release,
  locale,
  href,
  name,
  help,
  caption,
  fallbackType,
  heading: Heading = 'h2',
  actions,
  children,
}: {
  subject: SubjectRead['subject'];
  release: Release;
  locale: string;
  href: string;
  name: string;
  help: ReactNode;
  caption?: string;
  fallbackType?: string;
  heading?: 'h1' | 'h2';
  actions?: ReactNode;
  children: ReactNode;
}) {
  const o = { locale: locales.find((value) => value === locale) ?? 'en' };
  const title = pickText(subject.labels, locale);
  const type = pickText(release.types[subject.type]?.labels ?? {}, locale);
  return (
    <header className="min-w-0 wrap-anywhere">
      <section aria-label={name} className="min-w-0">
        <div className="flex items-start justify-between gap-2">
          <Heading className="min-w-0 font-serif text-2xl font-semibold leading-tight sm:text-3xl">
            <ContentItemTitleLink
              stretch={false}
              className="ui-touch-target inline-flex max-w-full items-center gap-1 hover:underline focus-visible:outline-2 focus-visible:outline-ring"
              href={href}
              lang={title.lang ?? undefined}
            >
              <span className="min-w-0">{title.text || m.subject_value_unlabelled({}, o)}</span>
              <ChevronRight aria-hidden className="size-4 shrink-0 rtl:rotate-180" />
            </ContentItemTitleLink>
          </Heading>
          <CorrectionIdentityDetails subject={subject} locale={locale} />
        </div>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 text-sm">
          <span lang={type.lang ?? undefined} className="text-muted-foreground">
            {type.text || fallbackType || m.guide_missing({}, o)}
          </span>
          {caption && <span className="text-muted-foreground">{caption}</span>}
          <SubjectTermsEntry id={subject.id} label={title.text} locale={locale} className={workLink} />
        </div>
      </section>
      <div className="flex flex-wrap items-center gap-x-3">
        <nav
          aria-label={m.facts_other_editors({}, o)}
          className="flex min-w-0 flex-wrap items-center gap-x-5 text-sm [&_a]:h-auto [&_a]:min-h-11 md:pointer-fine:[&_a]:min-h-8 [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere"
        >
          {children}
        </nav>
        {actions}
        <NativeDisclosure label={m.rw_works_scope({}, o)} className="open:w-full">
          <div className="max-w-prose space-y-2 text-muted-foreground">{help}</div>
        </NativeDisclosure>
      </div>
    </header>
  );
}

/** Embedded fact editors retain the proposal decision and released field guide of their full-page form. */
export function WorkFactScope({ read, locale, href }: { read: FactsCurrent; locale: string; href: string }) {
  const o = { locale: locales.find((value) => value === locale) ?? 'en' };
  const permission = correctionProposalAvailability(read.actions);
  return (
    <div className="min-w-0 space-y-2 text-sm">
      <p className="max-w-prose text-muted-foreground">{m.correction_global({}, o)}</p>
      <DefinitionGuideLink locale={locale} address={{ type: read.public.subject.type, returnTo: href + '/edit' }} />
      {permission === 'unavailable' && <p role="status">{m.correction_actions_unavailable({}, o)}</p>}
      {permission === 'denied' && <p role="status">{m.correction_denied({}, o)}</p>}
    </div>
  );
}
