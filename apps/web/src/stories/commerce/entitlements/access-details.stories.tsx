import { preparePurchasedReader } from './purchased-reader';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import {
  activeEntitlement,
  mappedEntitlement,
  revokedEntitlement,
  fixedEditionTerms,
  setEntitlementStoryMode,
  setPurchaseHistory,
  type EntitlementStoryMode,
  type MappedEntitlementStoryMode,
} from '../../../kernel/fake/entitlements';
import {
  resetEntitlementReaderUnavailable,
  setEntitlementReaderUnavailableEditionId,
} from '../../../kernel/fake/purchased-reader';
import { postSubjectOffer } from '../../../kernel/fake/subject-offers';
import { EntitlementPage } from '../../../checkout/entitlement-page';
import { benefitReaderHref, capturedBenefit } from '../../../checkout/benefit';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import recordedSubject from '../../../kernel/recorded/subject.json';
import { PageStory } from '../../page';

const meta = {
  title: 'Commerce/Entitlements/Access Details',
  id: 'pages-commerce-entitlement',
  parameters: {
    layout: 'fullscreen',
    viewport: {
      viewports: {
        phone390: { name: 'Phone 390', styles: { width: '390px', height: '844px' } },
        desktop1280: { name: 'Desktop 1280', styles: { width: '1280px', height: '900px' } },
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function EntitlementStory({ mode }: { mode: EntitlementStoryMode | MappedEntitlementStoryMode }) {
  setEntitlementStoryMode(mode);
  return <PageStory visitor="Signed In" credentialMode="session" path={`/entitlements/${activeEntitlement.id}`} />;
}
const ready = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  const canvas = within(canvasElement);
  await canvas.findByRole('heading', { level: 1, name: m.entitlements_detail_heading() });
};

async function accessDetails(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const receipt = await canvas.findByRole('link', { name: m.order_receipt() });
  await expect(receipt).toHaveAttribute('href', `/${getLocale()}/orders/${activeEntitlement.orderId}`);
  await expect(canvas.queryByText(activeEntitlement.orderId)).toBeNull();
  receipt.focus();
  await userEvent.tab();
  await expect(canvasElement.querySelector('[data-slot="resource-details"] button')).toHaveFocus();
  const details = await openResourceDetails(canvasElement, m.entitlements_technical_details());
  await expect(details.getByText(activeEntitlement.orderId)).toBeVisible();
  return details;
}

export const Active: Story = {
  render: () => <EntitlementStory mode="active" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.benefit_details_unknown());
    const main = within(canvas.getByRole('main'));
    await expect(main.getByRole('link', { name: m.entitlements_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements`,
    );
    await expect(canvas.queryByRole('button', { name: /download|use/i })).not.toBeInTheDocument();
  },
};
export const InspectAccessReference: Story = {
  tags: ['interaction'],
  render: () => <EntitlementStory mode="mapped-refunded" />,
  async play({ canvasElement }) {
    const panel = await accessDetails(canvasElement);
    await expect(panel.getByText(/\(refund\)/)).toBeVisible();
    await expect(panel.getByText(fixedEditionTerms.benefit.version.revisionId)).toBeVisible();
    await expect(panel.getByText(fixedEditionTerms.benefit.version.sha256)).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};
export const RefundedWithPaidOrder: Story = {
  render: () => <EntitlementStory mode="revoked" />,
  async play(context) {
    await ready(context);
    await within(context.canvasElement).findByText(m.entitlements_revoked());
    await within(context.canvasElement).findByText(m.entitlements_refund_consequence());
  },
};
export const AnotherAccountDenied: Story = { render: () => <EntitlementStory mode="denied" />, play: ready };
export const LegacyUnknownMapping: Story = {
  render: () => <EntitlementStory mode="legacy" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.benefit_details_unknown());
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};
export const Unavailable: Story = {
  render: () => <EntitlementStory mode="unavailable" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.entitlements_unavailable());
    await canvas.findByRole('button', { name: m.buyer_history_retry() });
    await expect(context.canvasElement.querySelector('[data-slot="resource-details"]')).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.order_receipt() })).toBeNull();
  },
};
export const Preparing: Story = {
  render: () => <EntitlementStory mode="preparing-once" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.entitlements_preparing());
    await expect(canvas.queryByRole('button', { name: m.buyer_history_retry() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="resource-details"]')).toBeNull();
    await expect(await canvas.findByRole('link', { name: m.benefit_open_reader() }, { timeout: 6000 })).toBeVisible();
  },
};
export const Retry: Story = {
  name: 'Retry Restores Current Access',
  tags: ['interaction'],
  render: () => <EntitlementStory mode="retry" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const retry = await canvas.findByRole('button', { name: m.buyer_history_retry() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByText(m.entitlements_active());
  },
};
export const LongTitles: Story = {
  globals: {},
  render: () => <EntitlementStory mode="long" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.benefit_details_unknown());
    const expand = canvas.getByText(m.literary_reader_read_more()).closest('summary')!;
    expand.focus();
    await expect(expand).toHaveFocus();
    await userEvent.click(expand);
    await expect(expand.closest('details')).toHaveAttribute('open');
    await expect(expand).toHaveAccessibleName(m.literary_reader_show_less());
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};

export const MappedFixedEdition: Story = {
  beforeEach: preparePurchasedReader,
  render: () => <EntitlementStory mode="mapped" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    const link = await canvas.findByRole('link', { name: m.benefit_open_reader() });
    await expect(link).toHaveAttribute(
      'href',
      benefitReaderHref(capturedBenefit(fixedEditionTerms, mappedEntitlement.targetSubjectId), true, getLocale()),
    );
    await expect(link).toBeVisible();
  },
};
export const MappedRefunded: Story = {
  render: () => <EntitlementStory mode="mapped-refunded" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.entitlements_revoked());
    await canvas.findByText(m.entitlements_refund_consequence());
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};
export const MappedDisputed: Story = {
  render: () => <EntitlementStory mode="mapped-disputed" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.entitlements_dispute_consequence());
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};
export const ReaderUnavailable: Story = {
  name: 'Active Access with Reader Unavailable',
  tags: ['interaction'],
  beforeEach: () => {
    setEntitlementReaderUnavailableEditionId(fixedEditionTerms.benefit.resource.id);
    return resetEntitlementReaderUnavailable;
  },
  render: () => <EntitlementStory mode="mapped" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const link = await canvas.findByRole('link', { name: m.benefit_open_reader() });
    await expect(link).toHaveAttribute(
      'href',
      benefitReaderHref(capturedBenefit(fixedEditionTerms, mappedEntitlement.targetSubjectId), true, getLocale()),
    );
    await userEvent.click(link);
    await canvas.findByRole('heading', { level: 1, name: m.content_edition_heading() });
    await canvas.findByText(m.content_edition_unavailable());
    await expect(canvas.queryByRole('heading', { level: 1, name: m.entitlements_detail_heading() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.order_receipt() })).toBeNull();
    await expect(canvasElement.querySelector('[data-slot="document-body"]')).toBeNull();
  },
};

export const RevokedFixedEdition: Story = {
  render: () => (
    <main className="min-h-screen min-w-0 bg-background p-4 sm:p-8">
      <EntitlementPage
        page={{
          kind: 'ready',
          data: {
            ...revokedEntitlement,
            contentEdition: fixedEditionTerms,
            summary: {
              ...revokedEntitlement.summary!,
              cover: {
                ...recordedSubject.summary.cover,
                variants: [{ format: 'webp', width: recordedSubject.summary.cover.width }],
              },
            },
          },
        }}
        locale={getLocale()}
      />
    </main>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.entitlements_revoked())).toBeVisible();
    await expect(canvas.getByText(recordedSubject.summary.cover.credit.rightsHolder)).toBeVisible();
    await expect(canvas.getByText(fixedEditionTerms.source.licence)).toBeVisible();
    await expect(canvas.queryByText(m.benefit_reader_notice())).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};

function postAccess(revoked: boolean): Story {
  return {
    beforeEach() {
      setPurchaseHistory([
        {
          ...(revoked ? revokedEntitlement : activeEntitlement),
          contentPost: postSubjectOffer.contentPost,
          offerId: postSubjectOffer.id,
        },
      ]);
      return () => setPurchaseHistory();
    },
    render: () => (
      <PageStory visitor="Signed In" credentialMode="session" path={`/entitlements/${activeEntitlement.id}`} />
    ),
    async play({ canvasElement }) {
      const canvas = within(canvasElement);
      await canvas.findByRole('heading', { name: m.benefit_post_heading() });
      if (revoked) {
        await expect(canvas.queryByRole('button', { name: m.thread_history_show() })).toBeNull();
        await expect(canvas.getByText(m.entitlements_refund_consequence())).toBeVisible();
      } else {
        await userEvent.click(await canvas.findByRole('button', { name: m.thread_history_show() }));
        await canvas.findByText(m.thread_history_unavailable());
      }
      await expect(canvas.getByRole('link', { name: m.order_receipt() })).toBeVisible();
    },
  };
}
export const UnavailablePostHistory: Story = postAccess(false);
export const RefundedPost: Story = postAccess(true);
