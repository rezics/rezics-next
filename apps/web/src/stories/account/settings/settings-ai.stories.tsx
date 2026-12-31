import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { HostedTransport } from '../../../ai/hosted-access';
import { readingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { SettingsWorkspacePage } from '../../../routes/-settings-workspace';
import { sessionQuery, useSession } from '../../../session/query';
import { settingsContent } from '../../../settings/adapters/presentation';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';

const meta = {
  title: 'Account/Settings/AI display access',
  id: 'pages-account-settings-ai',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const invited = '0197ac30-26e1-72a7-9b6d-e87aab04c510';
const ordinary = '0197ac30-26e1-72a7-9b6d-e87aab04c511';

function Preview() {
  const client = useQueryClient();
  const session = useSession();
  const [fixture] = useState(() => readingFixture('default'));
  const [probes, count] = useState(0);
  const [offline, setOffline] = useState(false);
  const viewer = session.state === 'signed-in' ? session.subject : null;
  const switchReader = (subject: string | null, unavailable = false) => {
    setOffline(unavailable);
    client.setQueryData(
      sessionQuery.queryKey,
      subject
        ? { state: 'signed-in', subject, csrfToken: 'story-credential' }
        : { state: 'signed-out', subject: null, csrfToken: null },
    );
  };
  return (
    <HostedTransport
      value={async (command) => {
        if (command.kind !== 'access') throw new Error('Settings must not quote or run a request');
        count((value) => value + 1);
        if (offline) throw new Error('Access lookup unavailable');
        return { kind: viewer === invited ? 'available' : 'unavailable' };
      }}
    >
      <AppShell>
        <SettingsWorkspacePage
          page={
            viewer
              ? {
                  signedIn: true,
                  accountId: viewer,
                  preferences: fixture.initial,
                  notifications: fixture.current().notifications,
                  securityHref: null,
                }
              : { signedIn: false }
          }
          csrfToken={session.csrfToken}
          content={settingsContent}
        />
        <aside aria-label="Story controls" className="mx-auto mt-16 flex max-w-xl flex-wrap gap-4 border-t py-4">
          <output aria-label="Access checks">{probes}</output>
          <button type="button" onClick={() => switchReader(invited)}>
            Invited reader
          </button>
          <button type="button" onClick={() => switchReader(ordinary)}>
            Regular reader
          </button>
          <button type="button" onClick={() => switchReader(invited, true)}>
            Unavailable lookup
          </button>
          <button type="button" onClick={() => switchReader(null)}>
            Guest
          </button>
        </aside>
      </AppShell>
    </HostedTransport>
  );
}

function Example({ viewer }: { viewer: string }) {
  return (
    <PatternStory visitor="Signed In" accountId={viewer} path="/settings#display">
      <Preview />
    </PatternStory>
  );
}

export const RegularReader: Story = { render: () => <Example viewer={ordinary} /> };
export const InvitedReader: Story = { render: () => <Example viewer={invited} /> };
