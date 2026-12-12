import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { ContainerRecoveryPage } from '../../../community/container-recovery-page';
import type { ContainerLifecycleAdapter, LifecycleSnapshot } from '../../../community/container-lifecycle';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { orphan } from './claim-workflow/example';

const target = { kind: 'realm', id: orphan.realmId } as const;
type Scenario = 'removed' | 'read-only' | 'unavailable' | 'no-destination' | 'uncertain';

function Recovery({ scenario = 'removed' }: { scenario?: Scenario }) {
  const adapter = useMemo<ContainerLifecycleAdapter>(() => {
    let snapshot: LifecycleSnapshot = {
      target,
      head: orphan.headRevisionId,
      contextId: null,
      version: '14',
      state: 'removed',
      actions: scenario === 'read-only' ? [] : ['restore'],
    };
    let firstKey: string | undefined;
    return {
      read: async () => (scenario === 'unavailable' ? { kind: 'unavailable' } : { kind: 'ready', snapshot }),
      change: async (intent) => {
        if (intent.action !== 'restore' || intent.expectedVersion !== '14') throw new Error('Unexpected command');
        if (scenario === 'uncertain' && !firstKey) {
          firstKey = intent.idempotencyKey;
          return { kind: 'unavailable' };
        }
        if (firstKey && firstKey !== intent.idempotencyKey) throw new Error('Restoration key changed');
        snapshot = { ...snapshot, state: 'active', actions: [], version: '15' };
        return { kind: 'confirmed', target, action: 'restore', head: snapshot.head, contextId: null };
      },
      destination: async (_, __, restored) =>
        scenario === 'no-destination' || restored?.version !== '15'
          ? { kind: 'unavailable' }
          : { kind: 'available', target, contextId: null, href: localizeHref(`/realms/${target.id}`) },
    };
  }, [scenario]);
  return (
    <PatternStory visitor="Signed In" path={`/my/communities/realm/${target.id}/recovery`}>
      <AppShell>
        <ContainerRecoveryPage target={target} adapter={adapter} />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Realms/Claims/Realm recovery',
  id: 'pages-community-realm-claim-recovery',
  component: Recovery,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Recovery>;
export default meta;
type Story = StoryObj<typeof meta>;

async function restore(canvas: HTMLElement) {
  const page = within(canvas);
  const start = await page.findByRole('button', { name: m.container_lifecycle_restore() });
  start.focus();
  await userEvent.keyboard('{Enter}');
  await expect(page.getByRole('button', { name: m.container_lifecycle_cancel() })).toHaveFocus();
  await expect(page.queryByRole('link', { name: m.container_lifecycle_open() })).toBeNull();
  await userEvent.click(page.getByRole('button', { name: m.container_lifecycle_confirm() }));
}

export const Removed: Story = {};
export const ReadOnly: Story = {
  args: { scenario: 'read-only' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByText(m.container_lifecycle_read_only())).toBeVisible();
    await expect(page.queryByRole('button', { name: m.container_lifecycle_restore() })).toBeNull();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await expect(await page.findByText(m.rw_claims_recovery_unavailable())).toBeVisible();
    await expect(page.getByRole('article')).not.toHaveTextContent(target.id);
    await expect(page.queryByRole('button', { name: m.container_lifecycle_restore() })).toBeNull();
  },
};
export const VerifiedReturn: Story = {
  args: { scenario: 'uncertain' },
  play: async ({ canvasElement }) => {
    await restore(canvasElement);
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('button', { name: m.container_lifecycle_retry() }));
    await expect(await page.findByRole('link', { name: m.container_lifecycle_open() })).toHaveAttribute(
      'href',
      localizeHref(`/realms/${target.id}`),
    );
    await expect(page.queryByRole('button', { name: m.container_lifecycle_review() })).toBeNull();
  },
};
export const RestoredWithoutAccess: Story = {
  args: { scenario: 'no-destination' },
  play: async ({ canvasElement }) => {
    await restore(canvasElement);
    const page = within(canvasElement);
    await expect(await page.findByText(m.container_lifecycle_recovery_link_unavailable())).toBeVisible();
    await expect(page.getByRole('heading', { name: m.container_lifecycle_restored() })).toBeVisible();
    await expect(page.queryByRole('link', { name: m.container_lifecycle_open() })).toBeNull();
  },
};
