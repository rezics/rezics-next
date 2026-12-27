import { preparePurchasedReader } from '../entitlements/purchased-reader';
import { prepareCredit, visitCredit } from '../../account/profile/credit-visit';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { m } from '../../../paraglide/messages.js';
import { PageStory, exposureStory, pagePaths, pageReady, offerCjkReady, offerPageReady } from '../../page';
import type { AcquisitionProblem, OfferIntent } from '../../../checkout/offer-recovery';
import { acquisitionProblems, setMappedOrderStory, setReceiptMoneyStory } from '../../../kernel/fake/checkout';
import { localizeHref } from '../../../paraglide/runtime.js';
import { problem, problemResponse } from '../../../media/kernel';
import { delistedCreatorOfferFixture } from '../../../kernel/fake/creator-offers';
import { postSubjectOffer, subjectOfferFixture } from '../../../kernel/fake/subject-offers';
import longOffer from '../../../kernel/recorded/offer-cjk.json';

const meta = {
  title: 'Commerce/Offers/Offer Review',
  id: 'pages-commerce-offer',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// The server shows the decision before the current visitor and order.create admission resolve.
// A change of viewer can replace the button, so always operate on the live decision.
async function readyToBuy(view: ReturnType<typeof within>) {
  return waitFor(async () => {
    const buy = view.getByRole('button', { name: m.offer_buy() });
    await expect(buy).toBeVisible();
    await expect(buy).toBeEnabled();
    await expect(buy).not.toHaveStyle({ pointerEvents: 'none' });
    return buy;
  });
}

async function reviewOffer(context: { canvasElement: HTMLElement }, verify = offerPageReady) {
  const view = within(await within(context.canvasElement).findByRole('main'));
  const buy = await readyToBuy(view);
  await verify(context);

  const terms = view.getByRole('heading', { name: m.benefit_heading() });
  await expect(Boolean(terms.compareDocumentPosition(buy) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  return view;
}

export const PostRevisions: Story = {
  render: () => (
    <PageStory prepareFixture={prepareCredit} visitor="Signed In" path={`/offers/${postSubjectOffer.id}`} />
  ),
  async play({ canvasElement }) {
    const view = within(canvasElement);
    await expect(await view.findByRole('heading', { name: m.benefit_post_heading() })).toBeVisible();
    await readyToBuy(view);
    await expect(view.queryByText(m.benefit_fixed_version())).toBeNull();
    await visitCredit(canvasElement);
    await readyToBuy(view);
  },
};
const buyer = () => <PageStory prepareFixture={prepareCredit} visitor="Signed In" path={pagePaths.offer} />;
export const SignedIn: Story = {
  name: 'Buyer',
  async play(context) {
    await reviewOffer(context);
  },
  render: buyer,
};

// Keep the active offer and the other terms intact. Each missing fact alone must block Buy.
function incompleteOffer(field: 'moneyUnit' | 'taxBehavior' | 'contentEdition'): Story {
  const path = `/v1/offers/${subjectOfferFixture.id}`;
  let requests: string[];
  return {
    beforeEach() {
      requests = [];
      const previous = window.fetch;
      const fixture = (async (input, init) => {
        const url = new URL(input instanceof Request ? input.url : String(input), location.href);
        const detail = url.origin === storyKernelOrigin && url.pathname === path;
        if (!detail && !(url.origin === location.origin && url.pathname === '/checkout')) return previous(input, init);
        const request = new Request(input, init);
        requests.push(`${request.method} ${url.pathname}`);
        if (!detail || request.method !== 'GET') return new Response(null, { status: 405 });
        const response = await previous(input, init);
        if (!response.ok) return response;
        const { offer } = (await response.json()) as { offer: typeof subjectOfferFixture };
        return Response.json({ offer: { ...offer, [field]: null } });
      }) as typeof window.fetch;
      window.fetch = fixture;
      return () => {
        if (window.fetch === fixture) window.fetch = previous;
      };
    },
    render: buyer,
    async play({ canvasElement }) {
      const main = await within(canvasElement).findByRole('main');
      const view = within(main);
      await expect(await view.findByText(m.rw_buyer_missing_terms())).toBeVisible();
      await expect(view.getByRole('button', { name: m.offer_buy() })).toBeDisabled();
      await expect(view.queryByRole('button', { name: m.offer_retry() })).toBeNull();
      const terms = view.queryByRole('heading', { name: m.benefit_heading() });
      if (field === 'contentEdition') await expect(terms).toBeNull();
      else await expect(terms).toBeVisible();
      if (field === 'taxBehavior') await expect(view.getByText(m.commerce_tax_unknown())).toBeVisible();
      if (field === 'moneyUnit') {
        const { unitAmountMinor, currency } = subjectOfferFixture;
        await expect(
          view.getByText(
            m.money_raw_minor_unknown_unit({
              amount: String(unitAmountMinor),
              currency: currency.toUpperCase(),
            }),
          ),
        ).toBeVisible();
      }
      await expect(requests).toEqual([`GET ${path}`]);
    },
  };
}
export const UnknownPriceUnit: Story = incompleteOffer('moneyUnit');
export const UnknownTaxBasis: Story = incompleteOffer('taxBehavior');
export const UnknownBenefit: Story = incompleteOffer('contentEdition');

export const SignedOut: Story = {
  name: 'Signed out',
  async play(context) {
    const view = await reviewOffer(context);
    await expect(view.getByRole('link', { name: /Mira Okabe.*@mira/ })).toHaveAttribute('href', localizeHref('/@mira'));
  },
  render: () => <PageStory prepareFixture={prepareCredit} visitor="Signed Out" path={pagePaths['offer']} />,
};
export const LongCjkTitle: Story = {
  name: 'Long CJK Title',
  play: async (context) => {
    const view = await reviewOffer(context, offerCjkReady);
    const opener = view.queryByRole('button', { name: m.offer_full_titles() });
    if (!opener) {
      const title = view.getByText(longOffer.offer.title, { exact: false });
      await expect(title.scrollHeight).toBeLessThanOrEqual(title.clientHeight + 1);
      return;
    }
    opener.focus();
    await userEvent.keyboard('{Enter}');
    const titles = await view.findByRole('dialog', { name: m.offer_full_titles() });
    await expect(within(titles).getByText(longOffer.offer.title, { exact: false })).toBeVisible();
    const close = within(titles).getByRole('button', { name: m.library_destination_close() });
    await expect(close).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(opener).toHaveFocus());
    // Exercise the same native cancel event as Escape. An untrusted key cannot dismiss a modal.
    await userEvent.keyboard('{Enter}');
    const reopened = await view.findByRole('dialog', { name: m.offer_full_titles() });
    (reopened as HTMLDialogElement).requestClose();
    await waitFor(() => expect(opener).toHaveFocus());
    await expect(view.getByRole('button', { name: m.offer_buy() })).toBeEnabled();
  },
  render: () => <PageStory prepareFixture={prepareCredit} visitor="Signed In" path={pagePaths['offer-cjk']} />,
};
export const Delisted: Story = {
  name: 'Withdrawn before review',
  render: () => <PageStory visitor="Signed In" path={`/offers/${delistedCreatorOfferFixture.id}`} />,
  async play({ canvasElement }) {
    const view = within(await within(canvasElement).findByRole('main'));
    await expect(await view.findByRole('heading', { name: m.not_found_heading() })).toBeVisible();
    await expect(view.queryByText(delistedCreatorOfferFixture.title)).toBeNull();
    await expect(view.queryByRole('heading', { name: m.benefit_heading() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.offer_buy() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.status_retry() })).toBeNull();
  },
};
export const KernelUnavailable: Story = {
  name: 'Kernel unavailable',
  tags: ['!dev'],
  play: async ({ canvasElement }) => {
    const originalFetch = window.fetch;
    window.fetch = (async (input: Parameters<typeof window.fetch>[0], init?: Parameters<typeof window.fetch>[1]) => {
      const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      const url = new URL(target, window.location.href);
      const method = init?.method ?? (typeof input === 'string' || input instanceof URL ? 'GET' : input.method);
      if (url.pathname === '/checkout' && method === 'POST') return new Response(null, { status: 503 });
      return originalFetch(input, init);
    }) as typeof window.fetch;
    try {
      const main = await within(canvasElement).findByRole('main');
      const view = within(main);
      const buy = await readyToBuy(view);
      await userEvent.click(buy);
      await view.findByText(m.offer_retry_note());
      await view.findByRole('button', { name: m.offer_retry() });
    } finally {
      window.fetch = originalFetch;
    }
  },
  render: buyer,
};
export const ExposureOpen: Story = { ...exposureStory(pagePaths.offer), render: buyer };
export const ExposureClosed: Story = exposureStory(pagePaths.offer, true);

function reviewedConflict(code: 'offer_revision_conflict' | 'offer_unavailable'): Story {
  const withdrawn = code === 'offer_unavailable';
  return {
    tags: ['interaction'],
    render: buyer,
    async play(context) {
      const originalFetch = window.fetch;
      const attempts: Pick<OfferIntent, 'offerId' | 'expectedOfferRevision'>[] = [];
      window.fetch = (async (input, init) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? (typeof input === 'string' || input instanceof URL ? 'GET' : input.method);
        if (new URL(target, window.location.href).pathname === '/checkout' && method === 'POST') {
          const { offerId, expectedOfferRevision } = (await new Request(input, init).json()) as OfferIntent;
          attempts.push({ offerId, expectedOfferRevision });
          return problemResponse(problem(409, code, withdrawn ? 'Offer Unavailable' : 'Offer Terms Changed'));
        }
        return originalFetch(input, init);
      }) as typeof window.fetch;
      try {
        const view = await reviewOffer(context);
        view.getByRole('button', { name: m.offer_buy() }).focus();
        await userEvent.keyboard('{Enter}');
        const message = await view.findByText(withdrawn ? m.offer_unavailable() : m.offer_terms_changed());
        await expect(message.closest('[role="status"]')).toHaveFocus();
        await expect(view.queryByRole('button', { name: m.offer_retry() })).toBeNull();
        if (withdrawn) {
          await expect(view.getByRole('heading', { name: subjectOfferFixture.title })).toBeVisible();
          await expect(view.getByRole('heading', { name: m.benefit_heading() })).toBeVisible();
          await expect(view.getByRole('button', { name: m.offer_buy() })).toBeDisabled();
          await expect(view.queryByRole('button', { name: m.offer_review_terms() })).toBeNull();
        } else {
          const decision = within(view.getByRole('region', { name: m.offer_previously_reviewed_price() }));
          const revision = m.offer_terms_revision({ revision: String(subjectOfferFixture.revision) });
          await expect(decision.getByText(revision)).toBeVisible();
          await userEvent.tab();
          const review = decision.getByRole('button', { name: m.offer_review_terms() });
          await expect(review).toHaveFocus();
          await expect(review).toBeEnabled();
          await expect(view.queryByRole('button', { name: m.offer_buy() })).toBeNull();
        }
        await expect(attempts).toEqual([
          { offerId: subjectOfferFixture.id, expectedOfferRevision: subjectOfferFixture.revision },
        ]);
      } finally {
        window.fetch = originalFetch;
      }
    },
  };
}

export const TermsChanged: Story = {
  ...reviewedConflict('offer_revision_conflict'),
  name: 'Terms changed after review',
};
export const WithdrawnAfterReview: Story = {
  ...reviewedConflict('offer_unavailable'),
  name: 'Withdrawn after review',
};

export const MappedFixedEdition: Story = {
  name: 'Review the Fixed Edition Promise',
  tags: ['interaction'],
  render: buyer,
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: m.benefit_heading() });
    await canvas.findByText('CC-BY-SA-4.0');
    await expect(canvas.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
    const buy = await readyToBuy(canvas);
    const decision = within(buy.closest('section')!);
    await expect(decision.getByText(m.offer_price())).toBeVisible();
    await expect(canvas.getByText(m.benefit_acquisition())).toBeVisible();
    await expect(canvas.getByText(m.benefit_fixed_version())).toBeVisible();
    const terms = canvas.getByRole('heading', { name: m.benefit_heading() });
    await expect(Boolean(terms.compareDocumentPosition(buy) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
    const amounts = decision.getByText(m.subject_choice_money_references(), { selector: 'summary' });
    buy.focus();
    await userEvent.tab();
    await expect(amounts).toHaveFocus();
    await userEvent.click(amounts);
    await expect(amounts.closest('details')).toHaveAttribute('open');
    await userEvent.click(amounts);
    await expect(amounts.closest('details')).not.toHaveAttribute('open');
    await userEvent.tab({ shift: true });
    await expect(buy).toHaveFocus();
  },
};

function recoveryStory(problem: AcquisitionProblem): Story {
  return {
    beforeEach() {
      if (problem.code === 'benefit_already_owned') {
        if (problem.entitlementId) return preparePurchasedReader();
        return;
      }
      setMappedOrderStory(true);
      setReceiptMoneyStory(true);
      return () => {
        setMappedOrderStory(false);
        setReceiptMoneyStory(false);
      };
    },
    render: buyer,
    async play({ canvasElement, step }) {
      const originalFetch = window.fetch;
      const starts: Pick<OfferIntent, 'offerId' | 'expectedOfferRevision'>[] = [];
      window.fetch = (async (input, init) => {
        const target = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
        const method = init?.method ?? (typeof input === 'string' || input instanceof URL ? 'GET' : input.method);
        if (new URL(target, window.location.href).pathname === '/checkout' && method === 'POST') {
          const { offerId, expectedOfferRevision } = (await new Request(input, init).json()) as OfferIntent;
          starts.push({ offerId, expectedOfferRevision });
          return Response.json(problem, { status: 409, headers: { 'content-type': 'application/problem+json' } });
        }
        return originalFetch(input, init);
      }) as typeof window.fetch;
      try {
        await step(
          'Offer recovery waits for genuine session and operation readiness then makes one checkout request and preserves exact own-record recovery and no second purchase',
          async () => {
            await pageReady({ canvasElement });
            const view = within(within(canvasElement).getByRole('main'));
            const buy = await readyToBuy(view);
            await expect(starts).toHaveLength(0);
            await userEvent.click(buy);
            const owned = problem.code === 'benefit_already_owned';
            await view.findByText(owned ? m.offer_already_owned() : m.offer_acquisition_pending());
            for (const [name, href] of [
              [m.offer_open_entitlement(), problem.entitlementId && '/entitlements/' + problem.entitlementId],
              [m.offer_open_order(), problem.orderId && '/orders/' + problem.orderId],
            ] as const) {
              if (href) await expect(view.getByRole('link', { name })).toHaveAttribute('href', localizeHref(href));
              else await expect(view.queryByRole('link', { name })).toBeNull();
            }
            await expect(view.queryByRole('button', { name: m.offer_buy() })).toBeNull();
            await expect(view.queryByRole('button', { name: m.offer_retry() })).toBeNull();
            await expect(view.queryByRole('button', { name: m.offer_review_terms() })).toBeNull();
            await expect(view.queryByRole('link', { name: m.benefit_open_reader() })).toBeNull();
            if (!problem.orderId && !problem.entitlementId)
              await expect(
                canvasElement.querySelector('main a[href*="/orders/"], main a[href*="/entitlements/"]'),
              ).toBeNull();
            await expect(starts).toEqual([
              { offerId: subjectOfferFixture.id, expectedOfferRevision: subjectOfferFixture.revision },
            ]);
          },
        );
      } finally {
        window.fetch = originalFetch;
      }
    },
  };
}

export const AlreadyOwned: Story = { ...recoveryStory(acquisitionProblems.owned), name: 'Already purchased' };
const { orderId: _order, entitlementId: _access, ...ownedWithoutLinks } = acquisitionProblems.owned;
export const OwnedWithoutLinks: Story = {
  ...recoveryStory(ownedWithoutLinks),
  name: 'Already purchased without access to private records',
};
export const AcquisitionPending: Story = {
  ...recoveryStory(acquisitionProblems.pending),
  name: 'Existing payment in progress',
};

const { orderId: _withheld, ...pendingWithoutRead } = acquisitionProblems.pending;
export const PendingWithoutOrderRead: Story = recoveryStory(pendingWithoutRead);
