import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useArgs } from 'storybook/preview-api';
import { expect, fn, userEvent, within, screen } from 'storybook/test';
import { CreatorPriceFields, type CreatorPriceIntent } from '../../../checkout/creator-offer-editor';
import { configuredPriceExample, creatorOfferFixture } from '../../../kernel/fake/creator-offers';
import { formatMinorAmount } from '../../../checkout/money';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory, pageReady } from '../../page';
import { SuppliedEditor } from './selected-edition';

type PriceArgs = CreatorPriceIntent & {
  disabled: boolean;
  onPriceChange: (intent: CreatorPriceIntent) => void;
};

const rules = configuredPriceExample.configuredSaleCurrencies;

const meta = {
  title: 'Commerce/Creator Offers/Offer Editor',
  id: 'pages-commerce-creator-offer-editor',
  render: (args) => <PriceExample {...args} />,
  args: { currency: '', text: '', disabled: false, onPriceChange: fn<PriceArgs['onPriceChange']>() },
  argTypes: {
    currency: {
      control: { type: 'select', labels: { '': 'No currency', usd: 'USD', eur: 'EUR' } },
      options: ['', ...rules.map((rule) => rule.currency)],
      description: 'Currency admitted by the illustrative selling configuration.',
    },
    text: { control: 'text', description: 'The amount as typed. Use the canvas currency field to also clear it.' },
    disabled: { control: 'boolean', description: 'Freeze editing while the offer form is resolving a request.' },
    onPriceChange: { control: false, description: 'Receives the next currency and amount from the canvas.' },
  },
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Edit a draft for Night Train with sample USD and EUR prices. Changing currency clears the amount. Publication is disabled in this example. The unselected route starts with the edition inventory and publication choices.',
      },
    },
  },
} satisfies Meta<PriceArgs>;
export default meta;
type Story = StoryObj<typeof meta>;

function PriceExample({ currency, text, disabled, onPriceChange }: PriceArgs) {
  const intent = { currency, text };
  return (
    <PatternStory>
      <div className="max-w-3xl space-y-6 p-5 sm:p-8">
        <form onSubmit={(event) => event.preventDefault()} className="space-y-6">
          <CreatorPriceFields
            rules={rules}
            intent={intent}
            disabled={disabled}
            onChange={onPriceChange}
            locale={getLocale()}
          />
        </form>
      </div>
    </PatternStory>
  );
}
export const SelectedEdition: Story = {
  name: 'Set a price for Night Train',
  parameters: { controls: { disable: true } },
  render: () => <SuppliedEditor />,
};

export const ActualRoute: Story = {
  name: 'Choose an edition to offer',
  parameters: { controls: { disable: true } },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={creatorOfferFixture.contentEdition!.creatorAccountId}
      path="/creator/offers/new"
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(await main.findByText(m.rw_creator_edition_choice())).toBeVisible();
    await expect(main.getByRole('link', { name: m.creator_editions_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/editions`,
    );
    await expect(main.getByRole('link', { name: m.creator_publish_edition() })).toHaveAttribute(
      'href',
      `/${getLocale()}/editions/new`,
    );
    await expect(main.queryByRole('button', { name: m.creator_create() })).toBeNull();
  },
};

export const PriceIntent: Story = {
  name: 'Compare price formats',
  render: function ControlledPrice() {
    const [args, updateArgs] = useArgs<PriceArgs>();
    return (
      <PriceExample
        {...args}
        onPriceChange={(next) => {
          args.onPriceChange(next);
          updateArgs(next);
        }}
      />
    );
  },
};

export const DisabledPriceFields: Story = {
  tags: ['!dev', 'interaction'],
  args: { currency: 'usd', text: '12.99', disabled: true },
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    await expect(view.getByRole('combobox', { name: m.creator_currency() })).toBeDisabled();
    await expect(view.getByRole('textbox', { name: m.creator_amount() })).toBeDisabled();
    await expect(view.getByRole('textbox', { name: m.creator_amount() })).toHaveValue('12.99');
    await expect(args.onPriceChange).not.toHaveBeenCalled();
  },
};

function PriceJourneyExample(args: PriceArgs) {
  const [intent, setIntent] = useState<CreatorPriceIntent>({ currency: args.currency, text: args.text });
  return (
    <PriceExample
      {...args}
      {...intent}
      onPriceChange={(next) => {
        args.onPriceChange(next);
        setIntent(next);
      }}
    />
  );
}

export const PriceIntentJourney: Story = {
  tags: ['interaction', '!dev'],
  // Vitest's portable canvas has no preview store to receive updateArgs.
  render: (args) => <PriceJourneyExample {...args} />,
  play: async ({ canvasElement, args }) => {
    const view = within(canvasElement);
    const currency = await view.findByRole('combobox', { name: m.creator_currency() });
    const amount = view.getByRole('textbox', { name: m.creator_amount() });
    await expect(amount).toBeDisabled();
    await userEvent.click(currency);
    await userEvent.click(await screen.findByRole('option', { name: 'USD' }));
    await expect(args.onPriceChange).toHaveBeenLastCalledWith({ currency: 'usd', text: '' });
    await userEvent.type(amount, '12.99');
    await expect(args.onPriceChange).toHaveBeenLastCalledWith({ currency: 'usd', text: '12.99' });
    const rule = rules[0]!;
    await expect(
      view.getByText(
        `${formatMinorAmount(getLocale(), 'usd', 1299, rule.unit, 'summary')} · USD · ${m.commerce_before_tax()}`,
      ),
    ).toBeVisible();
    currency.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    await expect(currency).toHaveTextContent('EUR');
    await expect(amount).toHaveValue('');
    await expect(args.onPriceChange).toHaveBeenLastCalledWith({ currency: 'eur', text: '' });
    await userEvent.type(amount, '12,99');
    await expect(amount).toHaveAttribute('aria-invalid', 'true');
    await expect(args.onPriceChange).toHaveBeenLastCalledWith({ currency: 'eur', text: '12,99' });
    await userEvent.clear(amount);
    await userEvent.type(amount, '12.99');
    await expect(
      view.getByText(
        `${formatMinorAmount(getLocale(), 'eur', 1299, rules[1]!.unit, 'summary')} · EUR · ${m.commerce_before_tax()}`,
      ),
    ).toBeVisible();
    await expect(args.onPriceChange).toHaveBeenLastCalledWith({ currency: 'eur', text: '12.99' });
  },
};
// Kept for links filed before Offer History became the owner of the list route.
export const ActualOwnedOffers: Story = {
  name: 'Archived Link to Offer History',
  parameters: { controls: { disable: true } },
  tags: ['!dev', '!test'],
  render: () => <PageStory visitor="Signed In" path="/creator/offers" />,
  play: pageReady,
};
