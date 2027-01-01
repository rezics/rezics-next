import { followingReturnLocationState } from '../../../library/following-reading/return-context';
import { interfaceRealmTitle, interfaceThreadTitle } from '../../../kernel/fake/realm-home-interface';
import { openResourceDetails } from '../../support/resource-details';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import followsRecording from '../../../kernel/recorded/library-follows.json';
import {
  followingStoryCategories,
  followingStoryCollectionId,
  followingStoryCursor,
  followingStorySpaceId,
  followingStoryZoneId,
  followingStoryZoneTitle,
  libraryFollowingStoryReads,
  setLibraryFollowingStoryAdmission,
  setFollowingAccountIdentity,
  setLibraryFollowingStoryMode,
  type LibraryFollowingStoryMode,
} from '../../../kernel/fake/library-following-story';
import {
  PageStory,
  libraryFollowingReady,
  libraryFollowingKeyboardInteraction,
  libraryHeadingReady,
  pagePaths,
  pageReady,
  type PageStoryContext,
} from '../../page';

const meta = {
  title: 'Library/Following/Following',
  id: 'pages-library-following',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'One native Following page presents identity and kind before independent Open, Inspect and removal controls. Selected Realm details come from one deliberate read; references and follow meaning are disclosed separately. Routed stories include admission withdrawal, a persisted-document return and retry at the same kind/cursor. These synthetic transitions are source acceptance cases for later browser verification.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

let currentPage: PageStoryContext | null = null;
function capturePage(context: PageStoryContext) {
  currentPage = context;
  return () => {
    if (currentPage === context) currentPage = null;
  };
}

function FollowingStory(mode: LibraryFollowingStoryMode = 'recorded', path: string = pagePaths['library-following']) {
  setLibraryFollowingStoryMode(mode);
  return <PageStory visitor="Signed In" path={path} onReady={capturePage} />;
}

async function followRow(canvasElement: HTMLElement, title: string) {
  await pageReady({ canvasElement });
  const heading = await within(canvasElement).findByRole('heading', { level: 2, name: title });
  const row = heading.closest<HTMLElement>('li[data-slot="list-row"]');
  if (!row) throw new globalThis.Error(`Missing Following row: ${title}`);
  return row;
}

async function followMenu(canvasElement: HTMLElement, title: string, name = m.library_follow_unfollow()) {
  const row = await followRow(canvasElement, title);
  await userEvent.click(within(row).getByRole('button', { name: m.library_follow_more_actions({ title }) }));
  const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
  const menu = await within(canvasElement.ownerDocument.body).findByRole(
    sheet ? 'dialog' : 'menu',
    sheet ? { name: m.library_follow_more_actions({ title }) } : undefined,
  );
  const action = await within(menu).findByRole(sheet ? 'button' : 'menuitem', { name });
  await waitFor(() => expect(action).toBeVisible());
  return action;
}

export const SignedIn: Story = {
  name: 'Following across kinds',
  render: () => FollowingStory('realm-sources'),
};

export const AcrossRealms: Story = {
  name: 'Read discussions across two followed Realms',
  render: () => FollowingStory('realm-sources', '/library/following?kind=realm'),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole('button', { name: m.gapmix_title() }));
    for (const name of [followsRecording.follows[0]!.target.label, interfaceRealmTitle])
      await userEvent.click(await canvas.findByRole('checkbox', { name }));
    const discussions = { name: m.gapmix_title() };
    await expect(canvas.queryByRole('list', discussions)).toBeNull();
    await userEvent.click(canvas.getByRole('button', { name: m.gapmix_load({ count: '2' }) }));
    const list = await canvas.findByRole('list', discussions);
    const link = within(list).getByText(interfaceThreadTitle).closest('a');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(canvas.getByText(m.gapmix_empty())).toBeVisible();
    await expect(canvas.queryByText(m.gapmixpages_unavailable())).toBeNull();
  },
};

