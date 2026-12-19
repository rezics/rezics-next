import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { revealSubjectView } from '../open-view';
import accounts from '../../../kernel/recorded/accounts.json';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { setLibraryProgressStoryMode } from '../../../kernel/fake/library-progress-story';
import {
  game,
  gameSparse,
  gameSeries,
  gameGallery,
  gameAddon,
  gameAddOns,
  gameRelated,
  gameReleases,
  gameSummary,
  gameSource,
  gameId,
  lanternVersion,
  quayPackRelease,
} from '../../../kernel/fixtures/game-showcase';
import {
  gameReviewTitles,
  harbourShowcaseReviewId,
  prepareGameShowcase,
  type GameShowcaseState,
} from '../../../kernel/fake/game-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { PAGE_GLOBAL_CONTEXT, type View } from '@rezics/composition';
import { GamePackagesProvider, type GameContentOption } from '../../../features/catalogue/game-reader/reading/contents';
import { AboutPostProvider } from '../../../about-post';
import { gameAbout } from '../../../kernel/fake/game-about';
import { subjectHref, subjectUrlForView } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { harbourShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import { SubjectReviewProfileStory } from '../../support/subject-review-profile-story';

// These editorial offers are fictional and have no authority to initiate checkout.
const harbourPackages = {
  work: game.id,
  context: PAGE_GLOBAL_CONTEXT,
  packages: [
    {
      id: gameId(2150),
      kind: 'edition',
      release: gameReleases[0]!.id,
      title: { en: 'Standard Edition', 'zh-Hant': '標準版', 'zh-Hans': '标准版' },
      description: {
        en: 'Play the complete lighthouse story',
        'zh-Hant': '完整收錄燈塔守的故事',
        'zh-Hans': '完整收录守塔人的故事',
      },
      items: [game.id],
      price: { currency: 'USD', amount: 14.99 },
    },
    {
      id: gameId(2151),
      kind: 'edition',
      release: gameReleases[3]!.id,
      title: { en: 'Deluxe Edition', 'zh-Hant': '豪華版', 'zh-Hans': '豪华版' },
      description: {
        en: 'Continue the story on the winter ferry route',
        'zh-Hant': '登上冬季渡輪，繼續北碼頭的故事',
        'zh-Hans': '登上冬季渡轮，继续北码头的故事',
      },
      items: [game.id, gameAddon.id],
      price: { currency: 'USD', amount: 19.99, original: 24.99 },
    },
    {
      id: gameId(2152),
      kind: 'bundle',
      release: gameReleases[1]!.id,
      title: { en: 'North Quay Bundle', 'zh-Hant': '北碼頭組合包', 'zh-Hans': '北码头组合包' },
      description: {
        en: 'Explore the harbour with The Last Ferry and Jetty Field Notes',
        'zh-Hant': '帶著《棧橋手記》搭上末班渡輪',
        'zh-Hans': '带着《栈桥手记》搭上末班渡轮',
      },
      items: [game.id, gameAddon.id, gameAddOns[1]!.id],
      price: { currency: 'USD', amount: 26.99, original: 29.99 },
    },
  ] satisfies GameContentOption[],
};

function GameShowcase({
  state = 'rich',
  entry = 'work',
  view = 'overview',
  artwork = 'show',
}: {
  state?: GameShowcaseState;
  entry?:
    | 'work'
    | 'series'
    | 'expansion'
    | 'release'
    | 'download'
    | 'visitor'
    | 'short'
    | 'lantern'
    | 'kit'
    | 'effect'
    | 'chime'
    | 'sprite'
    | 'mod'
    | 'dlc'
    | 'skill'
    | 'file';
  view?: View;
  artwork?: 'show' | 'blur';
}) {
  const locale = getLocale();

  const work = state === 'sparse' ? gameSparse.id : game.id;
  const id = {
    work,
    visitor: work,
    series: gameSeries.id,
    expansion: gameAddon.id,
    release: gameReleases[1]!.id,
    download: gameReleases[0]!.id,
    short: gameRelated[0]!.id,
    lantern: lanternVersion.id,
    kit: quayPackRelease.id,
    effect: gameId(403),
    chime: gameId(410),
    sprite: gameId(411),
    mod: gameId(417),
    dlc: gameId(419),
    skill: gameId(420),
    file: gameId(415),
  }[entry];
  const summary = gameSummary(id, locale);
  const address = subjectHref({ id, label: summary.label.value }, locale);
  const signedIn = state !== 'sparse' && entry !== 'visitor';
  const configure = useMemo(
    () => () => {
      const release = prepareGameShowcase(state, signedIn ? artwork : undefined);
      if (!signedIn) return release;
      // This visitor has a Library state for the game, but no supplied copies or progress sessions.
      setCopiesStoryMode('none');
      setLibraryProgressStoryMode('none');
      return () => {
        setCopiesStoryMode('many');
        setLibraryProgressStoryMode('recorded');
        release();
      };
    },
    [state, signedIn, artwork],
  );
  const page = (
    <AboutPostProvider value={state === 'rich' ? gameAbout(locale) : undefined}>
      <GamePackagesProvider value={state === 'rich' ? harbourPackages : undefined}>
        <PageStory
          key={`${state}:${entry}:${view}:${locale}`}
          visitor={signedIn ? 'Signed In' : 'Signed Out'}
          {...(signedIn ? { accountId: accounts.accounts[0]!.id } : {})}
          credentialMode={signedIn ? 'session' : 'anonymous'}
          previewNewTabs
          path={
            entry === 'release' && view === 'overview'
              ? subjectUrlForView(address, 'release')
              : subjectUrlForView(address, view)
          }
          audienceFixture={state === 'rich' ? 'game' : undefined}
          ratingsFixture={state === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
          prepareFixture={configure}
        />
      </GamePackagesProvider>
    </AboutPostProvider>
  );
  return state === 'rich' && entry === 'work' ? (
    <SubjectReviewProfileStory
      threadId={harbourShowcaseReviewId}
      reviewer={harbourShowcaseReviewer}
      reviewCount={27}
      followerCount={89}
      tags={['Environmental puzzles', 'Sound design']}
    >
      {page}
    </SubjectReviewProfileStory>
  ) : (
    page
  );
}

const meta = {
  title: 'Subjects/Games/Works',
  id: 'pages-library-games',
  component: GameShowcase,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Explore Harbour Lights through the ordinary application routes. The work, releases, add-ons and community use fictional catalogue data. The asset examples include a reusable model, dependencies, a mod, DLC and file sources. Change locale, theme and viewport from the Storybook toolbar.',
      },
    },
  },
} satisfies Meta<typeof GameShowcase>;
export default meta;
type Story = StoryObj<typeof meta>;

