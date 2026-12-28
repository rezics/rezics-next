import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { prepareSettingsHandoff } from '../../account/settings/account-identity.interaction';
import { exportRecording } from '../../../library/private-export/recording';
import { admitted, RecordedVisit } from './recorded-visit';

const meta = {
  title: 'Library/Private Data/Private Export Producer Recordings',
  id: 'pages-library-private-export-producer-recordings',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Routed examples at the captured clock. The archive replays v1 producer responses. Settings notes and the 129 Passage Notebook bookmarks are fictional. Delivery is simulated. The missing page example drops the second notebook file response once. Choose locale and viewport manually.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const ProviderEvidence: Story = {
  name: 'Canonical v1 capture and download (producer responses)',
  render: () => <RecordedVisit />,
};

export const SaveRetry: Story = {
  name: 'Canonical v1 exact save retry (producer responses)',
  parameters: {
    docs: {
      description: {
        story:
          'Create a capture, choose Download archive, then Retry download. The first local delivery fails; the second receives the same artifact.',
      },
    },
  },
  render: () => <RecordedVisit failSave />,
};

export const RetryToCompletion: Story = {
  render: () => <RecordedVisit failSave />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_export_capture() }));
    const download = await canvas.findByRole('button', { name: m.library_export_download() });
    await expect(canvas.getByRole('link', { name: m.library_export_restore_entries() })).toHaveAttribute(
      'href',
      expect.stringContaining('/library/recover-archive'),
    );
    await expect(canvas.getByText(m.library_export_omission_identifiers())).toBeVisible();
    const evidence = canvas.getByText(exportRecording().status.omissions.providerIdentifiers);
    await expect(evidence).not.toBeVisible();
    await userEvent.click(canvas.getByText(m.library_export_inspect_manifest()));
    await expect(evidence).toBeVisible();
    await userEvent.click(download);
    await expect(await canvas.findByRole('heading', { name: m.library_export_save_heading() })).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.library_export_retry_save() }));
    await expect(await canvas.findByRole('button', { name: m.library_export_again() })).toBeEnabled();
    await expect(canvasElement.querySelector('main > [role="status"]')).toHaveTextContent(
      m.library_export_downloaded(),
    );
  },
};

export const SettingsBackup: Story = {
  name: 'Settings · select notes and retry (fictional)',
  parameters: { admitted },
  beforeEach: prepareSettingsHandoff,
  render: () => <RecordedVisit path="/settings#account" />,
};

export const Interrupted: Story = {
  name: 'Missing page response · retry or cancel',
  parameters: { admitted },
  render: () => <RecordedVisit interrupted path="/library/export" />,
};

export const LibraryBackup: Story = {
  name: 'Library · retry the download',
  parameters: { admitted },
  render: () => <RecordedVisit failSave path="/library/export" />,
};
