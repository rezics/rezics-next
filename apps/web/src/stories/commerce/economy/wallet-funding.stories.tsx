import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useId, useRef, useState } from 'react';
import { expect, fn, userEvent, within } from 'storybook/test';
import { economyAmountInput, formatEconomyAmount } from '../../../economy/amount';
import type { FundingCommand } from '../../../economy/commands';
import { EconomyFrame } from '../../../economy/frame';
import { WalletFunding } from '../../../economy/wallet-funding';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';

const asset = { id: 'TEST-CREDIT', scale: 2, available: '2500' };
const intentId = '4'.repeat(64);
const transactionId = '80000000-0000-4000-8000-000000000012';
const depositAmount = '9223372036854775807';
const recordCommand = () => fn((_command: FundingCommand) => {});

function FundingStory({ reopened, submitted }: { reopened?: boolean; submitted: ReturnType<typeof recordCommand> }) {
  const [client] = useState(() => new QueryClient());
  const subject = useId();
  const locale = getLocale();
  const [request, openIntent] = useState(reopened ? intentId : undefined);
  const [command, setCommand] = useState<FundingCommand | null>(null);
  const reads = useRef(0);
  return (
    <QueryClientProvider client={client}>
      <EconomyFrame current="wallet" locale={locale}>
        <WalletFunding
          subject={subject}
          locale={locale}
          asset={asset}
          intentId={request}
          canSubmit
          submit={async (next) => {
            submitted(next);
            setCommand(next);
            return command ? { kind: 'accepted', id: intentId } : { kind: 'uncertain' };
          }}
          readIntent={async (id) => {
            if (id !== intentId) return { kind: 'missing' };
            const confirmed = reopened || reads.current++ > 0;
            return {
              kind: 'found',
              intent: {
                intentId,
                assetId: asset.id,
                direction: command?.direction ?? 'withdrawal',
                amount: command?.amount ?? '125',
                phase: confirmed ? 'confirmed' : 'submitted',
                reversedAmount: '0',
                transactionId: confirmed ? transactionId : null,
              },
            };
          }}
          openIntent={openIntent}
          newIntentHref={`/${locale}/economy/wallet#wallet-funding`}
          onSettled={() => {}}
        />
      </EconomyFrame>
    </QueryClientProvider>
  );
}

const meta = {
  title: 'Commerce/Economy/Wallet Test Funding',
  id: 'economy-wallet-test-funding',
  component: FundingStory,
  args: { submitted: recordCommand() },
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof FundingStory>;
export default meta;
type Story = StoryObj<typeof meta>;

export const DepositReviewAndRetry: Story = {
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    const amount = canvas.getByRole('textbox', { name: m.economy_wallet_transfer_amount({ asset: asset.id }) });
    const review = canvas.getByRole('button', { name: m.economy_funding_review() });
    await userEvent.type(amount, economyAmountInput(getLocale(), depositAmount, 2) + '0');
    await expect(amount).toHaveAccessibleDescription(
      m.economy_amount_invalid({ example: economyAmountInput(getLocale(), '1', 2) }),
    );
    await expect(review).toBeDisabled();
    await userEvent.keyboard('{Backspace}');
    await userEvent.click(review);
    await expect(canvas.getByRole('heading', { name: m.economy_funding_review() })).toHaveFocus();
    await expect(canvas.getByText(formatEconomyAmount(getLocale(), depositAmount, 2))).toBeVisible();
    await expect(args.submitted).not.toHaveBeenCalled();

    await userEvent.click(canvas.getByRole('button', { name: m.economy_funding_confirm() }));
    await expect(await canvas.findByRole('alert')).toHaveTextContent(m.economy_command_uncertain());
    await userEvent.click(canvas.getByRole('button', { name: m.economy_retry() }));
    await expect(args.submitted).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        kind: 'test-funding',
        assetId: asset.id,
        direction: 'deposit',
        amount: depositAmount,
        key: expect.any(String),
      }),
    );
    await expect(args.submitted).toHaveBeenNthCalledWith(2, args.submitted.mock.calls[0]?.[0]);

    await expect(await canvas.findByText(m.economy_funding_submitted())).toBeVisible();
    await expect(canvas.queryByRole('link', { name: m.economy_funding_receipt() })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.economy_funding_check() })).toBeNull();
    await expect(await canvas.findByText(m.economy_funding_confirmed(), {}, { timeout: 8000 })).toBeVisible();
    await expect(args.submitted).toHaveBeenCalledTimes(2);
    await expect(canvas.getByRole('link', { name: m.economy_funding_receipt() })).toHaveAttribute(
      'href',
      `/${getLocale()}/economy/wallet?asset=TEST-CREDIT&transaction=${transactionId}#wallet-statement`,
    );
  },
};

export const ReviewWithdrawal: Story = {
  args: { submitted: recordCommand() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(canvas.getByRole('combobox', { name: m.economy_funding_direction() }));
    const options = await within(canvasElement.ownerDocument.body).findByRole('listbox');
    await userEvent.click(within(options).getByRole('option', { name: m.economy_withdrawal() }));
    const amount = canvas.getByRole('textbox', { name: m.economy_wallet_transfer_amount({ asset: asset.id }) });
    await userEvent.type(amount, economyAmountInput(getLocale(), '2501', 2));
    const review = canvas.getByRole('button', { name: m.economy_funding_review() });
    await expect(review).toBeDisabled();
    await expect(amount).toHaveAccessibleDescription(m.economy_funding_insufficient());
    await userEvent.clear(amount);
    await userEvent.type(amount, economyAmountInput(getLocale(), '2500', 2));
    await userEvent.click(review);
    await expect(canvas.getByText(m.economy_available())).toBeVisible();
    await expect(args.submitted).not.toHaveBeenCalled();
  },
};

export const ReopenWithdrawalReceipt: Story = {
  args: { reopened: true, submitted: recordCommand() },
  play: async ({ args, canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(await canvas.findByText(m.economy_funding_confirmed())).toBeVisible();
    await expect(canvas.getByText(m.economy_withdrawal())).toBeVisible();
    await expect(canvas.getByText(shortenIdentifier(intentId))).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.economy_funding_receipt() })).toBeVisible();
    await expect(args.submitted).not.toHaveBeenCalled();
  },
};
