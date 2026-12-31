import { visitedPageName } from '../../support/visited-page-name';
import realm from '../../../kernel/recorded/realm.json';
import { receipt } from '../../realms/claims/claim-workflow/example';
import { useMemo } from 'react';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import { RealmClaimReviewView } from '../../../community/realm-claim-review-page';
import type {
  RealmClaimReviewAdapter,
  RealmClaimReviewRead,
  NativeRealmClaimReviewPage,
} from '../../../community/realm-claim-review';
import { reviewExample, reviewRequest } from './review-workflow/example';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';

const namesake = {
  realmId: '01a1a000-0000-7000-8000-000000000012',
  requestId: '01a1a000-0000-7000-8000-000000000098',
};

function CurrentReview({
  count = 1,
  sharedClaim = false,
  concealed = false,
  context = true,
  long = false,
  uncertain = false,
  inspectionUnavailable = false,
  readbackUnavailable = false,
  otherRealm = false,
}) {
  const target = otherRealm ? namesake : reviewRequest;
  const realmId = sharedClaim ? receipt.realmId : target.realmId;
  const example = useMemo(() => {
    if (uncertain) return reviewExample('uncertain');
    const applicants = [
      ['River Chen', 'river'],
      ['Lucía Vidal', 'lucia'],
      ['森 みずき', 'mizuki'],
      ['Jun Park', 'jun'],
      ['River Chen', 'river-reads'],
    ] as const;
    const rows = Array.from({ length: count }, (_, index) => {
      const [label, handle] = applicants[index % applicants.length]!;
      const requestId =
        !index && readbackUnavailable
          ? target.requestId
          : sharedClaim && !index
            ? receipt.requestId
            : `01a1a000-0000-7000-8000-${String(index + 1).padStart(12, '0')}`;
      return {
        ...reviewRequest,
        realmId,
        requestId,
        requestedAt: new Date(Date.parse(reviewRequest.requestedAt) - index * 3600000).toISOString(),
        claimantAccountId:
          !index && readbackUnavailable
            ? reviewRequest.claimantAccountId
            : `01a1a000-0000-7000-8000-${String(index + 101).padStart(12, '0')}`,
        claimant: concealed
          ? { label: 'Claimant', href: null }
          : {
              label: long ? 'River Chen 長い表示名 '.repeat(180) : label,
              href: `/@${handle}${index >= applicants.length ? index : ''}`,
            },
        approvalAdvice: {
          ...reviewRequest.approvalAdvice!,
          destination: `/v1/realms/${realmId}/claimRequests/${requestId}:approve`,
        },
      };
    });
    const page: NativeRealmClaimReviewPage = {
      claimRequests: rows,
      next: count === 0 || count === 20 ? 'opaque-native-next' : null,
      selectedRequest: null,
      realmPresentation: context
        ? {
            state: 'available',
            name: sharedClaim
              ? realm.realm.title
              : long
                ? 'Readers across languages '.repeat(40)
                : 'Readers across languages',
            description: sharedClaim
              ? realm.realm.summary
              : long
                ? 'Reading groups and translation notes. '.repeat(95)
                : 'Weekly reading groups for comparing translations of the same novel.',
          }
        : { state: 'unavailable' },
    };
    const initial: RealmClaimReviewRead = { kind: 'ready', page };
    let applied: (typeof rows)[number] | undefined;
    let loseReadback = readbackUnavailable;
    const approvedAt = '2026-10-31T10:05:00.000Z';
    const adapter: RealmClaimReviewAdapter = {
      read: async (input) => {
        if (input.realmId !== realmId) return { kind: 'denied' };
        if (applied) {
          if (input.cursor || input.inspectRequestId !== applied.requestId) return { kind: 'denied' };
          if (loseReadback) {
            loseReadback = false;
            return { kind: 'unavailable' };
          }
          const { requestId, orphanedAt, requestedAt } = applied;
          return {
            kind: 'ready',
            page: {
              ...page,
              claimRequests: [],
              next: null,
              selectedRequest: {
                state: 'approved',
                requestId,
                orphanedAt,
                requestedAt,
                approvedAt,
                currentEpisode: false,
              },
            },
          };
        }
        if (input.inspectRequestId) {
          const selected = rows.find((row) => row.requestId === input.inspectRequestId);
          if (!selected || input.cursor || inspectionUnavailable) return { kind: 'unavailable' };
          const { realmId: _realm, ...row } = selected;
          return { kind: 'ready', page: { ...page, selectedRequest: { ...row, currentEpisode: true } } };
        }
        if (!input.cursor) return initial;
        if (input.cursor !== page.next) return { kind: 'invalid-cursor' };
        return { kind: 'ready', page: { ...page, claimRequests: [], next: null } };
      },
      approve: async (input) => {
        const row = rows.find((item) => item.requestId === input.requestId);
        if ((!sharedClaim && !readbackUnavailable) || applied || input.realmId !== realmId || !row)
          return { kind: 'conflict' };
        applied = row;
        return {
          kind: 'approved',
          claim: {
            realmId,
            requestId: row.requestId,
            claimantAccountId: row.claimantAccountId,
            state: 'owned',
            orphanedAt: row.orphanedAt,
            approvedAt,
          },
        };
      },
    };
    return { initial, adapter };
  }, [
    sharedClaim,
    realmId,
    target,
    count,
    concealed,
    context,
    long,
    uncertain,
    inspectionUnavailable,
    readbackUnavailable,
  ]);
  return (
    <PatternStory visitor="Signed In" path={`/realms/${realmId}/claims`}>
      <AppShell>
        <RealmClaimReviewView realmId={realmId} {...example} />
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Staff/Communities/Current Claim Review',
  id: 'pages-community-realm-claim-current-review',
  component: CurrentReview,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Consumer fixtures of the delivered current-review schema. Native eligibility, identity history, authority, succession and growth are Content/Accounts evidence. Review the ordinary page at both widths and themes; long values stay within the admitted lengths.',
      },
    },
  },
} satisfies Meta<typeof CurrentReview>;
export default meta;
type Story = StoryObj<typeof meta>;
async function keyboardReview({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(await within(canvasElement).findByRole('main'));
  const article = view.getByRole('article', { name: m.realm_review_heading() });
  const queue = view.getByRole('list', { name: m.realm_review_queue() });
  const button = within(queue).getByRole('button', { name: m.realm_review_review() });
  await expect(button).toBeEnabled();
  await expect(button).toHaveAccessibleDescription(/@river/);
  await expect(view.getByRole('link', { name: /Readers across languages/ })).toHaveAttribute(
    'href',
    localizeHref(`/realms/${reviewRequest.realmId}`),
  );
  await expect(view.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  button.focus();
  await expect(button).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const confirmation = await view.findByRole('region', { name: m.realm_review_confirm_heading() });
  await expect(within(confirmation).getByRole('button', { name: m.realm_review_confirm() })).toBeEnabled();
  await expect(confirmation).toHaveFocus();
  await expect(view.queryByRole('list', { name: m.realm_review_queue() })).toBeNull();
  await expect(confirmation.querySelectorAll('time')).toHaveLength(3);
  await expect(confirmation).toHaveTextContent('@river');
  await expect(confirmation).toHaveTextContent(shortenIdentifier(reviewRequest.realmId));
  await expect(confirmation).toHaveTextContent('01a1…000001');
  await expect(confirmation).not.toHaveTextContent('01a1a000-0000-7000-8000-000000000101');
  await expect(confirmation.scrollWidth).toBeLessThanOrEqual(confirmation.clientWidth + 1);
  await userEvent.click(within(confirmation).getByRole('button', { name: m.realm_review_cancel() }));
  await expect(view.queryByRole('region', { name: m.realm_review_confirm_heading() })).toBeNull();
  await expect(view.getAllByRole('button', { name: m.realm_review_review() })[0]).toHaveFocus();
  await expect(view.getByRole('list', { name: m.realm_review_queue() })).toBeVisible();
  await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
}
export const PendingQueue: Story = { args: { count: 5, sharedClaim: true } };
export const Ordinary: Story = { play: keyboardReview };

export const TwentyRequests: Story = {
  args: { count: 20 },
  play: async ({ canvasElement }) => {
    const page = within(await within(canvasElement).findByRole('main'));
    const openers = () => page.getAllByRole('button', { name: m.realm_review_review() });
    await expect(openers()).toHaveLength(20);
    await userEvent.click(openers()[19]!);
    const confirmation = await page.findByRole('region', { name: m.realm_review_confirm_heading() });
    await expect(confirmation).toHaveTextContent('@river-reads19');
    await expect(confirmation).toHaveTextContent('01a1…000020');
    await expect(confirmation).not.toHaveTextContent('01a1a000-0000-7000-8000-000000000120');
    await userEvent.click(within(confirmation).getByRole('button', { name: m.realm_review_cancel() }));
    await expect(openers()[19]).toHaveFocus();
  },
};
export const ConcealedIdentityWithoutContext: Story = {
  args: { concealed: true, context: false },
  play: async ({ canvasElement }) => {
    const page = within(await within(canvasElement).findByRole('main'));
    const queue = page.getByRole('list', { name: m.realm_review_queue() });
    await expect(within(queue).queryByRole('link')).toBeNull();
    await expect(within(queue).getByRole('heading', { name: m.rw_claims_claimant() })).toBeVisible();
    await expect(page.getByRole('article').querySelector('a')).toHaveAttribute(
      'href',
      expect.stringMatching(/\/realms$/),
    );
  },
};
export const LongAdmittedValues: Story = {
  args: { long: true },
  play: keyboardReview,
};

export const InspectThenRecover: Story = {
  args: { uncertain: true },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(view.getByRole('button', { name: m.realm_review_review() }));
    await userEvent.click(await view.findByRole('button', { name: m.realm_review_confirm() }));
    await expect(view.queryByRole('button', { name: m.realm_review_retry() })).toBeNull();
    await userEvent.click(await view.findByRole('button', { name: m.realm_review_inspect_original() }));
    await expect(await view.findByText(m.realm_review_inspected_approved())).toBeVisible();
    await expect(view.queryByText(m.realm_review_success())).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.realm_review_retry() }));
    await expect(await view.findByText(m.realm_review_success())).toBeVisible();
  },
};

