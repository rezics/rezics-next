import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import {
  prepareFavoriteChoices,
  savedAudience,
  placementCount,
  interruptPlacementReceipt,
} from '../../../kernel/fake/favorite-defaults';
import { collections } from '../../../kernel/recorded/library-collections.json';
import { pickText } from '@rezics/composition';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { communityPublicationVisitHref } from '../../../features/pages/subject-visit-navigation';
import {
  interfaceCharacters,
  interfaceConcepts,
  interfaceRealmId,
  interfaceRealmAddress,
  interfaceRealmTitle,
  interfaceThreadTitle,
  interfaceWork,
  interfaceWorks,
  newestRealmDiscussions,
  participationAccountId,
  realmProfilePost,
  type ParticipationAccess,
  prepareRealmParticipationFixture,
} from '../../../kernel/fake/realm-home-interface';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { subjectViewHref } from '../../../subject/subject-href';
import { ReadingVisit } from '../../account/profile/reading-visit';
import { PageStory, pageReady } from '../../page';

const meta = {
  title: 'Realms/Realm - Readers Across Languages',
  id: 'realms-readers-across-languages',
  parameters: {
    layout: 'fullscreen',
    reportPreview: true,
    docs: {
      description: {
        component:
          'A fictional Realm with illustrative discussions and a recorded Subject. Explore the catalogue or open a discussion and follow its Realm link home.',
      },
    },
  },
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;
type Canvas = { canvasElement: HTMLElement };

const realmPath = `/realms/${interfaceRealmId}`;
const realmAddressPath = `/realms/by-address/${interfaceRealmAddress}`;

function discussionStartHref() {
  const home = `/${getLocale()}${realmPath}`;
  return `/${getLocale()}/discussions/new/${interfaceRealmId}?returnTo=${encodeURIComponent(home)}`;
}

function workName() {
  return pickText(interfaceWork.labels, getLocale(), 'en').text;
}

async function realmHome(context: Canvas) {
  await pageReady(context);
  const main = within(context.canvasElement).getByRole('main');
  const view = within(main);
  await expect(await view.findByRole('heading', { level: 1, name: interfaceRealmTitle })).toBeVisible();
  await expect(main.scrollWidth).toBeLessThanOrEqual(main.clientWidth + 1);
  const identity = view.getByRole('region', { name: interfaceRealmTitle });
  await expect(within(identity).getByText(`r/${interfaceRealmAddress}`)).toBeVisible();
  await expect(
    identity.querySelector('[data-slot="community-banner-image"], [data-slot="board-banner-fallback"]'),
  ).toBeNull();
  await expect(main.querySelectorAll('[data-slot="community-members"]')).toHaveLength(1);
  const more = await within(identity).findByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` });
  const hero = identity.getBoundingClientRect();
  const trigger = more.getBoundingClientRect();
  const end = getComputedStyle(identity).direction === 'rtl' ? 'left' : 'right';
  await expect(Math.abs(trigger.top - hero.top)).toBeLessThan(2);
  await expect(Math.abs(trigger[end] - hero[end])).toBeLessThan(2);
  return view;
}

async function dismissMenu(menu: HTMLElement, opener: () => HTMLElement) {
  if (menu.getAttribute('role') === 'dialog') {
    const done = menu.querySelector<HTMLButtonElement>('[data-slot="drawer-close"]');
    if (!done) throw new Error('The actions sheet has no close button.');
    // The shared sheet ignores the opening tap through the next two frames.
    await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await userEvent.click(done);
  } else {
    await userEvent.keyboard('{Escape}');
  }
  await waitFor(() => {
    expect(menu).not.toBeInTheDocument();
    expect(opener()).toHaveFocus();
  });
}

export const Home: Story = {
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      prepareFixture={() => prepareRealmParticipationFixture(true, 'allowed', false)}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    const header = within(view.getByRole('region', { name: interfaceRealmTitle }));
    await waitFor(() =>
      expect(header.getByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` })).toBeEnabled(),
    );
  },
};

function saveRealmVisit() {
  const release = participationFixture(true);
  const clear = prepareFavoriteChoices(undefined, false, { family: 'realm', id: interfaceRealmId });
  return () => {
    clear();
    release();
  };
}

