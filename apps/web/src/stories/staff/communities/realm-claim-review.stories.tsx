import { openResourceDetails } from '../../support/resource-details';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { AppShell } from '../../../shell/shell';
import { PatternStory } from '../../page';
import {
  RealmClaimReviewExample,
  reviewExample,
  reviewRequest,
  pendingReview,
  type ReviewScenario,
} from './review-workflow/example';
import { confirmReview } from './review-workflow/realm-claim-review-workflow.stories';
import { m } from '../../../paraglide/messages.js';
import { localizeHref } from '../../../paraglide/runtime.js';
import { RealmClaimReviewView } from '../../../community/realm-claim-review-page';
import type { RealmClaimReviewAdapter, RealmClaimReviewRead } from '../../../community/realm-claim-review';

function ReviewPage({ scenario = 'pending' }: { scenario?: ReviewScenario | 'withheld' }) {
  const withheld = useMemo(() => reviewExample('pending'), []);
  return (
    <PatternStory visitor="Signed In" path={`/realms/${reviewRequest.realmId}/claims`}>
      <AppShell>
        {scenario === 'withheld' ? (
          <RealmClaimReviewView realmId={reviewRequest.realmId} {...withheld} ready={false} />
        ) : (
          <RealmClaimReviewExample scenario={scenario} />
        )}
      </AppShell>
    </PatternStory>
  );
}
const meta = {
  title: 'Staff/Communities/Review Claims',
  id: 'pages-community-realm-claim-review',
  component: ReviewPage,
  parameters: {
    layout: 'fullscreen',

    docs: {
      description: {
        component:
          'Illustrative response fixtures, not native approval proof. Full UUID references are the longest identifier shape admitted by the production reader; no longer synthetic identifier is passed off as a native result. Inspect these same states at 390 and 1280 pixels, in both directions and locale/theme globals.',
      },
    },
  },
} satisfies Meta<typeof ReviewPage>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Pending: Story = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await expect(within(canvasElement).getAllByRole('main')).toHaveLength(1);
    await expect(view.getByRole('heading', { level: 1, name: m.realm_review_heading() })).toBeVisible();
    const back = view.getByRole('link', { name: m.realms_heading() });
    await expect(back).toHaveAttribute('href', localizeHref('/realms'));
    const queue = view.getByRole('list', { name: m.realm_review_queue() });
    await expect(within(queue).getByText(reviewRequest.claimant!.label)).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_claim_withdraw() })).toBeNull();
    await userEvent.click(within(queue).getByRole('button', { name: m.realm_review_review() }));
    const confirmation = await view.findByRole('region', { name: m.realm_review_confirm_heading() });
    await expect(within(confirmation).getByText(reviewRequest.claimant!.label)).toBeVisible();
    await userEvent.click(within(confirmation).getByRole('button', { name: m.realm_review_cancel() }));
    await expect(view.getByRole('button', { name: m.realm_review_review() })).toHaveFocus();
    await expect(back).toHaveAttribute('href', localizeHref('/realms'));
  },
};
export const Empty: Story = { args: { scenario: 'empty' } };
export const Sparse: Story = { args: { scenario: 'sparse' } };
export const SessionWithheld: Story = {
  args: { scenario: 'withheld' },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await expect(view.getByRole('heading', { name: m.realm_review_heading() })).toBeVisible();
    await expect(view.queryByText(reviewRequest.claimantAccountId)).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  },
};
export const Denied: Story = {
  args: { scenario: 'denied' },
  play: async ({ canvasElement }) => {
    const main = await within(canvasElement).findByRole('main');
    const view = within(main);
    await expect(view.getByText(m.realm_review_denied())).toBeVisible();
    await expect(view.getByRole('link', { name: m.realms_heading() })).toHaveAttribute('href', localizeHref('/realms'));
    await expect(main).not.toHaveTextContent(reviewRequest.claimantAccountId);
    await expect(view.queryByRole('button', { name: m.realm_review_review() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  },
};
export const Conflict: Story = { args: { scenario: 'conflict' }, play: confirmReview };
export const UncertainRetry: Story = { args: { scenario: 'uncertain' }, play: confirmReview };
export const Success: Story = {
  args: { scenario: 'success' },
  play: async (context) => {
    const view = within(await within(context.canvasElement).findByRole('main'));
    await userEvent.click(await view.findByRole('button', { name: m.realm_review_review() }));
    (await view.findByRole('button', { name: m.realm_review_confirm() })).focus();
    await userEvent.keyboard('{Enter}');
    const receipt = await view.findByRole('article', { name: m.realm_review_success() });
    await waitFor(() => expect(within(receipt).getByRole('status', { name: m.realm_review_success() })).toHaveFocus());
    await expect(within(receipt).getByText(reviewRequest.claimant!.label)).toBeVisible();
    const details = await openResourceDetails(receipt, m.community_management_details_claim_summary());
    await expect(details.getByText(reviewRequest.claimantAccountId)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() =>
      expect(
        within(receipt).getByRole('button', { name: m.community_management_details_claim_summary() }),
      ).toHaveFocus(),
    );
    await expect(receipt.scrollWidth).toBeLessThanOrEqual(receipt.clientWidth);
    const resume = await view.findByRole('button', { name: m.realm_review_review_current() });
    resume.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByText(m.realm_review_empty())).toBeVisible();
    await expect(view.getByRole('heading', { name: m.realm_review_queue() })).toHaveFocus();
    await expect(view.queryByRole('status', { name: m.realm_review_success() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  },
};

// Additional page projections use the same declared request and approval response fixtures.
function ProjectionPage({
  initial,
  adapter,
  load = false,
}: {
  initial: RealmClaimReviewRead;
  adapter: RealmClaimReviewAdapter;
  load?: boolean;
}) {
  return (
    <PatternStory visitor="Signed In" path={`/realms/${reviewRequest.realmId}/claims`}>
      <AppShell>
        <RealmClaimReviewView realmId={reviewRequest.realmId} initial={initial} adapter={adapter} load={load} />
      </AppShell>
    </PatternStory>
  );
}
const refused = {
  read: reviewExample('pending').adapter.read,
  approve: reviewExample('denied').adapter.approve,
};
const loading: RealmClaimReviewAdapter = {
  read: () => new Promise(() => {}),
  approve: reviewExample('denied').adapter.approve,
};
const withheldProjections = (['unavailable', 'signed-out', 'closed'] as const).map((kind) => ({
  initial: { kind },
  adapter: {
    read: async () => ({ kind }),
    approve: reviewExample('denied').adapter.approve,
  },
}));

export const Confirmation: Story = {
  args: { scenario: 'pending' },
  play: async ({ canvasElement }) => {
    const view = within(await within(canvasElement).findByRole('main'));
    await userEvent.click(await view.findByRole('button', { name: m.realm_review_review() }));
    const confirmation = await view.findByRole('region', { name: m.realm_review_confirm_heading() });
    await expect(within(confirmation).getByText(reviewRequest.claimant!.label)).toBeVisible();
    await expect(confirmation).not.toHaveTextContent(reviewRequest.claimantAccountId);
    await expect(within(confirmation).getByRole('button', { name: m.realm_review_cancel() })).toBeEnabled();
    await expect(within(confirmation).getByRole('button', { name: m.realm_review_confirm() })).toBeEnabled();
  },
};
export const Refused: Story = {
  render: () => <ProjectionPage initial={pendingReview} adapter={refused} />,
  play: async (context) => {
    await confirmReview(context);
    const view = within(context.canvasElement);
    await expect(await view.findByText(m.realm_review_denied())).toBeVisible();
    await expect(view.queryByText(reviewRequest.claimantAccountId)).toBeNull();
    await expect(view.queryByText(m.realm_review_success())).toBeNull();
  },
};
export const Loading: Story = {
  render: () => <ProjectionPage initial={{ kind: 'unavailable' }} adapter={loading} load />,
};
export const Unavailable: Story = { render: () => <ProjectionPage {...withheldProjections[0]!} /> };
export const SignedOut: Story = { render: () => <ProjectionPage {...withheldProjections[1]!} /> };
export const Closed: Story = { render: () => <ProjectionPage {...withheldProjections[2]!} /> };

async function exactReferences({ canvasElement }: { canvasElement: HTMLElement }) {
  const view = within(await within(canvasElement).findByRole('main'));
  const queue = await view.findByRole('list', { name: m.realm_review_queue() });
  await expect(within(queue).getByRole('heading', { level: 3 })).toHaveTextContent(reviewRequest.claimant!.label);
  await expect(within(queue).getByText(reviewRequest.claimant!.label)).toBeVisible();
  const summary = () => queue.querySelector('[data-slot="resource-details"] button')!;
  within(queue).getByRole('button', { name: m.realm_review_review() }).focus();
  await userEvent.tab({ shift: true });
  await expect(summary()).toHaveFocus();
  const details = await openResourceDetails(queue, m.community_management_details_claim_summary());
  for (const value of [reviewRequest.requestId, reviewRequest.realmId, reviewRequest.claimantAccountId]) {
    const reference = details.getByText(value, { exact: true });
    await expect(reference).toBeVisible();
    await expect(reference.closest('button')).toBeEnabled();
    await expect(reference.scrollWidth).toBeLessThanOrEqual(reference.clientWidth + 1);
  }
  await userEvent.keyboard('{Escape}');
  await waitFor(() => expect(summary()).toHaveFocus());
  await expect(view.queryByRole('button', { name: m.realm_review_confirm() })).toBeNull();
  const page = canvasElement.querySelector('article[aria-busy]')!;
  const minTarget = window.matchMedia('(pointer: coarse), (max-width: 639px)').matches ? 44 : 24;
  for (const element of page.querySelectorAll<HTMLElement>('button, summary')) {
    const bounds = element.getBoundingClientRect();
    await expect(bounds.height).toBeGreaterThanOrEqual(minTarget);
    await expect(bounds.width).toBeGreaterThanOrEqual(minTarget);
  }
  for (const element of page.querySelectorAll<HTMLElement>('p, h2, h3, dd')) {
    await expect(element.scrollWidth).toBeLessThanOrEqual(element.clientWidth + 1);
  }
  await expect(page.scrollWidth).toBeLessThanOrEqual(page.clientWidth + 1);
}
export const LongReferences: Story = {
  args: { scenario: 'pending' },
  play: exactReferences,
};

export const LongReferencesRtl: Story = {
  name: 'Full references in right-to-left layout',
  render: () => (
    <div dir="rtl">
      <ReviewPage />
    </div>
  ),
  play: exactReferences,
};
