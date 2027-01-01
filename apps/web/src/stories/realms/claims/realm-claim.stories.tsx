import { openResourceDetails } from '../../support/resource-details';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { RealmClaimControls } from '../../../community/realm-claim-controls';
import type { RealmClaimAdapter, RealmClaimRead } from '../../../community/realm-claim';
import type { RealmClaimStatus } from '../../../community/realm-claim-status';
import { localizeHref } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { RealmPage } from '../../../session/community-application';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { claimExampleAdapter, eligible, orphan, receipt } from './claim-workflow/example';
import { claimJourney } from './claim-workflow/realm-claim-workflow.stories';
import realm from '../../../kernel/recorded/realm.json';
import boards from '../../../kernel/recorded/realm-boards.json';

const meta = {
  title: 'Realms/Claims/Claim a Realm',
  id: 'pages-community-realm-claim',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        story:
          'Uses the supplied Realm recording and injected response fixtures for presentation. These examples do not prove native approval or backend acceptance.',
      },
    },
    viewport: {
      options: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function ClaimPanelPage({
  initial = eligible,
  adapter,
  ready = true,
  load = false,
  path = `/realms/by-address/quiet-novel-club`,
}: {
  initial?: RealmClaimRead;
  adapter: RealmClaimAdapter;
  ready?: boolean;
  load?: boolean;
  path?: string;
}) {
  return (
    <PatternStory visitor="Signed In" path={path}>
      <main className="mx-auto w-full min-w-0 max-w-2xl p-4">
        <RealmClaimControls
          realmId={orphan.realmId}
          initial={initial}
          adapter={adapter}
          returnTo="/realms/by-address/quiet-novel-club"
          ready={ready}
          load={load}
        />
      </main>
    </PatternStory>
  );
}

function ClaimScenario({
  scenario = 'journey',
  initial = eligible,
  ready = true,
  load = false,
  path,
}: {
  scenario?: 'journey' | 'uncertain' | 'refused';
  initial?: RealmClaimRead;
  ready?: boolean;
  load?: boolean;
  path?: string;
}) {
  const adapter = useMemo(() => claimExampleAdapter(scenario), [scenario]);
  return (
    <ClaimPanelPage
      initial={initial}
      adapter={adapter}
      ready={ready}
      load={load}
      {...(path === undefined ? {} : { path })}
    />
  );
}

const approvedReceipt: RealmClaimStatus = {
  realmId: receipt.realmId,
  requestId: receipt.requestId,
  state: 'approved',
  orphanedAt: receipt.orphanedAt,
  requestedAt: receipt.requestedAt,
  approvedAt: '2026-10-31T12:34:56.000Z',
  currentEpisode: true,
};

function ApprovedReceiptPage() {
  const adapter = useMemo<RealmClaimAdapter>(
    () => ({
      read: async () => eligible,
      mine: async () => ({ kind: 'ready', source: orphan, claimRequest: approvedReceipt }),
      request: async () => ({ kind: 'unavailable' }),
    }),
    [],
  );
  return <ClaimPanelPage adapter={adapter} load />;
}

function ConflictReviewPage() {
  const adapter = useMemo<RealmClaimAdapter>(
    () => ({
      read: async () => eligible,
      request: async () => ({ kind: 'conflict' }),
    }),
    [],
  );
  return <ClaimPanelPage adapter={adapter} />;
}

function JourneyPage() {
  const adapter = useMemo(() => claimExampleAdapter(), []);
  return (
    <PatternStory visitor="Signed In" path="/realms/by-address/quiet-novel-club">
      <AppShell>
        <RealmPage
          page={{
            realm: {
              id: orphan.realmId,
              title: realm.realm.title,
              summary: realm.realm.summary,
              visibility: 'public',
              continuity: orphan,
              viewer: null,
              published: [],
              boards: boards.items.map((board) => ({
                id: board.id,
                title: board.title,
                purpose: 'discussion',
                visibility: 'published',
              })),
            },
          }}
          realmClaimAdapter={adapter}
        />
      </AppShell>
    </PatternStory>
  );
}
export const Journey: Story = { render: () => <JourneyPage />, play: claimJourney };

export const Orphaned: Story = {
  render: () => <ClaimScenario />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByRole('heading', { level: 2, name: m.realm_claim_heading() });
    const dates = [...canvasElement.querySelectorAll('time')].map((item) => item.getAttribute('datetime'));
    await expect(dates).toEqual([orphan.orphanedAt, orphan.claimEligibleAt]);
  },
};

