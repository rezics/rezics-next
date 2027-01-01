import realm from '../../../kernel/recorded/realm.json';
import { openResourceDetails } from '../../support/resource-details';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { RealmClaimStatusView } from '../../../community/realm-claim-status-page';
import { RealmClaimControls } from '../../../community/realm-claim-controls';
import type {
  RealmClaimStatus,
  RealmClaimStatusAdapter,
  RealmClaimStatusRead,
} from '../../../community/realm-claim-status';
import { orphan, receipt, eligible } from './claim-workflow/example';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';

export type StatusScenario =
  | 'withdrawal'
  | 'pending'
  | 'approved'
  | 'unrelated'
  | 'unavailable'
  | 'reload'
  | 'obsolete'
  | 'withheld';
const approvedAt = '2026-10-31T12:34:56.000Z';
const laterEpisode = {
  ...orphan,
  orphanedAt: '2026-11-01T00:00:00.000Z',
  claimEligibleAt: '2026-12-01T00:00:00.000Z',
};

export function RealmClaimStatusExample({
  scenario = 'pending',
  receiptRecovery = false,
}: {
  scenario?: StatusScenario;
  receiptRecovery?: boolean;
}) {
  const fixture = useMemo(() => {
    // Declared response examples, not native recordings or proof of approval.
    const identity = {
      realmId: receipt.realmId,
      requestId: receipt.requestId,
      orphanedAt: receipt.orphanedAt,
      requestedAt: receipt.requestedAt,
      currentEpisode: scenario !== 'obsolete',
    };
    const claimRequest: RealmClaimStatus =
      scenario === 'approved'
        ? { ...identity, state: 'approved', approvedAt }
        : { ...identity, state: 'pending', approvedAt: null };
    const source =
      scenario === 'approved'
        ? {
            ...orphan,
            ownershipState: 'owned' as const,
            governanceReadOnly: false,
            orphanedAt: null,
            claimEligibleAt: null,
          }
        : scenario === 'obsolete'
          ? laterEpisode
          : orphan;
    const read: RealmClaimStatusRead =
      scenario === 'unrelated'
        ? { kind: 'denied' }
        : scenario === 'unavailable'
          ? { kind: 'unavailable' }
          : { kind: 'ready', claimRequest, source, realmTitle: realm.realm.title };
    let current = read;
    let firstAttempt: string | undefined;
    const adapter: RealmClaimStatusAdapter = {
      read: async (input) =>
        input.realmId === identity.realmId && input.requestId === identity.requestId ? current : { kind: 'denied' },
      withdraw: async ({ realmId, requestId, idempotencyKey }) => {
        if (
          realmId !== identity.realmId ||
          requestId !== identity.requestId ||
          current.kind !== 'ready' ||
          current.claimRequest?.state !== 'pending' ||
          !current.claimRequest.currentEpisode
        )
          return { kind: 'denied' };
        if (scenario === 'withdrawal' && !firstAttempt) {
          firstAttempt = idempotencyKey;
          return { kind: 'unavailable' };
        }
        if (firstAttempt && idempotencyKey !== firstAttempt) throw new Error('Withdrawal key changed');
        const { currentEpisode, ...original } = identity;
        const withdrawn = { ...original, state: 'withdrawn' as const, withdrawnAt: '2026-10-31T12:45:00.000Z' };
        current = {
          kind: 'ready',
          source,
          realmTitle: realm.realm.title,
          claimRequest: { ...withdrawn, currentEpisode, approvedAt: null },
        };
        return { kind: 'withdrawn', receipt: withdrawn };
      },
    };
    return {
      read,
      adapter,
      claimAdapter: {
        read: async () => eligible,
        mine: async () => read,
        request: async () => {
          throw new Error('Reload recovery must never submit a claim');
        },
      },
    };
  }, [scenario]);
  return scenario === 'reload' && receiptRecovery ? (
    <RealmClaimControls
      realmId={orphan.realmId}
      initial={eligible}
      returnTo={`/realms/${orphan.realmId}`}
      adapter={fixture.claimAdapter}
      load
    />
  ) : (
    <RealmClaimStatusView
      realmId={orphan.realmId}
      requestId={receipt.requestId}
      initial={scenario === 'reload' ? reloading : fixture.read}
      adapter={fixture.adapter}
      load={scenario === 'reload'}
      ready={scenario !== 'withheld'}
    />
  );
}
const reloading: RealmClaimStatusRead = { kind: 'unavailable' };

// Illustrative held foreground read, not a native recording or an automatic retry.
const refreshingAdapter: RealmClaimStatusAdapter = { read: () => new Promise(() => {}) };
export function RealmClaimStatusRefreshExample() {
  return (
    <RealmClaimStatusView
      realmId={orphan.realmId}
      requestId={receipt.requestId}
      initial={reloading}
      adapter={refreshingAdapter}
      load
    />
  );
}