export const InspectSubject: Story = {
  tags: ['interaction'],
  name: 'Inspect a followed book and return',
  play: async (context) => {
    await libraryFollowingReady(context);
    const rows = context.canvasElement.querySelectorAll('[data-follow-target-type]');
    await expect([...rows].map((row) => row.getAttribute('data-follow-target-type'))).toEqual([
      'realm',
      'collection',
      'subject',
      'subject',
    ]);
    const canvas = within(context.canvasElement);
    const covered = await followRow(context.canvasElement, 'The Little Prince');
    await expect(covered.querySelector('[data-content-item-slot="visual"]')).not.toBeNull();
    await expect(canvas.getByRole('link', { name: 'Kokoro' })).toBeVisible();
    await expect(
      canvas.getByRole('link', {
        name: followsRecording.follows[0]!.target.label,
      }),
    ).toHaveAttribute('href', `/${getLocale()}/realms/by-address/quiet-novel-club`);
    const title = 'Kokoro';
    const row = within(await followRow(context.canvasElement, title));
    await expect(row.getByText(m.library_follow_reason_library())).toBeVisible();
    const inspect = row.getByRole('button', { name: m.following_reading_inspect_target({ title }) });
    const entry = row.getByRole('link', { name: title }).getAttribute('href');
    inspect.focus();
    const before = inspect.getBoundingClientRect();
    await userEvent.keyboard('{Enter}');
    const dialog = await canvas.findByRole('dialog', { name: title });
    await expect(inspect.getBoundingClientRect().x).toBe(before.x);
    await expect(inspect.getBoundingClientRect().y).toBe(before.y);
    const links = within(await within(dialog).findByRole('navigation', { name: m.rwfollowdesk_links({ title }) }));
    await expect(links.getByRole('link', { name: m.changes_title() })).toHaveAttribute('href', `${entry}/changes`);
    await expect(links.getByRole('link', { name: m.subject_sources() })).toHaveAttribute('href', `${entry}/sources`);
    await expect(links.getByRole('link', { name: m.subject_discussion() })).toHaveAttribute(
      'href',
      `${entry}/discussion`,
    );
    const proposals = links.getByRole('link', { name: m.candidate_entry() });
    await expect(proposals).toHaveAttribute('href', `${entry}/details#candidate-review`);
    proposals.focus();
    await userEvent.keyboard('{Escape}');
    await expect(inspect).toHaveFocus();
  },
  render: () => FollowingStory(),
};

export const AccountAndSubject: Story = {
  render: () => FollowingStory('account-attribution', '/library/following?kind=actor'),
  play: async ({ canvasElement }) => {
    const name = 'Mina Chen · 陳敏';
    const row = await followRow(canvasElement, name);
    const action = name + ' · @minac';
    await expect(within(row).getByText('@minac')).toBeVisible();
    const view = within(row);
    const id = followsRecording.follows[2]!.targetId;
    await expect(view.queryByText(m.library_follow_count_context_subject())).toBeNull();
    await expect(view.getByRole('link', { name: action })).toHaveAttribute(
      'href',
      expect.stringContaining(`/${getLocale()}/subjects/${id}/`),
    );
    const article = row.closest('article')!;
    const kinds = within(article).getByRole('navigation', { name: m.following_kind_label() });
    await expect(within(kinds).getByText(m.character_person_people())).toBeVisible();
    await expect(within(article).getByRole('link', { name: m.following_browse_accounts() })).toHaveAttribute(
      'href',
      `/${getLocale()}/search?kinds=account`,
    );
    await expect(article.querySelectorAll('[data-follow-target]')).toHaveLength(1);
    const counts = within(article).getByRole('link', { name: m.library_follow_counts_heading() });
    await expect(counts).toHaveAttribute('href', `/${getLocale()}/library/follow-counts`);
    await expect(counts.compareDocumentPosition(kinds) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const inspect = view.getByRole('button', { name: m.following_reading_inspect_target({ title: action }) });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const dialog = await within(article).findByRole('dialog', { name: action });
    await expect(within(dialog).getByRole('heading', { name: action })).toHaveFocus();
    await expect(within(dialog).getByText(m.home_card_kind_account())).toBeVisible();
    await expect(
      within(dialog).queryByRole('navigation', { name: m.rwfollowdesk_links({ title: action }) }),
    ).toBeNull();
    const details = await openResourceDetails(dialog, m.following_reading_details());
    await expect(details.getByText(id)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(details.queryByText(id)).not.toBeInTheDocument());
    await expect(article.scrollWidth).toBeLessThanOrEqual(article.clientWidth + 1);
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inspect).toHaveFocus());
    await expect(within(article).queryByRole('dialog')).toBeNull();
  },
};