export const ToggleSavedRealm: Story = {
  tags: ['!dev', 'interaction'],
  parameters: {
    admitted: [
      'personal_library',
      'collections',
      'content_favorite.states',
      'content_favorite.save',
      'content_favorite.remove',
      'content_favorite.update',
    ],
  },
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      nativeFavorites
      prepareFixture={saveRealmVisit}
    />
  ),
  play: async (context) => {
    const page = within(context.canvasElement);
    const portal = within(context.canvasElement.ownerDocument.body);
    await page.findByRole('button', { name: m.realm_joined() });
    await page.findByRole('button', { name: m.realm_follow_notifications() });
    const more = () =>
      within(page.getByRole('region', { name: interfaceRealmTitle })).getByRole('button', {
        name: `${m.report_more()}: ${interfaceRealmTitle}`,
      });
    const destination = collections[0]!;
    const open = async (label: string) => {
      await waitFor(() => {
        expect(more()).toBeEnabled();
      });
      await userEvent.click(more());
      const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
        ? await portal.findByRole('dialog', { name: m.report_more() })
        : await portal.findByRole('menu');
      const save = await within(menu).findByText(label, { exact: true });
      if (menu.getAttribute('role') === 'dialog')
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await userEvent.click(save);
    };
    await open(m.favorites_save());
    await waitFor(() => expect(savedAudience()).toBe('private'));
    for (const step of ['cancel', 'retry', 'repeat']) {
      const confirm = step !== 'cancel';
      if (step === 'retry') interruptPlacementReceipt();
      await open(m.favorites_save_to());
      const dialog = within(await portal.findByRole('dialog', { name: m.favorites_save_to() }));
      const list = await dialog.findByRole('radio', { name: new RegExp(destination.title) });
      await userEvent.click(list);
      await userEvent.click(
        dialog.getByRole('button', {
          name:
            step === 'repeat'
              ? m.library_subject_chooser_repeat()
              : confirm
                ? m.library_subject_add_private()
                : m.action_cancel(),
        }),
      );
      if (step === 'retry') {
        const retry = await dialog.findByRole('button', { name: m.library_collection_add_retry_action() });
        await expect(list).toBeDisabled();
        await expect(placementCount()).toBe(1);
        await userEvent.click(retry);
      }
      await waitFor(() => expect(more()).toHaveFocus());
      if (!confirm) await expect(placementCount()).toBe(0);
    }
    await open(m.favorites_unsave_link());
    await waitFor(() => expect(savedAudience()).toBeUndefined());
    await expect(placementCount()).toBe(2);
  },
};

