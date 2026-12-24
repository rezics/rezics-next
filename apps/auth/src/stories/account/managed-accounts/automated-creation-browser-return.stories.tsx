import { CreationFixture, operator, confirm } from './creation-fixture';
import { button, fill, waitFor } from '../../support/auth-story';
import { m } from '../../../paraglide/messages.js';

export default {
  title: 'Account/Managed Accounts/Creation Browser Return',
  id: 'pages-accounts-operations-automated-creation-browser-return',
};

async function retire(canvas: HTMLElement) {
  window.dispatchEvent(new PageTransitionEvent('pagehide'));
  await waitFor(() => canvas.querySelector('#automated-return-heading'));
  if (canvas.querySelector('#automated-confirm')) throw new Error('Private review must be cleared before caching.');
}
export const Interrupted = {
  render: () => <CreationFixture mode="interrupted" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    fill(
      await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#automated-handle')),
      'story-private-handle',
    );
    await retire(canvasElement);
  },
};
export const PossiblySent = {
  render: () => <CreationFixture mode="unknown" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.querySelector('#automated-confirm'));
    await retire(canvasElement);
  },
};
export const Acknowledged = {
  render: () => <CreationFixture mode="acknowledged" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    fill(await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#automated-operator')), operator.id);
    fill(await waitFor(() => canvasElement.querySelector<HTMLInputElement>('#automated-handle')), 'story-handle');
    button(canvasElement, m.auth_automated_review())!.click();
    await waitFor(() => canvasElement.querySelector('#automated-confirm'));
    await confirm(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_automated_history_acknowledged()));
    await retire(canvasElement);
  },
};
export const UnknownAndAcknowledged = {
  render: () => <CreationFixture mode="unknown-acknowledged" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.querySelector('#automated-confirm'));
    await confirm(canvasElement);
    await waitFor(() => canvasElement.textContent?.includes(m.auth_automated_history_acknowledged()));
    await retire(canvasElement);
  },
};
export const UnknownWithUnavailableReturn = {
  render: () => <CreationFixture mode="unavailable" />,
  play: async ({ canvasElement }: { canvasElement: HTMLElement }) => {
    await waitFor(() => canvasElement.querySelector('#automated-confirm'));
    window.dispatchEvent(new PageTransitionEvent('pagehide'));
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await waitFor(() => canvasElement.textContent?.includes(m.auth_automated_unavailable()));
    if (canvasElement.querySelector('#automated-confirm'))
      throw new Error('Unavailable return exposed private review.');
  },
};