export const RealmCategories: Story = {
  render: () => FollowingStory('realm-categories'),
  play: async ({ canvasElement }) => {
    await libraryHeadingReady({ canvasElement }, m.library_following_heading);
    const canvas = within(canvasElement);
    const filter = { name: m.rwcatfollow_categories() };
    const kinds = await canvas.findByRole('navigation', { name: m.following_kind_label() });
    const picker = within(kinds).queryByRole('button', { expanded: false });
    if (picker) await userEvent.click(picker);
    await userEvent.click(await within(canvasElement.ownerDocument.body).findByRole('link', filter));
    await waitFor(() => expect(libraryFollowingStoryReads().at(-1)?.targetType).toBe('realm_category'));
    await waitFor(() => {
      if (picker) return expect(canvas.getByRole('button', filter)).toBeVisible();
      return expect(canvas.getByRole('link', filter)).toHaveAttribute('aria-current', 'page');
    });
    await waitFor(() => expect(canvasElement.querySelectorAll('[data-follow-target-type]')).toHaveLength(4));
    const names = {
      characters: m.subject_characters(),
      works: m.subject_works(),
      concepts: m.rwcatfollow_concepts(),
    };
    for (const { targetId, category } of followingStoryCategories) {
      const realm = followsRecording.follows[0]!.target.label;
      const title = m.rwcatfollow_name({ realm, category: names[category] });
      const href = `/${getLocale()}/realms/${followingStorySpaceId}?node=${category}#realm-${category}-heading`;
      const row = canvasElement.querySelector<HTMLElement>(`[data-follow-target="${targetId}"]`)!;
      await expect(within(row).getByText(names[category])).toBeVisible();
      await expect(canvas.getByRole('link', { name: title })).toHaveAttribute('href', href);
      await expect(canvas.getByRole('button', { name: m.library_follow_more_actions({ title }) })).toBeVisible();
      const inspect = canvas.getByRole('button', { name: m.following_reading_inspect_target({ title }) });
      await userEvent.click(inspect);
      const panel = await canvas.findByRole('dialog', { name: `${realm} ${names[category]}` });
      await expect(within(panel).getByRole('heading', { name: realm })).toHaveFocus();
      await expect(within(panel).getByRole('link')).toHaveAttribute('href', href);
      const details = await openResourceDetails(panel, m.following_reading_details());
      await expect(details.getByText(targetId)).toBeVisible();
      await userEvent.keyboard('{Escape}');
      await waitFor(() => expect(panel.contains(panel.ownerDocument.activeElement)).toBe(true));
      await userEvent.keyboard('{Escape}');
      await expect(inspect).toHaveFocus();
    }
    const hidden = canvas.getByText(m.library_subject_unavailable()).closest('li')!;
    await expect(within(hidden).getByText(m.rwcatfollow_category())).toBeVisible();
    await expect(within(hidden).queryByRole('link')).toBeNull();
  },
};

export const PublisherPages: Story = {
  name: 'Followed Pages with the same name and a withheld Page',
  render: () => FollowingStory('publisher-pages', '/library/following?kind=page'),
};

export const NativeZoneInspection: Story = {
  render: () => FollowingStory('native-zone'),
  play: async ({ canvasElement }) => {
    let row = await followRow(canvasElement, followingStoryZoneTitle);
    await expect(within(row).getByText(m.library_following_kind_zone(), { exact: true })).toBeVisible();
    await userEvent.click(within(row.closest('article')!).getByRole('link', { name: m.following_kind_zone() }));
    await waitFor(() => expect(libraryFollowingStoryReads().at(-1)?.targetType).toBe('zone'));
    row = await followRow(canvasElement, followingStoryZoneTitle);
    await expect(within(row).getByRole('link', { name: followingStoryZoneTitle })).toHaveAttribute(
      'href',
      `/${getLocale()}/zones/${followingStoryZoneId}`,
    );
    await userEvent.click(
      within(row).getByRole('button', {
        name: m.following_reading_inspect_target({ title: followingStoryZoneTitle }),
      }),
    );
    const panel = await within(canvasElement).findByRole('dialog');
    await expect(within(panel).getByRole('heading', { name: followingStoryZoneTitle })).toHaveFocus();
    const details = await openResourceDetails(panel, m.following_reading_details());
    await expect(details.getByText(m.following_reading_zone_id())).toBeVisible();
    await expect(details.getByText(followingStoryZoneId)).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(libraryFollowingStoryReads().some(({ targetType }) => targetType === null)).toBe(true);
  },
};

