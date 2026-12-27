import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { ContainerRecoveryPage } from '../../../community/container-recovery-page';
import type {
  ContainerLifecycleAdapter,
  ContainerTarget,
  LifecycleSnapshot,
} from '../../../community/container-lifecycle';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { orphan } from './claim-workflow/example';

const firstRealm: ContainerTarget = { kind: 'realm', id: orphan.realmId };
// The two direct visits would show the same shortened reference.
const secondRealm: ContainerTarget = { kind: 'realm', id: '01a1a000-0000-7000-9000-000000000002' };
type Scenario = 'removed' | 'read-only' | 'unavailable' | 'no-destination' | 'uncertain';

function Recovery({
  scenario = 'removed',
  target = firstRealm,
  onRestore,
}: {
  scenario?: Scenario;
  target?: ContainerTarget;
  onRestore?: (target: ContainerTarget) => void;
}) {
  const adapter = useMemo<ContainerLifecycleAdapter>(() => {
    let snapshot: LifecycleSnapshot = {
      target,
      head: target.id === firstRealm.id ? orphan.headRevisionId : '01a1a000-0000-7000-9000-000000000006',
      contextId: null,
      version: '14',
      state: 'removed',
      actions: scenario === 'read-only' ? [] : ['restore'],
    };
    let firstKey: string | undefined;
    return {
      read: async () => (scenario === 'unavailable' ? { kind: 'unavailable' } : { kind: 'ready', snapshot }),
      change: async (intent) => {
        onRestore?.(intent.target);
        if (intent.action !== 'restore' || intent.expectedVersion !== '14') throw new Error('Unexpected command');
        if (firstKey && firstKey !== intent.idempotencyKey) throw new Error('Restoration key changed');
        snapshot = { ...snapshot, state: 'active', actions: [], version: '15' };
        if (scenario === 'uncertain' && !firstKey) {
          firstKey = intent.idempotencyKey;
          return { kind: 'unavailable' };
        }
        return { kind: 'confirmed', target, action: 'restore', head: snapshot.head, contextId: null };
      },
      destination: async (_, __, restored) =>
        scenario === 'no-destination' || restored?.version !== '15'
          ? { kind: 'unavailable' }
          : { kind: 'available', target, contextId: null, href: localizeHref(`/realms/${target.id}`) },
    };
  }, [scenario, target, onRestore]);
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

async function review(canvas: HTMLElement, target: ContainerTarget) {
  const page = within(canvas);
  const start = await page.findByRole('button', { name: m.container_lifecycle_restore() });
  start.focus();
  await userEvent.keyboard('{Enter}');
  const confirmation = page.getByRole('group', { name: m.rw_claims_confirm_restore() });
  await expect(confirmation).toHaveTextContent(target.id);
  const cancel = within(confirmation).getByRole('button', { name: m.container_lifecycle_cancel() });
  await expect(cancel).toHaveFocus();
  await expect(cancel).toHaveAccessibleDescription(m.container_lifecycle_recovery_match());
  await expect(page.queryByRole('link', { name: m.container_lifecycle_open() })).toBeNull();
  return within(confirmation).getByRole('button', { name: m.container_lifecycle_restore_realm() });
}

async function restore(canvas: HTMLElement, target = firstRealm) {
  await userEvent.click(await review(canvas, target));
}

export const Removed: Story = {};
export const ReviewRestore: Story = {
  args: { target: secondRealm },
  play: async ({ canvasElement }) => {
    await review(canvasElement, secondRealm);
  },
};
export const Unconfirmed: Story = {
  args: { target: secondRealm, scenario: 'uncertain', onRestore: fn() },
  play: async ({ canvasElement, args }) => {
    const page = within(canvasElement);
    await restore(canvasElement, secondRealm);
    await expect(await page.findByText(m.container_lifecycle_restore_unconfirmed())).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: m.container_lifecycle_refresh() }));
    await expect(await page.findByText(m.container_lifecycle_active())).toBeVisible();
    await expect(page.getByRole('alert')).toHaveTextContent(m.container_lifecycle_restore_unconfirmed());
    await expect(page.queryByRole('link', { name: m.container_lifecycle_open() })).toBeNull();
    await expect(args.onRestore).toHaveBeenCalledTimes(1);
    await expect(args.onRestore).toHaveBeenCalledWith(secondRealm);
  },
};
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
    await expect(page.getByRole('article')).not.toHaveTextContent(firstRealm.id);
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
      localizeHref(`/realms/${firstRealm.id}`),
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
