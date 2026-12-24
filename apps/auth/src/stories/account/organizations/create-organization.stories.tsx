import { useLayoutEffect, useState } from 'react';
import { NewOrganizationPage } from '../../../routes/organizations.new';
import { m } from '../../../paraglide/messages.js';
import { AuthStory, session, button, fill, waitFor } from '../../support/auth-story';

export default {
  title: 'Account/Organizations/Create Organization',
  id: 'pages-account-create-organization',
};
const initial = session('organization');
const readSession = async () => initial;
// Install the mock continuation before the page inspects storage on mount.
function CreationReview() {
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => setReady(true), []);
  return ready ? <NewOrganizationPage initial={initial} readSession={readSession} /> : null;
}
const page = (
  mode: 'success' | 'execution-pending' | 'closed' | 'refused' | 'unknown-then-refused' | 'unavailable' = 'success',
  returning = false,
) => (
  <AuthStory mode={mode} {...(returning ? { returning: 'organization' as const } : {})}>
    <CreationReview />
  </AuthStory>
);
async function submit(canvas: HTMLElement) {
  const input = await waitFor(() => canvas.querySelector<HTMLInputElement>('#organization-handle'));
  fill(input, 'reading-group');
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  button(canvas, m.auth_organization_create())!.click();
}
export const Ready = { render: () => page() };
export const PendingExecution = {
  render: () => page('execution-pending'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_organization_creation_sending()));
  },
};
export const PlatformClosed = {
  render: () => page('closed'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_organization_not_open()));
  },
};
export const Refused = {
  render: () => page('refused'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_organization_refused()));
  },
};
export const UnknownOutcome = {
  render: () => page('unknown-then-refused'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_organization_creation_unknown()));
  },
};
export const ReturnedForConfirmation = { render: () => page('success', true) };
export const DependencyUnavailable = {
  tags: ['!dev'],
  render: () => page('unavailable'),
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_account_operation_unavailable()));
  },
};
export const SignedOut = {
  tags: ['!dev'],
  render: () => (
    <AuthStory>
      <NewOrganizationPage initial={{ kind: 'signed-out' }} />
    </AuthStory>
  ),
};