function StatusPage({ scenario = 'pending' }: { scenario?: StatusScenario }) {
  return (
    <PatternStory visitor="Signed In" path={`/realms/${orphan.realmId}/claim-requests/${receipt.requestId}`}>
      <AppShell>
        <RealmClaimStatusExample scenario={scenario} />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Realms/Claims/Claim Status',
  id: 'pages-community-realm-claim-status',
  component: StatusPage,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Illustrative supplied receipt states using the actual view and controller; no native approval or browser acceptance is claimed.',
      },
    },
  },
  includeStories: [
    'Pending',
    'RecoverWithdrawal',
    'Approved',
    'Unrelated',
    'Unavailable',
    'Reload',
    'ObsoleteEpisode',
    'SessionWithheld',
    'ReferenceDetails',
    'GermanPendingDetails',
    'GermanApprovedDetails',
    'RightToLeft',
    'RefreshBusy',
  ],
} satisfies Meta<typeof StatusPage>;
export default meta;
type Story = StoryObj<typeof meta>;

async function expectDates(canvas: HTMLElement, expected: (readonly [label: string, date: string])[]) {
  const dates = Array.from(canvas.querySelectorAll('time'));
  await expect(dates.map((date) => [date.closest('dd')?.previousElementSibling?.textContent, date.dateTime])).toEqual(
    expected,
  );
  for (const date of dates) {
    await expect(date).toBeVisible();
    await expect(date).toHaveAttribute('title', date.dateTime);
    await expect(date).toHaveTextContent('UTC');
    await expect(date.closest('details')).toBeNull();
  }
}

async function expectWithheld(canvas: HTMLElement) {
  const article = await within(canvas).findByRole('article', { name: m.realm_claim_status_heading() });
  await expect(article.querySelector('details, time')).toBeNull();
  await expect(article).not.toHaveTextContent(receipt.requestId);
  await expect(within(article).queryByRole('button', { name: m.realm_claim_withdraw() })).toBeNull();
}

async function observeReferenceDetails({ canvasElement, args }: Parameters<NonNullable<Story['play']>>[0]) {
  const main = await within(canvasElement).findByRole('main');
  const view = within(main);
  const summary = () => main.querySelector<HTMLButtonElement>('[data-slot="resource-details"] button')!;
  await expect(view.queryByText(receipt.requestId)).toBeNull();
  await expectDates(main, [
    [m.realm_claim_orphaned_at(), receipt.orphanedAt],
    ...(args.scenario === 'pending' ? [[m.realm_claim_eligible_at(), orphan.claimEligibleAt!] as const] : []),
    [m.realm_claim_requested_at(), receipt.requestedAt],
    ...(args.scenario === 'approved' ? [[m.realm_claim_status_approved_at(), approvedAt] as const] : []),
  ]);
  if (args.scenario === 'obsolete') {
    await expect(view.getByText(m.realm_claim_status_old_pending())).toBeVisible();
  }
  if (args.scenario === 'approved') {
    await expect(view.getByText(m.realm_claim_status_approved_help())).toBeVisible();
  }

  const back = view.getByRole('link', { name: m.realm_claim_status_back() });
  const check = view.getByRole('button', { name: m.realm_claim_status_check_again() });
  await expect(check).toBeEnabled();
  back.focus();
  for (const control of back.closest('header')!.querySelectorAll('a, button')) {
    if (control === back) continue;
    await userEvent.tab();
    await expect(control).toHaveFocus();
  }
  await userEvent.tab();
  await expect(check).toHaveFocus();
  await userEvent.tab();
  if (args.scenario === 'pending') {
    await expect(view.getByRole('button', { name: m.realm_claim_withdraw() })).toHaveFocus();
    await userEvent.tab();
  }
  await expect(summary()).toHaveFocus();
  const panel = await openResourceDetails(main, m.community_management_details_claim_summary());
  await expect(panel.getByText(receipt.requestId)).toBeVisible();
  await expect(panel.getByText(m.rwclaimvisit_reference_help())).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(summary()).toHaveFocus());

  if (matchMedia('(max-width: 767px), (pointer: coarse)').matches) {
    for (const control of [back, summary(), check]) {
      control.scrollIntoView({ block: 'center', behavior: 'instant' });
      const bounds = control.getBoundingClientRect();
      const centerX = (bounds.left + bounds.right) / 2;
      const centerY = (bounds.top + bounds.bottom) / 2;
      await expect(bounds.height).toBeGreaterThanOrEqual(44);
      await expect(bounds.width).toBeGreaterThanOrEqual(44);
      // Sample all 44 pixel rows. A half-pixel coordinate can round into the next control.
      const first = Math.ceil(centerY - 22);
      const hitRows = Array.from({ length: 44 }, (_, index) =>
        control.contains(control.ownerDocument.elementFromPoint(centerX, first + index)),
      );
      await expect(hitRows.every(Boolean)).toBe(true);
    }
  }
  const page = back.closest('article')!;
  await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
}

