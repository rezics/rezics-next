import { currentList } from '../current-list';
import { setStoryRequestContext } from '../../../../.storybook/react-start';
import { sessionQuery } from '../../../session/query';
import {
  collectionCreationFixture,
  draftReader,
  replacementReader,
  refusedCreates,
} from './collection-creation-fixture';
import { reviewBooks } from '../../../kernel/fixtures/collection-showcase';
import { likeVisit } from '../../support/like-visit';
import book from '../../../kernel/recorded/subject-page.json';
import { libraryShortcuts, phoneLibrary, privateCollectionHref } from '../navigation';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { useQuery } from '@tanstack/react-query';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { completePendingCollectionCreate, setCollectionStoryMode } from '../../../kernel/fake/collection-page-stories';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory, PatternStory, libraryHeadingReady, pagePaths, pageReady, type PageStoryContext } from '../../page';
import { MineCollectionsPageView } from '../../../library/collections/directory/mine-collections-page';
import { readMineCollectionsPage } from '../../../library/collections/directory/mine-collections-route';
import { readLibraryPinsPage } from '../../../library/workspace/pins-read';
import collectionRecording from '../../../kernel/recorded/library-collection.json';
import collectionsRecording from '../../../kernel/recorded/library-collections.json';

const meta = {
  title: 'Library/Collections/My Collections',
  id: 'pages-library-collections',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

let creationVisit: PageStoryContext;
function captureCreationVisit(context: PageStoryContext) {
  creationVisit = context;
}

function render(
  mode: Parameters<typeof setCollectionStoryMode>[0],
  path: string = pagePaths['library-collections'],
  pins: Parameters<typeof setLibraryNavigationStoryState>[0] = {
    pinCount: 0,
    builtins: 'none',
    collectionCount: mode === 'none' ? 0 : mode === 'one' ? 1 : 3,
  },
) {
  setCollectionStoryMode(mode);
  setLibraryNavigationStoryState(pins);
  return (
    <PageStory
      visitor="Signed In"
      path={path}
      credentialMode="session"
      {...(path === '/collections/new' ? { onReady: captureCreationVisit } : {})}
    />
  );
}

async function collectionsReady(context: { canvasElement: HTMLElement }) {
  await libraryHeadingReady(context, m.library_collections_heading);
  const main = within(context.canvasElement).getByRole('main');
  await waitFor(() => expect(main.querySelector('[data-collections-list-region]')).toBeVisible());
  await openPinManager(context.canvasElement);
}

async function openPinManager(canvasElement: HTMLElement) {
  const manager = canvasElement.querySelector<HTMLDetailsElement>('[data-library-pin-manager] details');
  if (manager && !manager.open) await userEvent.click(manager.querySelector('summary')!);
}

function pinButtonName(target: string) {
  return m.library_pin_actions() + ' · ' + target;
}

async function pinMenu(trigger: HTMLElement) {
  const sheet = phoneLibrary() || window.matchMedia('(pointer: coarse)').matches;
  const menu = await within(trigger.ownerDocument.body).findByRole(sheet ? 'dialog' : 'menu', {
    name: sheet ? m.library_pin_actions() : trigger.getAttribute('aria-label')!,
  });
  return { menu, sheet };
}

async function choosePinAction(row: HTMLElement, label: string, target?: string) {
  const trigger = within(row).getByRole('button', { name: target ? pinButtonName(target) : m.library_pin_actions() });
  await userEvent.click(trigger);
  const { menu, sheet } = await pinMenu(trigger);
  await userEvent.click(await within(menu).findByRole(sheet ? 'button' : 'menuitem', { name: label }));
}

function collectionCard(main: HTMLElement, title: string, preview = false): HTMLElement {
  const heading = within(main).getByRole('heading', { level: 2, name: title });
  const card = heading.closest<HTMLElement>(preview ? '[data-collection-preview]' : '[data-collection-row]');
  if (!card) throw new globalThis.Error(`Missing Collection row: ${title}`);
  return card;
}

export const ManyCollections: Story = {
  name: 'Browse your reading lists',
  render: readingArchive,
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    await expect(within(main).getAllByRole('heading', { level: 2, name: 'Books I come back to' })).toHaveLength(2);
    await expect(within(collectionCard(main, 'To read this winter')).getByRole('heading', { level: 2 })).toBeVisible();
  },
};

export const NoCollections: Story = {
  name: 'Start your first collection',
  render: () => render('none'),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    const heading = main.getByRole('heading', { level: 2, name: m.library_collections_empty() });
    await expect(heading).toBeVisible();
    await expect(await main.findByText(m.library_collections_start())).toBeVisible();
    await expect(main.queryByRole('group', { name: m.library_layout() })).toBeNull();
    const create = main.getByRole('link', { name: m.library_collection_new() });
    await expect(create).toBeVisible();
    await expect(heading.closest('[data-slot="empty-state"]')).toContainElement(create);
    await expect(create.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(create).toHaveAttribute('href', `/${getLocale()}/collections/new`);
  },
};

export const NewCollection: Story = {
  name: 'New collection form',
  render: () => render('one', '/collections/new'),
  play: async (context) => {
    const { title } = await creationReady(context);
    await expect(title).toHaveValue('');
  },
};

