import { createContext, useContext, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { SubjectPurchaseSlot, type SubjectPurchaseContext } from '../../../features/pages/subject-slots';
import { SubjectBuyButton } from '../../../checkout/subject-buy-button';
import { SubjectOffersView, SubjectOwnedBenefitsRegion } from '../../../checkout/subject-offers-region';
import { CurrentSubjectOffersRegion as SubjectOffersRegion } from '../../../routes/-subject-purchase';
import { formatMinorAmount } from '../../../checkout/money';
import {
  subjectOfferFixture,
  postSubjectOffer,
  prepareOfferCheck,
  offerCheckReads,
  unavailableOffersSubjectId,
  subjectOffersStoryPage,
  type SubjectPurchaseStoryState,
} from '../../../kernel/fake/subject-offers';
import { prepareBookShowcase } from '../../../kernel/fake/book-showcase';
import { bookSparse } from '../../../kernel/fixtures/book-showcase';
import { purchaseSubjectId } from '../../../kernel/fake/purchase-subject';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory, pagePaths, pageReady } from '../../page';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { sessionQuery } from '../../../session/query';
import { FeatureSlotsProvider } from '../../../shell/feature-slots';
import { setStoryRequestContext } from '../../../../.storybook/react-start';

const meta = {
  title: 'Commerce/Offers/Subject Purchase',
  id: 'pages-commerce-subject-purchase',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
const StoryState = createContext<SubjectPurchaseStoryState>('ready');
function PublicExample({ locale }: SubjectPurchaseContext) {
  const initial = useContext(StoryState);
  const [state, setState] = useState(initial);
  return (
    <SubjectOffersView
      page={subjectOffersStoryPage(state)}
      locale={locale}
      checked={initial !== state}
      onNext={() => setState('next-page')}
      onRetry={() => setState(state === 'preparing' ? 'empty' : 'ready')}
      {...(state === 'next-page' || state === 'cursor-error' ? { onRestart: () => setState('ready') } : {})}
    />
  );
}
/** Real shared mount seam and private export; only the public wire examples are constructed. */
function PurchaseStory({
  state = 'ready',
  signedIn = false,
  actualAdapter = false,
}: {
  state?: SubjectPurchaseStoryState;
  signedIn?: boolean;
  actualAdapter?: boolean;
}) {
  const [client] = useState(() => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(sessionQuery.queryKey, {
      state: signedIn ? 'signed-in' : 'signed-out',
      subject: signedIn ? 'constructed-story-buyer' : null,
      csrfToken: signedIn ? 'constructed-story-session' : null,
    });
    return queryClient;
  });
  const locale = getLocale();
  const subjectId = actualAdapter ? unavailableOffersSubjectId : subjectOfferFixture.targetSubjectId;
  setStoryRequestContext({
    visitor: signedIn ? 'Signed In' : 'Signed Out',
    url: `/${locale}/subjects/${subjectId}`,
  });
  return (
    <QueryClientProvider client={client}>
      <StoryState.Provider value={state}>
        <FeatureSlotsProvider
          subjectPurchase={{
            publicRegion: actualAdapter ? SubjectOffersRegion : PublicExample,
            privateRegion: SubjectOwnedBenefitsRegion,
          }}
        >
          <main className="min-h-screen min-w-0 bg-background p-4 sm:p-8">
            <header className="max-w-4xl min-w-0">
              <h1 className="text-2xl font-semibold">The Little Prince</h1>
              <SubjectPurchaseSlot context={{ subjectId, subjectType: 'schema:Book', locale }} />
            </header>
          </main>
        </FeatureSlotsProvider>
      </StoryState.Provider>
    </QueryClientProvider>
  );
}
export const SignedOut: Story = {
  render: () => <PurchaseStory />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    await expect(
      view.getByRole('link', { name: m.subject_purchase_review_offer({ title: subjectOfferFixture.title }) }),
    ).toHaveAttribute('href', `/${getLocale()}/offers/${subjectOfferFixture.id}`);
    await expect(view.queryByRole('link', { name: m.subject_purchase_records() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.subject_purchase_next() }));
    await expect(view.getByRole('button', { name: m.subject_purchase_restart() })).toBeVisible();
  },
};
export const SignedIn: Story = {
  render: () => <PurchaseStory signedIn />,
  play: async ({ canvasElement }) => {
    await expect(
      await within(canvasElement).findByRole('link', { name: m.subject_purchase_records() }),
    ).toHaveAttribute('href', `/${getLocale()}/entitlements`);
  },
};
export const Pending: Story = { render: () => <PurchaseStory state="pending" /> };
export const Empty: Story = { render: () => <PurchaseStory state="empty" /> };
export const Preparing: Story = { render: () => <PurchaseStory state="preparing" /> };
export const PartialPreparing: Story = { render: () => <PurchaseStory state="partial-preparing" /> };
export const DeniedSignedIn: Story = { render: () => <PurchaseStory state="denied" signedIn /> };
export const Unavailable: Story = { render: () => <PurchaseStory state="unavailable" /> };
export const CursorError: Story = { render: () => <PurchaseStory state="cursor-error" /> };
function prepareSparseBook() {
  const closeBook = prepareBookShowcase('sparse');
  const closeOffers = prepareOfferCheck(bookSparse.id);
  return () => {
    closeOffers();
    closeBook();
  };
}

