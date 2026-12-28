import type { Meta, StoryObj } from '@storybook/react-vite';
import { menu, reviseSupper } from '../../../kernel/fake/recipe-supper';
import accounts from '../../../kernel/recorded/accounts.json';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { PageStory } from '../../page';

function Supper({
  dish = 'soup',
  revised = false,
  guest = false,
}: {
  dish?: 'soup' | 'tart';
  revised?: boolean;
  guest?: boolean;
}) {
  const item = menu[dish];
  return (
    <PageStory
      path={subjectHref({ id: item.id, label: item.labels.en! }, getLocale()).href + '/recipe'}
      accountId={guest ? undefined : accounts.accounts[0]!.id}
      visitor={guest ? 'Signed Out' : 'Signed In'}
      credentialMode={guest ? 'anonymous' : 'session'}
      {...(revised && { prepareFixture: reviseSupper })}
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
export const RevisedSoup: Story = { args: { revised: true } };
export const GuestSoup: Story = { args: { guest: true } };