export const OneCollection: Story = {
  name: 'One collection',
  render: () => render('one'),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    await expect(within(collectionCard(main, 'To read this winter')).getByRole('heading', { level: 2 })).toBeVisible();
  },
};

function renderLikes(discussions = false) {
  const reader = likeVisit(discussions ? 'discussions' : true);
  const prepareFixture = () => {
    setLibraryNavigationStoryState({
      builtins: 'everything-liked',
      collectionCount: 0,
      likedVisit: { accountId: reader.accountId, subjectId: discussions ? '' : book.subject },
    });
    const release = reader.prepareFixture();
    return () => {
      release();
      setLibraryNavigationStoryState({});
    };
  };
  return (
    <PageStory
      visitor="Signed In"
      {...reader}
      prepareFixture={prepareFixture}
      path={pagePaths['library-collections']}
    />
  );
}

export const LikedOwner: Story = { render: () => renderLikes() };
export const LikedDiscussions: Story = { render: () => renderLikes(true) };

export const ReturnToLikedPost: Story = {
  ...LikedDiscussions,
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    await userEvent.click((await page.findAllByRole('link', { name: m.library_dynamic_liked() }))[0]!);
    await userEvent.click(
      await page.findByRole('link', { name: m.library_liked_all() + ' ' + m.library_manage_likes() }),
    );
    await userEvent.click(await page.findByRole('button', { name: m.favorites_next() }));
    const exact = () => page.getByRole('link', { name: 'Letters from B-612 · ' + m.own_drafts_post() });
    await waitFor(() => expect(exact()).toBeVisible());
    await expect(page.getByRole('link', { name: 'Letters from B-612 · ' + m.own_drafts_thread() })).not.toHaveAttribute(
      'href',
      exact().getAttribute('href'),
    );
    const fragment = new URL(exact().getAttribute('href')!, 'https://rezics.invalid').hash;
    exact().focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.ownerDocument.getElementById(fragment.slice(1))).toBeVisible());
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(exact()).toHaveFocus());
    await expect(page.getByRole('button', { name: m.favorites_previous() })).toBeVisible();
  },
};

function prepareReadingArchive() {
  setCollectionStoryMode('many');
  setLibraryNavigationStoryState({
    pinCount: 0,
    builtins: 'everything-liked',
    collectionCount: 2,
    directoryPages: true,
    previews: 'recorded',
  });
  return () => setLibraryNavigationStoryState({});
}

function readingArchive() {
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={pagePaths['library-collections']}
      prepareFixture={prepareReadingArchive}
    />
  );
}

export const LaterTitleMatch: Story = {
  tags: ['!dev', 'interaction'],
  render: readingArchive,
  play: async (context) => {
    await collectionsReady(context);
    const canvas = within(context.canvasElement);
    const field = await canvas.findByRole('searchbox', { name: m.library_collections_search() });
    await userEvent.type(field, 'Books{Enter}');
    const next = await canvas.findByRole('link', { name: m.library_next_page() });
    await expect(context.canvasElement.querySelectorAll('[data-collection-row]')).toHaveLength(100);
    await userEvent.click(next);
    const destination = () =>
      context.canvasElement.querySelector<HTMLAnchorElement>(
        `[data-collection-row="${collectionRecording.collection.id}"] a`,
      );
    await waitFor(() => expect(destination()).toBeVisible());
    const address = new URL(destination()!.href).searchParams.get('returnTo')!;
    await expect(new URL(address, 'https://rezics.invalid').searchParams.get('title')).toBe('Books');
    await userEvent.click(destination()!);
    await userEvent.click(await canvas.findByRole('link', { name: m.library_collections_heading() }));
    await waitFor(() => expect(destination()).toHaveFocus());
    await expect(canvas.getByRole('searchbox', { name: m.library_collections_search() })).toHaveValue('Books');
    await userEvent.click(canvas.getByRole('button', { name: m.header_search_clear() }));
    await expect(await canvas.findByRole('heading', { name: 'To read this winter' })).toBeVisible();
  },
};

async function findReadingGroups(context: { canvasElement: HTMLElement }) {
  await collectionsReady(context);
  const canvas = within(context.canvasElement);
  await userEvent.type(
    await canvas.findByRole('searchbox', { name: m.library_collections_search() }),
    'Books I{Enter}',
  );
  await canvas.findByText(m.library_collections_matches({ title: 'Books I', count: 3 }));
  return canvas;
}

// Two same-name Collections preview the same Subject. Return must not depend on either title.
export const ReturnToMatchingPreview: Story = {
  tags: ['!dev', 'interaction'],
  render: readingArchive,
  play: async (context) => {
    const canvas = await findReadingGroups(context);
    const club = 'Books I come back to · Harbour book club discussions.';
    const views = within(canvas.getByRole('group', { name: m.library_layout() }));
    await userEvent.click(views.getByRole('button', { name: m.library_collection_previews() }));
    const row = () => canvas.getByRole('main').querySelectorAll<HTMLElement>('[data-collection-preview]');
    await waitFor(() => expect(row()).toHaveLength(3));
    const target = () => Array.from(row()).find((item) => within(item).queryByRole('link', { name: club }))!;
    const atlas = () => within(target()).getByRole<HTMLAnchorElement>('link', { name: 'The Atlas of Quiet Harbours' });
    await expect(atlas().search).toBe('');
    atlas().focus();
    await userEvent.keyboard('{Enter}');
    await canvas.findByRole('heading', {
      level: 1,
      name: reviewBooks[0]!.labels[getLocale()] ?? 'The Atlas of Quiet Harbours',
    });
    context.canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(atlas()).toHaveFocus());
    await expect(canvas.getByRole('searchbox', { name: m.library_collections_search() })).toHaveValue('Books I');
  },
};