export const SparseBook: Story = {
  name: 'A sparse book finishes with no active offers',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={subjectHref(bookSparse, getLocale()).href}
      prepareFixture={prepareSparseBook}
      ratingsFixture="subject-ratings-empty"
    />
  ),
  async play(context) {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await waitFor(() => expect(offerCheckReads()).toBe(2), { timeout: 6000 });
    await waitFor(() => expect(canvas.queryByText(m.subject_purchase_pending())).toBeNull());
    await expect(canvas.queryByRole('button', { name: m.subject_purchase_check() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.subject_purchase_native() })).toBeNull();
  },
};

const preparePaidBook = () => prepareOfferCheck(purchaseSubjectId);
export const CheckAgainInteraction: Story = {
  name: 'Interaction · Wait for the first confirmed edition offer',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={pagePaths.subject} prepareFixture={preparePaidBook} />,
  async play(context) {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await waitFor(() => expect(offerCheckReads()).toBe(2), { timeout: 6000 });
    await expect(canvas.queryByRole('button', { name: m.subject_purchase_check() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.subject_purchase_retry() })).toBeNull();
    await expect(canvas.queryByRole('link', { name: m.subject_purchase_native() })).toBeNull();
    const choices = await canvas.findByText(m.subject_purchase_heading(), { selector: 'summary' }, { timeout: 7500 });
    await userEvent.click(choices);
    const link = await canvas.findByRole('link', { name: m.subject_purchase_native() });
    await expect(link).toHaveAttribute('href', `/${getLocale()}/offers/${subjectOfferFixture.id}`);
    await expect(offerCheckReads()).toBe(3);
    await expect(canvas.queryByText(m.subject_purchase_pending())).toBeNull();
  },
};

async function inspectLongTitle({ canvasElement }: { canvasElement: HTMLElement }) {
  const page = subjectOffersStoryPage('long-title');
  if (page.kind !== 'ready') throw new Error('Expected illustrative offers');
  const offer = page.offers[0]!;
  const link = within(canvasElement).getByRole('link', {
    name: m.subject_purchase_review_offer({ title: offer.title }).trim(),
  });
  await expect(link).toHaveAttribute('href', `/${getLocale()}/offers/${offer.id}`);
  const row = link.closest('li')!;
  const title = within(row).getByRole('heading', { name: offer.title.trim() });
  await expect(title).toBeVisible();
  await expect(title.scrollHeight).toBeGreaterThan(title.clientHeight);
  await expect(row.scrollWidth).toBeLessThanOrEqual(row.clientWidth + 1);
  await expect(row).toHaveTextContent(
    formatMinorAmount(
      getLocale(),
      offer.currency,
      offer.unitAmountMinor,
      offer.moneyUnit,
      'summary-with-code',
    )!.replace(/\s+/g, ' '),
  );
  await expect(row).toHaveTextContent(offer.contentEdition!.source.licence);
  const details = row.querySelector('details')!;
  await expect(details).not.toHaveAttribute('open');
  await userEvent.click(within(row).getByText(m.commerce_full_title(), { exact: true }));
  await expect(details).toHaveAttribute('open');
  await expect(details.querySelector('p')).toHaveTextContent(offer.title.trim());
  await userEvent.click(within(row).getByText(m.commerce_full_title(), { exact: true }));
  await expect(details).not.toHaveAttribute('open');
  await expect(row.querySelector('[aria-pressed]')).toBeNull();
  const inspect = within(row).getByRole('button', {
    name: (name) => name.includes(m.subject_choice_inspect()) && name.includes(offer.id),
  });
  inspect.focus();
  await userEvent.keyboard('{Enter}');
  const heading = await within(canvasElement).findByRole('heading', { level: 2, name: offer.title.trim() });
  await expect(heading).toHaveFocus();
  const panel = within(heading.closest('section')!);
  const references = panel.getByText(m.creator_inspect_references_heading(), { selector: 'summary' });
  references.focus();
  await userEvent.keyboard('{Enter}');
  await expect(panel.getByText(offer.contentEdition!.benefit.version.sha256)).toBeVisible();
  await expect(panel.getByText(String(offer.unitAmountMinor), { selector: 'code' })).toBeVisible();
  await userEvent.keyboard('{Escape}');
  await expect(inspect).toHaveFocus();
}
export const LongTitle: Story = { render: () => <PurchaseStory state="long-title" />, play: inspectLongTitle };
export const SameTitle: Story = {
  name: 'Choose between a Post and a fixed edition with the same price',
  render: () => (
    <main className="mx-auto max-w-4xl p-4 sm:p-8">
      <SubjectOffersView
        locale={getLocale()}
        page={{ kind: 'ready', projectionState: 'ready', next: null, offers: [subjectOfferFixture, postSubjectOffer] }}
      />
    </main>
  ),
};

