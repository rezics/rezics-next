import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { setStoryRequestContext } from '../../../../.storybook/react-start';
import { sessionQueryKey, signedOutSession } from '../../../session/browser-state';
import { realmShelfReturn } from '../../../community/realm-reading-return';
import { communityPublicationVisitHref } from '../../../features/pages/subject-visit-navigation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { prepareRoutedReadingFixture } from '../../../kernel/fake/settings-preferences-reading';
import {
  admitClubReader,
  clubBook,
  clubMember,
  missingClubId,
  otherBook,
  east,
  west,
  social,
  secondWindow,
  memberWindow,
  prepareClubVisit,
  openClubSources,
  type ClubScenario,
} from '../../../kernel/fake/book-club-reading';
import { PageStory, type PageStoryContext } from '../../page';

const meta = {
  title: 'Realms/Reading room',
  id: 'pages-realms-reading-room',
  parameters: {
    layout: 'fullscreen',
    reportPreview: true,
    docs: {
      description: {
        component:
          'Controlled Kernel responses for fictional clubs, citations and books. Load more works, open the novel by Lin Yu, check its source and compare with the site reading. Compare community readings opens the related clubs. Open Works in the other club. The toolbar language also supports Simplified Chinese.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function observe({ router }: PageStoryContext) {
  return router.subscribe('onBeforeNavigate', ({ toLocation }) => {
    if (toLocation.pathname.endsWith('/sources')) openClubSources();
  });
}
const home = (address: string) => '/realms/by-address/' + address;
const works = (address: string) => home(address) + '?node=works#realm-works-heading';

function novel(club = east, cursor = secondWindow) {
  const locale = getLocale();
  const label = locale === 'zh-Hans' ? '回潮' : 'The Return Tide';
  const via = realmShelfReturn({
    href: `/${locale}/realms/${club.id}`,
    locale,
    node: 'works',
    cursor: club === east ? cursor : undefined,
    id: clubBook,
  })!;
  return communityPublicationVisitHref({ id: clubBook, label }, club.id, via, locale);
}

function visit(scenario: ClubScenario, start: 'works' | 'east' | 'west' | 'discussions' | 'catalogue' = 'east'): Story {
  const prepare = () => prepareClubVisit(scenario);
  const path = () => {
    if (start === 'works') return works(east.address);
    if (start === 'discussions') return home(social.address);
    if (start === 'catalogue') return home(social.address) + '?view=catalogue';
    return novel(start === 'west' ? west : east);
  };
  return {
    render: () => <PageStory visitor="Signed Out" path={path()} prepareFixture={prepare} onReady={observe} />,
    // A mounted router can still be displaying the pending shell. Wait for the reader's actual choice.
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      if (start === 'works') await canvas.findByRole('button', { name: m.inbox_load_more() });
      else if (start === 'discussions') await canvas.findByRole('heading', { name: social.title, level: 1 });
      else if (start === 'catalogue') await canvas.findByText(m.realm_catalogue_not_configured());
      else if (scenario === 'hidden') await canvas.findByText(m.rwreading_hidden({ field: m.subject_about() }));
      else if (scenario === 'empty') await canvas.findByText(m.rwreading_empty());
      else {
        await canvas.findByText(start === 'west' ? m.rwreading_inherited() : m.rwreading_selected());
        await canvas.findByRole('link', { name: m.rwreading_sources() });
      }
    },
  };
}

export const FromWorks = { ...visit('reading', 'works'), name: 'From Works · controlled readings' };
export const SelectedNovel = visit('reading');
export const Inherited = visit('reading', 'west');
export const HiddenSynopsis = visit('hidden');
export const NoStatements = visit('empty');
export const SourcesInterrupted = visit('offline');
export const ChoiceRemovedAtSources = visit('reverted');
export const WithdrawnAtSources = visit('withdrawn');
export const AccessLostAtSources = visit('denied');
export const DiscussionOnly = visit('reading', 'discussions');
export const CatalogueNotConfigured = visit('reading', 'catalogue');

const memberBookmark = () => prepareClubVisit('member-bookmark');
const missingBookmark = () => prepareClubVisit('missing-bookmark');
const bookmark = {
  visitor: 'Signed In',
  accountId: clubMember,
  path: home(east.address),
  prepareSessionOnEntry: true,
} as const;

export const MemberBookmark: Story = {
  name: 'A member opens a protected reading group',
  parameters: {
    docs: { description: { story: 'A saved link to r/tide-east opens for the signed-in member after a public miss.' } },
  },
  render: () => <PageStory {...bookmark} prepareFixture={memberBookmark} />,
  play: async ({ canvas }) => {
    const group = within(await canvas.findByRole('region', { name: east.title }));
    await expect(group.getByText(`r/${east.address}`)).toBeVisible();
    await expect(await group.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(await canvas.findByText(m.realm_board_recent_empty())).toBeVisible();
  },
};

async function unresolvedBookmark(canvasElement: HTMLElement) {
  const main = within(await within(canvasElement).findByRole('main'));
  await expect(await main.findByText(m.realm_address_missing())).toBeVisible();
  await expect(main.getByRole('heading', { level: 1, name: m.not_found_heading() })).toBeVisible();
  await expect(main.queryByText(east.title)).toBeNull();
  await expect(main.queryByRole('button', { name: m.realm_joined() })).toBeNull();
  await expect(main.queryByRole('button', { name: m.realm_join() })).toBeNull();
  const browse = main.getByRole('link', { name: m.realm_picker_browse() });
  await expect(browse).toHaveAttribute('href', `/${getLocale()}/realms/directory?view=all`);
  return browse;
}

export const MissingBookmark: Story = {
  name: 'A member’s saved address no longer opens',
  parameters: {
    docs: {
      description: {
        story:
          'The same reader cannot resolve r/tide-east. Open the public directory and compare r/tide-west, a different group called Night Readers. Stop at its own Join choice.',
      },
    },
  },
  render: () => <PageStory {...bookmark} prepareFixture={missingBookmark} />,
  play: async ({ canvasElement }) => {
    await unresolvedBookmark(canvasElement);
  },
};

let bookmarkPage: PageStoryContext | undefined;
function rememberBookmark(page: PageStoryContext) {
  bookmarkPage = page;
  return () => {
    if (bookmarkPage === page) bookmarkPage = undefined;
  };
}

export const ChooseAnotherGroup: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...bookmark} prepareFixture={missingBookmark} onReady={rememberBookmark} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const browse = await unresolvedBookmark(canvasElement);
    if (!bookmarkPage) throw new Error('The bookmark did not mount.');
    const { router } = bookmarkPage;
    const saved = `/${getLocale()}${bookmark.path}`;
    await expect(router.state.location.publicHref).toBe(saved);
    browse.focus();
    await userEvent.keyboard('{Enter}');
    const directory = within(await canvas.findByRole('region', { name: m.realm_directory_all() }));
    const other = await directory.findByRole('link', { name: `${west.title} r/${west.address}` });
    await expect(other).toHaveAttribute('href', `/${getLocale()}/realms/${west.id}`);
    await expect(directory.queryByText(`r/${east.address}`)).toBeNull();
    await userEvent.click(other);
    // The personal read replaces the public header. Wait for this reader's own choice in the new group.
    await waitFor(() => {
      const group = within(canvas.getByRole('region', { name: west.title }));
      expect(group.getByText(`r/${west.address}`)).toBeVisible();
      expect(group.getByRole('button', { name: m.realm_join() })).toBeEnabled();
      expect(group.queryByRole('button', { name: m.realm_joined() })).toBeNull();
    });
    await expect(router.state.location.publicHref).toBe(`/${getLocale()}${home(west.address)}`);
    router.history.back();
    await canvas.findByRole('region', { name: m.realm_directory_all() });
    router.history.back();
    await unresolvedBookmark(canvasElement);
    await expect(router.state.location.publicHref).toBe(saved);
  },
};