export const PreviewMembers: Story = {
  render: () =>
    render('many', `${pagePaths['library-collections']}?layout=previews`, {
      pinCount: 1,
      builtins: 'none',
      collectionCount: 2,
      previews: 'recorded',
    }),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Snow Country' });
    const main = canvas.getByRole('main');
    const preview = collectionCard(main, collectionRecording.collection.title, true);
    const open = within(preview).getByRole('link', { name: collectionRecording.collection.title });
    const address = new URL(open.getAttribute('href')!, 'https://rezics.invalid');
    await expect(address.searchParams.get('returnTo')).toBe(`/${getLocale()}/library/collections?layout=previews`);
    expect(preview.querySelectorAll('[data-slot="cover-card"]')).toHaveLength(3);
    for (const cover of preview.querySelectorAll<HTMLElement>('[data-slot="cover-card"] [data-slot="cover"]')) {
      const box = cover.getBoundingClientRect();
      expect(box.height).toBeGreaterThan(0);
      expect(box.height).toBeLessThanOrEqual(134.5);
      expect(box.width / box.height).toBeCloseTo(5 / 7, 2);
      expect(box.width).toBeLessThanOrEqual(cover.parentElement!.getBoundingClientRect().width + 0.5);
    }
    await expect(within(preview).getByRole('link', { name: 'Snow Country' })).toHaveAttribute('title', 'Snow Country');
    expect(within(preview).queryByRole('link', { name: 'Kokoro' })).toBeNull();
    const pickLayout = async (name: string) => {
      const views = () => within(canvas.getByRole('group', { name: m.library_layout() }));
      await userEvent.click(views().getByRole('button', { name }));
      await waitFor(() => expect(views().getByRole('button', { name, pressed: true })).toHaveFocus());
    };
    await pickLayout(m.library_layout_list());
    await waitFor(async () =>
      expect(
        await within(collectionCard(main, collectionRecording.collection.title)).findByRole('link', {
          name: collectionRecording.collection.title,
        }),
      ).toBeVisible(),
    );
    await pickLayout(m.library_collection_previews());
    await expect(await canvas.findByRole('link', { name: 'Snow Country' })).toBeVisible();
  },
};

export const PreviewPending: Story = {
  render: () =>
    render('many', `${pagePaths['library-collections']}?layout=previews`, {
      pinCount: 0,
      builtins: 'none',
      collectionCount: 2,
      previews: 'pending',
    }),
  play: async (context) => {
    await pageReady(context);
    const heading = await within(context.canvasElement).findByRole('heading', {
      level: 2,
      name: collectionRecording.collection.title,
    });
    const preview = heading.closest<HTMLElement>('[data-collection-preview]')!;
    await expect(preview.querySelector('[data-preview-state="preparing"]')).toHaveTextContent(
      m.library_collection_preview_preparing(),
    );
    expect(preview.querySelector('[data-slot="cover-card"]')).toBeNull();
    expect(within(preview).queryByText(m.library_collection_empty())).toBeNull();
  },
};

export const PreviewUnavailable: Story = {
  render: () =>
    render('many', `${pagePaths['library-collections']}?layout=previews`, {
      pinCount: 0,
      builtins: 'none',
      collectionCount: 2,
      previews: 'unavailable',
    }),
  play: async (context) => {
    await pageReady(context);
    const heading = await within(context.canvasElement).findByRole('heading', {
      level: 2,
      name: collectionRecording.collection.title,
    });
    const preview = heading.closest<HTMLElement>('[data-collection-preview]')!;
    await expect(preview.querySelector('[data-preview-state="unavailable"]')).toHaveTextContent(
      m.library_collection_preview_unavailable(),
    );
    expect(within(preview).queryByText(m.library_collection_empty())).toBeNull();
  },
};

const longTitles = [
  'Books to read through the long winter evenings and return to with friends',
  'Places, films and stories to explore together on our next journey',
] as const;

export const LongCollectionTitles: Story = {
  render: () =>
    render('many', pagePaths['library-collections'], {
      pinCount: 1,
      builtins: 'everything-liked',
      collectionCount: 2,
      collectionTitles: longTitles,
    }),
  play: async (context) => {
    await collectionsReady(context);
    const shortcuts = await libraryShortcuts(context.canvasElement, m.library_nav_all_collections());
    const other = await within(shortcuts).findByRole('link', { name: (name) => name.startsWith(longTitles[1]) });
    await expect(other).toBeVisible();
    await expect(other).toHaveAttribute('href', privateCollectionHref(collectionRecording.collection.id));
  },
};

