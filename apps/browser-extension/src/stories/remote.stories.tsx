import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import { InterruptedTransfers, type TransferReviews } from '../../../browser/src/remote/sftp/reviews';
import '../../../browser/src/remote/sftp/files.css';
import { useState, useRef } from 'react';
import { RemoteView } from '../../../browser/src/remote/RemoteTab';

function Server({ system, desktop }: { system: string; desktop: boolean }) {
  const denied = useRef(false);
  return (
    <RemoteView
      key={system + desktop}
      initial={{
        name: 'Field recordings',
        kind: desktop ? 'rdp' : 'sftp',
        host: 'recordings.northern-archive.example.org',
        port: desktop ? 3389 : 2222,
        username: desktop ? undefined : 'mira',
      }}
      system={system}
      start={({ kind, host, port }, _platform, end) => {
        if (kind === 'rdp' || kind === 'vnc') {
          return Promise.resolve(
            window.confirm('Preview opening KRDC for ' + host + ':' + port + '?')
              ? 'Preview only. Sign in and disconnect in KRDC.'
              : '',
          );
        }
        if (!denied.current) {
          denied.current = true;
          end('The server denied access. Check the username and try again.');
        }
        return {
          close: () => {},
          pane: (ended) =>
            ended ? null : (
              <div className="remote-notice">Preview session. Disconnect to review the destination again.</div>
            ),
        };
      }}
    />
  );
}

const meta = {
  title: 'Workspace/Remote servers',
  component: Server,
  args: { system: 'linux', desktop: false },
  argTypes: { system: { control: 'radio', options: ['linux', 'android'] } },
  parameters: {
    docs: {
      description: {
        component:
          'The first in-tab attempt is denied. Review the connection and retry, then disconnect and reconnect. Switch to Android to inspect an unsupported client. All sessions and desktop launches are simulated.',
      },
    },
  },
} satisfies Meta<typeof Server>;
export default meta;
type Story = StoryObj<typeof meta>;
export const SavedDestination: Story = {};
export const DesktopConfirmation: Story = { args: { desktop: true } };

function InterruptedSession({
  reviews,
  ended,
  interrupt,
  download,
}: {
  reviews: TransferReviews;
  ended: boolean;
  interrupt: () => void;
  download: boolean;
}) {
  const [folder, open] = useState('/home/mira');
  const staged = '/recordings/.rezics-upload-003913741a547902cc616f43818daca9';
  return (
    <>
      <InterruptedTransfers
        reviews={reviews}
        directory={
          ended
            ? undefined
            : {
                type: 'entries',
                path: folder,
                incomplete: false,
                items:
                  folder === '/recordings'
                    ? download
                      ? [{ kind: 'file', name: 'Morning tide.wav', size: 65536, modified: null }]
                      : [{ kind: 'file', name: staged.slice(staged.lastIndexOf('/') + 1), size: 32768, modified: null }]
                    : [],
              }
        }
        openFolder={ended ? undefined : open}
      />
      {!ended && (
        <div className="grid gap-3 p-4">
          <code>{folder}</code>
          {!reviews.pending.length && (
            <Button
              className="w-fit"
              onClick={() => {
                reviews.remember(
                  download
                    ? { folder: '/recordings', name: 'Morning tide.wav', size: 32768, modified: null }
                    : { staged, name: 'Morning tide.wav' },
                );
                interrupt();
              }}
            >
              Simulate interrupted {download ? 'download' : 'upload'}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function interruption(download: boolean) {
  return (
    <RemoteView
      initial={{ name: 'Field recordings', kind: 'sftp', username: 'mira', host: 'audio.example.invalid', port: 2222 }}
      system="linux"
      start={(_target, _platform, end) => ({
        close: () => {},
        pane: (ended, reviews) => (
          <InterruptedSession
            download={download}
            ended={ended}
            reviews={reviews}
            interrupt={() => end('Connection ended.')}
          />
        ),
      })}
    />
  );
}

export const InterruptedUpload: Story = {
  render: () => interruption(false),
  parameters: {
    docs: {
      description: {
        story:
          'Follow a simulated interruption to the original upload folder. No connection is made and no files are transferred.',
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    await click('Connect');
    await click('Simulate interrupted upload');
    await click('Review connection');
    await click('Reconnect');
    await click('Open upload folder');
    await expect(await canvas.findByText('Temporary file · Listed')).toBeVisible();
    await expect(canvas.getByText('Destination · Not listed')).toBeVisible();
  },
};

export const InterruptedDownload: Story = {
  render: () => interruption(true),
  parameters: {
    docs: {
      description: {
        story:
          'Reconnect to a simulated folder after an interrupted download. The source has changed. No local file or server is used.',
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    await click('Connect');
    await click('Simulate interrupted download');
    await click('Review connection');
    await click('Reconnect');
    await click('Open download folder');
    await expect(await canvas.findByText(/Source · File details changed/)).toBeVisible();
  },
};
