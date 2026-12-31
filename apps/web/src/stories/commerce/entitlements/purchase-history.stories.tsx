import { showIssues } from '../../../kernel/fake/checkout';
import { preparePurchasedReader, prepareSimilarPurchases, compareSimilarPurchases } from './purchased-reader';
import { editionText } from '../../content/editions/content-edition-fixtures';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { EntitlementsPage } from '../../../checkout/entitlements-page';
import {
  activeEntitlement,
  fixedEditionTerms,
  revokedEntitlement,
  setEntitlementStoryMode,
  type EntitlementStoryMode,
  type MappedEntitlementStoryMode,
} from '../../../kernel/fake/entitlements';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import recordedReceipt from '../../../kernel/recorded/order-paid.json';

const meta = {
  title: 'Commerce/Entitlements/Purchase History',
  id: 'pages-commerce-entitlements',
  parameters: {
    layout: 'fullscreen',
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
function pageLink(position: number | string) {
  return [
    ...(typeof position === 'number'
      ? [
          position === 1 ? m.search_window_previous() : m.search_window_next(),
          m.library_window_number({ page: position }),
        ]
      : [position]),
    m.entitlements_pagination(),
  ].join(' · ');
}

function EntitlementsStory({
  mode,
  path = '/entitlements',
}: {
  mode: EntitlementStoryMode | MappedEntitlementStoryMode;
  path?: string;
}) {
  setEntitlementStoryMode(mode);
  return <PageStory visitor="Signed In" credentialMode="session" path={path} />;
}
const ready = async ({ canvasElement }: { canvasElement: HTMLElement }) => {
  await within(canvasElement).findByRole('heading', { level: 1, name: m.entitlements_heading() });
};

export const Active: Story = {
  render: () => <EntitlementsStory mode="active" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    const link = await canvas.findByRole('link', { name: 'The Little Prince' });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/entitlements/${activeEntitlement.id}`);
    await userEvent.tab();
    await expect(await canvas.findByRole('link', { name: pageLink(2) })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements?cursor=story-signed-cursor`,
    );
  },
};
export const Revoked: Story = { render: () => <EntitlementsStory mode="revoked" />, play: ready };
export const LegacyUnknownMapping: Story = { render: () => <EntitlementsStory mode="legacy" />, play: ready };
export const Empty: Story = {
  render: () => <EntitlementsStory mode="empty" />,
  async play({ canvasElement }) {
    await within(canvasElement).findByText(m.entitlements_empty());
  },
};
export const AnotherAccountDenied: Story = {
  render: () => <EntitlementsStory mode="denied" />,
  async play({ canvasElement }) {
    await within(canvasElement).findByText(m.entitlements_denied());
  },
};
export const Unavailable: Story = {
  render: () => <EntitlementsStory mode="unavailable" />,
  async play({ canvasElement }) {
    await within(canvasElement).findByText(m.entitlements_unavailable());
  },
};
export const Retry: Story = {
  name: 'Retry Restores Purchase History',
  tags: ['interaction'],
  render: () => <EntitlementsStory mode="retry" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.buyer_history_retry() }));
    await canvas.findByText(m.entitlements_active());
    await expect(canvas.queryByText(m.entitlements_unavailable())).not.toBeInTheDocument();
  },
};
export const Preparing: Story = { render: () => <EntitlementsStory mode="preparing" />, play: ready };
export const StaleCursor: Story = {
  name: 'Expired Page Cursor',
  render: () => <EntitlementsStory mode="cursor-error" />,
  play: ready,
};
export const LongTitles: Story = { render: () => <EntitlementsStory mode="long" />, play: ready };
// UNRUN: later-page recovery uses the existing bounded route fixture; visual/native proof is deferred.
export const LaterPageEmpty: Story = {
  render: () => <EntitlementsStory mode="empty" path="/entitlements?cursor=story-signed-current" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.entitlements_page_empty())).toBeVisible();
    await expect(canvas.queryByText(m.entitlements_empty())).toBeNull();
    await expect(canvas.getByRole('link', { name: pageLink(m.library_collections_first_page()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements`,
    );
    await expect(canvas.queryByRole('link', { name: pageLink(m.prq_next()) })).toBeNull();
  },
};
export const LaterPageEmptyWithNext: Story = {
  name: 'No Purchases on This Page with More Results',
  // Explicit contract-shaped sparse response, rather than invented additional native history.
  render: () => (
    <main className="min-h-screen min-w-0 bg-background p-4 sm:p-8">
      <EntitlementsPage
        page={{ kind: 'ready', data: { entitlements: [], next: 'story-signed/+?=next' } }}
        locale={getLocale()}
        history={{ entitlementsCursor: 'story-signed-current' }}
      />
    </main>
  ),
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvas.getByText(m.entitlements_page_empty())).toBeVisible();
    await expect(canvas.getByRole('link', { name: pageLink(m.library_collections_first_page()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements`,
    );
    await expect(canvas.getByRole('link', { name: pageLink(m.prq_next()) })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements?cursor=${encodeURIComponent('story-signed/+?=next')}`,
    );
  },
};
export const LongTitlesContinuation: Story = {
  render: () => <EntitlementsStory mode="long" path="/entitlements?cursor=story-signed-current" />,
  play: ready,
};
export const MappedFixedEdition: Story = {
  beforeEach: preparePurchasedReader,
  render: () => <EntitlementsStory mode="mapped" />,
  async play(context) {
    await ready(context);
    const canvas = within(context.canvasElement);
    await canvas.findByText(m.benefit_heading());
    await expect(canvas.getByRole('link', { name: 'The Little Prince' })).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements/${activeEntitlement.id}`,
    );
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
  },
};

export const InspectAccessAndReturn: Story = {
  name: 'From a later access page to its receipt and back',
  tags: ['interaction'],
  beforeEach: preparePurchasedReader,
  render: () => <EntitlementsStory mode="mapped" path="/entitlements?cursor=access-window&ordersCursor=order-window" />,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    const entry = await canvas.findByRole('link', { name: 'The Little Prince' });
    const suffix = '?ordersCursor=order-window&entitlementsCursor=access-window';
    await expect(entry).toHaveAttribute('href', `/${getLocale()}/entitlements/${activeEntitlement.id}${suffix}`);
    entry.focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', { level: 2, name: m.rw_buyer_access_history() });
    await userEvent.click(canvas.getByRole('link', { name: m.benefit_open_reader() }));
    await canvas.findByText(editionText);
    const back = await canvas.findByRole('link', { name: m.content_edition_return_entitlement() });
    await expect(back).toHaveAttribute('href', entry.getAttribute('href'));
    await userEvent.click(back);
    await canvas.findByRole('heading', { level: 2, name: m.rw_buyer_access_history() });
    const receipt = canvas.getByRole('link', { name: m.order_receipt() });
    await expect(receipt).toHaveAttribute('href', `/${getLocale()}/orders/${activeEntitlement.orderId}${suffix}`);
    await userEvent.click(receipt);
    await canvas.findByRole('heading', { name: m.order_paid() });
    const order = within(canvas.getByRole('main'));
    await expect(order.getByRole('link', { name: m.nav_orders() })).toHaveAttribute(
      'href',
      `/${getLocale()}/orders?cursor=order-window&entitlementsCursor=access-window`,
    );
    await userEvent.click(order.getByRole('link', { name: m.entitlements_detail_heading() }));
    await canvas.findByRole('heading', { level: 2, name: m.rw_buyer_access_history() });
    const history = within(canvas.getByRole('main')).getByRole('link', { name: m.entitlements_heading() });
    await expect(history).toHaveAttribute(
      'href',
      `/${getLocale()}/entitlements?cursor=access-window&ordersCursor=order-window`,
    );
    await userEvent.click(history);
    await canvas.findByRole('heading', { name: m.entitlements_heading(), level: 1 });
    await expect(await canvas.findByRole('link', { name: 'The Little Prince' })).toHaveAttribute(
      'href',
      entry.getAttribute('href'),
    );
  },
};