async function libraryLinks(canvasElement: HTMLElement, id: string) {
  const locale = getLocale();
  const title = gameSummary(id, locale).label.value;
  const label = m.library_subject_add_collection();
  const trigger = await within(canvasElement).findByRole('button', { name: label }, { timeout: 15_000 });
  const lead = trigger.closest<HTMLElement>('[data-game-lead]')!;
  await expect(lead.querySelector('[data-slot="subject-library-options"], [data-library-subject-links]')).toBeNull();
  await userEvent.click(trigger);
  const chooser = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: label });
  const group = await within(chooser).findByRole('navigation', { name: m.library_subject_more_options() });
  const actions = within(group);
  const progress = actions.getByRole('link', { name: m.library_subject_start_progress() });
  const copies = actions.getByRole('link', { name: m.library_subject_your_copies() });
  await expect(progress).toHaveAttribute('href', `/${locale}/library/progress?subjectId=${id}`);
  await expect(copies).toHaveAttribute('href', `/${locale}/library/copies?subjectId=${id}`);
  for (const link of [progress, copies]) {
    await expect(link).toBeVisible();
    await expect(link).toHaveAccessibleDescription(title);
    const bounds = link.getBoundingClientRect();
    await expect(bounds.left).toBeGreaterThanOrEqual(0);
    await expect(bounds.right).toBeLessThanOrEqual(canvasElement.ownerDocument.documentElement.clientWidth);
    await expect(link.scrollWidth).toBeLessThanOrEqual(link.clientWidth);
  }
  return { progress, copies };
}

