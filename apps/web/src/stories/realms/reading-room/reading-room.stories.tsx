import type { Meta, StoryObj } from '@storybook/react-vite';
import { useRef, useState } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { setStoryRequestContext } from '../../../../.storybook/react-start';
import { sessionQueryKey, signedOutSession } from '../../../session/browser-state';
import { realmShelfReturn } from '../../../community/realm-reading-return';
import { communityPublicationVisitHref } from '../../../features/pages/subject-visit-navigation';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import {
  clubBook,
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