export const MixedAccessRecords: Story = {
  render: () => {
    const titles = [
      ['en', 'Atlas of the Night Sky: annotated plates and field observations, 1932–1958'],
      ['ja', '雪国の余白　限定復刻版'],
      ['ar', 'رسائل من المرفأ القديم'],
      ['fr', 'Les cartes marines et leurs lecteurs'],
      ['en', 'Weather Journals, Volume II: a critical edition with commentary and parallel translations'],
    ] as const;
    const rows = titles.map(([language, value], index) => {
      const id = (group: number) => `019a2100-0000-7000-8000-${String(group * 100 + index).padStart(12, '0')}`;
      return {
        ...(index === 1 ? revokedEntitlement : activeEntitlement),
        id: id(1),
        offerId: id(2),
        orderId: id(3),
        targetSubjectId: id(4),
        contentEdition:
          index === 0
            ? null
            : {
                ...fixedEditionTerms,
                targetSubjectId: id(4),
                benefit: {
                  ...fixedEditionTerms.benefit,
                  resource: { ...fixedEditionTerms.benefit.resource, id: id(5) },
                  version: { ...fixedEditionTerms.benefit.version, revisionId: id(6) },
                },
              },
        grantedAt: `2026-10-${27 - index}T11:30:00Z`,
        summary: index === 3 ? null : { ...recordedReceipt.order.subject, id: id(4), label: { language, value } },
      };
    });
    return (
      <main className="min-h-screen min-w-0 bg-background p-4 sm:p-8">
        <EntitlementsPage
          page={{ kind: 'ready', data: { entitlements: rows, next: 'access-history-next' } }}
          locale={getLocale()}
        />
      </main>
    );
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(canvasElement.querySelectorAll('[data-entitlement-id]')).toHaveLength(5);
    await expect(canvas.getByText(m.entitlements_revoked())).toBeVisible();
    await expect(canvas.getByRole('heading', { name: m.entitlements_hidden_subject() })).toBeVisible();
    await expect(canvas.getAllByRole('link', { name: pageLink(2) })).toHaveLength(2);
  },
};