export const Guest: Story = {
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const header = within(view.getByRole('region', { name: interfaceRealmTitle }));
    await expect(header.getByRole('heading', { level: 1 })).toHaveAttribute('aria-current', 'page');
    const base = `/${getLocale()}${realmAddressPath}`;
    await expect(header.getByRole('link', { name: m.realm_view_about() })).toHaveAttribute(
      'href',
      `${base}?view=about`,
    );
    await expect(await header.findByRole('button', { name: m.board_start_thread() })).toBeVisible();
    const discussionLinks = within(view.getByRole('navigation', { name: m.realm_view_navigation() }));
    await expect(discussionLinks.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute(
      'href',
      `${base}?view=categories`,
    );
    await expect(discussionLinks.getByRole('link', { name: m.realm_view_classification() })).toHaveAttribute(
      'href',
      `${base}?view=classification`,
    );
    await expect(discussionLinks.queryByRole('link', { name: m.realm_view_polls() })).toBeNull();
    await expect(discussionLinks.queryByRole('link', { name: m.realm_view_catalogue() })).toBeNull();
    await expect(header.getByText(/Read slowly, compare translations/)).toBeVisible();
    const reading = within(view.getByRole('navigation', { name: m.rw_realm_public_reading() }));
    const jump = header.queryByRole('button', { name: m.rw_realm_public_reading() });
    if (jump) {
      await userEvent.click(jump);
      await expect(reading.getByRole('heading', { name: m.rw_realm_public_reading() })).toHaveFocus();
    }
    await expect(reading.getByRole('link', { name: m.realm_view_catalogue() })).toHaveAttribute(
      'href',
      `${base}?view=catalogue`,
    );
    await expect(reading.getByRole('link', { name: m.realm_view_publications() })).toHaveAttribute(
      'href',
      `${base}?view=publications`,
    );
    const work = reading.getByRole('link', { name: workName() });
    await expect(work).toHaveAttribute('href', expect.stringContaining(interfaceWork.id));
    const handoff = new URL(work.getAttribute('href')!, document.baseURI);
    await expect(handoff.searchParams.get('realm')).toBe(interfaceRealmId);
    await expect(handoff.searchParams.get('via')).toBe(base);
    await expect(header.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
    const identity = view.getByRole('region', { name: interfaceRealmTitle });
    const first = view.getByRole('heading', { name: interfaceThreadTitle });
    // Keep the first topic within the opening reading area in the phone and desktop catalogue.
    if (getLocale() === 'en' && window.innerWidth >= 390) {
      const top = identity.getBoundingClientRect().top;
      await expect(first.getBoundingClientRect().top - top).toBeLessThan(window.innerWidth >= 1280 ? 260 : 340);
    }
    const more = () => header.getByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` });
    await waitFor(() => expect(more()).toBeEnabled());
    await userEvent.click(more());
    const portal = within(context.canvasElement.ownerDocument.body);
    const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
      ? await portal.findByRole('dialog', { name: m.report_more() })
      : await portal.findByRole('menu');
    const items = within(menu);
    const actions = items
      .getAllByRole(menu.getAttribute('role') === 'menu' ? 'menuitem' : 'button')
      .filter((item) => item.querySelector('[data-slot="menu-entry-label"]'));
    await waitFor(() => expect(actions.find((item) => item.textContent?.trim() === m.report_copy())).toBeVisible());
    await expect(actions.at(-1)).toHaveTextContent(m.report_realm_title());
    await expect(actions.at(-1)?.querySelector('[data-slot="menu-entry-icon"]')).toBeVisible();
    await dismissMenu(menu, more);
    const feed = within(view.getByRole('region', { name: m.realm_board_recent() }));
    await expect(feed.getByRole('list')).toHaveAttribute('data-feed-has-next', 'true');
    await expect(feed.getAllByRole('listitem')).toHaveLength(3);
    await expect(feed.queryByRole('link', { name: newestRealmDiscussions[3]!.title })).toBeNull();
    await expect(view.getByRole('link', { name: m.realm_board_recent() })).toHaveAttribute(
      'href',
      `/${getLocale()}${realmPath}/discussions`,
    );
    await expect(feed.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    const row = feed.getByRole('heading', { name: interfaceThreadTitle }).closest('li')!;
    await expect(
      within(row).getByRole('button', { name: `${m.report_more()}: ${interfaceThreadTitle}` }),
    ).toBeVisible();
    await expect(
      within(row).queryByRole('button', { name: m.board_pin_controls({ title: interfaceThreadTitle }) }),
    ).toBeNull();
    await expect(row.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('288');
    await expect(row.querySelector('[data-slot="community-activity"]')?.textContent).toBe('4');
    await expect(row.querySelector('[data-slot="community-activity"]')).toHaveAttribute(
      'href',
      expect.stringContaining('#thread-posts-heading'),
    );
    await expect(feed.getByText('Which translation would you read again?')).toBeVisible();
    const about = view.getByRole('complementary', { name: m.realm_view_about() });
    await expect(about).toBeVisible();
    await expect(within(about).queryByText(m.board_community_rules_none())).toBeNull();
    await expect(within(about).getByRole('link', { name: m.shell_privacy_contact() })).toHaveAttribute(
      'href',
      '/auth/privacy-contact',
    );
    await expect(view.queryByRole('link', { name: m.nav_home() })).toBeNull();
    await expect(view.queryByRole('link', { name: m.realm_view_settings() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.library_follow() })).toBeNull();
    const join = await view.findByRole('button', { name: m.realm_join() });
    await userEvent.click(join);
    const dialog = within(
      await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
        name: m.account_action_dialog_title(),
      }),
    );
    const signIn = `/auth/sign-in?return_to=${encodeURIComponent(`/${getLocale()}${realmAddressPath}`)}`;
    await expect(dialog.getByRole('link', { name: m.account_sign_in() })).toHaveAttribute('href', signIn);
    await expect(dialog.getByRole('link', { name: m.account_action_create_account() })).toHaveAttribute(
      'href',
      `${signIn}&screen=signup`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(join).toHaveFocus());
  },
};

const shelves = {
  characters: { title: () => m.character_person_characters(), row: 'character', page: interfaceCharacters },
  works: { title: () => m.rwcatbrowse_works(), row: 'work', page: interfaceWorks },
  concepts: { title: () => m.rwcatbrowse_concepts(), row: 'concept', page: interfaceConcepts },
};
type Shelf = keyof typeof shelves;
type RealmView = Awaited<ReturnType<typeof realmHome>>;

function shelfPath(key: Shelf) {
  return `${realmAddressPath}?node=${key}#realm-${key}-heading`;
}

async function latestDiscussions(view: RealmView) {
  const latest = within(await view.findByRole('region', { name: m.rw_discover_latest() }));
  await expect(latest.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
  await expect(latest.getByRole('link', { name: m.rw_discover_latest() })).toHaveAttribute(
    'href',
    `/${getLocale()}${realmPath}/discussions`,
  );
  await expect(view.queryByRole('region', { name: m.realm_published_heading() })).toBeNull();
}

async function categoryDirectory(view: RealmView) {
  const directory = within(await view.findByRole('navigation', { name: m.realm_view_categories() }));
  await expect(directory.getAllByRole('link')).toHaveLength(3);
  for (const key of ['characters', 'works', 'concepts'] as const) {
    const name = shelves[key].title();
    const link = directory.getByRole('link', { name });
    await expect(link.tagName).toBe('A');
    await expect(link).toHaveAttribute('href', `/${getLocale()}${shelfPath(key)}`);
    await expect(link).toBeVisible();
    await expect(view.queryByRole('region', { name })).toBeNull();
  }
  const navigation = within(view.getByRole('navigation', { name: m.realm_view_navigation() }));
  await expect(navigation.getByRole('link', { name: m.realm_view_categories() })).toHaveAttribute(
    'aria-current',
    'page',
  );
  return directory;
}

export const Categories: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=categories`} />,
  play: async (context) => {
    const view = await realmHome(context);
    await expect(view.getByRole('link', { name: interfaceRealmTitle })).toHaveAttribute(
      'href',
      `/${getLocale()}${realmAddressPath}`,
    );
    await expect(await view.findByRole('button', { name: m.board_start_thread() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.rw_realm_public_reading() })).toBeVisible();
    await categoryDirectory(view);
    await latestDiscussions(view);
    await expect(await view.findByRole('button', { name: m.realm_join() })).toBeVisible();
  },
};

async function categoryShelf(view: RealmView, key: Shelf) {
  const { title, page, row } = shelves[key];
  const name = title();
  const shelf = within(await view.findByRole('region', { name }));
  const list = await shelf.findByRole('list', { name });
  await expect(shelf.getByRole('heading', { name, level: 2 })).toHaveAttribute('id', `realm-${key}-heading`);
  for (const other of Object.values(shelves)) {
    if (other.row !== row) await expect(view.queryByRole('region', { name: other.title() })).toBeNull();
  }
  const rows = within(list).getAllByRole('listitem');
  const { items } = page(getLocale());
  await expect(rows).toHaveLength(items.length);
  if (key === 'characters') {
    await expect(rows).toHaveLength(5);
    await expect(list.querySelector('[data-slot="cover"]')).toBeNull();
  }
  for (const [index, { summary, publication }] of items.entries()) {
    const item = rows[index]!;
    const label = summary.label.value;
    const anchor = `realm-${row}-${summary.id}`;
    const via = `/${getLocale()}${realmAddressPath}?node=${key}#${anchor}`;
    await expect(publication).toMatchObject({ realmId: interfaceRealmId, subjectId: summary.id, verdict: 'adopt' });
    if (key === 'works') {
      await expect(summary.type === 'schema:CreativeWork' || summary.types.includes('schema:CreativeWork')).toBe(true);
    } else {
      await expect(summary.type).toBe(key === 'characters' ? 'wd:Q95074' : 'skos:Concept');
    }
    await expect(item.tagName).toBe('LI');
    await expect(item).toHaveAttribute('id', anchor);
    const actions = within(item).getAllByRole('link');
    await expect(actions).toHaveLength(2);
    const link = actions[0]!;
    const entry = actions[1]!;
    await expect(link).toHaveAccessibleName(label);
    const description = summary.description?.value.trim();
    await expect(link).toHaveAccessibleDescription(
      description && description !== label ? `${description} ${m.subject_discussion()}` : m.subject_discussion(),
    );
    await expect(within(key === 'characters' ? list : item).getAllByText(label)).toHaveLength(1);
    const destination = new URL(link.getAttribute('href')!, 'https://rezics.test');
    const discussion = subjectViewHref({ id: summary.id, label }, getLocale(), 'discussion');
    await expect(destination.pathname).toBe(new URL(discussion, destination).pathname);
    await expect(destination.searchParams.get('realm')).toBe(interfaceRealmId);
    await expect(destination.searchParams.get('via')).toBe(via);
    await expect(link.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await expect(entry).toBeVisible();
    await expect(entry).toHaveAccessibleName(m.rwcentry_read({ title: label }));
    const entryVia = via.replace(realmAddressPath, realmPath);
    await expect(entry).toHaveAttribute(
      'href',
      communityPublicationVisitHref({ id: summary.id, label }, interfaceRealmId, entryVia, getLocale()),
    );
    const overview = new URL(entry.getAttribute('href')!, destination);
    await expect(overview.pathname).toBe(destination.pathname.replace(/\/discussion$/, ''));
    await expect(overview.searchParams.get('realm')).toBe(interfaceRealmId);
    await expect(overview.searchParams.get('via')).toBe(entryVia);
  }
  await expect(getComputedStyle(list).overflowY).toBe('visible');
  const bounds = list.getBoundingClientRect();
  for (const heading of within(list).getAllByRole('heading', { level: 3 })) {
    await expect(heading.scrollWidth).toBeLessThanOrEqual(heading.clientWidth + 1);
    await expect(heading.getBoundingClientRect().right).toBeLessThanOrEqual(bounds.right);
  }
  await expect(shelf.queryByRole('link', { name: interfaceThreadTitle })).toBeNull();
  await latestDiscussions(view);
  const navigation = view.getByRole('navigation', { name: m.realm_view_navigation() });
  const directoryHref = `/${getLocale()}${realmAddressPath}?view=categories`;
  const back = view
    .getAllByRole('link')
    .filter((link) => !navigation.contains(link) && link.getAttribute('href') === directoryHref);
  await expect(back).toHaveLength(1);
  await expect(back[0]).toHaveAccessibleName();
  await expect(back[0]).toBeVisible();
  return { shelf, rows, back: back[0]! };
}

export const Characters: Story = {
  render: () => <PageStory visitor="Signed Out" path={shelfPath('characters')} />,
  play: async (context) => {
    await categoryShelf(await realmHome(context), 'characters');
  },
};

export const Works: Story = {
  render: () => <PageStory visitor="Signed Out" path={shelfPath('works')} />,
  play: async (context) => {
    await categoryShelf(await realmHome(context), 'works');
  },
};

export const Concepts: Story = {
  render: () => <PageStory visitor="Signed Out" path={shelfPath('concepts')} />,
  play: async (context) => {
    await categoryShelf(await realmHome(context), 'concepts');
  },
};

export const FindCharacterAndOpenEntry: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={shelfPath('characters')} />,
  play: async (context) => {
    const view = await realmHome(context);
    const { shelf, rows } = await categoryShelf(view, 'characters');
    const { items } = interfaceCharacters(getLocale());
    const { summary } = items[3]!;
    const title = summary.label.value;
    const row = rows[3]!;
    const anchors = items.map(({ summary }) => `realm-character-${summary.id}`);
    const list = { name: m.character_person_characters() };
    // This admitted page is complete. Locating an entry must neither filter it nor offer another page.
    async function expectSamePage() {
      const loaded = within(shelf.getByRole('list', list)).getAllByRole('listitem');
      await expect(loaded.map((item) => item.id)).toEqual(anchors);
      await expect(shelf.queryByRole('button', { name: m.inbox_load_more() })).toBeNull();
    }
    await expectSamePage();
    const find = view.getByRole('searchbox', { name: m.rwcatlocate_find() });
    await expect(find).toBeVisible();
    await userEvent.type(find, title);
    await expect(find).toHaveValue(title);
    await expectSamePage();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(row).toHaveFocus());
    await expectSamePage();
    await userEvent.tab();
    await expect(within(row).getByRole('link', { name: title })).toHaveFocus();
    await userEvent.tab();
    const entry = within(row).getByRole('link', { name: m.rwcentry_read({ title }) });
    await expect(entry).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { name: title, level: 1 })).toBeVisible();
    const back = await canvas.findByRole('link', { name: m.realm_publication_back() });
    await expect(back).toHaveAttribute('href', `/${getLocale()}${realmPath}?node=characters#${row.id}`);
    await userEvent.click(back);
    const restored = within(await canvas.findByRole('list', list));
    const discussion = restored.getByRole('link', { name: title });
    await expect(discussion.closest('li')).toHaveAttribute('id', row.id);
    await waitFor(() => expect(discussion.closest('li')).toHaveFocus());
  },
};

