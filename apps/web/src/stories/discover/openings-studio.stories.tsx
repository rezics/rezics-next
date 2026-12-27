import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within } from 'storybook/test';
import accounts from '../../kernel/recorded/accounts.json';
import { money } from '../../openings/shared';
import { m } from '../../paraglide/messages.js';
import { PageStory, pageReady } from '../page';
import { prepareOpenings } from './opening-fixture';

function visit(path: string) {
  return () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={accounts.accounts[0]!.id}
      path={path}
      prepareFixture={prepareOpenings}
    />
  );
}

const meta = {
  title: 'Discover/Openings/Planning studio',
  id: 'pages-discover-openings-studio',
  parameters: { layout: 'fullscreen', admitted: ['openings'] },
  render: visit('/openings?edit=studio'),
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

export const Cinema: Story = { name: 'Compare shared and separate screenings' };

const yuan = (minor: number) => money({ currency: 'CNY', exponent: 2 }, minor).replace(/\s+/gu, ' ');

export const DropOff: Story = {
  name: 'Six missed confirmations turn a surplus into a gap',
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    const budget = await main.findByRole('complementary', {}, { timeout: 15000 });
    await expect(budget).toHaveTextContent(yuan(60000));
    await userEvent.click(main.getByRole('button', { name: m.opening_lab_confirmed() + ' 104' }));
    await expect(budget).toHaveTextContent(m.opening_gap());
    await expect(budget).toHaveTextContent(yuan(12000));
    await expect(budget).toHaveTextContent(m.library_team_seats() + ' · 104');
    budget.scrollIntoView({ block: 'center' });
  },
};

export const ExplicitBid: Story = {
  name: 'A voluntary bid covers six missed confirmations',
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    await userEvent.click(
      await main.findByRole('button', { name: m.opening_lab_confirmed() + ' 104' }, { timeout: 15000 }),
    );
    const budget = main.getByRole('complementary');
    await expect(budget).toHaveTextContent(m.opening_gap());
    const first = m.opening_lab_group({ n: '1' });
    await userEvent.click(main.getByRole('button', { name: m.library_collection_edit() + ' · ' + first }));
    const bid = main.getByRole('spinbutton', { name: new RegExp(m.opening_lab_bid()) });
    await expect(bid).toHaveValue(null);
    // Twenty seats each contribute six above the posted price, below the existing ceiling of 160.
    await userEvent.type(bid, '126');
    await userEvent.click(main.getByRole('button', { name: m.editor_apply() }));
    await expect(budget).toHaveTextContent(m.opening_lab_extra());
    await expect(budget).toHaveTextContent(m.opening_net());
    await expect(budget).toHaveTextContent(yuan(0));
    budget.scrollIntoView({ block: 'center' });
  },
};

export const SeveralDates: Story = {
  name: 'Two funded dates and a night off',
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const main = within(within(canvasElement).getByRole('main'));
    // These two groups can each attend only one date. Flexible attendees still count once.
    for (const n of ['4', '5']) {
      const name = m.library_collection_edit() + ' · ' + m.opening_lab_group({ n });
      await userEvent.click(await main.findByRole('button', { name }, { timeout: 15000 }));
      const count = main.getByRole('spinbutton', { name: m.opening_lab_count() });
      await userEvent.clear(count);
      await userEvent.type(count, '80');
      await userEvent.click(main.getByRole('button', { name: m.editor_apply() }));
    }
    await userEvent.click(main.getByText(m.opening_lab_calendar()));
    const proposal = await main.findByRole('region', { name: m.opening_lab_calendar() });
    await expect(proposal).toHaveTextContent(m.opening_lab_calendar_open() + ' · 2 / 3');
    await expect(proposal).toHaveTextContent(m.library_team_seats() + ' · 210');
    await expect(proposal).toHaveTextContent(yuan(450000));
    await expect(proposal).toHaveTextContent(m.opening_lab_calendar_closed());
    proposal.scrollIntoView({ block: 'center' });
  },
};

export const ReviewSupply: Story = {
  name: 'Bring venue terms into the creation form',
  tags: ['!dev'],
  render: visit('/openings?edit=create'),
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('link', { name: m.opening_lab_launch() }));
    await userEvent.click(await page.findByRole('button', { name: m.opening_lab_hand() }, { timeout: 15000 }));
    const dialog = within(await within(canvasElement.ownerDocument.body).findByRole('alertdialog'));
    await userEvent.click(dialog.getByRole('button', { name: m.opening_lab_hand() }));
    const venue = await page.findByRole('textbox', { name: m.opening_venue() });
    await expect(venue).toHaveValue(m.opening_lab_harbour());
    await expect(page.queryByText(m.opening_lab_groups(), { exact: false })).not.toBeInTheDocument();
    venue.scrollIntoView({ block: 'center' });
  },
};
