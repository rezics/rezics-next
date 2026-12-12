import { useLocation } from '@tanstack/react-router';
import { SignInPrompt } from '../../threads/write-prompts';
import { m } from '../../paraglide/messages.js';

export function RelationSignIn({ title, message }: { title: string; message: string }) {
  const href = useLocation({ select: (location) => location.publicHref });
  return (
    <section className="mx-auto min-w-0 max-w-4xl space-y-3 wrap-anywhere">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground">{message}</p>
      <SignInPrompt compact returnTo={href} label={m.account_sign_in()} />
    </section>
  );
}

export function RelationSubject({ title, href, lang }: { title: string; href: string; lang?: string | undefined }) {
  return (
    <a
      data-slot="relation-subject"
      className="inline-flex ui-touch-target min-h-9 max-w-full items-center gap-2 text-base font-semibold underline underline-offset-4 wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring"
      href={href}
      lang={lang}
    >
      <span aria-hidden="true">←</span>
      <bdi className="min-w-0">{title || m.subject_value_unlabelled()}</bdi>
    </a>
  );
}
