import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { Button } from '@rezics/ui/shadcn/button';
import Files from '../../../browser/src/remote/sftp/Files';
import type { Entry, FilePort } from '../../../browser/src/remote/sftp/session';
import { FileReminders, type FileReviews } from '../../../browser/src/remote/sftp/reviews';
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
export const ChangeProtocolAfterDenial: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, canvasElement, userEvent }) => {
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await canvas.findByRole('button', { name: 'Connect' }));
    await userEvent.click(await canvas.findByRole('button', { name: 'Review connection' }));
    await expect(await canvas.findByText('Session ended.')).toBeVisible();
    await userEvent.click(canvas.getByText('Change destination for this tab'));
    const protocol = canvas.getByRole('combobox', { name: 'Protocol' });
    await userEvent.click(protocol);
    await userEvent.click(await body.findByRole('option', { name: 'RDP desktop' }));
    await expect(canvas.queryByText('Session ended.')).toBeNull();
    await userEvent.click(protocol);
    await userEvent.click(await body.findByRole('option', { name: 'SFTP files' }));
    await expect(canvas.getByRole('button', { name: 'Connect' })).toBeEnabled();
  },
};

const journal: Entry = { kind: 'file', name: 'Tide notes.txt', size: 4, modified: 1767956100 };

function recordingFolder(): FilePort {
  let deliver: Parameters<FilePort['start']>[0] | undefined;
  let more = false;
  let reading = false;
  return {
    start(receive) {
      const first = !deliver;
      deliver = receive;
      if (first) queueMicrotask(() => deliver?.({ type: 'ready' }));
    },
    send(request) {
      if (!deliver) return false;
      const folder = { type: 'entries' as const, path: '/recordings', skipped: false };
      if (request.type === 'list' && ['.', folder.path].includes(request.path)) {
        more = true;
        deliver({
          ...folder,
          page: 1,
          items: Array.from({ length: 1000 }, (_, i) => ({
            ...journal,
            name: 'Ocean recording ' + (i + 1) + '.wav',
            size: 153600,
          })),
          next: 'notes',
        });
      } else if (request.type === 'listMore' && request.cursor === 'notes' && more) {
        more = false;
        deliver({ ...folder, page: 2, items: [journal], next: null });
      } else if (request.type === 'download' && request.name === journal.name && request.size === journal.size) {
        reading = true;
        deliver({ type: 'chunk', data: btoa('Tide') });
      } else if (request.type === 'next' && reading) {
        reading = false;
        deliver({ type: 'done' });
      } else {
        deliver({ type: 'error', message: 'This preview supports browsing and downloading the tide notes.' });
      }
      return true;
    },
  };
}

export const LargeFolder: Story = {
  render: () => (
    <RemoteView
      initial={{ name: 'Field recordings', kind: 'sftp', username: 'mira', host: 'audio.example.invalid', port: 2222 }}
      system="linux"
      start={() => {
        const host = recordingFolder();
        return {
          close: () => {},
          pane: (ended, reviews) => <Files host={host} ended={ended} reviews={reviews} />,
        };
      }}
    />
  ),
  parameters: {
    docs: {
      description: {
        story:
          'The simulated folder has 1,000 recordings followed by a field note. Compare the two pages and prepare the note for download. All records come from memory.',
      },
    },
  },
};

export const DownloadLaterFile: Story = {
  ...LargeFolder,
  tags: ['!dev', 'interaction'],
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Connect' }));
    const pages = within(await canvas.findByRole('navigation', { name: 'Folder pages' }));
    const turn = async (name: string) => userEvent.click(await pages.findByRole('button', { name }));
    await turn('Next files');
    await turn('Previous files');
    await turn('Next files');
    await userEvent.click(await canvas.findByRole('button', { name: 'Download ' + journal.name }));
    await expect(await canvas.findByText('Ready to save')).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: 'Discard' }));
  },
};

type Interruption = 'upload' | 'download' | 'rename';

function InterruptedSession({
  reviews,
  ended,
  interrupt,
  operation,
}: {
  reviews: FileReviews;
  ended: boolean;
  interrupt: () => void;
  operation: Interruption;
}) {
  const [folder, open] = useState('/home/mira');
  const staged = '/recordings/.rezics-upload-003913741a547902cc616f43818daca9';
  const names = {
    upload: staged.slice(staged.lastIndexOf('/') + 1),
    download: 'Morning tide.wav',
    rename: 'Harbor.wav',
  };
  function simulate() {
    const name = 'Morning tide.wav';
    if (operation === 'rename') {
      reviews.remember({ folder: '/recordings', change: { type: 'rename', name, to: names.rename }, confirmed: true });
    } else if (operation === 'download') {
      reviews.remember({ folder: '/recordings', name, size: 32768, modified: null });
    } else {
      reviews.remember({ staged, name });
    }
    interrupt();
  }
  return (
    <>
      <FileReminders
        reviews={reviews}
        directory={
          ended
            ? undefined
            : {
                type: 'entries',
                path: folder,
                page: 1,
                next: null,
                skipped: false,
                items:
                  folder === '/recordings'
                    ? [
                        {
                          kind: 'file',
                          name: names[operation],
                          size: operation === 'download' ? 65536 : 32768,
                          modified: null,
                        },
                      ]
                    : [],
              }
        }
        openFolder={ended ? undefined : open}
      />
      {!ended && (
        <div className="grid gap-3 p-4">
          <code>{folder}</code>
          {!reviews.pending.length && (
            <Button className="w-fit" onClick={simulate}>
              {operation === 'rename' ? 'Simulate disconnect after rename' : 'Simulate interrupted ' + operation}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function interruption(operation: Interruption) {
  return (
    <RemoteView
      initial={{ name: 'Field recordings', kind: 'sftp', username: 'mira', host: 'audio.example.invalid', port: 2222 }}
      system="linux"
      start={(_target, _platform, end) => ({
        close: () => {},
        pane: (ended, reviews) => (
          <InterruptedSession
            operation={operation}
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
  render: () => interruption('upload'),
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
  render: () => interruption('download'),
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
    const reconnect = await canvas.findByRole('button', { name: 'Reconnect' });
    await expect(reconnect).toHaveAccessibleDescription(
      /same server and port with the same username.*reloading this tab clears the reminder/,
    );
    await userEvent.click(reconnect);
    await click('Open download folder');
    await expect(await canvas.findByText(/Source · File details changed/)).toBeVisible();
  },
};

export const ConfirmedRename: Story = {
  render: () => interruption('rename'),
  parameters: {
    docs: {
      description: {
        story:
          'The simulated server confirms a rename, then disconnects before refreshing the folder. Reconnect to check both names without repeating the change.',
      },
    },
  },
  play: async ({ canvas, userEvent }) => {
    const click = async (name: string) => userEvent.click(await canvas.findByRole('button', { name }));
    await click('Connect');
    await click('Simulate disconnect after rename');
    await expect(await canvas.findByText('Rename confirmed')).toBeVisible();
    await click('Review connection');
    await click('Reconnect');
    await click('Open changed folder');
    await expect(await canvas.findByText('Original name · Not listed')).toBeVisible();
    await expect(canvas.getByText('New name · Listed')).toBeVisible();
  },
};