export const Unavailable: Story = {
  render: () =>
    render('many', pagePaths['library-collections'], {
      pinCount: 0,
      builtins: 'none',
      collectionCount: 3,
      collectionsUnavailable: true,
    }),
  play: async (context) => {
    await pageReady(context);
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: m.library_collections_heading() }),
    ).toBeVisible();
    await expect(
      await within(context.canvasElement).findAllByText(m.library_collections_unavailable(), { exact: true }),
    ).toHaveLength(1);
  },
};

export const Error: Story = {
  render: () =>
    render('many', pagePaths['library-collections'], {
      pinCount: 0,
      builtins: 'none',
      collectionCount: 3,
      collectionsError: true,
    }),
  play: async (context) => {
    await pageReady(context);
    await expect(
      await within(context.canvasElement).findByRole('heading', { level: 1, name: m.library_collections_heading() }),
    ).toBeVisible();
    await expect(await within(context.canvasElement).findByRole('alert')).toHaveTextContent(
      m.library_collections_read_failed(),
    );
  },
};

export const PinsUnavailable: Story = {
  render: () =>
    render('many', pagePaths['library-collections'], {
      pinCount: 3,
      failPins: true,
      builtins: 'none',
      collectionCount: 3,
    }),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    await expect(within(context.canvasElement).getByText(m.library_pin_read_failed(), { exact: true })).toBeVisible();
    expect(within(context.canvasElement).getAllByText(m.library_pin_read_failed(), { exact: true })).toHaveLength(1);
    await expect(main.querySelector('[data-library-pin-manager] details')).toBeNull();
    await expect(
      within(main).queryByRole('button', { name: (name) => name.startsWith(m.library_pin_actions()) }),
    ).toBeNull();
  },
};

export const LibraryNoPins: Story = {
  tags: ['!dev', 'interaction'],
  render: () => render('one', pagePaths['library-entries'], { pinCount: 0, builtins: 'none', collectionCount: 1 }),
  play: async (context) => {
    await pageReady(context);
    const navigation = await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries());
    await expect(within(navigation).queryByText(m.library_pin_pinned_section(), { exact: true })).toBeNull();
  },
};

export const LibraryThreePins: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    render('one', pagePaths['library-entries'], { pinCount: 3, builtins: 'everything', collectionCount: 1 }),
  play: async (context) => {
    await pageReady(context);
    const navigation = await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries());
    await waitFor(() => expect(navigation.querySelectorAll('[data-library-pin-shortcuts] a')).toHaveLength(3));
    await expect(
      within(navigation).getByRole('link', { name: (name) => name.startsWith(m.library_nav_all_collections()) }),
    ).toBeVisible();
  },
};

export const LibraryNinePins: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    render('one', pagePaths['library-entries'], { pinCount: 9, builtins: 'everything', collectionCount: 1 }),
  play: async (context) => {
    await pageReady(context);
    const navigation = await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries());
    await waitFor(() => expect(navigation.querySelectorAll('[data-library-pin-shortcuts] a')).toHaveLength(8));
    await expect(
      within(navigation).getByRole('link', { name: (name) => name.startsWith(m.library_nav_all_collections()) }),
    ).toBeVisible();
  },
};

export const LibraryUnavailablePin: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    render('one', pagePaths['library-entries'], {
      pinCount: 3,
      unavailableTarget: true,
      builtins: 'none',
      collectionCount: 1,
    }),
  play: async (context) => {
    await pageReady(context);
    const navigation = await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries());
    const label = await within(navigation).findByText(m.library_pin_unavailable());
    const unavailable = label.closest('[data-library-pin]');
    await expect(unavailable).toHaveAttribute('aria-disabled', 'true');
    await expect(unavailable?.querySelector('a, button')).toBeNull();
  },
};

export const CollectionsThreePins: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    render('many', pagePaths['library-collections'], { pinCount: 3, builtins: 'everything-liked', collectionCount: 3 }),
  play: async (context) => {
    await collectionsReady(context);
    const manager = context.canvasElement.querySelector<HTMLElement>('[data-library-pin-manager]')!;
    await expect(within(manager).getAllByRole('listitem')).toHaveLength(3);
  },
};

export const CollectionsNinePins: Story = {
  name: 'Find a pin beyond the shortcuts',
  render: () =>
    render('many', pagePaths['library-collections'], { pinCount: 9, builtins: 'everything-liked', collectionCount: 9 }),
  play: async (context) => {
    await collectionsReady(context);
    const manager = context.canvasElement.querySelector<HTMLElement>('[data-library-pin-manager]');
    if (!manager) throw new globalThis.Error('Missing pin manager');
    await expect(manager).toBeVisible();
    const rows = within(manager).getAllByRole('listitem');
    expect(rows).toHaveLength(9);
    await expect(within(rows[8]!).getByRole('link', { name: 'Reading list 9' })).toBeVisible();
    await expect(within(rows[8]!).getByRole('button', { name: pinButtonName('Reading list 9') })).toBeEnabled();

    const navigation = await libraryShortcuts(context.canvasElement, m.library_nav_all_collections());
    await expect(navigation.querySelectorAll('[data-library-pin-shortcuts] a')).toHaveLength(9);
    const destination = within(navigation).getByRole('link', { name: m.library_nav_all_collections() });
    await expect(destination).toHaveAttribute('href', `/${getLocale()}${pagePaths['library-collections']}`);
    await expect(destination).toHaveAttribute('aria-current', 'page');
    await userEvent.click(within(navigation).getByText(m.library_workspace_more_pins()));
    const ninth = within(navigation).getByRole('link', { name: (name) => name.startsWith('Reading list 9') });
    await expect(ninth).toBeVisible();
    await expect(ninth).toHaveAttribute('href', privateCollectionHref('story-pinned-9'));
    if (phoneLibrary()) {
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(navigation).not.toBeInTheDocument());
    }
    await expect(within(manager).getAllByRole('listitem')).toHaveLength(9);
  },
};