export const Visitor: Story = { name: 'Signed-out overview', args: { entry: 'visitor' } };

export const Main: Story = {
  name: 'Work Overview',
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const title = gameSummary(game.id, getLocale()).label.value;
    const heading = await page.findByRole('heading', { level: 1, name: title }, { timeout: 15_000 });
    const header = heading.closest<HTMLElement>('[data-game-lead]')!;
    const lead = within(header);
    const cover = header.querySelector<HTMLElement>('[data-slot="game-cover"]')!;
    const media = header.querySelector<HTMLElement>('[data-slot="game-lead-media"]')!;
    const viewport = canvasElement.ownerDocument.defaultView!;
    if (viewport.matchMedia('(min-width: 48rem)').matches) {
      await expect(canvasElement.querySelector('[data-shell-rail-toggle]')).toBeVisible();
    }
    await expect(lead.queryByRole('link', { name: /play\.north-quay\.example/ })).toBeNull();
    await expect(cover).toBeVisible();
    await expect(media).toBeVisible();
    await expect(heading).toBeVisible();
    const audience = lead.getByRole('list', { name: m.work_audience_playing_status() });
    await expect(audience).toHaveTextContent(
      m.work_audience_wishlist({ count: new Intl.NumberFormat(getLocale()).format(38210) }),
    );
    const state = await lead.findByRole('combobox', { name: m.library_subject_entry() });
    const collection = await lead.findByRole('button', { name: m.library_subject_add_collection() });
    const [playing, wishlist] = within(audience).getAllByRole('listitem');
    await expect(playing!.getBoundingClientRect().right).toBeLessThanOrEqual(wishlist!.getBoundingClientRect().left);
    const status = state.getBoundingClientRect();
    const add = collection.getBoundingClientRect();
    const strip = audience.getBoundingClientRect();
    const gallery = media.getBoundingClientRect();
    await expect(status.bottom).toBeLessThanOrEqual(add.top);
    await expect(status.left).toBeCloseTo(add.left);
    await expect(status.width).toBeCloseTo(add.width);
    await expect(gallery.bottom).toBeLessThanOrEqual(strip.top);
    await expect(strip.left).toBeCloseTo(gallery.left);
    await expect(strip.width).toBeCloseTo(gallery.width);
    const packages = await page.findByRole('heading', { name: m.game_overview_editions() });
    const section = packages.closest('section')!;
    const sidebar = page.getByRole('complementary', { name: m.subject_details() });
    await expect(sidebar).toBeVisible();
    const rem = Number.parseFloat(viewport.getComputedStyle(canvasElement.ownerDocument.documentElement).fontSize);
    const actions = collection.closest('[data-slot="subject-primary-actions"]')!.getBoundingClientRect();
    await expect(add.width).toBeCloseTo(Math.min(actions.width, 15 * rem), 0);
    await expect(add.left + add.width / 2).toBeCloseTo(actions.left + actions.width / 2, 0);
    if (header.getBoundingClientRect().width >= 42 * rem) {
      const artwork = cover.getBoundingClientRect();
      await expect(artwork.right).toBeLessThanOrEqual(gallery.left);
      await expect(artwork.width).toBeLessThan(gallery.width);
      await expect(
        header.querySelector('[data-slot="subject-identity"]')!.getBoundingClientRect().bottom,
      ).toBeLessThanOrEqual(status.top);
      await expect(add.right).toBeLessThanOrEqual(artwork.right);
      await expect(section.getBoundingClientRect().right).toBeLessThanOrEqual(sidebar.getBoundingClientRect().left);
    } else {
      await expect(strip.bottom).toBeLessThanOrEqual(cover.getBoundingClientRect().top);
    }
    await expect(
      within(section).getByText(m.game_overview_includes({ count: new Intl.NumberFormat(getLocale()).format(3) })),
    ).toBeVisible();
    const heights = Array.from(
      section.querySelectorAll('[data-content-kind="bundle"] a [data-slot="cover"]'),
      (frame) => frame.getBoundingClientRect().height,
    );
    await expect(heights).toHaveLength(3);
    await expect(Math.min(...heights)).toBeGreaterThan(0);
    await expect(Math.max(...heights)).toBeCloseTo(Math.min(...heights), 0);
    await expect(
      within(section).getByRole('link', { name: m.subject_view_all({ label: m.subject_contents() }) }),
    ).toHaveAttribute('href', expect.stringContaining('/contents'));
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="about-post"]')).toBeVisible(), {
      timeout: 15000,
    });
    const invitation = await page.findByRole('link', { name: m.subject_community_review() });
    await expect(invitation.closest('[data-slot="subject-ratings-and-reviews"]')).toBeVisible();
    await expect(invitation).toHaveAttribute('href', expect.stringContaining('/review'));
    await expect(section.querySelector('a[href*="/requirements"]')).toBeNull();
  },
  parameters: {
    docs: {
      description: {
        story:
          'Browse the selected article, content editions, bundle and add-ons. Open Contents to play or buy through a disclosed channel. Exact releases and system requirements have their own destinations.',
      },
    },
  },
};
export const Series: Story = {
  name: 'Game series',
  args: { entry: 'series' },
};
export const Expansion: Story = {
  name: 'Game expansion',
  args: { entry: 'expansion' },
};
export const AdditionalContent: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const name = m.game_additional_content();
    const list = within(await page.findByRole('list', { name }, { timeout: 15_000 }));
    const last = gameSummary(gameAddOns.at(-1)!.id, getLocale());
    const preview = list.getAllByRole('link');
    await expect(preview).toHaveLength(5);
    await expect(preview[0]!.getBoundingClientRect().bottom).toBeLessThanOrEqual(
      preview[1]!.getBoundingClientRect().top,
    );
    await userEvent.click(page.getByRole('button', { name: `${m.disclosure_more()} ${name}` }));
    await expect(list.getAllByRole('link')).toHaveLength(gameAddOns.length);
    await expect(list.getByRole('link', { name: last.label.value })).toHaveAttribute(
      'href',
      subjectHref({ id: last.id, label: last.label.value }, getLocale()).href,
    );
    await userEvent.click(page.getByRole('button', { name: `${m.disclosure_less()} ${name}` }));
    await expect(list.getAllByRole('link')).toHaveLength(5);
    await expect(list.queryByRole('link', { name: last.label.value })).toBeNull();
  },
};
export const ReviewExcerpt: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const heading = await within(canvasElement).findByRole('link', { name: gameReviewTitles[0]! }, { timeout: 15_000 });
    const row = heading.closest('article')!;
    const content = within(row);
    await expect(row.querySelector('details[open]')).toBeNull();
    const preview = row.querySelector('[data-slot="subject-review-excerpt"]');
    const more = content.getByText(m.disclosure_show_more(), { exact: true });
    const toggle = more.closest('summary')!;
    const ending = () =>
      within(toggle.closest('details')!).getByText(/The route clues are occasionally too easy to miss/);
    await expect(more).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(ending()).not.toBeVisible();
    await userEvent.click(more);
    const collapse = await content.findByRole('button', { name: m.disclosure_show_less() });
    await expect(collapse).toBeVisible();
    await expect(content.queryByText(m.disclosure_show_less())).toBeNull();
    await userEvent.hover(collapse);
    const page = within(canvasElement.ownerDocument.body);
    await expect(
      await page.findByText(m.disclosure_show_less(), { selector: '[data-slot="tooltip-content"]' }),
    ).toBeVisible();
    await userEvent.unhover(collapse);
    await expect(preview).not.toBeVisible();
    await expect(ending()).toBeVisible();
    await userEvent.click(collapse);
    await expect(toggle).toHaveFocus();
    await expect(more).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(ending()).not.toBeVisible();
    const profile = row.querySelector<HTMLElement>('[data-slot="community-native-author"]')!;
    await expect(within(profile).getByRole('link', { name: harbourShowcaseReviewer.displayName })).toBeVisible();
    await expect(
      within(profile).getByRole('button', { name: `${m.library_follow()}: ${harbourShowcaseReviewer.displayName}` }),
    ).toBeVisible();
    await expect(profile.querySelector('[data-slot="avatar"]')?.getBoundingClientRect().width).toBeCloseTo(44);
    const menu = await content.findByRole('button', { name: m.report_more() });
    const bar = menu.closest('[data-slot="feed-action-bar"]');
    const reactions = bar?.querySelector('[data-slot="feed-reaction-cluster"]');
    await expect(reactions!.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(row.querySelector('[data-slot="subject-review-metadata"] time')).toBeVisible();
  },
};
export const LibraryDestinations: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const { progress } = await libraryLinks(canvasElement, game.id);
    progress.focus();
    await expect(progress).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const back = await page.findByRole('link', { name: m.library_progress_return_to_subject() }, { timeout: 15_000 });
    const title = gameSummary(game.id, getLocale()).label.value;
    await expect(back).toHaveAttribute('href', subjectHref({ id: game.id, label: title }, getLocale()).href);
    back.focus();
    await userEvent.keyboard('{Enter}');
    const current = await libraryLinks(canvasElement, game.id);
    current.progress.focus();
    await userEvent.tab();
    await expect(current.copies).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const filtered = await page.findByText(m.library_copy_filtered_heading({ title }), {}, { timeout: 15_000 });
    await expect(filtered).toBeVisible();
    await expect(await page.findByText(m.library_copy_filtered_empty())).toBeVisible();
  },
};
export const SubjectTabJourney: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Use More to inspect artwork, requirements, credits and editions, then open Reviews and return.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const tab = (view: string) =>
      waitFor(
        () => {
          const link = canvasElement.querySelector<HTMLAnchorElement>(`[data-slot="view-tabs"] [data-view="${view}"]`);
          if (!link) throw new Error(`Missing subject view ${view}`);
          return link;
        },
        { timeout: 15000 },
      );
    await expect(await tab('overview')).toHaveAttribute('aria-selected', 'true');
    for (const view of ['gallery', 'requirements', 'credits', 'editions', 'reviews', 'overview'] as const) {
      const link = await revealSubjectView(await tab(view));
      const address = subjectHref({ id: game.id, label: gameSummary(game.id, getLocale()).label.value }, getLocale());
      await expect(link).toHaveAttribute('href', subjectUrlForView(address, view));
      link.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(
        async () => {
          const active = await tab(view);
          if (view === 'overview') await expect(active).toHaveAttribute('aria-selected', 'true');
          else await expect(active).toHaveAttribute('aria-current', 'page');
        },
        { timeout: 15000 },
      );
    }
  },
};
export const ReusableLantern: Story = {
  name: 'Reusable lantern model',
  args: { entry: 'lantern' },
  parameters: {
    docs: {
      description: {
        story:
          'Inspect the exact asset version, its gallery and its declared licence. Follow the model, game element and visual effect links. The publisher and its external destinations are fictional.',
      },
    },
  },
};