export const SparseCurrentQueue: Story = {
  args: { count: 0 },
  play: async ({ canvasElement }) => {
    const canvas = within(await within(canvasElement).findByRole('main'));
    await expect(canvas.getByText(m.realm_review_sparse())).toBeVisible();
    await expect(canvas.getByRole('button', { name: visitedPageName('next') })).toBeEnabled();
    await expect(canvas.queryByText(m.realm_review_empty())).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: visitedPageName('next') }));
    await expect(await canvas.findByText(m.realm_review_empty())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: visitedPageName('next') })).toBeNull();
  },
};

export const UnavailableCurrentInspection: Story = {
  args: { inspectionUnavailable: true },
  play: async ({ canvasElement }) => {
    const canvas = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(canvas.getByRole('button', { name: m.realm_review_review() }));
    await expect(await canvas.findByText(m.realm_review_unavailable())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  },
};

export const AcceptedApprovalWithUnavailableQueue: Story = {
  args: { readbackUnavailable: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: m.realm_review_review() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.realm_review_confirm() }));
    const receipt = await canvas.findByRole('status', { name: m.realm_review_success() });
    await expect(receipt).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(reviewRequest.realmId))).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(reviewRequest.requestId))).toBeVisible();
    await expect(canvas.getByText(m.realm_review_refresh_after_approval())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.realm_review_refresh() })).toBeEnabled();
    await expect(canvas.queryByRole('button', { name: m.realm_review_restart() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.realm_review_retry() })).toBeNull();
  },
};

/** Same title and claimant, different Realm and request. A recovered read keeps the accepted pair. */
export const NamesakeQueueRecovery: Story = {
  args: { readbackUnavailable: true, otherRealm: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: m.realm_review_review() }));
    await expect(await canvas.findByText(shortenIdentifier(namesake.realmId))).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(namesake.requestId))).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_review_confirm() }));
    await expect(await canvas.findByText(m.realm_review_refresh_after_approval())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.realm_review_refresh() }));
    await expect(await canvas.findByRole('button', { name: m.realm_review_review_current() })).toBeEnabled();
    await expect(canvas.getByText(shortenIdentifier(namesake.realmId))).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(namesake.requestId))).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  },
};
