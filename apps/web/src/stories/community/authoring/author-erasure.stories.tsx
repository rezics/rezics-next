import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { AuthorErasurePreview } from './author-erasure/author-erasure-preview';

const meta = {
  title: 'Community/Authoring/Author Erasure Page',
  id: 'pages-community-author-erasure',
  component: AuthorErasurePreview,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Integrated thread action and operation page. Wire fixtures illustrate interactions; native authorization, enqueue and physical cleanup proof is deferred.',
      },
    },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta<typeof AuthorErasurePreview>;
export default meta;
type Story = StoryObj<typeof meta>;

async function openErasure(canvasElement: HTMLElement) {
  const trigger = await waitFor(() => {
    const menu = canvasElement.querySelector<HTMLButtonElement>(
      '[data-slot="conversation-opening"] [data-slot="content-action-trigger"]',
    );
    if (!menu) throw new Error('Waiting for the opening post menu');
    return menu;
  });
  await userEvent.click(trigger);
  const entry = await within(canvasElement.ownerDocument.body).findByText(m.author_erasure_action(), {
    selector: '[data-slot="menu-entry-label"]',
  });
  await userEvent.click(entry);
  const heading = await within(canvasElement).findByRole('heading', { name: m.author_erasure_confirm_title() });
  await waitFor(() => expect(heading).toHaveFocus());
  return trigger;
}

export const CurrentAdmissionUnavailable: Story = {
  args: { state: 'unavailable-entry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openErasure(canvasElement);
    await expect(canvas.queryByRole('button', { name: m.author_erasure_confirm() })).toBeNull();
    await expect(canvas.getByText(m.author_erasure_admission_unavailable())).toBeVisible();
  },
};
export const EnqueueLostResponse: Story = {
  args: { state: 'lost-response' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.thread_reply_placeholder() }));
    const editor = await waitFor(async () => {
      const current = canvas.getByRole('textbox', { name: m.thread_reply_label() });
      await expect(current).toHaveClass('ProseMirror');
      return current;
    });
    await userEvent.click(editor);
    await userEvent.keyboard('Keep the seedlings in partial shade.');
    await userEvent.tab();
    await openErasure(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.author_erasure_confirm() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.author_erasure_confirmation() }));
    await userEvent.click(canvas.getByRole('button', { name: m.author_erasure_confirm() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.author_erasure_uncertain());
    await expect(canvas.getByRole('textbox', { name: m.thread_reply_label() })).toBe(editor);
    await expect(editor).toHaveTextContent('Keep the seedlings in partial shade.');
    await expect(canvas.getAllByRole('textbox', { name: m.thread_reply_label() })).toHaveLength(1);
    await userEvent.click(canvas.getByRole('button', { name: m.author_erasure_close() }));
    await openErasure(canvasElement);
    await expect(canvas.getByRole('alert')).toHaveTextContent(m.author_erasure_uncertain());
    await userEvent.click(canvas.getByRole('button', { name: m.author_erasure_retry() }));
    await expect(await canvas.findByRole('heading', { name: m.author_erasure_queued() })).toBeVisible();
    await expect(canvas.queryByText(m.author_erasure_completed())).toBeNull();
  },
};
export const RunningCounters: Story = {
  args: { state: 'running' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.author_erasure_running() })).toBeVisible();
    await expect(canvas.getByText(m.author_erasure_processed())).toBeVisible();
    await expect(canvas.getByText('19')).toBeVisible();
    await expect(canvas.queryByRole('progressbar')).toBeNull();
    await expect(
      await canvas.findByRole('button', { name: m.author_erasure_check_again() }, { timeout: 12000 }),
    ).toBeEnabled();
  },
};
export const TerminalPermissionDenial: Story = {
  args: { state: 'permission-denied' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.author_erasure_terminal_permission())).toBeVisible();
    await expect(canvas.queryByText(m.author_erasure_success())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.author_erasure_check_again() })).toBeNull();
  },
};
export const Completed: Story = {
  args: { state: 'completed' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: m.author_erasure_completed() })).toBeVisible();
    await expect(canvas.getByText(m.author_erasure_success())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.author_erasure_check_again() })).toBeNull();
  },
};

export const CurrentAdmissionAvailable: Story = {
  args: { state: 'available-entry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const trigger = await openErasure(canvasElement);
    await expect(await canvas.findByRole('button', { name: m.author_erasure_confirm() })).toBeDisabled();
    await userEvent.click(canvas.getByRole('checkbox', { name: m.author_erasure_confirmation() }));
    await expect(canvas.getByRole('button', { name: m.author_erasure_confirm() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.author_erasure_close() }));
    await expect(trigger).toHaveFocus();
  },
};
export const CurrentAdmissionDenied: Story = {
  args: { state: 'denied-entry' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await openErasure(canvasElement);
    await expect(canvas.queryByRole('button', { name: m.author_erasure_confirm() })).toBeNull();
    await expect(canvas.getByText(m.author_erasure_forbidden())).toBeVisible();
  },
};

export const UnavailableRead: Story = {
  name: 'Unavailable receipt, then access denied',
  args: { state: 'unavailable-read' },
};