export const PendingReceipt: Story = {
  render: () => <ClaimScenario />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const submit = await view.findByRole('button', { name: m.realm_claim_request() });
    submit.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('heading', { name: m.realm_claim_pending() })).toHaveFocus();
    await expect(view.getByText(m.realm_claim_review_help())).toBeVisible();
    await userEvent.tab();
    const status = view.getByRole('link', { name: m.realm_claim_status_open() });
    await expect(status).toHaveFocus();
    await expect(status).toHaveAttribute(
      'href',
      localizeHref(`/realms/${orphan.realmId}/claim-requests/${receipt.requestId}`),
    );
    await expect(view.queryByText(receipt.requestId)).toBeNull();
    const panel = await openResourceDetails(canvasElement, m.community_management_details_claim_summary());
    await expect(panel.getByText(receipt.requestId)).toBeVisible();
    await expect(panel.getByText(m.rwclaimvisit_reference_help())).toBeVisible();
    await expect(panel.getByRole('button', { name: m.realm_claim_copy() })).toBeVisible();
  },
};

export const StatusLookupUnavailable: Story = {
  render: function StatusLookupPage() {
    const adapter = useMemo<RealmClaimAdapter>(() => {
      let submitted = false;
      return {
        read: async () => eligible,
        mine: async () => (submitted ? { kind: 'unavailable' } : { kind: 'ready', source: orphan, claimRequest: null }),
        request: async () => {
          submitted = true;
          return { kind: 'pending', request: receipt };
        },
      };
    }, []);
    return <ClaimPanelPage adapter={adapter} load />;
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.realm_claim_request() }));
    await view.findByRole('heading', { name: m.realm_claim_pending() });
    await userEvent.click(view.getByRole('button', { name: m.realm_claim_refresh() }));
    await expect(await view.findByText(m.rwclaimvisit_lookup())).toBeVisible();
    await expect(view.queryByText(m.realm_claim_pending())).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_claim_retry() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_claim_request() })).toBeNull();
    await expect(view.getByRole('link', { name: m.realm_claim_status_open() })).toHaveAttribute(
      'href',
      localizeHref(`/realms/${orphan.realmId}/claim-requests/${receipt.requestId}`),
    );
  },
};

export const ApprovedReceipt: Story = {
  render: () => <ApprovedReceiptPage />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(await view.findByText(m.realm_claim_status_approved())).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_claim_status_open() })).toHaveAttribute(
      'href',
      localizeHref(`/realms/${orphan.realmId}/claim-requests/${receipt.requestId}`),
    );
  },
};

export const UncertainExactRetry: Story = {
  render: () => <ClaimScenario scenario="uncertain" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.realm_claim_request() }));
    await view.findByRole('alert');
    await expect(view.queryByText(m.realm_claim_pending())).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.realm_claim_retry() }));
    await view.findByText(m.realm_claim_pending());
  },
};

export const Refused: Story = {
  render: () => <ClaimScenario scenario="refused" />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.realm_claim_request() }));
    await view.findByText(m.realm_claim_refused());
    await expect(view.queryByText(m.realm_claim_pending())).toBeNull();
  },
};

export const RecoveredRequest: Story = {
  render: () => {
    const adapter = useMemo<RealmClaimAdapter>(() => {
      let sent = false;
      return {
        read: async () => eligible,
        mine: async () => ({ kind: 'ready', source: orphan, claimRequest: sent ? approvedReceipt : null }),
        request: async () => {
          sent = true;
          return { kind: 'unavailable' };
        },
      };
    }, []);
    return <ClaimPanelPage adapter={adapter} load />;
  },
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const trigger = await view.findByRole('button', { name: m.realm_claim_request() });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('heading', { name: m.realm_claim_status_approved() })).toHaveFocus();
    await expect(view.queryByRole('button', { name: m.realm_claim_retry() })).toBeNull();
  },
};
export const ConflictNeedsReview: Story = {
  render: () => <ConflictReviewPage />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await userEvent.click(await view.findByRole('button', { name: m.realm_claim_request() }));
    await view.findByRole('alert');
    await expect(await view.findByRole('button', { name: m.realm_claim_request() })).toBeEnabled();
    await expect(view.queryByRole('button', { name: m.realm_claim_review_current() })).toBeNull();
  },
};

export const MissingCurrentAdmission: Story = {
  render: () => <ClaimScenario initial={{ kind: 'ready', snapshot: orphan, admission: 'unavailable' }} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.realm_claim_admission_unavailable());
    await expect(view.queryByRole('button', { name: m.realm_claim_request() })).toBeNull();
  },
};

export const SignedInWithoutAdmission: Story = {
  render: () => <ClaimScenario initial={{ kind: 'ready', snapshot: orphan, admission: 'denied' }} />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await view.findByText(m.rwclaimvisit_denied());
    await expect(view.queryByText(m.realm_claim_refused())).toBeNull();
    await expect(view.queryByRole('link', { name: m.realm_claim_status_open() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_claim_request() })).toBeNull();
    await expect(view.getByRole('button', { name: m.realm_claim_refresh() })).toBeEnabled();
  },
};
