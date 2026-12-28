import type { Meta, StoryObj } from '@storybook/react-vite';
import { changeSupperDuringRead, menu, reviseSupper } from '../../../kernel/fake/recipe-supper';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function Supper({
  dish = 'soup',
  revised = false,
  guest = false,
}: {
  dish?: 'soup' | 'tart' | 'stew';
  revised?: boolean | 'during';
  guest?: boolean;
}) {
  const item = menu[dish];
  return (
    <PageStory
      path={subjectHref({ id: item.id, label: item.labels.en! }, getLocale()).href + '/recipe'}
      accountId={guest ? undefined : accounts.accounts[0]!.id}
      visitor={guest ? 'Signed Out' : 'Signed In'}
      credentialMode={guest ? 'anonymous' : 'session'}
      {...(revised && { prepareFixture: revised === 'during' ? changeSupperDuringRead : reviseSupper })}
    />
  );
}
const meta = {
  title: 'Catalogue/Recipes/Cooking two dishes',
  id: 'pages-catalogue-recipe-supper',
  component: Supper,
  parameters: { layout: 'fullscreen' },
} satisfies Meta<typeof Supper>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Soup: Story = {};
export const Tart: Story = { args: { dish: 'tart' } };
export const MarketStew: Story = {
  args: { dish: 'stew' },
  parameters: {
    docs: {
      description: {
        story:
          'Read past an empty ingredient page to find the thyme. The expanded checklist and shopping list keep the warning without a disclosed total.',
      },
    },
  },
};
export const CountedStew: Story = {
  args: { dish: 'stew', revised: true },
  parameters: {
    docs: {
      description: {
        story: 'A single terminal page supplies all thirteen ingredients and an exact count for this reading.',
      },
    },
  },
};
export const ChangedStew: Story = {
  args: { dish: 'stew', revised: 'during' },
  parameters: {
    docs: {
      description: {
        story: 'The recipe changes while reading the second page. Reload it to start a fresh checklist.',
      },
    },
  },
};
export const RevisedSoup: Story = { args: { revised: true } };
export const GuestSoup: Story = { args: { guest: true } };
