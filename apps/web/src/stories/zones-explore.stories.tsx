import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { getLocale } from '../paraglide/runtime.js';
import { exploreZonePreviewPath } from '../kernel/fake/zone-explore';
import { PageStory, pageReady } from './page';

const meta = {
  title: 'Community/Zones/Explore',
  id: 'pages-community-zones-explore',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component: 'The routed Explore Zone with the existing fictional Books catalogue and its local cover artwork.',
      },
    },
  },
  render: () => {
    const note = pickText(
      {
        en: 'Storybook sample · Fictional works from the Books catalogue fixture',
        'zh-Hant': '範例書目 · 作品與封面取自虛構書籍目錄',
        'zh-Hans': '示例书目 · 作品与封面取自虚构书籍目录',
      },
      getLocale(),
    );
    return (
      <>
        <p
          role="note"
          data-story-fixture="books"
          lang={note.lang ?? undefined}
          className="bg-muted px-4 py-1.5 text-center text-xs text-muted-foreground"
        >
          {note.text}
        </p>
        <PageStory visitor="Signed Out" path={exploreZonePreviewPath} previewNewTabs />
      </>
    );
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function visibleBooks(canvas: HTMLElement, count: number) {
  return waitFor(() => {
    const shelf = canvas.querySelector<HTMLElement>('[aria-labelledby="books-title"]');
    if (!shelf) throw new Error('Missing book shelf');
    const list = within(shelf).getByRole('list');
    expect(within(list).getAllByRole('link')).toHaveLength(count);
    return within(list);
  });
}

export const Home: Story = {
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const scope = within(canvasElement);
    await visibleBooks(canvasElement, 4);
    await expect(scope.getByText(/^(Storybook sample|範例書目|示例书目) ·/)).toHaveAttribute('role', 'note');
    expect(canvasElement.querySelector('[data-zone-page] form')).toBeNull();
  },
};

export const BrowseBooks: Story = {
  play: async ({ canvasElement }) => {
    await pageReady({ canvasElement });
    const scope = within(canvasElement);
    const home = '/' + getLocale() + exploreZonePreviewPath;
    const follow = async (selector: string) => {
      const link = await waitFor(() => {
        const link = canvasElement.querySelector<HTMLAnchorElement>(selector);
        if (!link) throw new Error('Missing Explore link ' + selector);
        return link;
      });
      await userEvent.click(link);
    };
    const memberPaths = (list: Awaited<ReturnType<typeof visibleBooks>>) =>
      list.getAllByRole<HTMLAnchorElement>('link').map((link) => link.pathname);
    const first = new Set(memberPaths(await visibleBooks(canvasElement, 4)));
    await follow('[aria-labelledby="books-title"] a[href*="?cursor="]');
    await waitFor(async () => {
      const following = memberPaths(await visibleBooks(canvasElement, 4));
      expect(following.every((path) => !first.has(path))).toBe(true);
    });
    await follow('[aria-labelledby="section-works"] a[href="' + home + '/works"]');
    const list = await visibleBooks(canvasElement, 8);
    await userEvent.click(list.getByRole('link', { name: /A Garden for the Rain/ }));
    await expect(await scope.findByRole('heading', { level: 1, name: 'A Garden for the Rain' })).toBeVisible();
    await follow('[data-zone-shell] header a[href="' + home + '/works"]');
    await visibleBooks(canvasElement, 8);
    await follow('[data-zone-shell] nav a[href="' + home + '/communities"]');
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-zone-page] a[href="/' + getLocale() + '/search"]')).toBeVisible(),
    );
    await follow('[data-zone-shell] nav a[href="' + home + '"]');
    await visibleBooks(canvasElement, 4);
  },
};