export const CollectionsUnavailablePin: Story = {
  name: 'A pinned collection is unavailable',
  render: () =>
    render('many', pagePaths['library-collections'], {
      pinCount: 1,
      unavailableTarget: true,
      builtins: 'everything-liked',
      collectionCount: 3,
    }),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const manager = main.querySelector<HTMLElement>('[data-library-pin-manager]');
    if (!manager) throw new globalThis.Error('Missing pin manager');
    const title = within(manager).getByText(m.library_pin_unavailable(), { exact: true });
    await expect(title).toBeVisible();
    const row = title.closest('li');
    if (!row) throw new globalThis.Error('The unavailable pin has no list row.');
    expect(within(row).queryByRole('link')).toBeNull();
    await choosePinAction(row, m.library_pin_unpin(), m.library_pin_unavailable());
    await waitFor(() => expect(main.querySelector('[data-library-pin-manager] details')).toBeNull());
  },
};

export const CollectionsNoPins: Story = {
  tags: ['!dev', 'interaction'],
  render: () => render('many', pagePaths['library-collections'], { pinCount: 0, builtins: 'none', collectionCount: 3 }),
  play: async (context) => {
    await collectionsReady(context);
    await expect(
      within(context.canvasElement).queryByRole('heading', { name: m.library_pin_pinned_section() }),
    ).toBeNull();
  },
};

export const PinAndUnpin: Story = {
  tags: ['!dev', 'interaction'],
  render: readingArchive,
  play: async (context) => {
    const canvas = await findReadingGroups(context);
    const main = canvas.getByRole('main');
    const title = 'Books I come back to';
    const note = 'Bedtime stories for my nephews.';
    const detail = m.library_visibility_private() + ' · ' + note;
    const target = title + ' · ' + detail;
    const link = within(
      main.querySelector<HTMLElement>('[data-collections-list-region]')!,
    ).getByRole<HTMLAnchorElement>('link', { name: title + ' · ' + note });
    const destination = link.pathname;
    await choosePinAction(link.closest<HTMLElement>('[data-collection-row]')!, m.library_pin_pin(), target);
    await waitFor(() => expect(main.querySelector('[data-library-pin-manager] summary')).toBeVisible());
    await openPinManager(context.canvasElement);
    const manager = main.querySelector<HTMLElement>('[data-library-pin-manager]')!;
    const pinned = within(manager).getByRole<HTMLAnchorElement>('link', { name: target });
    await expect(pinned.pathname).toBe(destination);
    await expect(within(manager).getByText(detail)).toBeVisible();
    const trigger = within(manager).getByRole('button', { name: pinButtonName(target) });
    trigger.focus();
    await userEvent.keyboard('{Enter}');
    const { menu, sheet } = await pinMenu(trigger);
    if (sheet) {
      await expect(within(menu).getByText(title)).toBeVisible();
      await expect(within(menu).getByText(detail)).toBeVisible();
    }
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await choosePinAction(manager, m.library_pin_unpin(), target);
    await waitFor(() => expect(main.querySelector('[data-library-pin-manager] details')).toBeNull());
  },
};

export const MovePinnedCollection: Story = {
  tags: ['!dev', 'interaction'],
  render: () => render('many', pagePaths['library-collections'], { pinCount: 3, builtins: 'none', collectionCount: 3 }),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const section = main.querySelector('[data-library-pin-manager]');
    if (!section) throw new globalThis.Error('Missing pinned Collection section');
    const rows = () => [...section.querySelectorAll<HTMLElement>('li')];
    await expect(rows()[0]!).toHaveTextContent('To read this winter');
    await choosePinAction(rows()[1]!, m.library_pin_move_up(), 'Books I come back to');
    await waitFor(() => expect(rows()[0]!).toHaveTextContent('Books I come back to'));
    await waitFor(() => expect(rows()[0]!.querySelector('[data-pin-trigger]')).toHaveFocus());
    await choosePinAction(rows()[0]!, m.library_pin_move_down(), 'Books I come back to');
    await waitFor(() => expect(rows()[1]!).toHaveTextContent('Books I come back to'));
    const next = rows()[2]!.querySelector('[data-pin-trigger]');
    await choosePinAction(rows()[1]!, m.library_pin_unpin(), 'Books I come back to');
    await waitFor(() => expect(rows()).toHaveLength(2));
    await waitFor(() => expect(next).toHaveFocus());
  },
};

export const PinConflict: Story = {
  render: () =>
    render('one', pagePaths['library-collections'], {
      pinCount: 0,
      builtins: 'none',
      collectionCount: 1,
      conflict: true,
    }),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const card = collectionCard(main, 'To read this winter');
    await choosePinAction(card, m.library_pin_pin(), 'To read this winter');
    await expect(within(main).getByRole('status')).toHaveTextContent(m.library_pin_conflict());
    await expect(main.querySelector('[data-library-pin-manager] details')).toBeNull();
  },
};