async function openDiscussion(context: Canvas, key: Shelf, index: number) {
  const view = await realmHome(context);
  const directory = await categoryDirectory(view);
  const choice = directory.getByRole('link', { name: shelves[key].title() });
  choice.focus();
  await expect(choice).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const { rows } = await categoryShelf(view, key);
  const first = within(rows[0]!).getAllByRole('link')[0]!;
  first.focus();
  await expect(first).toHaveFocus();
  for (let current = 0; current < index; current++) {
    await userEvent.tab();
    await expect(within(rows[current]!).getAllByRole('link')[1]).toHaveFocus();
    await userEvent.tab();
    await expect(within(rows[current + 1]!).getAllByRole('link')[0]).toHaveFocus();
  }
  const { summary } = shelves[key].page(getLocale()).items[index]!;
  await expect(within(rows[index]!).getByRole('link', { name: summary.label.value })).toHaveFocus();
  await userEvent.keyboard('{Enter}');
  const canvas = within(context.canvasElement);
  const contextLine = await canvas.findByText(
    m.subject_community_context_current({
      subject: summary.label.value,
      place: `${m.realm_resource_label()} · ${interfaceRealmTitle}`,
    }),
  );
  await expect(contextLine).toHaveAttribute('data-context-subject-id', summary.id);
  await expect(contextLine).toHaveAttribute('data-context-place-id', interfaceRealmId);
  const overview = canvas.getByRole('link', { name: summary.label.value });
  await expect(overview).toHaveAttribute('href', expect.stringContaining(`realm=${interfaceRealmId}`));
}