export const ZoneUnavailableDestination: Story = {
  render: () => FollowingStory('zone-unavailable', `${pagePaths['library-following']}?kind=zone`),
  play: async ({ canvasElement }) => {
    const row = await followRow(canvasElement, followingStoryZoneTitle);
    await expect(within(row).queryByRole('link')).toBeNull();
    await expect(within(row).getByText(m.following_reading_no_destination())).toBeVisible();
    const hidden = canvasElement.querySelector<HTMLElement>('[data-follow-target$="000085"]')!;
    await expect(within(hidden).getByText(m.library_subject_unavailable())).toBeVisible();
    await expect(within(hidden).queryByRole('link')).toBeNull();
    await userEvent.click(
      within(row).getByRole('button', {
        name: m.following_reading_inspect_target({ title: followingStoryZoneTitle }),
      }),
    );
    const panel = await within(canvasElement).findByRole('dialog');
    await expect(within(panel).getByText(m.following_reading_no_destination())).toBeVisible();
    await expect(within(panel).queryByRole('link')).toBeNull();
  },
};

export const KeyboardMenuInteraction: Story = {
  name: 'Interaction: keyboard actions menu',
  tags: ['interaction'],
  play: libraryFollowingKeyboardInteraction,
  render: () => FollowingStory(),
};

export const UnfollowMenu: Story = {
  render: () => FollowingStory(),
  play: async (context) => {
    await pageReady(context);
    await followMenu(context.canvasElement, 'Kokoro');
  },
};

export const Empty: Story = {
  render: () => FollowingStory('none'),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_following_heading);
    await expect(await within(context.canvasElement).findByText(m.library_following_empty())).toBeVisible();
  },
};

export const InactivePage: Story = {
  render: () => FollowingStory('inactive-page'),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_following_heading);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.library_following_page_empty())).toBeVisible();
    const next = canvas.getByRole('link', { name: (name) => name.startsWith(m.search_window_next()) });
    await expect(next).toHaveAttribute('href', `/${getLocale()}/library/following?cursor=next-page`);
    await userEvent.click(next);
    await followRow(context.canvasElement, 'Kokoro');
  },
};

export const AfterLastUnfollow: Story = {
  render: () => FollowingStory('last-follow'),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await userEvent.click(await followMenu(context.canvasElement, 'Kokoro'));
    await expect(await canvas.findByText(m.library_follow_removed())).toBeVisible();
    await expect(await canvas.findByText(m.library_following_page_empty())).toBeVisible();
    await expect(canvas.getByRole('link', { name: m.library_collections_first_page() })).toHaveAttribute(
      'href',
      `/${getLocale()}/library/following`,
    );
    await expect(canvas.getByRole('link', { name: m.search_heading() })).toHaveAttribute(
      'href',
      `/${getLocale()}/search`,
    );
    await expect(canvas.queryByRole('link', { name: 'Kokoro' })).toBeNull();
  },
};

export const LongContent: Story = {
  render: () => FollowingStory('many'),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_following_heading);
    await expect(
      await within(context.canvasElement).findByRole('heading', { name: 'Following item 20' }),
    ).toBeVisible();
  },
};

export const OlderFollow: Story = {
  name: 'Later page, visibility saved despite a lost reply',
  render: () => FollowingStory('many', pagePaths['library-following'] + '?cursor=next-page'),
};

export const OlderFollowRecovery: Story = {
  ...OlderFollow,
  name: 'Later page, confirm the same follow after a lost reply',
  play: async ({ canvasElement }) => {
    const title = 'Quiet novels for long evenings';
    const row = await followRow(canvasElement, title);
    const trigger = within(row).getByRole('button', { name: m.library_follow_more_actions({ title }) });
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await followMenu(canvasElement, title, m.library_follow_visibility()));
    const panel = within(await body.findByRole('dialog', { name: new RegExp(title) }));
    await panel.findByText(m.library_visibility_public());
    await expect(panel.getAllByRole('radio')[1]!).toHaveAttribute('aria-checked', 'true');
    await userEvent.click(panel.getByText(m.library_visibility_private()));
    await userEvent.click(panel.getByRole('button', { name: m.library_subject_save() }));
    await panel.findByText(m.settings_saved() + ' · ' + m.library_visibility_private());
    await userEvent.click(panel.getByRole('button', { name: m.library_destination_close() }));
    await waitFor(() => expect(trigger).toHaveFocus());
    await expect(libraryFollowingStoryReads().at(-1)?.cursor).toBe('next-page');
  },
};

