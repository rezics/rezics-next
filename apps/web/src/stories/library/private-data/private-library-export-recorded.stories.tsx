import { expect, userEvent, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useState } from 'react';
import { PatternStory } from '../../page';
import { PrivateLibraryExportPage } from '../../../library/private-export/page';
import { LibraryExportPortContext } from '../../../library/private-export/port';
import { exportRecording, recordedExportPort } from '../../../library/private-export/recording';

const meta = {
  title: 'Library/Private Data/Private Export Producer Recordings',
  id: 'pages-library-private-export-producer-recordings',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Manual routed journeys using saved canonical v1 producer HTTP responses at their captured clock. Capture and download start only on your action; delivery is simulated. These stories do not establish current native acceptance. Choose locale and viewport manually.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function RecordedVisit({ failSave = false }: { failSave?: boolean }) {
  const [runtime] = useState(() => {
    const capture = exportRecording();
    const recording = recordedExportPort(capture);
    const controller = new AbortController();
    let saves = 0;
    return {
      ...recording,
      visit: {
        subject: 'recording-owner',
        csrfToken: 'recording-csrf',
        controller,
        current: () => !controller.signal.aborted,
        retire: () => controller.abort(),
      },
      deliver: () => !(failSave && saves++ === 0),
    };
  });
  return (
    <PatternStory path="/library/export" visitor="Signed In">
      <LibraryExportPortContext.Provider value={runtime.port}>
        <PrivateLibraryExportPage visit={runtime.visit} now={runtime.now} deliver={runtime.deliver} />
      </LibraryExportPortContext.Provider>
    </PatternStory>
  );
}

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
          'Create a capture, choose Download JSON, then Retry download. The first local delivery fails; the second receives the same artifact.',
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
    await expect(await canvas.findByRole('button', { name: m.library_export_download() })).toBeEnabled();
    await expect(canvasElement.querySelector('main > [role="status"]')).toHaveTextContent(
      m.library_export_downloaded(),
    );
  },
};
