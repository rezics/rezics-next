import { waitFor } from '../../support/auth-story';
import { page, submit } from './delete-account.fixture';

export default {
  title: 'Account/Account Lifecycle/Delete Account Return',
  id: 'pages-account-delete-account-return',
};

type Canvas = { canvasElement: HTMLElement };

async function restore(canvas: HTMLElement, kind: string) {
  const host = canvas.ownerDocument.defaultView!;
  host.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
  host.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
  await waitFor(() => canvas.querySelector(`[data-account-deletion-return="${kind}"]`));
}

export const Unsent = {
  render: () => page(),
  play: async ({ canvasElement }: Canvas) => {
    await waitFor(() => canvasElement.querySelector('#account-delete-input'));
    await restore(canvasElement, 'unsent');
  },
};

export const Unknown = {
  render: () => page('unknown'),
  play: async ({ canvasElement }: Canvas) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.querySelector('[data-account-deletion-recovery="unknown"]'));
    await restore(canvasElement, 'unknown');
  },
};

export const Acknowledged = {
  render: () => page(),
  play: async ({ canvasElement }: Canvas) => {
    await submit(canvasElement);
    await waitFor(() => canvasElement.querySelector('[data-account-deletion-return="acknowledged"]'));
    await restore(canvasElement, 'acknowledged');
  },
};