export const OpenCharacterDiscussion: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=categories`} />,
  play: (context) => openDiscussion(context, 'characters', 3),
};

export const OpenWorkDiscussion: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=categories`} />,
  play: (context) => openDiscussion(context, 'works', 0),
};

export const OpenConceptDiscussion: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=categories`} />,
  play: (context) => openDiscussion(context, 'concepts', 0),
};

export const BrowseFromHome: Story = {
  name: 'Catalogue types and linked subjects to publications and back to discussions',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={realmAddressPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    await userEvent.click(view.getByRole('link', { name: m.realm_view_categories() }));
    const directory = await categoryDirectory(view);
    await userEvent.click(directory.getByRole('link', { name: m.character_person_characters() }));
    const { back } = await categoryShelf(view, 'characters');
    await expect(await view.findByRole('link', { name: 'The fox' })).toBeVisible();
    await userEvent.click(back);
    await categoryDirectory(view);
    await userEvent.click(view.getByRole('link', { name: m.realm_view_classification() }));
    const linked = within(await view.findByRole('region', { name: m.realm_linked_subjects() }));
    await expect(await linked.findByRole('link', { name: m.realm_linked_sign_in() })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_view_classification() })).toHaveAttribute('aria-current', 'page');
    await expect(view.getByRole('link', { name: m.realm_view_categories() })).not.toHaveAttribute('aria-current');
    await userEvent.click(view.getByRole('button', { name: m.rw_realm_public_reading() }));
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(await portal.findByRole('link', { name: m.realm_view_publications() }));
    const shelf = within(await view.findByRole('region', { name: m.realm_published_heading() }));
    await expect(shelf.getByRole('link', { name: workName() })).toBeVisible();
    await expect(view.getByRole('button', { name: m.board_threads_heading() })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_view_publications() })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(view.getByRole('link', { name: interfaceRealmTitle }));
    await expect(await view.findByRole('region', { name: m.realm_board_recent() })).toBeVisible();
    await expect(view.queryByRole('region', { name: m.realm_published_heading() })).toBeNull();
    await expect(view.getByRole('heading', { level: 1 })).toHaveAttribute('aria-current', 'page');
  },
};

export const Publications: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=publications`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const shelf = within(await view.findByRole('region', { name: m.realm_published_heading() }));
    await expect(shelf.getByRole('link', { name: workName() })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_view_publications() })).toHaveAttribute('aria-current', 'page');
  },
};

