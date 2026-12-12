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
  'inline-flex min-h-11 min-w-11 md:pointer-fine:min-h-8 md:pointer-fine:min-w-0 max-w-full items-center text-start whitespace-normal underline decoration-border underline-offset-4 wrap-anywhere hover:decoration-current focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring';

/** Render only the caller's current released identity. Recovery holders never supply this summary. */
export function WorkIdentity({
  subject,
  release,
  locale,
  href,
  name,
  help,
  children,
}: {
  subject: SubjectRead['subject'];
  release: Release;
  locale: string;
  href: string;
  name: string;
  help: ReactNode;
  children: ReactNode;
}) {
  const o = { locale: locales.find((value) => value === locale) ?? 'en' };
  const title = pickText(subject.labels, locale);
  const type = pickText(release.types[subject.type]?.labels ?? {}, locale);
  return (
    <header className="min-w-0 space-y-3 wrap-anywhere">
      <section aria-label={name} className="min-w-0 space-y-1">
        <p className="text-sm font-medium text-muted-foreground">{m.specialist_identity_scope({}, o)}</p>
        <h2 className="min-w-0 font-serif text-2xl font-semibold leading-tight sm:text-3xl">
          <a className={workLink} href={href} lang={title.lang ?? undefined}>
            {title.text || m.subject_value_unlabelled({}, o)}
          </a>
        </h2>
        <div className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <span lang={type.lang ?? undefined}>{type.text || m.guide_missing({}, o)}</span>
          <SubjectTermsEntry id={subject.id} label={title.text} locale={locale} className={workLink} />
        </div>
      </section>
      <nav
        aria-label={m.facts_other_editors({}, o)}
        className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1 text-sm [&_a]:h-auto [&_a]:min-h-11 md:pointer-fine:[&_a]:min-h-8 [&_a]:max-w-full [&_a]:whitespace-normal [&_a]:wrap-anywhere"
      >
        {children}
      </nav>
      <div className="grid min-w-0 gap-x-5 text-sm sm:grid-cols-2 [&>details]:border-0 [&>details]:pt-0 [&_summary]:min-h-11 md:pointer-fine:[&_summary]:min-h-8 [&_summary]:content-center [&_summary]:font-medium">
        <CorrectionIdentityDetails subject={subject} locale={locale} />
      </div>
      <NativeDisclosure label={m.rw_works_scope({}, o)}>
        <div className="max-w-prose space-y-2 text-muted-foreground">{help}</div>
      </NativeDisclosure>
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