export const PinAtCapacity: Story = {
  name: 'Pin at capacity',
  render: () =>
    render('one', pagePaths['library-collections'], { pinCount: 100, builtins: 'everything', collectionCount: 0 }),
  play: async (context) => {
    await collectionsReady(context);
    const main = within(context.canvasElement).getByRole('main');
    const card = collectionCard(main, m.library_dynamic_everything());
    await choosePinAction(card, m.library_pin_pin(), m.library_dynamic_everything());
    await expect(within(main).getByRole('status')).toHaveTextContent(m.library_pin_limit());
    const section = main.querySelector('[data-library-pin-manager]');
    if (!section) throw new globalThis.Error('Missing pinned Collection section');
    await expect([...section.querySelectorAll('li')]).toHaveLength(100);
  },
};

export const SelectorOpen: Story = {
  tags: ['!dev', 'interaction'],
  render: () =>
    render('many', pagePaths['library-entries'], { pinCount: 1, builtins: 'everything-liked', collectionCount: 2 }),
  play: async (context) => {
    await pageReady(context);
    await waitFor(() =>
      expect(
        context.canvasElement.querySelector('[data-library-navigation][data-collections-state="loaded"]'),
      ).toBeVisible(),
    );
    const shortcuts = within(await libraryShortcuts(context.canvasElement, m.library_nav_tracked_entries()));
    for (const target of [collectionRecording.collection, collectionsRecording.collections[0]!]) {
      const destination = await shortcuts.findByRole('link', { name: (name) => name.startsWith(target.title) });
      await expect(destination).toBeVisible();
      await expect(destination).toHaveAttribute('href', privateCollectionHref(target.id));
    }
    await expect(shortcuts.getByRole('link', { name: m.library_dynamic_everything() })).toBeVisible();
    await expect(shortcuts.getByRole('link', { name: m.library_dynamic_liked() })).toBeVisible();
  },
};

async function creationReady(context: { canvasElement: HTMLElement }) {
  await libraryHeadingReady(context, m.library_collection_new);
  const view = within(within(context.canvasElement).getByRole('main'));
  const title = await view.findByRole('textbox', { name: m.library_collection_title() });
  await expect(title).toBeVisible();
  return { view, title };
}

function createVisit(unavailable = false) {
  return (
    <PageStory
      visitor="Signed In"
      accountId={draftReader}
      path="/collections/new"
      credentialMode="session"
      prepareFixture={() => collectionCreationFixture(unavailable)}
      onReady={captureCreationVisit}
    />
  );
}

export const CreateDenied: Story = {
  name: 'Reader without permission to create',
  parameters: { admitted: ['personal_library'] },
  render: () => createVisit(),
};

export const CreateUnavailable: Story = {
  name: 'Reader can retry the permission check',
  render: () => createVisit(true),
};

const readingTitle =
  'Winter reading by the sea — islands, lighthouses and long journeys home in novels from Scotland, Japan and the Caribbean';
const readingDescription = [
  'For our Sunday reading group, start with To the Lighthouse and The Sound of Waves. Bring both translations of the island chapter and mark where each narrator first mentions the weather.',
  'For the last meeting, read Wide Sargasso Sea again. Compare the places Antoinette remembers with the ones other people describe for her. Which details would change if the story began at sea?',
  'Keep this list private until we have agreed on the final selection and checked which editions everyone can borrow.',
].join('\n\n');

async function preparePrivateDraft(context: { canvasElement: HTMLElement }) {
  const { view, title } = await creationReady(context);
  const description = view.getByRole('textbox', { name: m.library_collection_description() });
  const visibility = view.getByRole('radio', { name: new RegExp(m.library_visibility_private()) });
  await userEvent.click(title);
  await userEvent.paste(readingTitle);
  await userEvent.click(visibility);
  await userEvent.click(description);
  await userEvent.paste(readingDescription);
  await expect(visibility).toBeChecked();
  return { view, title, description, visibility };
}

export const CreatePrivateDraft: Story = {
  name: 'Prepare a private reading list',
  render: () => createVisit(),
  play: async (context) => {
    const { view } = await preparePrivateDraft(context);
    await userEvent.tab();
    await expect(view.getByRole('button', { name: m.library_collection_create() })).toBeEnabled();
    await expect(view.getByText(readingTitle)).toBeVisible();
  },
};

async function reviewRefusal(context: { canvasElement: HTMLElement }) {
  const fields = await preparePrivateDraft(context);
  const { view, title, description, visibility } = fields;
  const submit = view.getByRole('button', { name: m.library_collection_create() });
  await userEvent.click(submit);
  const alert = await view.findByRole('alert');
  await expect(alert).toHaveTextContent(m.library_collection_create_refused());
  await expect(alert).toHaveFocus();
  await expect(refusedCreates).toMatchObject([
    { reader: draftReader, body: { title: readingTitle, description: readingDescription, visibility: 'private' } },
  ]);
  await expect(title).toHaveValue(readingTitle);
  await expect(description).toHaveValue(readingDescription);
  await expect(visibility).toBeChecked();
  await expect(title).toBeEnabled();
  await expect(description).toBeEnabled();
  await expect(submit).toBeEnabled();
  return fields;
}