const coordinates = '?view=home#main-content';
const forwarded = `/realms/${east.id}${coordinates}`;

function privateVisit() {
  const release = missingBookmark();
  const releaseSettings = prepareRoutedReadingFixture(clubMember);
  return () => {
    releaseSettings();
    release();
  };
}

async function unreadableId(canvasElement: HTMLElement) {
  await unresolvedBookmark(canvasElement);
  const main = within(canvasElement).getByRole('main');
  await expect(main).not.toHaveTextContent(east.address);
  await expect(main).not.toHaveTextContent(west.address);
  await expect(main).not.toHaveTextContent(clubMember);
  await expect(main).not.toHaveTextContent(shortenIdentifier(clubMember));
  const settings = within(main).getByRole('link', { name: m.realm_link_settings() });
  await expect(settings).toHaveAttribute('href', `/${getLocale()}/settings#account`);
  return settings;
}

export const ForwardedLink: Story = {
  name: 'Check your account for a forwarded Realm link',
  render: () => <PageStory {...bookmark} path={forwarded} prepareFixture={privateVisit} />,
  play: async ({ canvasElement }) => {
    await unreadableId(canvasElement);
  },
};

export const UnknownId: Story = {
  ...ForwardedLink,
  name: 'An unknown Realm ID offers the same help',
  render: () => (
    <PageStory {...bookmark} path={`/realms/${missingClubId}${coordinates}`} prepareFixture={privateVisit} />
  ),
};