export const About: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}?view=about`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const details = await view.findByRole('region', { name: m.realm_view_about() });
    await expect(details.querySelector('[data-slot="community-banner-image"]')).toBeVisible();
    const about = within(details);
    await expect(
      about.getByText('Read slowly, compare translations, and make room for another interpretation.'),
    ).toBeVisible();
    await expect(about.getByRole('heading', { name: m.board_community_rules() })).toHaveAttribute('id', 'realm-rules');
    await expect(about.getByText(m.board_community_rules_none())).toBeVisible();
  },
};

export const Catalogue: Story = {
  render: () => <PageStory visitor="Signed Out" path={`${realmPath}#realm-catalogue-works`} />,
  play: async (context) => {
    const view = await realmHome(context);
    const heading = view.getByRole('heading', { level: 2, name: m.realm_catalogue_works_heading() });
    await expect(heading).toBeVisible();
    await expect(heading).toHaveAttribute('id', 'realm-catalogue-works');
    await expect(view.getByRole('link', { name: m.realm_view_catalogue() })).toHaveAttribute('aria-current', 'page');
    // The admitted search replaces its initial loading region.
    const work = await waitFor(
      () => {
        const results = context.canvasElement.querySelector<HTMLElement>('#search-results');
        if (!results) throw new Error('The Realm catalogue has no results region.');
        return within(results).getByRole('link', { name: workName() });
      },
      { timeout: 5000 },
    );
    await expect(work).toBeVisible();
    const via = new URL(work.getAttribute('href')!, document.baseURI).searchParams.get('via');
    await expect(via).toContain(`/${getLocale()}${realmAddressPath}`);
    await expect(via).toContain('#search-results');
  },
};

export const Member: Story = {
  name: 'Home · signed-in member',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      prepareFixture={memberFixture}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    await expect(await view.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(await view.findByRole('link', { name: m.board_start_thread() })).toHaveAttribute(
      'href',
      discussionStartHref(),
    );
    const guide = await view.findByText(m.gapwelcome_title(), { selector: 'summary' });
    await userEvent.click(guide);
    const welcome = within(guide.closest('details')!);
    await expect(await welcome.findByRole('link', { name: m.gapwelcome_intro() })).toHaveAttribute(
      'href',
      `/${getLocale()}${realmAddressPath}?view=about#realm-about-heading`,
    );
    await expect(welcome.queryByText(/Read slowly, compare translations/)).toBeNull();
    await userEvent.click(guide);
    const bell = await view.findByRole('button', { name: m.realm_follow_notifications() });
    const portal = within(context.canvasElement.ownerDocument.body);
    await userEvent.click(bell);
    const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
      ? await portal.findByRole('dialog', { name: m.realm_follow_notifications() })
      : await portal.findByRole('menu');
    await userEvent.click(within(menu).getByText(m.realm_follow_discussion_notifications(), { exact: true }));
    const notifications = within(
      await portal.findByRole('dialog', { name: m.realm_follow_discussion_notifications() }),
    );
    await userEvent.click(await notifications.findByRole('button', { name: m.board_watch_start() }));
    await expect(await notifications.findByRole('button', { name: m.board_watch_stop() })).toBeEnabled();
    await waitFor(() => expect(menu).not.toBeInTheDocument());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => {
      expect(portal.queryByRole('dialog')).toBeNull();
      expect(view.getByRole('button', { name: m.realm_follow_notifications() })).toHaveFocus();
    });
  },
};

function participationFixture(member: boolean, access: ParticipationAccess = 'allowed') {
  const releaseRequests = prepareStoryServerRequests();
  const releaseParticipation = prepareRealmParticipationFixture(member, access);
  return () => {
    releaseParticipation();
    releaseRequests();
  };
}

const memberFixture = () => participationFixture(true);
const nonmemberFixture = () => participationFixture(false);