export const CreateRefused: Story = {
  ...CreatePrivateDraft,
  name: 'Review a private draft after creation is refused',
  play: async (context) => {
    await reviewRefusal(context);
  },
};

export const ReplaceDraftReader: Story = {
  ...CreatePrivateDraft,
  tags: ['!dev', 'interaction'],
  name: 'Another reader starts with an empty form',
  play: async (context) => {
    const { title, description } = await reviewRefusal(context);
    await userEvent.type(title, ' — January');
    await expect(title).toHaveValue(readingTitle + ' — January');

    // Re-read the session in the same mounted route. A fresh preview would discard the draft by itself.
    const { queryClient, router } = creationVisit;
    const url = router.state.location.publicHref;
    setStoryRequestContext({ visitor: 'Signed In', accountId: replacementReader, url });
    const session = await queryClient.fetchQuery({ ...sessionQuery, staleTime: 0 });
    await expect(session.subject).toBe(replacementReader);
    await waitFor(() => expect(title).not.toBeInTheDocument());
    await expect(description).not.toBeInTheDocument();
    const fresh = await creationReady(context);
    await expect(fresh.title).toHaveValue('');
    await expect(fresh.view.getByRole('textbox', { name: m.library_collection_description() })).toHaveValue('');
    await expect(fresh.view.queryByRole('alert')).toBeNull();
    await expect(fresh.view.queryByText(readingTitle, { exact: false })).toBeNull();
    const submit = fresh.view.getByRole('button', { name: m.library_collection_create() });
    await waitFor(() => expect(submit).toBeEnabled());
    await userEvent.click(submit);
    await expect(fresh.title).toBeInvalid();
    await expect(fresh.title).toHaveFocus();
    await expect(refusedCreates).toHaveLength(1);
  },
};

export const CreateValid: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Create valid collection',
  render: () => render('one', '/collections/new'),
  play: async (context) => {
    const { view, title } = await creationReady(context);
    await userEvent.type(title, 'A small reading list');
    await userEvent.click(view.getByRole('radio', { name: new RegExp(m.library_visibility_public()) }));
    await userEvent.click(view.getByRole('button', { name: m.library_collection_create() }));
    await expect(
      await within(context.canvasElement).findByRole('heading', {
        level: 1,
        name: collectionRecording.collection.title,
      }),
    ).toBeVisible();
    await expect(within(document.body).queryByRole('alertdialog')).toBeNull();
  },
};

export const CreateDraftDeparture: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Create draft Stay or Leave',
  render: () => render('one', '/collections/new'),
  play: async (context) => {
    const { view, title } = await creationReady(context);
    await userEvent.type(title, 'A small reading list');
    await userEvent.type(view.getByRole('textbox', { name: m.library_collection_description() }), 'Keep these notes');
    void creationVisit.router.navigate({ href: `/${getLocale()}/library/collections` });
    const dialog = await within(document.body).findByRole('alertdialog');
    const stay = within(dialog).getByRole('button', { name: m.library_collection_draft_navigation_stay() });
    await waitFor(() => expect(stay).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    await expect(title).toHaveValue('A small reading list');
    await expect(view.getByRole('textbox', { name: m.library_collection_description() })).toHaveValue(
      'Keep these notes',
    );
    void creationVisit.router.navigate({ href: `/${getLocale()}/library/collections` });
    await expect(await within(document.body).findByRole('alertdialog')).toHaveTextContent(
      m.library_collection_create_departure_description(),
    );
  },
};

export const CreateInvalid: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Create invalid collection',
  render: () => render('one', '/collections/new'),
  play: async (context) => {
    const { view, title } = await creationReady(context);
    const submit = view.getByRole('button', { name: m.library_collection_create() });
    const privacy = view.getByRole('radio', { name: new RegExp(m.library_visibility_private()) });
    await waitFor(() => expect(privacy).toBeChecked());
    await userEvent.click(submit);
    await expect(title).toBeInvalid();
    await expect(title).toHaveFocus();
  },
};

export const CreatePending: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Create pending',
  render: () => render('pending-create', '/collections/new'),
  play: async (context) => {
    const { view, title } = await creationReady(context);
    await userEvent.type(title, 'A small reading list');
    await userEvent.click(view.getByRole('radio', { name: new RegExp(m.library_visibility_public()) }));
    const submit = view.getByRole('button', { name: m.library_collection_create() });
    await userEvent.click(submit);
    await waitFor(() => expect(submit).toBeDisabled());
    completePendingCollectionCreate();
  },
};

export const CreateFailed: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Create unknown outcome departure',
  render: () => render('failed-create', '/collections/new'),
  play: async (context) => {
    const { view, title } = await creationReady(context);
    await userEvent.type(title, 'A small reading list');
    await userEvent.click(view.getByRole('radio', { name: new RegExp(m.library_visibility_public()) }));
    await userEvent.click(view.getByRole('button', { name: m.library_collection_create() }));
    await expect(await view.findByRole('alert')).toHaveTextContent(m.library_collection_create_unknown());
    void creationVisit.router.navigate({ href: `/${getLocale()}/library/collections` });
    const dialog = await within(document.body).findByRole('alertdialog');
    await expect(dialog).toHaveTextContent(m.library_collection_create_departure_unknown());
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: m.library_collection_draft_navigation_leave() })).toBeVisible(),
    );
  },
};

