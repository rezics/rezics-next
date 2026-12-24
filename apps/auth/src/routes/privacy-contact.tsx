import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowLeft, ArrowUpRight, Mail } from 'lucide-react';
import { authFocusClass, AuthNotice } from '../auth-task-view';
import { createFileRoute } from '@tanstack/react-router';
import { AuthPage } from '../frame';
import { m } from '../paraglide/messages.js';
import { readPrivacyContact } from '../privacy-contact';

export const Route = createFileRoute('/privacy-contact')({
  head: () => ({ meta: [{ title: `${m.auth_privacy_contact_heading()} · REZICS` }] }),
  loader: () => readPrivacyContact(),
  component: PrivacyContactPage,
});

function PrivacyContactPage() {
  return <PrivacyContactContent contact={Route.useLoaderData()} />;
}

export function PrivacyContactContent({ contact }: { contact: string | null }) {
  const Icon = contact?.toLowerCase().startsWith('mailto:') ? Mail : ArrowUpRight;
  return (
    <AuthPage heading={m.auth_privacy_contact_heading()}>
      <div className="mt-2 grid gap-5 text-sm">
        <nav>
          <a
            className={authFocusClass + ' inline-flex min-h-11 items-center gap-2 font-medium hover:underline'}
            href="/"
          >
            <ArrowLeft size={16} aria-hidden="true" />
            {m.auth_security_rezics_account()}
          </a>
        </nav>
        {contact ? (
          <div className="grid min-w-0 gap-3">
            <p className="leading-relaxed">{m.auth_privacy_contact_description()}</p>
            <a
              href={contact}
              referrerPolicy="no-referrer"
              className={
                authFocusClass +
                ' flex min-h-11 items-start gap-3 rounded-lg bg-muted/50 p-4 font-medium underline underline-offset-4'
              }
            >
              <Icon aria-hidden="true" size={18} className="shrink-0" />
              <bdi dir="ltr" className="wrap-anywhere">
                {contact}
              </bdi>
            </a>
          </div>
        ) : (
          <div className="grid justify-items-start gap-3">
            <AuthNotice role="status">{m.auth_privacy_contact_unavailable()}</AuthNotice>
            <a href="/privacy-contact" className={buttonVariants({ variant: 'outline' })}>
              {m.auth_route_failure_retry()}
            </a>
          </div>
        )}
      </div>
    </AuthPage>
  );
}