export const JoinFromPublicPost: Story = {
  name: 'Join from a profile reply and return to the same post',
  tags: ['interaction'],
  render: () => <ReadingVisit posts />,
  play: async ({ canvasElement }) => {
    const view = within(canvasElement);
    const post = () => canvasElement.ownerDocument.getElementById(`post-${realmProfilePost.id}`);
    const opener = await view.findByRole('link', {
      name: m.profile_contribution_open_post({ title: interfaceThreadTitle }),
    });
    await userEvent.click(opener);
    await waitFor(() => expect(post()).toHaveFocus());
    await expect(await view.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
    const header = canvasElement.querySelector<HTMLElement>('[data-slot="conversation-header"]')!;
    await userEvent.click(within(header).getByRole('link', { name: interfaceRealmTitle }));
    const back = () => view.getByRole('button', { name: m.realm_back_to_conversation() });
    await userEvent.click(await view.findByRole('button', { name: m.realm_join() }));
    await expect(await view.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    back().focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(post()).toHaveFocus());
    await expect(await view.findByRole('button', { name: m.thread_reply_placeholder() })).toBeEnabled();
  },
};

export const Participation: Story = {
  name: 'Home · follow without joining',
  tags: ['!dev'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      prepareFixture={nonmemberFixture}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    const portal = within(context.canvasElement.ownerDocument.body);
    const header = within(view.getByRole('region', { name: interfaceRealmTitle }));
    const more = () => header.findByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` });
    const join = () => view.getByRole('button', { name: m.realm_join() });
    await view.findByRole('button', { name: m.realm_join() });
    const bellName = m.realm_follow_notifications();
    await expect(view.queryByRole('button', { name: bellName })).toBeNull();
    await userEvent.click(await more());
    await userEvent.click(await portal.findByText(m.library_follow_privately(), { exact: true }));
    const bell = await view.findByRole('button', { name: bellName });
    await expect(join()).toBeVisible();
    const otherActions = header.queryByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` });
    if (otherActions) {
      await userEvent.click(otherActions);
      const menu = window.matchMedia('(max-width: 767px), (pointer: coarse)').matches
        ? await portal.findByRole('dialog', { name: m.report_more() })
        : await portal.findByRole('menu');
      await expect(within(menu).queryByText(m.library_follow_unfollow(), { exact: true })).toBeNull();
      await dismissMenu(menu, () => header.getByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` }));
    }
    await userEvent.click(bell);
    await userEvent.click(await portal.findByText(m.library_follow_unfollow(), { exact: true }));
    await waitFor(() => expect(view.queryByRole('button', { name: bellName })).toBeNull());
    await waitFor(() =>
      expect(header.getByRole('button', { name: `${m.report_more()}: ${interfaceRealmTitle}` })).toHaveFocus(),
    );
    await expect(join()).toBeVisible();
  },
};

export const Join: Story = {
  name: 'Home · join and follow',
  tags: ['!dev'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      path={realmPath}
      accountId={participationAccountId}
      prepareFixture={nonmemberFixture}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    const join = await view.findByRole('button', { name: m.realm_join() });
    await expect(join.closest('[data-slot="realm-membership"]')).toHaveAttribute('data-native-advice', 'admitted');
    await expect(view.getByRole('link', { name: m.board_start_thread() })).toHaveAttribute(
      'href',
      discussionStartHref(),
    );
    join.focus();
    await userEvent.keyboard('{Enter}');
    await expect(await view.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_join() })).toBeNull();
    const notifications = await view.findByRole('button', { name: m.realm_follow_notifications() }, { timeout: 6000 });
    await expect(notifications).toBeVisible();
    const membership = view.getByRole('region', { name: m.realm_membership_label() });
    await expect(membership).toHaveFocus();
    const guide = within(membership).getByText(m.gapwelcome_title()).closest('details')!;
    await expect(guide).toHaveAttribute('open');
    await expect(within(guide).getByText(interfaceThreadTitle)).toBeVisible();
  },
};

export const StartDiscussion: Story = {
  name: 'Start a discussion and return to this Realm',
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      prepareFixture={memberFixture}
      path={realmAddressPath}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    const start = await view.findByRole('link', { name: m.board_start_thread() });
    await expect(start).toHaveAttribute('href', discussionStartHref());
    await expect(view.queryByRole('button', { name: m.board_start_thread() })).toBeNull();
    await userEvent.click(start);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('heading', { level: 1, name: m.thread_new_heading() })).toBeVisible();
    await expect(await canvas.findByRole('textbox', { name: m.thread_title_label() })).toBeVisible();
    const writer = within(canvas.getByRole('article'));
    await expect(writer.getByText(`r/${interfaceRealmAddress}`)).toBeVisible();
    const back = writer.getByRole('link', { name: interfaceRealmTitle });
    await expect(back).toHaveAttribute('href', `/${getLocale()}${realmPath}`);
    await userEvent.click(back);
    const restored = await realmHome(context);
    await expect(restored.getByRole('heading', { level: 1 })).toHaveAttribute('aria-current', 'page');
    await expect(await restored.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(await restored.findByRole('link', { name: m.board_start_thread() })).toBeVisible();
  },
};

export const GuestDiscussion: Story = {
  name: 'Sign in to start a discussion',
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={realmAddressPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const start = await view.findByRole('button', { name: m.board_start_thread() });
    await expect(view.queryByRole('link', { name: m.board_start_thread() })).toBeNull();
    await userEvent.click(start);
    const dialog = await within(context.canvasElement.ownerDocument.body).findByRole('dialog', {
      name: m.board_start_thread(),
    });
    await expect(dialog).toHaveTextContent(`${interfaceRealmTitle} · r/${interfaceRealmAddress}`);
    await expect(within(dialog).getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      `/auth/sign-in?return_to=${encodeURIComponent(discussionStartHref())}`,
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(start).toHaveFocus());
    await expect(view.getByRole('button', { name: m.realm_join() })).toBeVisible();
  },
};

const readOnlyFixture = () => participationFixture(false, 'read-only');
const joinDeniedFixture = () => participationFixture(false, 'join-denied');

export const ReadOnly: Story = {
  name: 'Read discussions without participation access',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      prepareFixture={readOnlyFixture}
      path={realmPath}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    await expect(await view.findByText(m.realm_native_access_denied())).toBeVisible();
    await expect(view.queryByRole('link', { name: m.board_start_thread() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.board_start_thread() })).toBeNull();
    await expect(view.queryByRole('button', { name: m.realm_join() })).toBeNull();
    await expect(view.getByRole('link', { name: interfaceThreadTitle })).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_board_recent() })).toBeVisible();
  },
};

export const ParticipationWithoutJoin: Story = {
  name: 'Discussion permitted without Join',
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      prepareFixture={joinDeniedFixture}
      path={realmPath}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    await expect(await view.findByText(m.rw_realm_public_join_denied())).toBeVisible();
    await expect(view.queryByRole('button', { name: m.realm_join() })).toBeNull();
    await expect(view.getByRole('link', { name: m.board_start_thread() })).toBeVisible();
    await expect(view.queryByRole('link', { name: m.rw_realm_manage() })).toBeNull();
  },
};

export const Polls: Story = {
  name: 'Browse poll status and return to discussions',
  parameters: { admitted: ['community_poll_directory', 'personal_library'] },
  tags: ['!dev', 'interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={participationAccountId}
      prepareFixture={memberFixture}
      path={realmAddressPath}
    />
  ),
  play: async (context) => {
    const view = await realmHome(context);
    const directory = await view.findByRole('link', { name: m.realm_view_polls() });
    await expect(directory).toHaveAttribute('href', `/${getLocale()}${realmAddressPath}?view=polls`);
    await userEvent.click(directory);
    const filters = within(await view.findByRole('navigation', { name: m.realm_polls_status() }));
    await expect(filters.getByRole('link', { name: m.realm_polls_open() })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(filters.getByRole('link', { name: m.realm_polls_closed() }));
    await waitFor(() =>
      expect(view.getByRole('link', { name: m.realm_polls_closed() })).toHaveAttribute('aria-current', 'page'),
    );
    await expect(await view.findByText(m.realm_polls_empty())).toBeVisible();
    await expect(view.getByRole('link', { name: m.realm_view_polls() })).toHaveAttribute('aria-current', 'page');
    await userEvent.click(view.getByRole('link', { name: interfaceRealmTitle }));
    await expect(await view.findByRole('region', { name: m.realm_board_recent() })).toBeVisible();
    await expect(view.getByRole('heading', { level: 1 })).toHaveAttribute('aria-current', 'page');
  },
};

export const ReturnFromDiscussions: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory visitor="Signed Out" path={realmAddressPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    await userEvent.click(view.getByRole('link', { name: m.realm_board_recent() }));
    const canvas = within(context.canvasElement);
    const list = within(await canvas.findByRole('region', { name: m.rw_discover_all() }));
    await expect(list.getByRole('link', { name: newestRealmDiscussions[3]!.title })).toBeVisible();
    const nav = within(canvas.getByRole('navigation', { name: m.realm_view_navigation() }));
    const back = nav.getByRole('link', { name: `${interfaceRealmTitle} r/${interfaceRealmAddress}` });
    await expect(back).toHaveAttribute('href', `/${getLocale()}${realmPath}`);
    await userEvent.click(back);
    const restored = await realmHome(context);
    await expect(restored.getByRole('heading', { level: 1 })).toHaveAttribute('aria-current', 'page');
    await expect(restored.getByRole('region', { name: m.realm_board_recent() })).toBeVisible();
  },
};

export const DiscussionVisit: Story = {
  name: 'Home to discussion and back',
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed Out" path={realmPath} />,
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const view = await realmHome(context);
    const thread = view.getByRole('link', { name: interfaceThreadTitle });
    const home = `/${getLocale()}${realmPath}`;
    await expect(new URL(thread.getAttribute('href')!, document.baseURI).searchParams.get('placeReturn')).toBe(home);
    await userEvent.click(thread);
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle })).toBeVisible();
    const opening = context.canvasElement.querySelector('[data-block-id="translation-question"]');
    await expect(opening).toHaveTextContent('Which translation would you read again?');

    const publication = within(canvas.getByRole('navigation', { name: m.board_context_label() }));
    await userEvent.click(publication.getByRole('link', { name: interfaceRealmTitle }));
    const restored = await realmHome(context);
    await expect(restored.getByRole('region', { name: m.realm_board_recent() })).toBeVisible();
  },
};

export const DiscussionVotes: Story = {
  name: 'Vote from Realm Home and discussion',
  tags: ['!dev'],
  render: () => <PageStory visitor="Signed In" credentialMode="session" path={realmPath} />,
  play: async (context) => {
    const view = await realmHome(context);
    const feed = within(view.getByRole('region', { name: m.realm_board_recent() }));
    const realmRow = feed.getByRole('heading', { name: interfaceThreadTitle }).closest('li')!;
    const score = (row: Element) => row.querySelector('[data-slot="vote-control"] output')?.textContent;
    const upvote = new RegExp(`^${m.reaction_upvote()}`);
    const downvote = new RegExp(`^${m.reaction_downvote()}`);
    await waitFor(() => expect(within(realmRow).getByRole('button', { name: upvote })).toBeEnabled());
    await expect(score(realmRow)).toBe('288');
    await userEvent.click(within(realmRow).getByRole('button', { name: upvote }));
    await waitFor(() => expect(score(realmRow)).toBe('289'));

    const canvas = within(context.canvasElement);
    await userEvent.click(within(realmRow).getByRole('link', { name: interfaceThreadTitle }));
    await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle });
    const opening = await waitFor(() => {
      const item = context.canvasElement.querySelector<HTMLElement>('[data-slot="post-reading-frame"]');
      if (!item) throw new Error('The discussion opening post has not loaded.');
      expect(score(item)).toBe('289');
      return item;
    });
    const downvoteOpening = async () => {
      const button = await within(opening).findByRole('button', { name: downvote });
      await waitFor(() => expect(button).toBeEnabled());
      await userEvent.click(button);
    };
    await downvoteOpening();
    await waitFor(() => expect(score(opening)).toBe('287'));
    await downvoteOpening();
    await waitFor(() => expect(score(opening)).toBe('288'));
  },
};