export const CollectionsAndPinsUnavailable: Story = {
  render: () =>
    render('many', pagePaths['library-collections'], {
      pinCount: 3,
      builtins: 'none',
      collectionCount: 3,
      collectionsUnavailable: true,
      failPins: true,
    }),
  play: async (context) => {
    await pageReady(context);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(main.getAllByText(m.library_collections_unavailable(), { exact: true })).toHaveLength(1);
    await expect(within(context.canvasElement).getAllByText(m.library_pin_read_failed(), { exact: true })).toHaveLength(
      1,
    );
    await expect(main.getByRole('button', { name: m.library_collections_retry() })).toBeVisible();
  },
};

const collections = currentList('mine-collections-current-viewer');
function prepareLists() {
  setCollectionStoryMode('many');
  setLibraryNavigationStoryState({ collectionCount: 3 });
  return () => setLibraryNavigationStoryState({});
}

export const ListRefused: Story = {
  name: 'Member cannot read their collections',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path="/library/collections"
      onReady={collections.onReady}
      prepareFixture={prepareLists}
    />
  ),
  play: async ({ canvas }) => {
    const main = await canvas.findByRole('main');
    const view = within(main);
    const first = await view.findByRole('heading', { level: 2, name: collectionsRecording.collections[0]!.title });
    setLibraryNavigationStoryState({ collectionCount: 3, collectionsDenied: true });
    await collections.reread();
    await expect(await view.findByText(m.library_collections_denied())).toBeVisible();
    await expect(first).not.toBeInTheDocument();
    await expect(main.querySelector('[data-collection-row], [data-collection-preview]')).toBeNull();
    await expect(view.queryByRole('button', { name: m.library_collections_retry() })).toBeNull();
    await expect(view.getByRole('link', { name: m.library_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library`,
    );
  },
};

export const HealthyPinsCollectionsRecovery: Story = {
  name: 'Healthy pins, retry Collections',
  render: () =>
    render('none', '/library/collections?layout=previews&cursor=requested-page', {
      pinCount: 1,
      builtins: 'none',
      collectionCount: 0,
      collectionsUnavailable: true,
    }),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_collections_heading);
    const main = within(within(context.canvasElement).getByRole('main'));
    await expect(await main.findAllByText(m.library_collections_unavailable(), { exact: true })).toHaveLength(1);
    await expect(main.queryByText(m.library_pin_read_failed())).toBeNull();
    const retry = main.getByRole('button', { name: m.library_collections_retry() });
    const navigation = await libraryShortcuts(context.canvasElement, m.library_nav_all_collections());
    await expect(within(navigation).getByRole('link', { name: m.library_nav_all_collections() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/collections?layout=previews&cursor=requested-page`,
    );
    const pin = navigation.querySelector('[data-library-pin] a');
    await expect(pin).toHaveAttribute(
      'href',
      privateCollectionHref(
        collectionsRecording.collections[0]!.id,
        `/${getLocale()}/library/collections?layout=previews&cursor=requested-page`,
      ),
    );

    if (phoneLibrary()) await userEvent.keyboard('{Escape}');
    setLibraryNavigationStoryState({ pinCount: 1, builtins: 'none', collectionCount: 0 });
    await userEvent.click(retry);
    await expect(await main.findByText(m.library_collections_page_empty())).toBeVisible();
    await expect(main.queryByText(m.library_collections_empty())).toBeNull();
    await userEvent.click(main.getByRole('link', { name: m.library_collections_first_page() }));
    await expect(await main.findByText(m.library_collections_empty())).toBeVisible();
    await expect(main.getByRole('link', { name: m.library_collection_new() })).toHaveAttribute(
      'href',
      `/${getLocale()}/collections/new`,
    );
  },
};

// The protected route keeps its sign-in redirect. This region previews the real signed-out adapter result,
// as can occur when the session ends after the route guard has completed.
function SignedOutCollectionsStep() {
  const { data } = useQuery({
    queryKey: ['collections-signed-out-step'],
    queryFn: async () => {
      const [page, pins] = await Promise.all([
        readMineCollectionsPage({ data: { layout: 'previews', cursor: 'requested-page' } }),
        readLibraryPinsPage({ data: 100 }),
      ]);
      return { page, pins };
    },
    retry: false,
  });
  return data ? <MineCollectionsPageView {...data} layout="previews" cursor="requested-page" /> : null;
}

export const SignedOutNextStep: Story = {
  name: 'Signed out, return to requested Collections view',
  render: () => (
    <PatternStory visitor="Signed Out" path="/library/collections?layout=previews&cursor=requested-page">
      <main>
        <SignedOutCollectionsStep />
      </main>
    </PatternStory>
  ),
  play: async (context) => {
    const view = within(context.canvasElement);
    const signIn = await view.findByRole('link', { name: m.account_sign_in() });
    await expect(signIn).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}/library/collections?layout=previews&cursor=requested-page`)}`,
    );
    await expect(view.queryByRole('link', { name: m.library_collection_new() })).toBeNull();
    await expect(view.queryByRole('toolbar')).toBeNull();
  },
};
