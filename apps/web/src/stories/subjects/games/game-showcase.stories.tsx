import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { revealSubjectView } from '../open-view';
import accounts from '../../../kernel/recorded/accounts.json';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { setLibraryProgressStoryMode } from '../../../kernel/fake/library-progress-story';
import {
  game,
  gameAddOns,
  gameSparse,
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
import type { View } from '@rezics/composition';
import { subjectHref, subjectUrlForView } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import {
  GameDemoBundlesContext,
  type GameDemoBundles,
} from '../../../features/catalogue/game-reader/reading/demo-bundles';
import { harbourShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import { SubjectReviewProfileStory } from '../../support/subject-review-profile-story';

function GameShowcase({
  state = 'rich',
  entry = 'work',
  view = 'overview',
  artwork = 'show',
}: {
  state?: GameShowcaseState;
  entry?:
    | 'work'
    | 'release'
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
    release: gameReleases[1]!.id,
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
  const demo = useMemo<GameDemoBundles>(() => {
    const items = [...gameReleases.slice(0, 5), ...gameAddOns].map(({ id, labels }) => ({
      id,
      label: labels.en!,
    }));
    return {
      work: game.id,
      basePrice: { original: 20, current: 18 },
      bundles: [
        {
          title: 'Harbour Routes',
          edition: gameReleases[1]!.id,
          items: items.slice(0, 11),
          price: { original: 48, current: 36 },
        },
        {
          title: 'Keeper’s Archive',
          edition: gameReleases[2]!.id,
          items: items.slice(0, 22),
          price: { original: 75, current: 48 },
        },
        { title: 'North Quay Collection', edition: gameReleases[3]!.id, items, price: { original: 180, current: 108 } },
      ],
    };
  }, []);

  const page = (
    <GameDemoBundlesContext.Provider value={state === 'rich' && signedIn ? demo : null}>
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
        ratingsFixture={state === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
        prepareFixture={configure}
      />
    </GameDemoBundlesContext.Provider>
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
  title: 'Subjects/Games/Game Work Page',
  id: 'pages-library-games',
  component: GameShowcase,
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Canonical Game product visit through PageStory’s generated application route tree, shell and providers. Harbour Lights, its catalogue, reviews and local cover illustrations are synthetic CC0 examples, not provider recordings or native acceptance. All installed tabs and linked release, creator, character, related-work, review and collection destinations use the ordinary loaders. Personal library and score changes read back for the mounted visit. New-tab destinations stay in this preview’s existing router so work/release return and browser history can be reviewed manually. These entries stay at their named state; theme, locale and viewport remain global controls. The original [Game work and exact release URL](?path=/story/pages-catalogue-game-reader--work-and-exact-release) shows the same work with public reads and a signed-in shell. Both start with Editions and evidence closed. Reviewer totals, tags and following are local Storybook samples. Isolated reader example: [Game work facts](?path=/story/pages-catalogue-game-reader--reader-work-facts). Existing interaction examples: [Game recovery](?path=/story/pages-catalogue-game-reader-recovery--inspect-and-revisit) and [current assertion](?path=/story/pages-catalogue-game-current-assertion-visit--selected-current-evidence). Mounted, keyboard, responsive and deployed acceptance runs separately in the dev verifier.',
      },
    },
  },
} satisfies Meta<typeof GameShowcase>;
export default meta;
type Story = StoryObj<typeof meta>;

async function libraryLinks(canvasElement: HTMLElement, id: string) {
  const locale = getLocale();
  const title = gameSummary(id, locale).label.value;
  const group = await within(canvasElement).findByRole(
    'navigation',
    { name: m.library_subject_more_options() },
    { timeout: 15_000 },
  );
  const actions = within(group);
  const progress = actions.getByRole('link', { name: m.library_subject_start_progress() });
  const copies = actions.getByRole('link', { name: m.library_subject_your_copies() });
  await expect(progress).toHaveAttribute('href', `/${locale}/library/progress?subjectId=${id}`);
  await expect(copies).toHaveAttribute('href', `/${locale}/library/copies?subjectId=${id}`);
  await expect(progress.getBoundingClientRect().top).toBeCloseTo(copies.getBoundingClientRect().top, 0);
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

export const Main: Story = {
  name: 'Work Overview',
  play: async ({ canvasElement }) => {
    await libraryLinks(canvasElement, game.id);
    const heading = await within(canvasElement).findByRole('link', { name: gameReviewTitles[0]! }, { timeout: 15_000 });
    const row = heading.closest('article')!;
    const content = within(row);
    await expect(row.querySelector('details[open]')).toBeNull();
    const about = canvasElement.querySelector<HTMLElement>('[data-slot="summary-disclosure"]')!;
    await expect(within(about).getByText(m.subject_summary_expand())).toBeVisible();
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
    await expect(await page.findByText(m.disclosure_show_less(), { selector: '[data-slot="tooltip-content"]' })).toBeVisible();
    await userEvent.unhover(collapse);
    await expect(preview).not.toBeVisible();
    await expect(ending()).toBeVisible();
    await userEvent.click(collapse);
    await expect(toggle).toHaveFocus();
    await expect(more).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(ending()).not.toBeVisible();
    await expect(about.querySelector('details')).not.toHaveAttribute('open');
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

    // Leave this overview at the work itself after exercising a review further down the page.
    const main = within(canvasElement).getByRole('main');
    main.focus({ preventScroll: true });
    window.scrollTo({ top: 0, behavior: 'instant' });
    const title = within(main).getByRole('heading', { level: 1 }).getBoundingClientRect();
    await expect(title.bottom).toBeGreaterThan(0);
    await expect(title.top).toBeLessThan(window.innerHeight);
  },
  parameters: {
    docs: {
      description: {
        story:
          'Select artwork in the overview, follow complete catalogue tabs, or add an edition to the local demo library. Bundle amounts are fictional and the buttons only change the story’s local state. Native edition links open exact releases.',
      },
    },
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
    await expect(await tab('overview')).toHaveAttribute('aria-current', 'page');
    for (const view of ['gallery', 'requirements', 'credits', 'editions', 'reviews', 'overview'] as const) {
      const link = await revealSubjectView(await tab(view));
      const address = subjectHref({ id: game.id, label: gameSummary(game.id, getLocale()).label.value }, getLocale());
      await expect(link).toHaveAttribute('href', subjectUrlForView(address, view));
      link.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(async () => expect(await tab(view)).toHaveAttribute('aria-current', 'page'), { timeout: 15000 });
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
export const Gallery: Story = { args: { view: 'gallery' } };
export const GalleryFailure: Story = { args: { view: 'gallery', state: 'gallery-failure' } };
export const Requirements: Story = { args: { view: 'requirements' } };
export const SparseReleaseRequirements: Story = { args: { entry: 'release', view: 'requirements' } };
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
    const downloads = await within(canvasElement).findAllByRole(
      'link',
      { name: /files\.north-quay\.example/ },
      { timeout: 15_000 },
    );
    await expect(downloads).toHaveLength(2);
    const link = downloads[0]!;
    await expect(link).toHaveTextContent('files.north-quay.example/harbour/pc/1.0');
    await expect(downloads[1]).toHaveTextContent('HarbourLightsStandaloneWindowsOfflineEdition.zip');
    for (const item of downloads) await expect(item.scrollWidth).toBeLessThanOrEqual(item.clientWidth + 1);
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
    const card = await waitFor(() => {
      const link = canvasElement.querySelector<HTMLAnchorElement>(`[data-slot="game-edition-preview"] a[href="${address.href}"]`);
      if (!link) throw new Error('Waiting for the card release');
      return link;
    }, { timeout: 15_000 });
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
    await libraryLinks(canvasElement, gameRelated[0]!.id);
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
          'Open Editions, then Release comparison on the macOS release. Its date is to be announced, its publisher is withheld, and its other company credits have no current value.',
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
          'Only the inverse release window is unavailable. Current work facts, cover, ratings and reviews remain readable, with Editions closed initially. Open Editions to see the section failure and retry. Retry reacquires the native window; it never substitutes an empty result.',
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