export const GlassGlow: Story = { name: 'Particle settings and interactive preview', args: { entry: 'effect' } };
export const LanternChime: Story = { name: 'Sound effect and waveform', args: { entry: 'chime' } };
export const LanternMoth: Story = { name: 'Sprite sheet with timing', args: { entry: 'sprite' } };
export const FestivalMod: Story = { name: 'Mod with competing runtime versions', args: { entry: 'mod' } };
export const LanternDLC: Story = { name: 'DLC with a store listing', args: { entry: 'dlc' } };
export const SignalSkill: Story = { name: 'Skill, character and item', args: { entry: 'skill' } };
export const LanternFile: Story = { name: 'GitHub and publisher sources for a GLB', args: { entry: 'file' } };

export const LightingKit: Story = {
  name: 'Lighting kit and its prerequisites',
  args: { entry: 'kit' },
  parameters: {
    docs: {
      description: {
        story: 'Open the model shipped in this kit or inspect the runtime dependency and its required game.',
      },
    },
  },
};

export const ArtworkConsent: Story = { args: { artwork: 'blur' } };
export const Credits: Story = {
  args: { view: 'credits' },
  async play({ canvasElement }) {
    const canvas = within(canvasElement);
    await expect(await canvas.findByRole('heading', { name: 'Dialogue adaptation' })).toBeVisible();
    await expect(canvas.getByRole('heading', { name: 'Level design' })).toBeVisible();
    await expect(canvas.getByRole('link', { name: /The Night Ferry/ })).toHaveAttribute(
      'href',
      expect.stringContaining(gameId(62)),
    );
    const voice = canvas.getByRole('region', { name: 'Iona, the lighthouse keeper' });
    await expect(within(voice).getByRole('link', { name: 'Sam Rivera' })).toBeVisible();
  },
};
export const Contents: Story = { name: 'All content and channels', args: { view: 'contents' } };
export const PlayChannels: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await userEvent.click(await page.findByRole('tab', { name: m.subject_contents() }, { timeout: 15000 }));
    const play = await page.findByRole('link', { name: /play\.north-quay\.example/ }, { timeout: 15000 });
    await expect(play).toHaveAttribute('href', 'https://play.north-quay.example/harbour');
    await expect(play).toHaveAttribute('target', '_blank');
    await expect(play).toHaveTextContent(m.game_reader_external_play());
    const host = play.querySelector('bdi')!;
    await expect(host.textContent).toContain('play.north-quay.example');
    await expect(host.getBoundingClientRect().width).toBeGreaterThan(1);
    await expect(play.scrollWidth).toBeLessThanOrEqual(play.clientWidth + 1);
    await expect(await page.findByRole('button', { name: m.offer_buy() }, { timeout: 15000 })).toBeVisible();
    await userEvent.click(page.getByRole('button', { name: m.game_play_channels() }));
    const menu = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    await expect(menu.getByRole('link', { name: /play\.north-quay\.example/ })).toHaveAttribute(
      'href',
      play.getAttribute('href'),
    );
    await expect(menu.getByRole('link', { name: /cloud\.breakwater\.example/ })).toHaveAttribute(
      'href',
      'https://cloud.breakwater.example/harbour',
    );
    await expect(menu.queryByRole('link', { name: /store\.north-quay\.example/ })).toBeNull();
  },
};
export const Releases: Story = {
  name: 'All releases',
  args: { view: 'editions' },
};
export const Gallery: Story = { args: { view: 'gallery' } };
export const GalleryFailure: Story = { args: { view: 'gallery', state: 'gallery-failure' } };
export const GalleryNavigation: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const region = await within(canvasElement).findByRole('region', { name: m.subject_gallery() }, { timeout: 15_000 });
    const gallery = within(region);
    await gallery.findByRole('button', { name: m.document_image_inspect() }, { timeout: 15_000 });
    const strip = within(gallery.getByRole('group', { name: m.subject_gallery_choose() }));
    await waitFor(() => expect(region.querySelector('[data-slot="scroll-area-thumb"]')).toBeVisible());
    const first = strip.getByRole('button', { name: gameGallery[0]!.title });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    const expectTrailer = (container: HTMLElement) =>
      waitFor(async () => {
        const src = container.querySelector('iframe')?.src;
        await expect(src).toContain('https://www.youtube-nocookie.com/embed/');
        await expect(src).not.toContain('autoplay=1');
      });
    await expectTrailer(region);
    const expand = gallery.getByRole('button', { name: m.subject_gallery_expand() });
    await userEvent.click(expand);
    const viewer = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await expectTrailer(viewer);
    await expect(region.querySelector('iframe')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(expand).toHaveFocus());
    strip.getAllByRole('button')[1]!.focus();
    await userEvent.keyboard('{ArrowLeft}');
    await waitFor(() => expect(region.querySelector('iframe')).toBeNull());
    await userEvent.click(
      await gallery.findByRole('button', { name: m.document_image_inspect() }, { timeout: 15_000 }),
    );
    const dialog = await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: gameGallery[0]!.title });
    await userEvent.click(within(dialog).getByRole('button', { name: m.subject_gallery_next() }));
    await expectTrailer(dialog);
    await expect(region.querySelector('iframe')).toBeNull();
    await userEvent.click(within(dialog).getByRole('button', { name: m.subject_gallery_next() }));
    await waitFor(() => expect(dialog.querySelector('iframe')).toBeNull());
    const second = gameGallery[1]!.title;
    await expect(
      await within(dialog).findByRole(
        'img',
        {
          name: m.subject_artwork_alt({ property: m.subject_gallery_screenshot(), title: second }),
        },
        { timeout: 15_000 },
      ),
    ).toBeVisible();
    await expect(within(dialog).getByText('REZICS Harbour Lights fixture')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(strip.getByRole('button', { name: second })).toHaveFocus());
  },
};
export const Requirements: Story = { args: { view: 'requirements' } };
export const SparseReleaseRequirements: Story = { args: { entry: 'release', view: 'requirements' } };
export const GameRelease: Story = {
  name: 'Game release with downloads',
  args: { entry: 'download' },
};
export const DownloadRelease: Story = {
  name: 'Signed-out work to release downloads',
  args: { entry: 'visitor' },
  play: async ({ canvasElement }) => {
    const locale = getLocale();
    const id = gameReleases[0]!.id;
    const address = subjectHref({ id, label: gameSummary(id, locale).label.value }, locale);
    const card = () => canvasElement.querySelector<HTMLAnchorElement>('[data-slot="game-edition-preview"] a');
    await waitFor(() => expect(card()).toHaveAttribute('href', address.href), { timeout: 15_000 });
    await userEvent.click(card()!);
    const group = await waitFor(
      () => {
        const element = canvasElement.querySelector<HTMLElement>('[data-slot="game-external-links"]');
        if (!element?.querySelector('a[href^="https://files.north-quay.example/"]'))
          throw new Error('Waiting for the exact release');
        return within(element);
      },
      { timeout: 15_000 },
    );
    const link = group.getByRole('link', { name: /files\.north-quay\.example/ });
    await expect(link).toHaveTextContent('files.north-quay.example/harbour/pc/1.0');
    await userEvent.click(group.getByRole('button', { name: m.sources_external_links() }));
    const alternate = await within(canvasElement.ownerDocument.body).findByRole('link', {
      name: /HarbourLightsStandaloneWindowsOfflineEdition\.zip/,
    });
    for (const item of [link, alternate]) await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth + 1);
    await expect(link).toHaveAttribute('href', 'https://files.north-quay.example/harbour/pc/1.0');
    await expect(link).toHaveAttribute('target', '_blank');
    await expect(link).toHaveTextContent(m.game_reader_external_download());
    await expect(link.closest('[data-slot="game-external-links"]')).toHaveTextContent('1.0');
  },
};
export const StoreRelease: Story = {
  name: 'Buy from the exact game release',
  args: { entry: 'visitor' },
  play: async ({ canvasElement }) => {
    const release = gameReleases[1]!.id;
    const address = subjectHref({ id: release, label: gameSummary(release, getLocale()).label.value }, getLocale());
    const card = await waitFor(
      () => {
        const link = canvasElement.querySelector<HTMLAnchorElement>(
          `[data-slot="game-edition-preview"] a[href="${address.href}"]`,
        );
        if (!link) throw new Error('Waiting for the card release');
        return link;
      },
      { timeout: 15_000 },
    );
    await userEvent.click(card);
    const buy = await within(canvasElement).findByRole('button', { name: m.offer_buy() }, { timeout: 15_000 });
    await expect(canvasElement.querySelector('a[href^="https://store.north-quay.example/"]')).toBeNull();
    await userEvent.click(buy);
    const chooser = within(await within(canvasElement.ownerDocument.body).findByRole('dialog'));
    const store = chooser.getByRole('link', { name: /store\.north-quay\.example/ });
    await expect(store).toHaveTextContent(m.game_reader_external_store());
    await expect(store).toHaveAttribute('target', '_blank');
    await expect(store).toHaveAttribute('href', 'https://store.north-quay.example/harbour/card');
    const source = chooser.getAllByRole('link').find((item) => item.getAttribute('href') === gameSource);
    await expect(source).toHaveTextContent(m.subject_source());
  },
};