export const Unavailable: Story = {
  render: () => {
    const page = FollowingStory();
    setLibraryFollowingStoryAdmission('unavailable');
    return page;
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(m.library_follow_unavailable())).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.library_follow_retry() })).toBeEnabled();
  },
};

export const Error: Story = {
  ...Unavailable,
  render: () => FollowingStory('error'),
};

export const HiddenTarget: Story = {
  render: () => FollowingStory('hidden'),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_following_heading);
    const canvas = within(context.canvasElement);
    const unavailable = await canvas.findAllByText(m.library_subject_unavailable(), { exact: true });
    await expect(unavailable).toHaveLength(2);
    await expect(canvas.getByRole('link', { name: 'Kokoro' })).toBeVisible();
  },
};

export const UnfollowFailure: Story = {
  render: () => FollowingStory('unfollow-failure'),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const row = await followRow(context.canvasElement, 'Kokoro');
    await expect(row).not.toHaveClass(/border|bg-card|shadow/);
    await userEvent.click(await followMenu(context.canvasElement, 'Kokoro'));
    await expect(await within(row).findByRole('alert')).toHaveTextContent(
      m.library_follow_unconfirmed({ action: m.library_follow_unfollow() }),
    );
    await expect(within(row).getByRole('button', { name: m.library_follow_unfollow() })).toBeEnabled();
    await expect(canvas.getByRole('link', { name: 'Kokoro' })).toBeVisible();
  },
};

export const ListRowBehavior: Story = {
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const link = await canvas.findByRole('link', { name: 'Kokoro' });
    const row = await followRow(context.canvasElement, 'Kokoro');
    await expect(row).not.toHaveClass(/border|bg-card|shadow/);
    await userEvent.hover(row as HTMLElement);
    await userEvent.click(link);
    await expect(await canvas.findByRole('heading', { level: 1, name: 'Kokoro' })).toBeVisible();
  },
  render: () => FollowingStory(),
};

export const RemoveUnavailableTarget: Story = {
  render: () => FollowingStory('hidden'),
  play: async ({ canvasElement, ...context }) => {
    await libraryHeadingReady({ canvasElement, ...context }, m.library_following_heading);
    const canvas = within(canvasElement);
    const section = await waitFor(() => {
      const collection = canvasElement.querySelector<HTMLElement>('[data-follow-target-type="collection"]');
      if (!collection) throw new globalThis.Error('Waiting for the unavailable collection');
      return collection;
    });
    const heading = await within(section).findByRole('heading', { level: 2, name: m.library_subject_unavailable() });
    const row = heading.closest<HTMLElement>('li[data-slot="list-row"]');
    if (!row) throw new globalThis.Error('Unavailable follow row is missing');
    await expect(within(row).queryByRole('link')).toBeNull();
    await userEvent.click(
      within(row).getByRole('button', {
        name: m.library_follow_more_actions({
          title: [
            m.library_following_kind_collection(),
            m.library_subject_unavailable(),
            '…' + followingStoryCollectionId.slice(-6),
          ].join(' · '),
        }),
      }),
    );
    const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
    const body = within(canvasElement.ownerDocument.body);
    const remove = await body.findByRole(sheet ? 'button' : 'menuitem', { name: m.library_follow_unfollow() });
    await userEvent.click(remove);
    await expect(await canvas.findByText(m.library_follow_removed())).toBeVisible();
    await expect(row).not.toBeInTheDocument();
    await expect(canvas.getAllByText(m.library_subject_unavailable(), { exact: true })).toHaveLength(1);
  },
};

async function inspectCommunity(canvasElement: HTMLElement) {
  await libraryHeadingReady({ canvasElement }, m.library_following_heading);
  const row = await waitFor(() => {
    const first = canvasElement.querySelector<HTMLElement>('[data-follow-target-type="realm"]');
    if (!first) throw new globalThis.Error('Waiting for a followed Realm');
    return first;
  });
  await userEvent.click(
    within(row).getByRole('button', {
      name: m.following_reading_inspect_target({ title: row.querySelector('h2')!.textContent! }),
    }),
  );
}