async function compareSecondOfferFirst(canvasElement: HTMLElement) {
  const view = within(canvasElement);
  const [first, second] = view.getAllByRole('button', { pressed: false });
  await userEvent.click(second!);
  const compare = view.getByRole('button', { name: m.subject_choice_compare() });
  await expect(compare).toBeDisabled();
  await userEvent.click(first!);
  await userEvent.click(compare);
  await expect(view.queryByRole('list', { name: m.subject_choice_selected_list() })).toBeNull();
  const region = within(await view.findByRole('region', { name: m.subject_choice_compare_heading() }));
  await expect(region.getByRole('heading', { name: m.subject_choice_compare_heading() })).toHaveFocus();
  return { view, first, second, compare, region };
}

export const CompareOffers: Story = {
  name: 'Compare two proposals for the same edition',
  tags: ['interaction'],
  render: () => (
    <main className="mx-auto max-w-4xl p-4 sm:p-8">
      <h1 className="text-2xl font-semibold">The Little Prince</h1>
      <SubjectOffersView
        locale={getLocale()}
        page={{
          kind: 'ready',
          projectionState: 'ready',
          next: null,
          offers: [
            subjectOfferFixture,
            {
              ...subjectOfferFixture,
              id: '0192f3a0-6c1e-7b2a-9d4e-000000000071',
              title: 'The Little Prince · Illustrated anniversary release',
              revision: 1,
              currency: 'eur',
              unitAmountMinor: 1150,
            },
          ],
        }}
      />
    </main>
  ),
  async play({ canvasElement }) {
    const { view, second, compare, region } = await compareSecondOfferFirst(canvasElement);
    await expect(region.getByText(m.subject_choice_same_edition())).toBeVisible();
    await expect(region.getAllByRole('article')[0]).toHaveTextContent('Illustrated anniversary release');
    await userEvent.click(view.getByRole('button', { name: m.subject_choice_edit() }));
    await expect(compare).toHaveFocus();
    await expect(view.getByRole('list', { name: m.subject_choice_selected_list() })).toBeVisible();
    await userEvent.click(view.getByRole('button', { name: m.subject_choice_clear() }));
    await expect(second).toHaveFocus();
    await expect(view.queryByRole('button', { name: m.subject_choice_compare() })).toBeNull();
    await userEvent.click(view.getByRole('button', { name: m.offer_buy() }));
    const panel = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(panel.getAllByRole('link').map((link) => link.getAttribute('href'))).toEqual([
      `/${getLocale()}/offers/${subjectOfferFixture.id}`,
      `/${getLocale()}/offers/0192f3a0-6c1e-7b2a-9d4e-000000000071`,
    ]);
  },
};