export const ExactReleaseReturn: Story = {
  args: { entry: 'release' },
  parameters: {
    docs: {
      description: {
        story:
          'Starts on the exact Switch game-card release. Follow its disclosed work to Harbour Lights, open Editions on demand, and open the same release. Release comparison and qualifier/citation details are separate disclosures. Back/Forward uses PageStory’s application history.',
      },
    },
  },
};
export const Sparse: Story = {
  args: { state: 'sparse' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { level: 1, name: gameSparse.label }, { timeout: 15_000 });
    await expect(page.queryByRole('link', { name: m.library_subject_start_progress() })).toBeNull();
    await expect(page.queryByRole('link', { name: m.library_subject_your_copies() })).toBeNull();
  },
  parameters: {
    docs: {
      description: {
        story:
          'A signed-out visit to a newly catalogued work with a title and no admitted cover, synopsis, facts, releases or community activity.',
      },
    },
  },
};
export const ShortAbout: Story = {
  args: { entry: 'short' },
  play: async ({ canvasElement }) => {
    await within(canvasElement).findByRole(
      'heading',
      { level: 1, name: gameSummary(gameRelated[0]!.id, getLocale()).label.value },
      { timeout: 15_000 },
    );
  },
  parameters: {
    docs: {
      description: {
        story: 'A related work with a short description, one credited studio and an empty release window.',
      },
    },
  },
};
export const WithheldReleaseEvidence: Story = {
  args: { state: 'release-withheld' },
  parameters: {
    docs: {
      description: {
        story:
          'Open the page tools, then Editions and Release comparison on the macOS release. Its date is to be announced, its publisher is withheld, and its other company credits have no current value.',
      },
    },
  },
};
export const ReleaseSectionFailure: Story = {
  args: { state: 'release-failure' },
  parameters: {
    docs: {
      description: {
        story:
          'Only the inverse release window is unavailable. Current work facts, cover, ratings and reviews remain readable, with Editions closed initially. Open Editions in the page tools to see the section failure and retry. Retry reacquires the native window; it never substitutes an empty result.',
      },
    },
  },
};
export const ReviewsSectionFailure: Story = {
  args: { state: 'review-failure' },
  parameters: {
    docs: {
      description: {
        story:
          'Only reviews are unavailable. Game facts and exact releases remain usable. The installed section retry reads the same review address.',
      },
    },
  },
};