export async function checkPendingReceipt(container: HTMLElement) {
  const article = await within(container).findByRole('article', { name: m.realm_claim_status_heading() });
  const view = within(article);
  const outcome = view.getByRole('article', { name: m.realm_claim_pending() });
  await expect(within(outcome).getByRole('heading', { level: 2, name: m.realm_claim_pending() })).toBeVisible();
  await expect(view.getByRole('link', { name: m.realm_claim_status_back() })).toHaveAttribute(
    'href',
    localizeHref(`/realms/${orphan.realmId}`),
  );
  await expect(view.queryByRole('button', { name: m.realm_review_review() })).toBeNull();
  await expect(view.getByRole('button', { name: m.realm_claim_status_check_again() })).toBeEnabled();
  const withdraw = view.getByRole('button', { name: m.realm_claim_withdraw() });
  await expect(withdraw).toBeEnabled();
  await userEvent.click(withdraw);
  const cancel = await view.findByRole('button', { name: m.realm_claim_withdraw_cancel() });
  await expect(cancel).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  await expect(view.getByRole('button', { name: m.realm_claim_withdraw() })).toHaveFocus();
  await expect(outcome).toBeVisible();
  for (const element of [article, outcome]) {
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth);
  }
}

export const Pending: Story = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    await expect(within(canvasElement).getAllByRole('main')).toHaveLength(1);
    await checkPendingReceipt(main);
  },
};
export const Approved: Story = { args: { scenario: 'approved' }, play: observeReferenceDetails };
export const Unrelated: Story = {
  args: { scenario: 'unrelated' },
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    await expectWithheld(main);
    await expect(within(main).getByText(m.realm_claim_status_denied())).toBeVisible();
    await expect(within(main).getByRole('link', { name: m.realms_heading() })).toHaveAttribute(
      'href',
      localizeHref('/realms'),
    );
    await expect(within(main).queryByRole('link', { name: m.realm_claim_status_back() })).toBeNull();
  },
};
export const Unavailable: Story = {
  args: { scenario: 'unavailable' },
  play: async ({ canvasElement }) => expectWithheld(await within(canvasElement).findByRole('main')),
};
export const Reload: Story = {
  args: { scenario: 'reload' },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { name: m.realm_claim_pending() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_claim_request() })).toBeNull();
  },
};
export const ObsoleteEpisode: Story = { args: { scenario: 'obsolete' }, play: observeReferenceDetails };
export const SessionWithheld: Story = {
  args: { scenario: 'withheld' },
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    await expect(within(main).getByRole('heading', { name: m.realm_claim_status_heading() })).toBeVisible();
    await expectWithheld(main);
  },
};
export const ReferenceDetails = {
  args: { scenario: 'pending' },
  play: observeReferenceDetails,
} satisfies Story;
export const GermanPendingDetails: Story = {
  args: { scenario: 'pending' },
  globals: { locale: 'de' },
  play: ReferenceDetails.play,
};
export const GermanApprovedDetails: Story = {
  args: { scenario: 'approved' },
  globals: { locale: 'de' },
  play: observeReferenceDetails,
};
export const RightToLeft: Story = {
  args: { scenario: 'obsolete' },
  globals: {},
  render: (args) => (
    <div dir="rtl">
      <StatusPage {...args} />
    </div>
  ),
  play: ReferenceDetails.play,
};
export const RefreshBusy: Story = {
  render: () => (
    <PatternStory visitor="Signed In" path={`/realms/${orphan.realmId}/claim-requests/${receipt.requestId}`}>
      <AppShell>
        <RealmClaimStatusRefreshExample />
      </AppShell>
    </PatternStory>
  ),
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    const view = within(main);
    await expect(await view.findByRole('button', { name: m.realm_claim_status_checking() })).toBeDisabled();
    await expect(view.getByRole('link', { name: m.realm_claim_status_back() })).toBeVisible();
    await expectWithheld(main);
  },
};

export const RecoverWithdrawal: Story = {
  args: { scenario: 'withdrawal' },
  play: async ({ canvasElement }) => {
    const page = within(await within(canvasElement).findByRole('main'));
    const action = (name: string) => page.getByRole('button', { name });
    await userEvent.click(action(m.realm_claim_withdraw()));
    await expect(action(m.realm_claim_withdraw_cancel())).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await expect(action(m.realm_claim_withdraw())).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await userEvent.click(action(m.realm_claim_withdraw_confirm()));
    await expect(await page.findByText(m.realm_claim_withdraw_uncertain())).toBeVisible();
    await waitFor(() => expect(action(m.realm_claim_withdraw_retry())).toBeEnabled());
    await userEvent.click(action(m.realm_claim_withdraw_retry()));
    await expect(await page.findByRole('heading', { name: m.realm_claim_status_withdrawn() })).toBeVisible();
    await expect(page.queryByRole('button', { name: m.realm_claim_withdraw() })).toBeNull();
    await expect(page.getByText(m.realm_claim_status_withdrawn_at())).toBeVisible();
  },
};