export const SignInFromLink: Story = {
  name: 'Sign in to check the account for a forwarded link',
  render: () => <PageStory visitor="Signed Out" path={forwarded} prepareFixture={missingBookmark} />,
  play: async ({ canvasElement }) => {
    await unresolvedBookmark(canvasElement);
    const main = within(within(canvasElement).getByRole('main'));
    const entry = await main.findByRole('link', { name: m.account_sign_in() });
    const target = `/${getLocale()}/realms/${east.id}?view=home`;
    await expect(entry).toHaveAttribute('href', `/auth/sign-in?return_to=${encodeURIComponent(target)}`);
    await expect(main.queryByRole('link', { name: m.realm_link_settings() })).toBeNull();
  },
};

export const ReopenForwardedLink: Story = {
  tags: ['!dev', 'interaction'],
  render: () => <PageStory {...bookmark} path={forwarded} prepareFixture={privateVisit} onReady={rememberBookmark} />,
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const settings = await unreadableId(canvasElement);
    if (!bookmarkPage) throw new Error('The forwarded link did not mount.');
    const { router } = bookmarkPage;
    const saved = `/${getLocale()}${forwarded}`;
    settings.focus();
    await userEvent.keyboard('{Enter}');
    const account = within(await canvas.findByRole('region', { name: m.settings_account_heading() }));
    const reference = await account.findByRole('button', {
      name: (name) => name.startsWith(m.resource_id_copy()) && name.endsWith(shortenIdentifier(clubMember)),
    });
    reference.focus();
    await waitFor(() => expect(within(canvasElement.ownerDocument.body).getByText(clubMember)).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await expect(router.state.location.publicHref).toBe(`/${getLocale()}/settings#account`);
    router.history.back();
    await unreadableId(canvasElement);
    await expect(router.state.location.publicHref).toBe(saved);

    const browse = canvas.getByRole('link', { name: m.realm_picker_browse() });
    browse.focus();
    await userEvent.keyboard('{Enter}');
    const directory = within(await canvas.findByRole('region', { name: m.realm_directory_all() }));
    await expect(await directory.findByRole('link', { name: `${west.title} r/${west.address}` })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${west.id}`,
    );
    await expect(directory.queryByText(`r/${east.address}`)).toBeNull();
    router.history.back();
    await unreadableId(canvasElement);
    await expect(router.state.location.publicHref).toBe(saved);

    admitClubReader();
    const retry = canvas.getByRole('button', { name: m.status_retry() });
    retry.focus();
    await userEvent.keyboard('{Enter}');
    const group = within(await canvas.findByRole('region', { name: east.title }));
    await expect(group.getByText(`r/${east.address}`)).toBeVisible();
    await expect(await group.findByRole('button', { name: m.realm_joined() })).toBeVisible();
    await expect(router.state.location.publicHref).toBe(`/${getLocale()}${home(east.address)}${coordinates}`);
  },
};

function prepareReader() {
  return prepareClubVisit('reader');
}

function ReaderChange() {
  const current = useRef<PageStoryContext | undefined>(undefined);
  const guest = useRef(false);
  const [changed, setChanged] = useState(false);
  const chinese = getLocale() === 'zh-Hans';
  function replaceReader() {
    if (!current.current) return;
    guest.current = true;
    const { queryClient, router } = current.current;
    setStoryRequestContext({ visitor: 'Signed Out', url: router.state.location.publicHref });
    queryClient.setQueryData(sessionQueryKey, signedOutSession);
    setChanged(true);
  }
  return (
    <>
      <div className="flex flex-wrap items-center justify-center gap-3 border-b p-2 text-sm">
        {chinese ? '受控故事 · 切换当前读者' : 'Controlled story · change reader'}
        <Button variant="outline" disabled={changed} onClick={replaceReader}>
          {changed ? (chinese ? '已切换为访客' : 'Now a guest') : chinese ? '切换为访客' : 'Switch to guest'}
        </Button>
      </div>
      <PageStory
        visitor="Signed In"
        credentialMode="session"
        path={novel(east, memberWindow)}
        prepareFixture={prepareReader}
        onReady={(context) => {
          current.current = context;
          // The preview prepares its initial visitor on every load, including a reader invalidation.
          return context.router.subscribe('onBeforeLoad', ({ toLocation }) => {
            if (guest.current) setStoryRequestContext({ visitor: 'Signed Out', url: toLocation.publicHref });
          });
        }}
      />
    </>
  );
}
export const ChangeReader: Story = {
  render: () => <ReaderChange />,
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByText(m.rwreading_selected());
  },
};

export const KeyboardReturnInteraction: Story = {
  render: () => (
    <PageStory visitor="Signed In" credentialMode="session" path={works(east.address)} prepareFixture={prepareReader} />
  ),
  tags: ['interaction'],
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const more = await canvas.findByRole('button', { name: m.inbox_load_more() });
    more.focus();
    await userEvent.keyboard('{Enter}');
    const title = getLocale() === 'zh-Hans' ? '回潮' : 'The Return Tide';
    const row = (id: string) => canvasElement.querySelector<HTMLElement>(`#realm-work-${id}`);
    await waitFor(() => expect(row(clubBook)).toBeVisible());
    const find = canvas.getByRole('searchbox', { name: m.rwcatlocate_find() });
    await userEvent.type(find, title);
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(row(clubBook)).toHaveFocus();
    await userEvent.tab();
    await userEvent.tab();
    const open = within(row(clubBook)!).getByRole('link', { name: m.rwcentry_read({ title }) });
    await expect(open).toHaveFocus();
    await expect(open).toHaveAccessibleDescription(/Lin Yu|林屿/u);
    await expect(
      within(row(otherBook)!).getByRole('link', { name: m.rwcentry_read({ title }) }),
    ).toHaveAccessibleDescription(/Xu Tao|许涛/u);
    await userEvent.keyboard('{Enter}');
    const sources = await canvas.findByRole('link', { name: m.rwreading_sources() });
    await waitFor(() => expect(sources.getAttribute('href')).toContain('#field-evidence='));
    sources.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="source-statement"]')).toBeVisible());
    const back = canvas.getByRole('link', { name: m.rwreading_works() });
    await expect(back).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${east.id}?node=works&cursor=${memberWindow}#realm-work-${clubBook}`,
    );
    back.focus();
    await userEvent.keyboard('{Enter}');
    await waitFor(() => expect(row(clubBook)).toHaveFocus());
    await expect(row(otherBook)).toBeVisible();
    await expect(canvas.queryByRole('button', { name: m.inbox_load_more() })).toBeNull();
  },
};
