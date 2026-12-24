import { m } from '../../../paraglide/messages.js';
import type { OrganizationDeletionRead, OrganizationDeletionReader } from '../../../organization-deletion';
import { OrganizationDeleteContent } from '../../../routes/organizations.delete';
import { AuthStory, button, fill, waitFor } from '../../support/auth-story';

export default {
  title: 'Account/Organizations/Delete Organization',
  id: 'pages-account-delete-organization',
  beforeEach: () => {
    sessionStorage.removeItem(`rezics.organization-delete.step-up.unknown.${deletionOrganization}`);
  },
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
export const MissingLabels = {
  render: () =>
    deletionPage(
      deletionSource({ ...deletionReview, account: { ...deletionReview.account, displayName: null, handle: null } }),
    ),
};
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
