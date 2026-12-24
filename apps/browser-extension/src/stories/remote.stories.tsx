import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef } from 'react';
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
