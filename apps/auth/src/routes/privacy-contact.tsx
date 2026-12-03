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
  return (
    <AuthPage heading={m.auth_privacy_contact_heading()}>
      {contact ? (
        <div className="grid gap-3 text-sm">
          <p>{m.auth_privacy_contact_description()}</p>
          <p>
            <a href={contact} referrerPolicy="no-referrer" className="wrap-anywhere underline underline-offset-4">
              {contact}
            </a>
          </p>
        </div>
      ) : (
        <p className="text-sm">{m.auth_privacy_contact_unavailable()}</p>
      )}
    </AuthPage>
  );
}
