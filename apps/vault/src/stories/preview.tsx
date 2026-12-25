import { useState } from 'react';
import type { StoryObj } from '@storybook/react-vite';
import { Session, type Page } from '../session';
import type { BackupStatus, StartBackups } from '../backups';
import { ClientContext } from '../ui';
import { previewClient, type Scenario } from './fixture';

type PreviewProps = {
  /** Synthetic device and vault data. Changing this starts a new session. */
  scenario?: Scenario;
  /** Initial destination in the real Vault manager. */
  page?: Page;
  /** Show instructions for the built-in browser's website action. */
  fillPlatform?: 'android' | 'desktop' | 'off';
  /** In-memory folder and schedule. No picker or file system access. */
  backups?: 'unavailable' | 'off' | 'scheduled' | 'permission' | 'replace' | 'changed' | 'picker';
};

/** Explore a single Vault session without a device store or sync connection. */
export function VaultPreview({
  scenario = 'studio',
  page = 'all',
  backups = 'off',
  fillPlatform = 'off',
}: PreviewProps) {
  return (
    <PreviewSession
      fillPlatform={fillPlatform}
      key={[scenario, page, backups, fillPlatform].join('/')}
      scenario={scenario}
      page={page}
      backups={backups}
    />
  );
}

function previewSchedule(mode: PreviewProps['backups']): StartBackups | undefined {
  if (mode === 'unavailable') return;
  const hour = 3_600_000;
  const now = Date.UTC(2026, 10, 12, 19);
  const name = mode === 'replace' ? 'New backup drive' : 'Studio archive';
  let error: BackupStatus['error'] = mode === 'permission' ? mode : mode === 'replace' ? 'write' : undefined;
  let plan: BackupStatus['plan'] =
    mode === 'off' || mode === 'changed'
      ? undefined
      : {
          name,
          hours: 24,
          beforeSwitch: mode === 'replace' ? now - 2 * hour : undefined,
          saved: mode === 'replace' ? undefined : now - (error ? 24 : 2) * hour,
          next: now + (error ? 300_000 : 22 * hour),
        };
  return (_, update) => {
    const run: BackupStatus['run'] = (action) => {
      const hours =
        typeof action === 'object' ? ('hours' in action ? action.hours : action.choose) : (plan?.hours ?? 24);
      error = undefined;
      plan = action === 'stop' ? undefined : { name, hours, saved: now, next: now + hours * hour };
      update({ plan, error, pending: false, run });
    };
    update({ plan, error, notice: mode === 'changed' || mode === 'picker' ? mode : undefined, pending: false, run });
    return () => {};
  };
}

function PreviewSession({ scenario, page, backups, fillPlatform }: Required<PreviewProps>) {
  const [client] = useState(() => previewClient(scenario));
  const [schedule] = useState<StartBackups | undefined>(() => previewSchedule(backups));
  return (
    <ClientContext value={client}>
      <Session fillPlatform={fillPlatform === 'off' ? undefined : fillPlatform} initialPage={page} backups={schedule} />
    </ClientContext>
  );
}

export type Story = StoryObj<typeof VaultPreview>;

// Opening a row is also how the real phone layout switches from the list to the detail pane.
export const openItem =
  (name: RegExp): NonNullable<Story['play']> =>
  async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name }));
  };