export const InspectionReady: Story = {
  render: () => FollowingStory(),
  play: async ({ canvasElement }) => {
    await libraryFollowingReady({ canvasElement });
    await inspectCommunity(canvasElement);
    const panel = await within(canvasElement).findByRole('dialog');
    await expect(await within(panel).findByText(m.following_reading_current_identity())).toBeVisible();
    await expect(within(panel).getByText(/A reading circle for long evenings/)).toBeVisible();
    await expect(within(panel).getByRole('link', { name: m.realm_membership_label() })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${followingStorySpaceId}`,
    );
    const details = await openResourceDetails(panel, m.following_reading_details());
    await expect(details.getByText(followingStorySpaceId)).toBeVisible();
    await expect(details.getByText(m.following_reading_remove_meaning())).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};
export const CommunityPreparing: Story = {
  render: () => FollowingStory('reading-preparing'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByText(m.following_reading_preparing())).toBeVisible();
  },
};
export const InspectionUnavailable: Story = {
  render: () => FollowingStory('reading-unavailable'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByText(m.following_reading_unavailable())).toBeVisible();
  },
};
export const InspectionDenied: Story = {
  render: () => FollowingStory('reading-denied'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByText(m.following_reading_denied())).toBeVisible();
  },
};
export const InspectionRetired: Story = {
  render: () => FollowingStory('reading-retired'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByText(m.following_reading_retired())).toBeVisible();
  },
};
export const NoDestination: Story = {
  render: () => FollowingStory('reading-no-destination'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByText(m.following_reading_no_destination())).toBeVisible();
  },
};
export const LongLocalizedInspection: Story = {
  render: () => FollowingStory('reading-long'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByRole('dialog')).toBeVisible();
  },
};
export const CurrentSourceInspection: Story = {
  render: () => FollowingStory('reading-current-source'),
  play: async ({ canvasElement }) => {
    await inspectCommunity(canvasElement);
    await userEvent.click(within(canvasElement).getByRole('button', { name: m.following_reading_refresh() }));
    await waitFor(() => expect(within(canvasElement).queryByRole('dialog')).toBeNull());
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByRole('dialog')).toBeVisible();
  },
};

export const CollectionExposureWithdrawal: Story = {
  render: () => FollowingStory(),
  play: async ({ canvasElement }) => {
    await libraryFollowingReady({ canvasElement });
    const row = canvasElement.querySelector<HTMLElement>(`[data-follow-target="${followingStoryCollectionId}"]`)!;
    const inspect = within(row).getByRole('button', {
      name: m.following_reading_inspect_target({ title: 'Quiet novels for long evenings' }),
    });
    await userEvent.click(inspect);
    const panel = await within(canvasElement).findByRole('dialog');
    const oldOpen = within(panel).getByRole('link');
    currentPage!.queryClient.setQueriesData<{ subject: string; admitted: string[] }>(
      { predicate: ({ queryKey }) => queryKey[0] === 'exposure' && queryKey[1] === 'viewer' },
      (previous) =>
        previous ? { ...previous, admitted: previous.admitted.filter((value) => value !== 'collections') } : previous,
    );
    await expect(oldOpen.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(false);
    await waitFor(() => expect(panel).not.toBeInTheDocument());
    await expect(within(row).queryByRole('link')).toBeNull();
    await expect(within(row).getByText(m.following_reading_collection_withdrawn())).toBeVisible();
    await expect(
      within(row).getByRole('button', {
        name: m.library_follow_more_actions({ title: 'Quiet novels for long evenings' }),
      }),
    ).toBeEnabled();
    await userEvent.click(inspect);
    const current = await within(canvasElement).findByRole('dialog');
    await expect(within(current).getByText(m.following_reading_collection_withdrawn())).toBeVisible();
    await expect(within(current).queryByRole('link')).toBeNull();
  },
};

export const ReturnToChangedPage: Story = {
  name: 'Return after a follow moved off this page',
  render: () => FollowingStory(),
  play: async (context) => {
    await libraryFollowingReady(context);
    const canvas = within(context.canvasElement);
    const previous = window.history.state;
    // The story host keeps its iframe address. Supply the bookmark a normal visit would have captured.
    const bookmark = followingReturnLocationState({
      locale: getLocale(),
      subject: 'story-viewer',
      cursor: null,
      kind: 'all',
      targetId: '00000000-0000-4000-8000-000000000088',
    });
    try {
      window.history.replaceState({ ...previous, ...bookmark }, '');
      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      await canvas.findByText(m.following_reading_return_preparing());
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      await expect(await canvas.findByText(m.following_reading_return_missing())).toBeVisible();
      await expect(canvas.getByRole('heading', { level: 1 })).toHaveFocus();
      await expect(canvas.queryByRole('dialog')).toBeNull();
    } finally {
      window.history.replaceState(previous, '');
    }
  },
};

export const ReturnReadmission: Story = {
  render: () =>
    FollowingStory(
      'return-readmission',
      `${pagePaths['library-following']}?cursor=${encodeURIComponent(followingStoryCursor)}`,
    ),
  play: async ({ canvasElement }) => {
    await libraryFollowingReady({ canvasElement });
    await inspectCommunity(canvasElement);
    await within(canvasElement).findByText(m.following_reading_current_identity());
    const oldRow = canvasElement.querySelector<HTMLElement>(`[data-follow-target="${followingStorySpaceId}"]`)!;
    window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
    await waitFor(() => expect(within(canvasElement).queryByRole('dialog')).toBeNull());
    await expect(within(oldRow).queryByRole('link')).toBeNull();
    await expect(within(canvasElement).getByText(m.following_reading_return_preparing())).toBeVisible();
    setLibraryFollowingStoryAdmission('denied');
    window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
    await expect(await within(canvasElement).findByText(m.public_account_denied())).toBeVisible();
    await expect(canvasElement.querySelector('[data-follow-target]')).toBeNull();
    const beforeReadmission = libraryFollowingStoryReads().length;
    setLibraryFollowingStoryAdmission('ready');
    await userEvent.click(within(canvasElement).getByRole('button', { name: m.following_reading_refresh() }));
    const currentRow = await followRow(canvasElement, 'A quiet space, open again');
    await expect(
      within(currentRow).getByRole('link', {
        name: 'A quiet space, open again',
      }),
    ).toHaveAttribute('href', `/${getLocale()}/realms/by-address/quiet-novel-club`);
    await expect(within(canvasElement).queryByRole('dialog')).toBeNull();
    const reads = libraryFollowingStoryReads();
    await expect(reads.length).toBeGreaterThan(beforeReadmission);
    await expect(reads.every((read) => read.cursor === followingStoryCursor && read.targetType === null)).toBe(true);
    await inspectCommunity(canvasElement);
    await expect(await within(canvasElement).findByText(m.following_reading_current_identity())).toBeVisible();
  },
};

export const FirstListRecovery: Story = {
  ...Unavailable,
  tags: ['!dev', 'interaction'],
  name: 'Interaction · retry an interrupted first visit to Following',
  play: async (context) => {
    await Unavailable.play!(context);
    const { canvas, canvasElement } = context;
    const href = currentPage!.router.history.location.href;
    const attempts = libraryFollowingStoryReads().length;
    setLibraryFollowingStoryAdmission('ready');
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_retry() }));
    await followRow(canvasElement, followsRecording.follows[0]!.target.label);
    await expect(canvas.queryByText(m.library_follow_unavailable())).toBeNull();
    await expect(currentPage!.router.history.location.href).toBe(href);
    await expect(libraryFollowingStoryReads().slice(attempts)).toEqual([{ cursor: null, targetType: null }]);
  },
};

export const SameCursorRetry: Story = {
  render: () =>
    FollowingStory(
      'same-cursor-retry',
      `${pagePaths['library-following']}?kind=collection&cursor=${encodeURIComponent(followingStoryCursor)}`,
    ),
  play: async ({ canvasElement }) => {
    await followRow(canvasElement, 'Quiet novels for long evenings');
    const canvas = within(canvasElement);
    const refresh = canvas.getByRole('button', { name: m.following_reading_refresh() });
    await waitFor(() => expect(refresh).toBeEnabled());
    setLibraryFollowingStoryAdmission('unavailable');
    await userEvent.click(refresh);
    await expect(await canvas.findByText(m.library_follow_unavailable())).toBeVisible();
    const beforeRetry = libraryFollowingStoryReads().length;
    setLibraryFollowingStoryAdmission('ready');
    await userEvent.click(canvas.getByRole('button', { name: m.library_follow_retry() }));
    await waitFor(() => expect(canvas.queryByText(m.library_follow_unavailable())).toBeNull());
    const row = await followRow(canvasElement, 'Quiet novels for long evenings');
    await expect(within(row).getByRole('heading', { name: 'Quiet novels for long evenings' })).toBeVisible();
    await expect(libraryFollowingStoryReads().length).toBeGreaterThan(beforeRetry);
    await expect(
      libraryFollowingStoryReads().every(
        (read) => read.cursor === followingStoryCursor && read.targetType === 'collection',
      ),
    ).toBe(true);
    await expect(canvasElement.querySelectorAll('[data-follow-target]')).toHaveLength(1);
    const more = canvas.getByRole('link', { name: (name) => name.startsWith(m.prq_next()) });
    const target = new URL(more.getAttribute('href') ?? '', window.location.origin);
    await expect(target.origin).toBe(window.location.origin);
    await expect(target.pathname).toBe(`/${getLocale()}/library/following`);
    await expect(Object.fromEntries(target.searchParams)).toEqual({
      kind: 'collection',
      cursor: 'following/native+page/3',
    });
  },
};

export const Ambiguous: Story = { render: () => FollowingStory('ambiguous') };

export const Namesakes: Story = {
  name: 'Inspect a Collection named after a Realm',
  render: () => FollowingStory('namesakes'),
  play: async (context) => {
    await libraryHeadingReady(context, m.library_following_heading);
    const canvas = within(context.canvasElement);
    const collection = await canvas.findByText(m.library_following_kind_collection(), { exact: true });
    await expect(collection.closest('button')).toBeNull();
    const row = collection.closest('li')!;
    const title = within(row).getByRole('heading').textContent!;
    const name = m.following_reading_inspect_target({
      title: [m.library_following_kind_collection(), title, '…' + followingStoryCollectionId.slice(-6)].join(' · '),
    });
    const inspect = canvas.getByRole('button', { name });
    inspect.focus();
    await userEvent.keyboard('{Enter}');
    const panel = await canvas.findByRole('dialog');
    await expect(within(panel).getByRole('link')).toHaveAttribute(
      'href',
      within(row).getByRole('link').getAttribute('href'),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(inspect).toHaveFocus());
  },
};

export const AccountChanges: Story = {
  name: 'Following after a handle change or lost access',
  render: () => FollowingStory('account-changes', '/library/following?kind=actor'),
};

export const AccountWithdrawn: Story = {
  ...AccountChanges,
  name: 'Keep the same follow after a rename, then remove it without a profile',
  play: async (context) => {
    const canvas = within(context.canvasElement);
    const targetId = followsRecording.follows[2]!.targetId;
    const original = (await canvas.findByText('@minac')).closest('li')!;
    await expect(original).toHaveAttribute('data-follow-target', targetId);
    const refresh = canvas.getByRole('button', { name: m.following_reading_refresh() });
    setFollowingAccountIdentity('renamed');
    await userEvent.click(refresh);
    const renamed = (await canvas.findByText('@minareads')).closest('li')!;
    await expect(renamed).toHaveAttribute('data-follow-target', targetId);
    await expect(canvas.queryByText('@minac')).toBeNull();
    await expect(within(renamed).getByRole('link')).toHaveAttribute('href', expect.stringContaining(targetId));
    setFollowingAccountIdentity('withheld');
    await userEvent.click(refresh);
    const reference = '…' + targetId.slice(-6);
    const hidden = (await canvas.findByText(reference)).closest('li')!;
    await expect(canvas.queryByText('@minareads')).toBeNull();
    await expect(within(hidden).queryByRole('link')).toBeNull();
    await expect(within(hidden).queryByText('Mina Chen')).toBeNull();
    const namesake = canvas.getByText('@minac').closest('li')!;
    await expect(namesake).toHaveAttribute('data-follow-target', '0192f3a0-6c1e-7b2a-9d4e-000000000023');
    const title = [m.home_card_kind_account(), m.library_subject_unavailable(), reference].join(' · ');
    await userEvent.click(within(hidden).getByRole('button', { name: m.library_follow_more_actions({ title }) }));
    const body = within(context.canvasElement.ownerDocument.body);
    const sheet = window.matchMedia('(max-width: 767px)').matches || window.matchMedia('(pointer: coarse)').matches;
    await userEvent.click(await body.findByRole(sheet ? 'button' : 'menuitem', { name: m.library_follow_unfollow() }));
    const receipt = (await canvas.findByText(m.library_follow_removed())).closest('li')!;
    await expect(within(receipt).queryByRole('button')).toBeNull();
    await userEvent.click(refresh);
    await waitFor(() => expect(canvas.queryByText(m.library_follow_removed())).toBeNull());
    await expect(context.canvasElement.querySelector(`[data-follow-target="${targetId}"]`)).toBeNull();
    await expect(canvas.getByText('@minac').closest('li')).toHaveAttribute(
      'data-follow-target',
      '0192f3a0-6c1e-7b2a-9d4e-000000000023',
    );
    await expect(canvas.getByText('…000025')).toBeVisible();
  },
};