export const SameTitleReturnInteraction: Story = {
  ...SameTitle,
  name: 'Interaction · Remove the Post after returning to the same-title offers',
  tags: ['interaction', '!dev'],
  async play({ canvasElement }) {
    const { view, first, second, compare, region } = await compareSecondOfferFirst(canvasElement);
    const back = region.getByRole('button', {
      name: (name) => name.includes(m.subject_choice_return()) && name.includes(m.benefit_post_heading()),
    });
    back.focus();
    await userEvent.keyboard('{Enter}');
    await expect(second).toHaveFocus();

    const selected = within(view.getByRole('list', { name: m.subject_choice_selected_list() }));
    const checkChoice = async (toggle: HTMLElement, position: number, delivery: string) => {
      const row = toggle.closest('li')!;
      const item = selected.getAllByRole('listitem')[position - 1]!;
      for (const container of [row, item]) {
        const choice = within(container);
        await expect(
          choice.getByText((text) => text.includes(m.subject_choice_operand({ position })) && text.includes(delivery)),
        ).toBeVisible();
        await expect(
          choice.getByRole('button', {
            name: (name) => name.includes(m.subject_choice_remove({ position })) && name.includes(delivery),
          }),
        ).toBeVisible();
      }
    };
    await checkChoice(second!, 1, m.benefit_post_heading());
    await checkChoice(first!, 2, m.benefit_heading());
    await userEvent.keyboard('{Enter}');
    await expect(second).toHaveFocus();
    await expect(second).toHaveAccessibleName(expect.stringContaining(m.subject_choice_add()));
    await expect(second).toHaveAttribute('aria-pressed', 'false');
    await expect(first).toHaveAttribute('aria-pressed', 'true');
    await expect(compare).toBeDisabled();
    await expect(selected.getAllByRole('listitem')).toHaveLength(1);
    await checkChoice(first!, 1, m.benefit_heading());
  },
};

export const MappedPriceUnknown: Story = { render: () => <PurchaseStory state="mapped-price-unknown" signedIn /> };
export const UnknownMapping: Story = { render: () => <PurchaseStory state="unknown-mapping" /> };
export const ActualAdapterUnavailable: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The generated native adapter receives an explicit 503 from the illustrative kernel.local transport.',
      },
    },
  },
  render: () => <PurchaseStory actualAdapter signedIn />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const alert = await view.findByRole('alert');
    await expect(alert).toBeVisible();
    await expect(alert).toHaveTextContent(m.subject_purchase_unavailable());
    await expect(view.getByRole('button', { name: m.subject_purchase_retry() })).toBeEnabled();
    await expect(
      view.queryByRole('link', { name: m.subject_purchase_review_offer({ title: subjectOfferFixture.title }) }),
    ).toBeNull();
  },
};
export const SignedInLongTitle: Story = {
  render: () => <PurchaseStory state="long-title" signedIn />,
  play: inspectLongTitle,
};

const shop = { platform: 'Bookshop', url: 'https://books.example/item/42', market: 'France', itemId: '42' };
export const ExternalOnly: Story = {
  tags: ['interaction'],
  render: () => <SubjectBuyButton locale={getLocale()} channels={[shop]} offers={[]} />,
  async play({ canvasElement }) {
    const view = within(canvasElement);
    const page = within(canvasElement.ownerDocument.body);
    await expect(view.queryByRole('link')).toBeNull();
    for (const label of [m.offer_buy(), m.subject_purchase_channels()]) {
      const trigger = view.getByRole('button', { name: label });
      trigger.focus();
      await userEvent.keyboard('{Enter}');
      const link = await page.findByRole('link', { name: /Bookshop.*France.*books\.example/ });
      await expect(link).toHaveAttribute('href', shop.url);
      await expect(link).toHaveAttribute('rel', expect.stringContaining('noreferrer'));
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(trigger).toHaveFocus());
    }
  },
};

export const NativeAndExternal: Story = {
  tags: ['interaction'],
  render: () => <SubjectBuyButton locale={getLocale()} channels={[shop]} offers={[subjectOfferFixture]} />,
  async play({ canvasElement }) {
    const view = within(canvasElement);
    const href = `/${getLocale()}/offers/${subjectOfferFixture.id}`;
    await expect(view.getByRole('link', { name: m.subject_purchase_native() })).toHaveAttribute('href', href);
    await userEvent.click(view.getByRole('button', { name: m.subject_purchase_channels() }));
    const panel = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const choices = panel.getAllByRole('link');
    await expect(choices.map((link) => link.getAttribute('href'))).toEqual([href, shop.url]);
    await expect(choices[0]).toHaveTextContent('REZICS');
    await expect(choices[1]).toHaveTextContent('books.example');
  },
};
