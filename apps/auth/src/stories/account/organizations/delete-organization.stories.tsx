import { useRef, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import type {
  OrganizationDeletionLoad,
  OrganizationDeletionRead,
  OrganizationDeletionReader,
} from '../../../organization-deletion';
import {
  OrganizationDeletionRecovery,
  OrganizationDeletionDeparturePrompt,
} from '../../../organization-deletion-recovery';
import { OrganizationDeleteContent } from '../../../routes/organizations.delete';
import { AuthStory, authLocale, reviewParameters, button, fill, waitFor } from '../../support/auth-story';

export default {
  title: 'Account/Organizations/Delete Organization',
  id: 'pages-account-delete-organization',
  parameters: reviewParameters,
  decorators: [authLocale],
};

// The deletion examples use illustrative private observations for the mounted page.
const deletionHuman = '10000000-0000-7000-8000-000000000001';
const deletionOrganization = '20000000-0000-7000-8000-000000000002';
const deletionReview: OrganizationDeletionRead = {
  kind: 'ready',
  humanAccountId: deletionHuman,
  action: 'confirm',
  account: {
    id: deletionOrganization,
    kind: 'organization',
    handle: 'reading-group',
    displayName: 'International reading group — 世界の読書会・跨地區閱讀與共同出版組織',
  },
};
const deletionSource =
  (value: OrganizationDeletionRead): OrganizationDeletionReader =>
  async () =>
    value;
const deletionAuthentication = deletionSource({
  kind: 'authentication-required',
  humanAccountId: deletionHuman,
  action: 'authenticate',
});
const deletionAllowed = deletionSource(deletionReview);
const deletionRefused = deletionSource({ kind: 'denied' });
const deletionUnavailable = deletionSource({ kind: 'unavailable' });
const deletionPage = (read: OrganizationDeletionReader, mode: 'success' | 'unknown' = 'success') => (
  <AuthStory mode={mode}>
    <OrganizationDeleteContent
      organizationId={deletionOrganization}
      privacyContact="mailto:privacy@example.test"
      read={read}
    />
  </AuthStory>
);
export const AuthenticationRequired = {
  render: () => deletionPage(deletionAuthentication),
};
export const LongIdentityAndConsequences = {
  render: () => deletionPage(deletionAllowed),
};
export const Refused = { render: () => deletionPage(deletionRefused) };
export const Unavailable = { render: () => deletionPage(deletionUnavailable) };
export const Unknown = {
  render: () => deletionPage(deletionAllowed, 'unknown'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    const input = await waitFor(() =>
      canvasElement.querySelector<HTMLInputElement>('#organization-delete-confirmation'),
    );
    fill(input, '@reading-group');
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    button(canvasElement, m.auth_organization_delete_heading())!.click();
    await waitFor(() => canvasElement.textContent?.includes(m.auth_organization_delete_unknown()));
  },
};

// Static recovery states mount the same recovery section.
function RecoveryStory({
  advice,
  reading = false,
  departure = false,
}: {
  advice: OrganizationDeletionLoad;
  reading?: boolean;
  departure?: boolean;
}) {
  const [pending, setPending] = useState(reading);
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <AuthStory>
      <main className="auth-login-form min-w-0 p-6">
        <OrganizationDeletionRecovery
          advice={advice}
          pending={pending}
          readback={() => setPending(true)}
          headingRef={heading}
        />
        {departure ? (
          <button type="button" onClick={() => setOpen(true)}>
            {m.auth_account_operation_return()}
          </button>
        ) : null}
        <OrganizationDeletionDeparturePrompt
          open={open}
          unknown
          stay={() => setOpen(false)}
          leave={() => setOpen(false)}
          focus={() => heading.current?.focus()}
        />
      </main>
    </AuthStory>
  );
}
const readableAdvice: OrganizationDeletionLoad = {
  kind: 'ready',
  target: {
    humanAccountId: deletionHuman,
    organizationId: deletionOrganization,
    handle: 'reading-group',
    displayName: 'International reading group — 世界の読書会・跨地區閱讀與共同出版組織',
  },
};
export const UnknownReadable = {
  render: () => <RecoveryStory advice={readableAdvice} />,
};
export const UnknownRefused = {
  render: () => <RecoveryStory advice={{ kind: 'denied' }} />,
};
export const UnknownUnavailable = {
  render: () => <RecoveryStory advice={{ kind: 'unavailable' }} />,
};
export const UnknownAuthenticationRequired = {
  render: () => <RecoveryStory advice={{ kind: 'authentication-required', humanAccountId: deletionHuman }} />,
};
export const UnknownReading = {
  render: () => <RecoveryStory advice={readableAdvice} reading />,
};
export const UnknownDeparture = {
  render: () => <RecoveryStory advice={{ kind: 'denied' }} departure />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    button(canvasElement, m.auth_account_operation_return())!.click();
    await waitFor(() => document.querySelector('[role="alertdialog"]'));
  },
};
