import { useState } from 'react';
import type { StoryObj } from '@storybook/react-vite';
import { Session, type Page } from '../session';
import { ClientContext } from '../ui';
import { previewClient, type Scenario } from './fixture';

type PreviewProps = {
  /** Synthetic device and vault data. Changing this starts a new session. */
  scenario?: Scenario;
  /** Initial destination in the real Vault manager. */
  page?: Page;
};

/** Explore a single Vault session without a device store or sync connection. */
export function VaultPreview({ scenario = 'studio', page = 'all' }: PreviewProps) {
  return <PreviewSession key={scenario + '/' + page} scenario={scenario} page={page} />;
}

function PreviewSession({ scenario, page }: Required<PreviewProps>) {
  const [client] = useState(() => previewClient(scenario));
  return (
    <ClientContext value={client}>
      <Session initialPage={page} />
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
