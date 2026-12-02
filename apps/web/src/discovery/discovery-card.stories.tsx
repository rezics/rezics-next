import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within } from 'storybook/test';
import { editions, staticEditionSections } from '../kernel/fake/zone-static-editions';
import recordedRealm from '../kernel/recorded/board-realm-realm.json';
import { initials } from '../threads/initials';
import { zoneRouteHref } from '../zones/visit';
import { DiscoveryCard, type DiscoveryCardProps } from './discovery-card';

const meta = {
  title: 'Discover/Directories/Discovery Card',
  id: 'discovery-directories-discovery-card',
  component: DiscoveryCard,
  argTypes: { layout: { control: false }, open: { control: false } },
  render: (args) =>
    args.layout === 'row' ? (
      <ul className="w-full max-w-xl">
        <DiscoveryCard {...args} />
      </ul>
    ) : (
      <div className="w-full max-w-md">
        <DiscoveryCard {...args} />
      </div>
    ),
} satisfies Meta<DiscoveryCardProps>;
export default meta;
type Story = StoryObj<typeof meta>;

const { realm } = recordedRealm;
const realmHref = `/en/realms/${realm.realmId}`;
const realmTitle = { text: realm.title, lang: 'en' };
const realmInitials = initials(realm.title);
const avatarMedia = '0192f3a0-6c1e-7b2a-a001-000000000001';

export const Realm: Story = {
  args: {
    layout: 'row',
    title: realmTitle,
    introduction: { text: realm.summary, lang: 'en' },
    href: realmHref,
    avatar: {
      initials: realmInitials,
      image: {
        media: avatarMedia,
        width: 320,
        height: 320,
        variants: [
          { format: 'webp', width: 160 },
          { format: 'webp', width: 320 },
        ],
        focalPoint: { x: 0.5, y: 0.5 },
      },
    },
  },
  play: async ({ canvasElement }) => {
    const row = within(within(canvasElement).getByRole('listitem'));
    await expect(row.getByRole('heading', { level: 3, name: realm.title })).toBeVisible();
    await expect(row.getByRole('link', { name: realm.title })).toHaveAttribute('href', realmHref);
    await expect(row.getByText(realm.summary)).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="media-image"]')).toHaveAttribute('data-state', 'image');
  },
};

export const RealmWithoutAvatar: Story = {
  args: {
    layout: 'row',
    title: realmTitle,
    href: realmHref,
    avatar: { initials: realmInitials, fallbackDataSlot: 'discovery-card-demo-initials' },
  },
  play: async ({ canvasElement }) => {
    const row = within(within(canvasElement).getByRole('listitem'));
    await expect(row.getByText(realmInitials)).toBeVisible();
    await expect(row.queryByText(realm.summary)).toBeNull();
    await expect(row.getByRole('link', { name: realm.title })).toHaveAttribute('href', realmHref);
  },
};

const book = editions.book;
const bookHref = zoneRouteHref('en', book.id);
const openLabel = 'Open Zone';
const sectionLabel = 'Sections';
const sectionLinks = staticEditionSections(book).map(({ route, title }) => ({
  text: title.en,
  href: zoneRouteHref('en', book.id, route),
  lang: 'en',
}));

export const Zone: Story = {
  args: {
    layout: 'tile',
    title: { text: book.name.en, lang: 'en' },
    introduction: { text: book.deck.en, lang: 'en' },
    open: { label: openLabel, link: <a href={bookHref} /> },
    sections: { label: sectionLabel, links: sectionLinks },
  },
  play: async ({ canvasElement }) => {
    const frame = within(canvasElement).getByRole('article', { name: book.name.en });
    const style = getComputedStyle(frame);
    await expect(style.boxShadow).toBe('none');
    await expect(style.borderWidth).toBe('0px');
    const tile = within(frame);
    await expect(tile.getByRole('heading', { name: book.name.en, level: 2 })).toHaveAttribute('lang', 'en');
    await expect(tile.getByRole('link', { name: `${openLabel} ${book.name.en}` })).toHaveAttribute('href', bookHref);
    await expect(tile.getByText(book.deck.en)).toBeVisible();
    const links = within(tile.getByRole('list', { name: sectionLabel }));
    for (const { text, href } of sectionLinks) {
      await expect(links.getByRole('link', { name: text })).toHaveAttribute('href', href);
    }
  },
};

export const ZoneWithoutIntroduction: Story = {
  args: {
    layout: 'tile',
    title: { text: editions.visualNovel.name.en, lang: 'en' },
    open: { label: openLabel, link: <a href={zoneRouteHref('en', editions.visualNovel.id)} /> },
  },
  play: async ({ canvasElement }) => {
    const name = editions.visualNovel.name.en;
    const tile = within(within(canvasElement).getByRole('article', { name }));
    await expect(tile.getByRole('link', { name: `${openLabel} ${name}` })).toBeVisible();
    await expect(tile.queryByRole('list', { name: sectionLabel })).toBeNull();
  },
};
