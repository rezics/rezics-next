import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { m } from '../paraglide/messages.js';
import { PageHeading } from '../shell/page-heading';
import { sessionRecoveryLinks } from '../session/return-target';

export function LibrarySignInLink({ pathname }: { pathname: string }) {
  return (
    <a
      href={sessionRecoveryLinks(pathname).signInHref}
      className="ui-control inline-flex items-center text-sm font-medium text-primary underline underline-offset-4"
    >
      {m.library_sign_in()}
    </a>
  );
}

export function LibraryPageStatus({
  title,
  locale,
  children,
}: {
  title: string;
  locale?: string;
  children: ReactNode;
}) {
  return (
    <section className="min-w-0 max-w-2xl space-y-4">
      {locale ? (
        <a
          href={`/${locale}/library`}
          className="ui-control inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
        >
          <ChevronLeft className="size-4" aria-hidden="true" />
          {m.library_heading({}, { locale: locale as never })}
        </a>
      ) : null}
      <PageHeading>{title}</PageHeading>
      <div className="space-y-3 text-sm leading-relaxed">{children}</div>
    </section>
  );
}
