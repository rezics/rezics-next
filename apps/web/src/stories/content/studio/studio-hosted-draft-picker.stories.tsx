import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { useEffect, useState } from 'react';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { HostedDraftPicker } from '../../../studio/hosted-draft-picker';
import { HostedDraftPickerView } from '../../../studio/hosted-draft-picker-view';
import { visitedPageName } from '../../support/visited-page-name';

function SparsePicker() {
  const [picker] = useState(() => {
    const viewer = { accountId: '00000000-0000-8000-8000-000000000010', authnEpoch: 1 };
    const addresses = [undefined, 'coast/+?', 'harbour', 'island', 'reef', 'inlet', 'bay', 'cove'];
    let unavailable = true;
    return new HostedDraftPicker({
      viewer,
      source: {
        id: 'illustrative-session',
        revision: () => 1,
        read: () => ({
          sourceId: 'illustrative-session',
          generation: 1,
          dataUpdateCount: 1,
          dataUpdatedAt: 1,
          state: 'signed-in',
          subject: viewer.accountId,
          credentialMode: 'session',
          healthy: true,
          csrfReady: true,
        }),
        subscribe: () => () => {},
      },
      locale: getLocale(),
      isCurrent: () => true,
      reader: {
        list: async ({ cursor }) => {
          const index = addresses.indexOf(cursor);
          if (index === -1) return 'denied';
          if (index === 1 && unavailable) {
            unavailable = false;
            return 'unavailable';
          }
          return { viewer, state: 'ready', drafts: [], next: addresses[index + 1] ?? null };
        },
        resume: async () => 'unavailable',
      },
      readDocument: async () => {
        throw new Error('Sparse pages have no selectable documents');
      },
    });
  });
  useEffect(() => picker.connect(), [picker]);
  return <HostedDraftPickerView picker={picker} disabled={false} onSelect={() => picker.close()} />;
}

const meta = {
  title: 'Studio/Books/Draft picker',
  id: 'studio-hosted-draft-picker',
  component: SparsePicker,
  parameters: {
    docs: {
      description: { component: 'Illustrative private draft pages with no matching rows and one interrupted read.' },
    },
  },
} satisfies Meta<typeof SparsePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const SparseRetry: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.studio_book_pick_draft() }));
    const second = await canvas.findByRole('button', { name: visitedPageName(2) });
    second.focus();
    await userEvent.keyboard('{Enter}');
    const retry = await canvas.findByRole('button', { name: m.own_drafts_retry() });
    await waitFor(() => expect(retry).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.own_drafts_title() })).toHaveFocus());
    for (let number = 3; number <= 7; number++) {
      await userEvent.click(await canvas.findByRole('button', { name: visitedPageName(number) }));
    }
    await expect(await canvas.findByRole('button', { name: visitedPageName(8) })).toBeVisible();
  },
};