export const SimilarPurchases: Story = {
  beforeEach: prepareSimilarPurchases,
  play: compareSimilarPurchases,
  render: () => <PageStory visitor="Signed In" credentialMode="session" path="/entitlements" />,
};

// Isolate two revisions of one edition with identical visible ID prefixes and suffixes.
export const FixedRevisions: Story = {
  name: 'Distinguish fixed revisions of one edition',
  render: () => {
    const entitlements = [activeEntitlement, revokedEntitlement].map((record, index) => ({
      ...record,
      id: `019a2100-0000-7000-8000-00000000001${index}`,
      orderId: `019a2100-0000-7000-8000-00000000002${index}`,
      contentEdition: {
        ...fixedEditionTerms,
        benefit: {
          ...fixedEditionTerms.benefit,
          version: {
            revisionId: `019a2100-0000-7000-800${index}-000000000003`,
            sha256: (index === 0 ? 'a' : 'b').repeat(64),
          },
        },
      },
    }));
    return (
      <main className="min-h-screen min-w-0 bg-background p-4 sm:p-8">
        <EntitlementsPage page={{ kind: 'ready', data: { entitlements, next: null } }} locale={getLocale()} />
      </main>
    );
  },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    for (const revision of ['019a…0…000003', '019a…1…000003']) {
      const reference = canvas.getByText(revision);
      await expect(within(reference.closest('li')!).getByRole('link').getAttribute('aria-label')).toContain(revision);
    }
  },
};

export const OlderIssues: Story = {
  name: 'Find a purchase in a monthly series',
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" prepareFixture={showIssues} path="/entitlements" />
  ),
};
