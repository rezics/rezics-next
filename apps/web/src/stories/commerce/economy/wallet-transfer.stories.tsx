import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import { walletStatementEntryHref } from '../../../economy/address';
import { economyAmountInput, formatEconomyAmount } from '../../../economy/amount';
import { prepareWalletTransferFixture, walletTransferFixture } from '../../../kernel/fake/economy-wallet';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Commerce/Economy/Wallet Transfer',
  id: 'pages-economy-wallet-transfer',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

const { asset, amount, recipient, senderId, transactionId } = walletTransferFixture;
const walletPath = `/economy/wallet?asset=${asset}`;
const prepareSender = prepareWalletTransferFixture('sender');
const prepareRecipient = prepareWalletTransferFixture('recipient');

export const SendAndRecoverReceipt: Story = {
  render: () => <PageStory visitor="Signed In" accountId={senderId} path={walletPath} prepareFixture={prepareSender} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const handle = await canvas.findByRole('textbox', { name: m.economy_wallet_recipient_handle() });
    const findRecipient = canvas.getByRole('button', { name: m.economy_wallet_find_recipient() });
    await userEvent.type(handle, '@unavailable-account');
    await userEvent.click(findRecipient);
    await expect(await canvas.findByText(m.economy_wallet_recipient_missing())).toBeVisible();

    await userEvent.clear(handle);
    await userEvent.type(handle, `@${recipient.handle}`);
    await userEvent.click(findRecipient);
    await expect(await canvas.findByText(`@${recipient.handle}`)).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_wallet_choose_recipient() }));
    const amountInput = canvas.getByRole('textbox', { name: m.economy_wallet_transfer_amount({ asset }) });
    await expect(amountInput).toHaveFocus();
    await userEvent.type(amountInput, '10000000000000000000');
    await userEvent.click(canvas.getByRole('button', { name: m.economy_wallet_review_transfer() }));
    await expect(
      canvas.getByText(m.economy_amount_invalid({ example: economyAmountInput(getLocale(), '1', 2) })),
    ).toBeVisible();

    await userEvent.clear(amountInput);
    await userEvent.type(amountInput, economyAmountInput(getLocale(), amount, 2));
    await userEvent.click(canvas.getByRole('button', { name: m.economy_wallet_review_transfer() }));
    await expect(canvas.getByRole('heading', { name: m.economy_wallet_review_transfer() })).toHaveFocus();
    await expect(canvas.getByText(formatEconomyAmount(getLocale(), amount, 2))).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_wallet_confirm_transfer() }));
    await expect(await canvas.findByText(m.economy_command_uncertain())).toBeVisible();
    await userEvent.click(canvas.getByRole('button', { name: m.economy_wallet_retry_transfer() }));

    const completed = await canvas.findByRole('region', { name: m.economy_wallet_transfer_completed() });
    const receipt = within(completed).getByRole('link', { name: m.economy_wallet_view_receipt() });
    await expect(receipt).toHaveAttribute('href', walletStatementEntryHref(getLocale(), asset, transactionId));
    await userEvent.click(receipt);
    const entry = await canvas.findByRole('listitem', { current: true });
    await expect(within(entry).getByText(formatEconomyAmount(getLocale(), `-${amount}`, 2))).toBeVisible();
  },
};

export const ReadIncomingReceipt: Story = {
  render: () => (
    <PageStory visitor="Signed In" accountId={recipient.id} path={walletPath} prepareFixture={prepareRecipient} />
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const receipt = await canvas.findByRole('link', { name: m.economy_wallet_view_receipt() });
    await expect(receipt).toHaveAttribute('href', walletStatementEntryHref(getLocale(), asset, transactionId));
    await expect(canvas.queryByRole('textbox', { name: m.economy_wallet_recipient_handle() })).toBeNull();
    await userEvent.click(receipt);
    const entry = await canvas.findByRole('listitem', { current: true });
    await expect(within(entry).getByText(shortenIdentifier(transactionId))).toBeVisible();
    await expect(within(entry).getByText('+' + formatEconomyAmount(getLocale(), amount, 2))).toBeVisible();
  },
};
