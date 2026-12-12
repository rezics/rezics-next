import type { BuyerPaymentMethodList } from '@rezics/client';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';
import { preparePrivateRoute } from '../economy/private-route-fixture';

const meta = {
  title: 'Commerce/Payment Methods',
  id: 'pages-commerce-payment-methods',
  parameters: { layout: 'fullscreen', admitted: ['payment_method.list', 'payment_method.begin'] },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const buyer = '41f26116-7832-4bd0-a9f1-241dae3f7438';
const setupId = 'c7ccb817-c9d6-4abc-b4cc-30b0672bddc5';
const card = {
  id: '5d60fbfc-0069-43ca-b070-777a1878ee3a',
  state: 'ready',
  brand: 'mastercard',
  last4: '4444',
  expiryMonth: 9,
  expiryYear: 2030,
} as const;
const display = () => m.payment_methods_masked_card({ brand: 'Mastercard', last4: card.last4 });
const root = '/v1/paymentMethods';
const path = '/settings/payment-methods';

function fixture(initial: BuyerPaymentMethodList, denyResume = false) {
  return () => {
    let list = initial;
    let removalStarted = false;
    let startKey: string | null = null;
    return preparePrivateRoute(async (url, request) => {
      if (url === root && request.method === 'GET') return Response.json(list);
      if (url === root + '/' + card.id && request.method === 'DELETE') {
        if (!removalStarted) {
          removalStarted = true;
          list = {
            setup: null,
            methods: [
              { id: card.id, state: 'removing', brand: null, last4: null, expiryMonth: null, expiryYear: null },
            ],
          };
          return Response.json({}, { status: 503 });
        }
        list = { setup: null, methods: [] };
        return Response.json({ id: card.id, state: 'removed' });
      }
      if (url === root + '/setups' && request.method === 'POST') {
        const key = request.headers.get('idempotency-key');
        const body: unknown = await request.json();
        if (
          !key ||
          !body ||
          typeof body !== 'object' ||
          !('onSessionReuse' in body) ||
          body.onSessionReuse !== true ||
          (startKey && key !== startKey)
        )
          return Response.json({}, { status: 409 });
        if (!startKey) {
          startKey = key;
          return Response.json({}, { status: 503 });
        }
        list = { ...list, setup: { id: setupId, state: 'recovery_required' } };
        return Response.json({ ...list.setup, clientSecret: null, publishableKey: null });
      }
      if (url === root + '/setups/' + setupId + '/resume' && request.method === 'POST') {
        if (denyResume) return Response.json({ code: 'forbidden' }, { status: 403 });
        list = { methods: [card], setup: null };
        return Response.json({ id: setupId, state: 'succeeded', clientSecret: null, publishableKey: null });
      }
    });
  };
}

const saved = fixture({ methods: [card], setup: null });
const interrupted = fixture({ methods: [], setup: { id: setupId, state: 'pending' } });

export const SavedCards: Story = {
  render: () => <PageStory visitor="Signed In" accountId={buyer} path={path} prepareFixture={saved} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(display())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.payment_methods_back() })).toHaveAttribute(
      'href',
      `/${getLocale()}/settings#account`,
    );
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    const add = await canvas.findByRole('button', { name: m.payment_methods_add_title() });
    add.focus();
    await userEvent.keyboard('{Enter}');
    const consent = await canvas.findByRole('checkbox', { name: m.payment_methods_consent() });
    const start = canvas.getByRole('button', { name: m.payment_methods_continue() });
    await expect(start).toBeDisabled();
    await userEvent.click(consent);
    await userEvent.click(start);
    await expect(await canvas.findByText(m.payment_methods_start_failed())).toBeVisible();
    await userEvent.click(start);
    await expect(await canvas.findByText(m.payment_methods_recovery_required())).toBeVisible();
    await expect(canvas.queryByRole('checkbox')).toBeNull();
    await expect(canvasElement).not.toHaveTextContent(setupId);
    await userEvent.click(canvas.getByRole('button', { name: m.payment_methods_check_setup() }));
    await expect(await canvas.findByText(m.payment_methods_saved())).toBeVisible();
    await expect(canvas.queryByText(m.payment_methods_recovery_required())).toBeNull();
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.payment_methods_saved_title() })).toHaveFocus());
  },
};

export const InterruptedSetup: Story = {
  render: () => <PageStory visitor="Signed In" accountId={buyer} path={path} prepareFixture={interrupted} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.payment_methods_resume() }));
    await expect(await canvas.findByText(display())).toBeVisible();
    await expect(canvas.getByText(m.payment_methods_saved())).toBeVisible();
    await waitFor(() => expect(canvas.getByRole('heading', { name: m.payment_methods_saved_title() })).toHaveFocus());
  },
};

export const ConfirmAndRecoverRemoval: Story = {
  render: () => <PageStory visitor="Signed In" accountId={buyer} path={path} prepareFixture={saved} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const remove = await canvas.findByRole('button', { name: m.payment_methods_remove_named({ card: display() }) });
    await userEvent.click(remove);
    const confirm = within(await body.findByRole('alertdialog'));
    await expect(confirm.getByText(m.payment_methods_remove_confirm({ card: display() }))).toBeVisible();
    await userEvent.click(confirm.getByRole('button', { name: m.payment_methods_cancel() }));
    await waitFor(() => expect(body.queryByRole('alertdialog')).toBeNull());
    await expect(canvas.getByText(display())).toBeVisible();
    await userEvent.click(remove);
    await userEvent.click(
      within(await body.findByRole('alertdialog')).getByRole('button', { name: m.payment_methods_remove() }),
    );
    const retry = await canvas.findByRole('button', { name: m.payment_methods_retry_removal() });
    await expect(canvas.queryByText(display())).toBeNull();
    await userEvent.click(retry);
    await expect(await canvas.findByText(m.payment_methods_empty())).toBeVisible();
    await expect(canvas.getByText(m.payment_methods_removed())).toBeVisible();
  },
};

export const ReadOnly: Story = {
  parameters: { admitted: ['payment_method.list'] },
  render: () => <PageStory visitor="Signed In" accountId={buyer} path={path} prepareFixture={saved} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(display())).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.payment_methods_add_title() })).toBeNull();
    await expect(
      canvas.queryByRole('button', { name: m.payment_methods_remove_named({ card: display() }) }),
    ).toBeNull();
    await expect(canvasElement).not.toHaveTextContent(card.id);
  },
};

const revoked = fixture({ methods: [card], setup: { id: setupId, state: 'pending' } }, true);

export const AccessWithdrawn: Story = {
  render: () => <PageStory visitor="Signed In" accountId={buyer} path={path} prepareFixture={revoked} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const resume = await canvas.findByRole('button', { name: m.payment_methods_resume() });
    await expect(canvas.getByText(display())).toBeVisible();
    await userEvent.click(resume);
    await expect(await canvas.findByRole('heading', { name: m.not_found_heading() })).toBeVisible();
    await expect(canvas.queryByText(display())).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.payment_methods_resume() })).toBeNull();
  },
};
