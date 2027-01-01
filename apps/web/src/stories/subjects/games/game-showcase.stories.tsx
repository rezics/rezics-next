import { openPrivateLabels } from '../../support/book-shelf';
import { visitedPageName } from '../../support/visited-page-name';
import { storyVisitor, useStoryMember } from '../../support/visitor';
import { defaultStoryAdmissions } from '../../../../.storybook/admissions';
import { sampleImageFile } from '../../../../../../fixtures/storybook/images';
import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { captureProject, readProject } from '@rezics/distribution/project';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { modelFile } from '../../catalogue/changes-and-corrections/asset-intake-files';
import { incompleteModel, localModels } from '../../catalogue/files-and-evidence/local-models';
import { revealSubjectView } from '../open-view';
import accounts from '../../../kernel/recorded/accounts.json';
import { prepareVideoComments } from '../../../kernel/fake/video-comments';
import { setCopiesStoryMode } from '../../../kernel/fake/copies-page-stories';
import { setLibraryProgressStoryMode } from '../../../kernel/fake/library-progress-story';
import {
  game,
  gameSparse,
  gameSeries,
  gameGallery,
  gameSubjectMap,
  gameAddon,
  gamePackages,
  gameContents,
  gameAddOns,
  gameRelated,
  gameReleases,
  gameSummary,
  gameSource,
  gameId,
  lanternVersion,
  quayPackRelease,
  projectKit,
  projectKitV1,
  projectKitV2,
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
import { languageName } from '../../../subject/language';
import { PageStory } from '../../page';
import { harbourShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import { SubjectReviewProfileStory } from '../../support/subject-review-profile-story';

function GameShowcase({
  state = 'rich',
  entry = 'work',
  view = 'overview',
  artwork = 'show',
  media,
}: {
  state?: GameShowcaseState;
  entry?:
    | 'work'
    | 'trailer'
    | 'videoEssay'
    | 'videoGuest'
    | 'opening'
    | 'artwork'
    | 'series'
    | 'edition'
    | 'bundle'
    | 'expansion'
    | 'release'
    | 'download'
    | 'playtest'
    | 'ended'
    | 'visitor'
    | 'short'
    | 'lantern'
    | 'kit'
    | 'projectKit'
    | 'effect'
    | 'chime'
    | 'sprite'
    | 'mod'
    | 'dlc'
    | 'skill'
    | 'file';
  view?: View;
  artwork?: 'show' | 'blur';
  media?: string;
}) {
  const locale = getLocale();

  const work = state === 'sparse' ? gameSparse.id : game.id;
  const id = {
    work,
    visitor: work,
    trailer: gameId(930),
    videoEssay: gameId(935),
    videoGuest: gameId(930),
    opening: gameId(934),
    artwork: gameId(933),
    series: gameSeries.id,
    expansion: gameAddon.id,
    edition: gamePackages[1]!.id,
    bundle: gamePackages[2]!.id,
    release: gameReleases[1]!.id,
    download: gameReleases[0]!.id,
    playtest: gameId(8040),
    ended: gameId(8041),
    short: gameRelated[0]!.id,
    lantern: lanternVersion.id,
    kit: quayPackRelease.id,
    projectKit: projectKit.id,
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
  const signedIn = useStoryMember() && state !== 'sparse' && entry !== 'visitor' && entry !== 'videoGuest';
  const configure = useMemo(
    () => () => {
      const release = prepareGameShowcase(state, signedIn ? artwork : undefined);
      const comments = prepareVideoComments();
      const cleanup = () => {
        comments();
        release();
      };
      if (!signedIn) return cleanup;
      // This visitor has a Library state for the game, but no supplied copies or progress sessions.
      setCopiesStoryMode('none');
      setLibraryProgressStoryMode('none');
      return () => {
        setCopiesStoryMode('many');
        setLibraryProgressStoryMode('recorded');
        cleanup();
      };
    },
    [state, signedIn, artwork],
  );
  const page = (
    <PageStory
      key={`${state}:${entry}:${view}:${locale}`}
      visitor={signedIn ? 'Signed In' : 'Signed Out'}
      {...(signedIn ? { accountId: accounts.accounts[0]!.id } : {})}
      credentialMode={signedIn ? 'session' : 'anonymous'}
      path={
        state === 'covers'
          ? address.href + '/edit?property=schema:image'
          : entry === 'release' && view === 'overview'
            ? subjectUrlForView(address, 'release')
            : subjectUrlForView(address, view) + (media ? '#media-' + media : '')
      }
      audienceFixture={state === 'rich' ? 'game' : undefined}
      ratingsFixture={state === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'}
      prepareFixture={configure}
    />
  );
  return state === 'rich' && entry === 'work' ? (
    <SubjectReviewProfileStory
      threadId={harbourShowcaseReviewId}
      reviewer={harbourShowcaseReviewer}
      reviewCount={27}
      followerCount={89}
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

export const Main: Story = {
  name: 'Harbour Lights · Compare editions and add-ons',
  play: async ({ canvasElement, globals }) => {
    const page = within(canvasElement);
    const title = gameSummary(game.id, getLocale()).label.value;
    const heading = await page.findByRole('heading', { level: 1, name: title }, { timeout: 15_000 });
    const header = heading.closest<HTMLElement>('[data-game-lead]')!;
    const lead = within(header);
    await expect(lead.queryByRole('link', { name: /play\.north-quay\.example/ })).toBeNull();
    const statuses = await lead.findByRole('list', { name: m.work_audience_public() });
    await expect(
      within(statuses).getByRole('button', { name: m.work_audience_playing({ count: '25' }) }),
    ).toBeVisible();
    if (storyVisitor(globals) === 'Signed In') {
      await expect(await lead.findByRole('button', { name: m.library_subject_add_collection() })).toBeVisible();
      await expect(await lead.findByRole('combobox', { name: m.library_subject_entry() })).toBeVisible();
    } else {
      await expect(lead.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
    }
    const section = canvasElement.querySelector<HTMLElement>('[data-slot="game-content"]')!;
    const bundleName = gameSummary(gamePackages[2]!.id, getLocale()).label.value;
    const link = await within(section).findByRole('link', { name: bundleName }, { timeout: 15000 });
    await expect(link).not.toHaveAttribute('target');
    await expect(link).toHaveAttribute('href', expect.stringContaining(gamePackages[2]!.id));
    await expect(section).not.toHaveTextContent('$26.99');
    await expect(within(section).getByRole('link', { name: m.subject_contents() })).toHaveAttribute(
      'href',
      expect.stringContaining('/contents'),
    );
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="about-post"]')).toBeVisible(), {
      timeout: 15000,
    });
    await expect(header.querySelector('[data-slot="subject-introduction"]')).toBeVisible();
    await expect(header.querySelector('#subject-summary-reading')).toHaveTextContent('Iona returns to North Quay');
    const invitation = await page.findByRole('link', { name: m.subject_community_review() });
    await expect(invitation.closest('[data-slot="subject-ratings-and-reviews"]')).toBeVisible();
    const destination = storyVisitor(globals) === 'Signed In' ? '/review' : '/auth/sign-in';
    await expect(invitation).toHaveAttribute('href', expect.stringContaining(destination));
    await expect(section.querySelector('a[href*="/requirements"]')).toBeNull();
  },
  parameters: {
    docs: {
      description: {
        story:
          'Browse the game, editions and add-ons or open Contents for play and purchase options. Write a Global review with optional scores, open the published review and return to the game. Changes last for this story visit.',
      },
    },
  },
};
export const Visitor: Story = {
  globals: { visitor: 'guest' },
  name: 'Signed-out overview',
  args: { entry: 'visitor' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const rate = await page.findByRole('link', { name: m.work_rating_rate(), exact: true });
    const review = await page.findByRole('link', { name: m.subject_community_review(), exact: true });
    for (const action of [rate, review]) {
      const login = new URL(action.getAttribute('href')!, document.baseURI);
      await expect(login.pathname).toBe('/auth/sign-in');
      await expect(login.searchParams.get('return_to')).toContain(game.id);
    }
  },
};
export const Series: Story = {
  name: 'Game series',
  args: { entry: 'series' },
};
export const Edition: Story = { name: 'Deluxe edition', args: { entry: 'edition' } };
export const Bundle: Story = { name: 'North Quay bundle', args: { entry: 'bundle' } };
export const IncludedWorks: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const label = gameSummary(gamePackages[2]!.id, getLocale()).label.value;
    const toggle = await page.findByRole('button', { name: m.game_included() + ' · ' + label }, { timeout: 15000 });
    await userEvent.click(toggle);
    const list = within(await page.findByRole('list', { name: m.game_included() }));
    for (const id of [game.id, gameAddon.id, gameAddOns[1]!.id]) {
      const title = gameSummary(id, getLocale()).label.value;
      const link = list.getByRole('link', { name: title });
      await expect(link).toHaveAttribute(
        'href',
        expect.stringContaining(subjectHref({ id, label: title }, getLocale()).href),
      );
      await expect(link).not.toHaveAttribute('target');
      await expect(new URL(link.getAttribute('href')!, document.baseURI).searchParams.get('via')).toContain(
        '?included=' + id,
      );
    }
    await expect(list.queryAllByRole('link')).toHaveLength(3);
  },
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
    await page.findByRole('list', { name }, { timeout: 15_000 });
    const last = gameAddOns.at(-1)!;
    const link = await page.findByRole('link', { name });
    await expect(link).toHaveAttribute('href', expect.stringContaining('/contents#game-additional-content'));
    await userEvent.click(link);
    await page.findByRole('link', { name: m.game_create_addon() }, { timeout: 15000 });
    await page.findByRole('heading', { name: m.game_quests_and_levels() }, { timeout: 15000 });
    const jump = await page.findByRole('link', { name: m.game_access_title() });
    await expect(jump).toBeVisible();
    const group = () => within(page.getByRole('region', { name }));
    // A separately fetched relation page can carry the fallback label for the same Subject.
    const findAddon = (id: string) => {
      const labels = [gameSummary(id, getLocale()).label.value, gameSummary(id).label.value];
      return group().findByRole('link', { name: (label) => labels.includes(label) }, { timeout: 15000 });
    };
    await userEvent.click(await group().findByRole('button', { name: visitedPageName('next') }));
    await findAddon(gameAddOns[20]!.id);
    await userEvent.click(group().getByRole('button', { name: visitedPageName('next') }));
    const item = await findAddon(last.id);
    const target = new URL(item.getAttribute('href')!, document.baseURI);
    await expect(target.pathname).toBe(subjectHref({ id: last.id, label: item.textContent! }, getLocale()).href);
    await expect(target.searchParams.get('via')).toContain('/contents#game-item-addon-' + last.id);
    await expect(item).not.toHaveAttribute('target');
    await userEvent.click(jump);
    const channels = page.getByRole('heading', { name: m.game_access_title() });
    await expect(channels).toHaveFocus();
    await userEvent.click(within(channels.parentElement!).getByRole('link', { name: m.subject_contents() }));
    await expect(jump).toHaveFocus();
    await expect(await findAddon(last.id)).toHaveAttribute('href', target.pathname + target.search);
    const act = gameSummary(gameContents[1]!.id, getLocale());
    const arc = page.getByRole('link', { name: act.label.value });
    const via = new URL(arc.getAttribute('href')!, document.baseURI).searchParams.get('via');
    await expect(via).toContain('/contents#game-item-arc-' + act.id);
    await userEvent.click(arc);
    const back = await page.findByRole('link', { name: m.recording_reader_return() }, { timeout: 15000 });
    await expect(back).toHaveAttribute('href', via);
    await userEvent.click(back);
    await page.findByRole('heading', { name: m.game_quests_and_levels() }, { timeout: 15000 });
    await waitFor(() => expect(page.getByRole('link', { name: act.label.value })).toHaveFocus(), { timeout: 15000 });
    await expect(await findAddon(last.id)).toHaveAttribute('href', target.pathname + target.search);
  },
};
export const ReviewExcerpt: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    // Wait for the Overview introduction before keeping references to its review controls.
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="about-post"]')).toBeVisible(), {
      timeout: 15_000,
    });
    const heading = await within(canvasElement).findByRole('link', { name: gameReviewTitles[0]! }, { timeout: 15_000 });
    const row = heading.closest('article')!;
    const content = within(row);
    await expect(row.querySelector('details[open]')).toBeNull();
    const preview = row.querySelector('[data-slot="content-preview-disclosure"] [data-disclosure-preview]');
    const more = content.getByText(m.home_card_expand(), { exact: true });
    const toggle = more.closest('summary')!;
    const ending = () =>
      within(toggle.closest('details')!).getByText(/The route clues are occasionally too easy to miss/);
    await expect(more).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(ending()).not.toBeVisible();
    await userEvent.click(more);
    const collapse = await content.findByText(m.disclosure_show_less(), { exact: true });
    await expect(collapse).toBeVisible();
    await expect(collapse.closest('summary')).toBe(toggle);
    await expect(preview).not.toBeVisible();
    await expect(ending()).toBeVisible();
    await userEvent.click(collapse);
    await expect(toggle).toHaveFocus();
    await expect(more).toBeVisible();
    await expect(preview).toBeVisible();
    await expect(ending()).not.toBeVisible();
    const profile = row.querySelector<HTMLElement>('[data-slot="community-native-author"]')!;
    const reviewer = within(profile).getByRole('link');
    await expect(reviewer).toHaveAccessibleName(expect.stringContaining(harbourShowcaseReviewer.displayName));
    await expect(reviewer).toHaveAccessibleName(
      expect.stringContaining(m.subject_review_profile_reviews({ count: '27' })),
    );
    profile.scrollIntoView({ block: 'center' });
    await expect(
      await within(profile).findByRole('button', {
        name: `${m.library_follow()}: @${harbourShowcaseReviewer.handle}`,
      }),
    ).toBeVisible();
    await expect(within(profile).getByText(m.library_follow(), { exact: true })).toBeVisible();
    const menu = await content.findByRole('button', { name: `${m.report_more()}: ${gameReviewTitles[0]}` });
    const bar = menu.closest('[data-slot="feed-action-bar"]');
    const reactions = bar?.querySelector('[data-slot="feed-reaction-cluster"]');
    await expect(reactions!.compareDocumentPosition(menu) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await expect(profile.querySelector('time')).toBeVisible();
  },
};
export const LibraryDestinations: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const title = gameSummary(game.id, getLocale()).label.value;
    const status = await page.findByRole(
      'group',
      { name: m.library_label_table_status_progress() },
      { timeout: 15000 },
    );
    const progress = await within(status).findByRole('link', { name: m.library_progress_index_list_heading() });
    await expect(progress).toHaveAccessibleDescription(title);
    await expect(progress).toHaveAttribute('href', `/${getLocale()}/library/progress?subjectId=${game.id}`);
    await expect(within(status).getByRole('combobox', { name: m.library_subject_entry() })).toBeVisible();
    progress.focus();
    await expect(progress).toHaveFocus();
    await userEvent.keyboard('{Enter}');
    const back = await page.findByRole('link', { name: m.library_progress_return_to_subject() }, { timeout: 15_000 });
    await expect((back as HTMLAnchorElement).href).toBe(
      new URL(subjectHref({ id: game.id, label: title }, getLocale()).href, document.baseURI).href,
    );
    back.focus();
    await userEvent.keyboard('{Enter}');
    const collections = await page.findByRole('button', { name: m.library_subject_add_collection() });
    await userEvent.click(collections);
    const panel = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.library_subject_add_collection() }),
    );
    await expect(panel.queryByRole('combobox', { name: m.library_subject_entry() })).toBeNull();
    await expect(panel.queryByRole('link', { name: m.library_progress_index_list_heading() })).toBeNull();
    const copies = await panel.findByRole('link', { name: m.library_subject_your_copies() });
    await expect(copies).toHaveAccessibleDescription(title);
    await expect(copies).toHaveAttribute('href', `/${getLocale()}/library/copies?subjectId=${game.id}`);
    copies.focus();
    await userEvent.keyboard('{Enter}');
    const filtered = await page.findByRole('heading', { name: title, level: 1 }, { timeout: 15_000 });
    await expect(filtered).toBeVisible();
    await expect(await page.findByText(m.library_copy_filtered_empty())).toBeVisible();
  },
};
export const SubjectTabJourney: Story = {
  tags: ['!dev', 'interaction'],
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
          'Compare versions 1.2 and 1.1. Files and reuse links to the separate GLB record and lists the published glTF location. Preview local file starts with an empty picker. All external destinations are fictional.',
      },
    },
  },
};

export const RecordedScene: Story = {
  ...ReusableLantern,
  name: 'Check recorded triangles against a local scene',
  parameters: {
    docs: {
      description: {
        story:
          'North Quay lantern 1.2 records 30,048 triangles. The separate local tide file has a 30,048-triangle mesh placed twice. Its default scene has 60,096 triangles. The file comes from the local intake example.',
      },
    },
  },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('button', { name: m.asset_tool_preview() }, { timeout: 15_000 }));
    const dialog = within(await body.findByRole('dialog', { name: m.asset_tool_model() }));
    await expect(dialog.queryByText(m.asset_search_triangles())).toBeNull();
    await userEvent.upload(dialog.getByLabelText(m.asset_tool_file()), modelFile());
    const scene = await dialog.findByText(
      (60_096).toLocaleString(getLocale()),
      { selector: 'dd' },
      { timeout: 15_000 },
    );
    const pair = within(scene.closest('dl')!);
    await expect(pair.getByText('1.2')).toBeVisible();
    await expect(pair.getByText((30_048).toLocaleString(getLocale()), { selector: 'dd' })).toBeVisible();
    await expect(pair.getByText(m.asset_model_scene_triangles())).toBeVisible();
    await expect(dialog.getByText(m.asset_model_scene_reference())).toBeVisible();
    scene.scrollIntoView({ block: 'center' });
  },
};

export const RecoverLocalModel: Story = {
  name: 'Recover a second local model and return to the version',
  tags: ['!dev', 'interaction'],
  args: { entry: 'lantern' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const [lighthouse, sailboat] = localModels();
    const preview = await page.findByRole('button', { name: m.asset_tool_preview() }, { timeout: 15_000 });
    await userEvent.click(preview);
    const dialog = within(await body.findByRole('dialog', { name: m.asset_tool_model() }));
    await expect(dialog.queryByText(m.asset_tool_sample())).toBeNull();
    await userEvent.upload(dialog.getByLabelText(m.asset_tool_file()), lighthouse);
    const measurements = await dialog.findByText('192', { selector: 'dd' }, { timeout: 15_000 });
    await userEvent.click(dialog.getByRole('button', { name: m.asset_tool_compare_visual() }));
    const first = within(dialog.getByRole('region', { name: m.asset_tool_model() + ' A' }));
    const second = within(dialog.getByRole('region', { name: m.asset_tool_visual() + ' B' }));
    const picker = second.getByLabelText(m.asset_tool_file());
    await expect(second.queryByText(m.asset_tool_sample())).toBeNull();
    await userEvent.upload(picker, incompleteModel());
    await expect(await second.findByRole('alert')).toHaveTextContent(m.asset_model_invalid());
    await expect(first.getByText('192', { selector: 'dd' })).toBe(measurements);
    await userEvent.upload(picker, sailboat);
    await expect(await second.findByText('48', { selector: 'dd' }, { timeout: 15_000 })).toBeVisible();
    await expect(first.getByText('192', { selector: 'dd' })).toBe(measurements);
    await userEvent.upload(picker, modelFile());
    await second.findByText((60_096).toLocaleString(getLocale()), { selector: 'dd' }, { timeout: 15_000 });
    await expect(second.queryByText(m.asset_search_triangles())).toBeNull();
    await expect(first.getByText(m.asset_search_triangles())).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.asset_tool_single() }));
    await expect(dialog.getByText('192', { selector: 'dd' })).toBe(measurements);
    await userEvent.upload(dialog.getByLabelText(m.asset_tool_file()), modelFile(true));
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.asset_model_external());
    await expect(dialog.queryByText(m.asset_search_triangles())).toBeNull();
    await expect(measurements).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: m.asset_tool_clear() }));
    await userEvent.click(dialog.getByRole('button', { name: m.asset_tool_reset() }));
    await dialog.findByRole('heading', { name: m.asset_tool_sample() });
    await expect(dialog.queryByText(m.asset_search_triangles())).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(preview).toHaveFocus());
  },
};

export const GlassGlow: Story = { name: 'Particle settings and interactive preview', args: { entry: 'effect' } };
export const LanternChime: Story = { name: 'Sound effect and waveform', args: { entry: 'chime' } };
export const LanternMoth: Story = { name: 'Sprite sheet with timing', args: { entry: 'sprite' } };

export const LocalSpriteLoop: Story = {
  name: 'Loop six cells and inspect the spare artwork',
  args: { entry: 'sprite' },
  play: async ({ canvasElement }) => {
    const preview = await within(canvasElement).findByRole(
      'button',
      { name: m.asset_tool_preview() },
      { timeout: 15_000 },
    );
    await userEvent.click(preview);
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.asset_tool_image() }),
    );
    await userEvent.upload(dialog.getByLabelText(m.asset_tool_file()), await sampleImageFile('beacon.png'));
    const count = await dialog.findByRole('spinbutton', { name: m.asset_media_length() }, { timeout: 15_000 });
    await expect(count).toHaveValue(8);
    await userEvent.click(dialog.getByRole('button', { name: m.asset_media_first({ count: 6 }) }));
    await expect(count).toHaveValue(6);
    const slider = dialog.getByRole('slider');
    slider.focus();
    await userEvent.keyboard('{End}');
    await expect(slider).toHaveAttribute('aria-valuenow', '8');
    await expect(dialog.getByText(m.asset_media_outside())).toBeVisible();
    await expect(dialog.getByRole('button', { name: m.asset_media_cell_png() })).toBeEnabled();
  },
};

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

export const LightingKitProject: Story = {
  name: 'Check a lighting kit update against your project',
  args: { entry: 'projectKit' },
  parameters: {
    docs: {
      description: {
        story:
          'In Dependency plan, resolve once to discover the choices. Confirm Beacon runtime 1.4.3, choose kit 1.0, resolve and save the snapshot. Open that JSON as the previous project. Pin kit 2.0 and resolve to see the conflict, then try runtime 2.0. Compare both lens.png files and the texture licences. Review credits for one snapshot, check a line and reopen its downloaded credit sheet. The catalogue and files are fictional.',
      },
    },
  },
};

async function localDownload(button: HTMLElement, suffix: string) {
  const document = button.ownerDocument;
  let download: Promise<File> | undefined;
  const capture = (event: MouseEvent) => {
    const link = event.target;
    if (!(link instanceof HTMLAnchorElement) || !link.download.endsWith(suffix)) return;
    event.preventDefault();
    if (!link.href.startsWith('blob:')) throw new Error('Expected a local project download.');
    download = fetch(link.href).then(async (response) => {
      const blob = await response.blob();
      return new File([blob], link.download, { type: blob.type });
    });
  };
  document.addEventListener('click', capture, true);
  try {
    await userEvent.click(button);
    if (!download) throw new Error('Missing project download.');
    return await download;
  } finally {
    document.removeEventListener('click', capture, true);
  }
}

export const LightingKitUpdate: Story = {
  name: 'Retain the previous lighting kit through an incompatible update',
  tags: ['!dev', 'interaction'],
  args: { entry: 'projectKit' },
  play: async ({ canvasElement }) => {
    const document = canvasElement.ownerDocument;
    const summary = await within(canvasElement).findByText(
      m.package_plan_title(),
      { selector: 'summary' },
      { timeout: 15_000 },
    );
    const plan = within(summary.closest('details')!);
    const resolve = () => userEvent.click(plan.getByRole('button', { name: m.package_plan_run() }));
    const pin = async (release: typeof projectKitV1) => {
      await userEvent.click(plan.getByRole('combobox', { name: projectKit.labels.en! }));
      await userEvent.click(await within(document.body).findByRole('option', { name: release.labels.en! }));
    };
    const snapshot = async () =>
      localDownload(await plan.findByRole('button', { name: m.package_project_save() }), '.project.json');

    await userEvent.click(summary);
    await resolve();
    await userEvent.click(await plan.findByRole('checkbox', { name: 'Beacon runtime' }));
    const runtime = plan.getByRole('textbox', { name: /Beacon runtime/ });
    await userEvent.type(runtime, '1.4.3');
    await pin(projectKitV1);
    await resolve();
    const first = await snapshot();
    const picker = plan.getByLabelText(m.package_project_open());
    await userEvent.upload(picker, first);
    await expect(await plan.findByText(m.package_project_same())).toBeVisible();

    const edited = (await first.text()).replace('lens.png', 'unreviewed.png');
    await userEvent.upload(picker, new File([edited], first.name, { type: 'application/json' }));
    await expect(await plan.findByRole('alert')).toHaveTextContent(m.package_project_invalid());
    await expect(plan.getByText(m.package_project_same())).toBeVisible();
    await pin(projectKitV2);
    await resolve();
    await expect(await plan.findByText(m.package_plan_version())).toBeVisible();
    await expect(plan.getByText(m.package_project_installed({ version: '1.4.3' }))).toBeVisible();
    await expect(plan.queryByRole('button', { name: m.package_project_save() })).toBeNull();
    await expect(plan.getByText(projectKitV1.labels.en!, { selector: 'summary bdi' })).toBeVisible();
    await userEvent.clear(runtime);
    await userEvent.type(runtime, '2.0');
    await resolve();
    await expect(await plan.findByText(m.package_project_credits())).toBeVisible();
    await expect(plan.getAllByText('lens.png')).toHaveLength(2);
    await expect(plan.getByText('b1c4…6ef668')).toBeVisible();
    await expect(plan.getByText('f872…5931b8')).toBeVisible();
    await expect(plan.getByText('CC-BY-SA-4.0')).toBeVisible();
    const second = await snapshot();
    await expect(second.name).not.toBe(first.name);
    await expect(plan.getByRole('button', { name: m.package_plan_save() })).toBeVisible();
  },
};

export const LightingKitCredits: Story = {
  name: 'Review credits after only the lens licence changes',
  tags: ['!dev', 'interaction'],
  args: { entry: 'projectKit' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement.ownerDocument.body);
    const summary = await within(canvasElement).findByText(
      m.package_plan_title(),
      { selector: 'summary' },
      { timeout: 15_000 },
    );
    const plan = within(summary.closest('details')!);
    const resolve = () => userEvent.click(plan.getByRole('button', { name: m.package_plan_run() }));
    await userEvent.click(summary);
    await resolve();
    await userEvent.click(await plan.findByRole('checkbox', { name: 'Beacon runtime' }));
    await userEvent.type(plan.getByRole('textbox', { name: /Beacon runtime/ }), '2.0');
    await resolve();
    const file = await localDownload(
      await plan.findByRole('button', { name: m.package_project_save() }),
      '.project.json',
    );
    const current = await readProject(JSON.parse(await file.text()));
    const catalogue = structuredClone(current.catalogue!);
    const texture = catalogue.nodes.find((node) => node.id === gameId(438))!;
    texture.rights.names = ['CC-BY-4.0'];
    const earlier = await captureProject({ catalogue });
    await userEvent.upload(
      plan.getByLabelText(m.package_project_open()),
      new File([JSON.stringify(earlier)], 'earlier.project.json', { type: 'application/json' }),
    );

    const review = async (name: string) => {
      await userEvent.click(await plan.findByRole('button', { name }));
      const dialog = within(await page.findByRole('dialog', { name: m.package_credit_title() }));
      const line = await dialog.findByRole('textbox', { name: m.package_credit_line({ item: texture.label }) });
      const include = within(line.closest('li')!).getByRole('checkbox');
      const picker = dialog.getByLabelText(m.package_credit_open());
      const save = () => localDownload(dialog.getByRole('button', { name: m.package_credit_save() }), '.credits.json');
      return { dialog, line, include, picker, save };
    };
    const previous = await review(m.package_credit_previous());
    const oldLine = 'Lens by Quay Studio';
    await userEvent.type(previous.line, oldLine);
    await userEvent.click(previous.include);
    const sheet = await previous.save();
    await userEvent.upload(previous.picker, sheet);
    await userEvent.click(await previous.dialog.findByRole('button', { name: m.package_credit_keep() }));
    await expect(previous.line).toHaveValue(oldLine);
    await expect(previous.include).toBeChecked();
    await userEvent.upload(previous.picker, sheet);
    await userEvent.click(await previous.dialog.findByRole('button', { name: m.package_credit_replace() }));
    await expect(previous.line).toHaveValue(oldLine);
    await expect(previous.include).not.toBeChecked();
    await userEvent.click(previous.dialog.getByRole('button', { name: m.package_credit_close() }));
    await waitFor(() => expect(page.queryByRole('dialog')).toBeNull());

    const next = await review(m.package_credit_proposed());
    await expect(next.line).toHaveValue('');
    const newLine = 'Lens by Quay Studio, revised';
    await userEvent.type(next.line, newLine);
    await userEvent.upload(next.picker, sheet);
    await expect(await next.dialog.findByRole('alert')).toHaveTextContent(m.package_credit_mismatch());
    await expect(next.line).toHaveValue(newLine);
    await expect(next.dialog.getByText(m.package_credit_runtime())).toBeVisible();
    await userEvent.click(next.include);
    await expect(JSON.parse(await (await next.save()).text())).toEqual({
      project: current.sha256,
      credits: [{ ref: 'subject:' + texture.id, line: newLine }],
    });
    await userEvent.click(next.dialog.getByText(m.package_credit_preview()));
    const preview = next.dialog.getByText(newLine, { selector: 'pre', exact: false });
    await expect(preview).toHaveAttribute('lang', getLocale());
    const draft = await localDownload(
      next.dialog.getByRole('button', { name: m.package_credit_draft() }),
      '.credits.txt',
    );
    const text = await draft.text();
    await expect(text).toBe(preview.textContent);
    await expect(text.split('\n', 2)).toEqual([m.package_credit_draft_title(), m.package_credit_draft_warning()]);
    await expect(text).toContain('CC-BY-SA-4.0\n' + newLine);
    await expect(text).toContain(
      ['lens.png', m.package_credit_draft_terms(), m.package_credit_draft_attribution()].join('\n'),
    );
    await expect(text).not.toContain('Beacon runtime');
  },
};

export const ArtworkConsent: Story = { args: { artwork: 'blur' } };
export const Characters: Story = {
  name: 'Harbour Lights characters',
  args: { view: 'characters' },
};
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
    const voice = canvas.getByRole('region', { name: gameSummary(gameId(50), getLocale()).label.value });
    await expect(within(voice).getByRole('link', { name: 'Sam Rivera' })).toBeVisible();
  },
};
export const Contents: Story = {
  name: 'All content and channels',
  args: { view: 'contents' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('heading', { name: m.game_quests_and_levels() }, { timeout: 15000 });
    await page.findByRole('list', { name: m.game_additional_content() }, { timeout: 15000 });
  },
};
export const ContentsWithoutChannels: Story = {
  name: 'Contents without a usable external link',
  args: { entry: 'visitor', state: 'invalid-channels', view: 'contents' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    await page.findByRole('list', { name: m.game_additional_content() }, { timeout: 15000 });
    await expect(page.getByRole('heading', { name: m.arc_reader_title() })).toBeVisible();
    await expect(page.queryByRole('link', { name: m.game_access_title() })).toBeNull();
    await expect(page.queryByRole('heading', { name: m.game_access_title() })).toBeNull();
  },
};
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
export const PlatformLanguages: Story = {
  name: 'Find the Japanese Switch release on page two',
  args: { view: 'editions', state: 'language-pages', entry: 'visitor' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Switch and Japanese, then follow the next matching release. The same build lists English only on PC. Open Buy, close it and return to the first of two Festival editions.',
      },
    },
  },
};
export const ReleasePages: Story = {
  name: 'Find a Windows reissue on the next page',
  args: { view: 'editions', state: 'release-pages' },
  parameters: {
    docs: {
      description: {
        story:
          'Choose Windows and Traditional Chinese on the first page. The Switch card lists that language, but the first Windows release does not. Keep both choices on Next page to find the digital reissue.',
      },
    },
  },
};
export const ReleaseTitleInteraction: Story = {
  args: { view: 'editions', state: 'release-pages' },
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const wait = { timeout: 15_000 };
    const input = await page.findByRole('searchbox', { name: m.thread_saved_discussions_search() }, wait);
    await userEvent.type(input, 'reissue');
    const match = await page.findByRole('button', { name: m.game_later_match() }, wait);
    await expect(input).toHaveFocus();
    await userEvent.click(match);
    const name = gameSummary(gameReleases[3]!.id, getLocale()).label.value;
    await page.findByRole('link', { name: (title: string) => title.startsWith(name) }, wait);
    await expect(page.getByRole('searchbox', { name: m.thread_saved_discussions_search() })).toHaveValue('reissue');
  },
};
export const ReleasePageInteraction: Story = {
  args: { view: 'editions', state: 'release-pages' },
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const wait = { timeout: 15_000 };
    const controls = within(await page.findByRole('group', { name: m.game_release_filter() }, wait));
    const filters = controls.getByRole('button', { name: m.search_filters() });
    await userEvent.click(filters);
    const dialog = within(
      await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.search_filters() }),
    );
    const language = languageName('zh-Hant', getLocale())!;
    await userEvent.click(dialog.getByRole('button', { name: 'Windows' }));
    await userEvent.click(dialog.getByRole('button', { name: language }));
    await userEvent.click(dialog.getByRole('button', { name: m.search_apply() }));
    await waitFor(() => expect(filters).toHaveFocus());
    await userEvent.type(controls.getByRole('searchbox'), 'reissue');
    await expect(controls.getByRole('status')).toHaveTextContent(m.favorites_filter_count({ shown: 0, total: 2 }));
    const next = page.getByRole('link', { name: visitedPageName('next') });
    next.focus();
    await userEvent.keyboard('{Enter}');
    const name = gameSummary(gameReleases[3]!.id, getLocale()).label.value;
    const reissue = { name: (title: string) => title.startsWith(name) };
    const link = await page.findByRole('link', reissue, wait);
    await expect(page.getByRole('heading', { level: 1, name: m.subject_releases() })).toHaveFocus();
    await userEvent.click(link);
    await page.findByRole('heading', { level: 1, name }, wait);
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => expect(page.getByRole('link', reissue)).toHaveFocus(), wait);
    const restored = within(page.getByRole('group', { name: m.game_release_filter() }));
    await expect(restored.getByRole('searchbox')).toHaveValue('reissue');
    await expect(restored.getByRole('status')).toHaveTextContent(m.favorites_filter_count({ shown: 1, total: 2 }));
    await expect(restored.getByText(language)).toBeVisible();
    await expect(restored.getByText('Windows')).toBeVisible();
    await userEvent.click(page.getByRole('link', { name: visitedPageName('next') }));
    await page.findByText(m.favorites_filter_count({ shown: 0, total: 2 }), {}, wait);
    await expect(page.getByRole('searchbox', { name: m.thread_saved_discussions_search() })).toHaveValue('reissue');
    // The empty window has no page number. Return to the exact address retained across the detail visit.
    const earlier = page.getByRole('link', { name: visitedPageName(2) });
    await expect(earlier).toHaveAttribute('href', next.getAttribute('href'));
    await userEvent.click(earlier);
    await page.findByRole('status', { name: m.library_window_number({ page: 2 }) }, wait);
    await expect(page.getByRole('searchbox', { name: m.thread_saved_discussions_search() })).toHaveValue('reissue');
    await expect(page.getByRole('link', reissue)).toBeVisible();
  },
};
const memberVideo = { admitted: [...defaultStoryAdmissions, 'knowledge_notebook.owned_list'] };
const playTrailer = { name: (name: string) => name.startsWith(m.video_player_play()) };

export const VideoWork: Story = {
  parameters: memberVideo,
  args: { entry: 'trailer' },
  async play({ canvas, canvasElement }) {
    await expect(await canvas.findByRole('button', playTrailer)).toBeVisible();
    if (window.matchMedia('(width >= 48rem)').matches) {
      const controls: string[] = [m.shell_collapse_navigation(), m.shell_expand_navigation()];
      await expect(await canvas.findByRole('button', { name: (name) => controls.includes(name) })).toBeVisible();
      await expect(canvas.queryByRole('button', { name: m.shell_open_navigation() })).toBeNull();
    }
    await expect(await canvas.findByRole('heading', { name: m.video_comments_heading() })).toBeVisible();
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="video-appearances"] li a')).toBeVisible());
    await expect(
      canvasElement.querySelector('[data-slot="work-rating-headline"], [data-slot="personal-rating-trigger"]'),
    ).toBeNull();
  },
};
export const VideoCommentArrival: Story = {
  parameters: memberVideo,
  tags: ['!dev', 'interaction'],
  args: { entry: 'trailer' },
  async play({ canvasElement, globals }) {
    if (storyVisitor(globals) !== 'Signed In') return;
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole('button', { name: m.video_comment_write() }, { timeout: 15_000 }));
    const editor = await body.findByRole('textbox', { name: m.video_comment_write() });
    const note = 'The lantern is already lit here.';
    await userEvent.type(editor, note);
    const send = body.getByRole('button', { name: m.thread_write_send() });
    await waitFor(() => expect(send).toBeEnabled(), { timeout: 6_000 });
    await userEvent.click(send);
    await expect(await body.findByRole('link', { name: m.video_comment_view_sent() })).toBeVisible();
    await expect(body.queryByRole('button', { name: m.thread_saved_discussions_refresh() })).toBeNull();
    await expect(await body.findByText(note, {}, { timeout: 6_000 })).toBeVisible();
    await expect(body.queryByRole('link', { name: m.video_comment_view_sent() })).toBeNull();
  },
};

export const VideoGuest: Story = { globals: { visitor: 'guest' }, args: { entry: 'videoGuest' } };
export const VideoRating: Story = {
  parameters: memberVideo,
  name: 'Rate a video without leaving playback',
  tags: ['!dev', 'interaction'],
  args: { entry: 'trailer' },
  async play({ canvas, canvasElement }) {
    // Reader admission can replace the first set of watch actions before the next paint.
    const play = await waitFor(
      async () => {
        const cover = canvas.getByRole('button', playTrailer);
        const like = canvas.getByRole('button', { name: m.reaction_like() });
        expect(like).toHaveAttribute('aria-disabled', 'false');
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        expect(like).toBeInTheDocument();
        return cover;
      },
      { timeout: 15_000 },
    );
    const more = canvasElement.querySelector<HTMLButtonElement>(
      '[data-slot="video-caption"] [data-slot="content-action-trigger"]',
    )!;
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(more);
    await userEvent.click(await body.findByText(m.video_watch_rate()));
    await waitFor(() => expect(body.getByRole('dialog', { name: m.video_watch_rate() })).toBeVisible());
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(more).toHaveFocus());
    await expect(play).toBeInTheDocument();
  },
};
export const StandaloneVideo: Story = {
  parameters: memberVideo,
  name: 'Standalone video essay with ratings and viewing status',
  args: { entry: 'videoEssay' },
  async play({ canvasElement }) {
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="work-rating-headline"]')).toBeVisible(), {
      timeout: 10000,
    });
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="personal-rating-trigger"]')).toBeVisible(), {
      timeout: 10000,
    });
  },
};
export const VideoTranscript: Story = {
  parameters: memberVideo,
  name: 'Video chapters and transcript share the watch panel',
  args: { entry: 'trailer' },
};
export const VideoRecommendationRetry: Story = {
  parameters: memberVideo,
  name: 'Retry related videos without interrupting playback',
  args: { entry: 'trailer', state: 'recommendation-failure' },
};
export const WatchPanelNavigation: Story = {
  parameters: memberVideo,
  name: 'Switch chapters and transcript without leaving the player',
  tags: ['!dev', 'interaction'],
  args: { entry: 'trailer' },
  async play({ canvas, canvasElement }) {
    const wait = { timeout: 15_000 };
    const chapter = { name: m.video_player_chapters() };
    const text = { name: m.video_player_transcript() };
    // The cover and chapter images become available together after reader admission.
    await waitFor(() => expect(canvas.getByRole('button', playTrailer).querySelector('img')).toBeVisible(), wait);
    const description = within(canvasElement.querySelector<HTMLElement>('[data-slot="video-description"]')!);
    const preview = await description.findByRole(
      'button',
      { name: (name) => name.endsWith(m.home_card_expand()) },
      wait,
    );
    await expect(canvas.queryByRole('button', chapter)).toBeNull();
    await expect(canvas.queryByRole('button', text)).toBeNull();
    await userEvent.click(preview);
    const open = description.getByRole('button', chapter);
    await expect(description.getByRole('button', text)).toBeVisible();
    await expect(description.queryByRole('list', chapter)).toBeNull();
    await userEvent.click(open);
    const panel = await canvas.findByRole('complementary', chapter, wait);
    const reader = within(panel);
    await expect(canvasElement.querySelector('[data-slot="watch-slot"], video')).toBeNull();
    await expect(reader.getByRole('list', chapter).querySelectorAll('img')).toHaveLength(4);
    await userEvent.click(reader.getByRole('tab', text));
    const search = await reader.findByRole('searchbox', {}, wait);
    await userEvent.type(search, '37');
    const video = canvasElement.querySelector('video')!;
    const before = canvasElement.ownerDocument.scrollingElement?.scrollTop;
    await userEvent.click(reader.getByRole('tab', chapter));
    await expect(reader.getByRole('tab', chapter)).toHaveAttribute('aria-selected', 'true');
    await expect(canvasElement.ownerDocument.scrollingElement?.scrollTop).toBe(before);
    await userEvent.click(within(reader.getByRole('list', chapter)).getAllByRole('button')[2]!);
    await waitFor(() => expect(video.currentTime).toBeCloseTo(30, 0), wait);
    await expect(video.paused).toBe(true);
    await userEvent.click(reader.getByRole('tab', text));
    await expect(reader.getByRole('searchbox')).toHaveValue('37');
    await expect(canvasElement.querySelector('video')).toBe(video);
    await userEvent.click(reader.getByRole('button', { name: m.video_player_close() }));
    await waitFor(() => expect(open).toHaveFocus());
  },
};
export const VideoWithoutDelivery: Story = {
  parameters: memberVideo,
  args: { entry: 'opening' },
};
export const IndependentArtwork: Story = {
  name: 'Independent illustration and its component model',
  args: { entry: 'artwork' },
  parameters: {
    docs: {
      description: {
        story:
          'Check the illustration’s own versions first. It has no reported licence or visible versions. Follow the lantern component to find its two versions and separate terms.',
      },
    },
  },
};
export const ComponentVersionScope: Story = {
  name: 'Follow a component before comparing its versions',
  tags: ['!dev', 'interaction'],
  args: { entry: 'artwork' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const body = within(canvasElement.ownerDocument.body);
    const label = (id: string) => gameSummary(id, getLocale()).label.value;
    const wait = { timeout: 15_000 };
    const artwork = await page.findByRole('button', { name: m.asset_versions_art() }, wait);
    await userEvent.click(artwork);
    const sheet = within(await body.findByRole('dialog', { name: m.asset_versions_art() }));
    await expect(await sheet.findByText(m.asset_versions_unlisted(), {}, wait)).toBeVisible();
    await expect(sheet.getByText(label(gameId(933)))).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(artwork).toHaveFocus());

    const lead = within(canvasElement.querySelector<HTMLElement>('[data-slot="asset-lead"]')!);
    await userEvent.click(lead.getByRole('link', { name: label(lanternVersion.id) }));
    const model = await page.findByRole('button', { name: m.asset_versions_model() }, wait);
    await userEvent.click(model);
    const comparison = within(await body.findByRole('dialog', { name: m.asset_versions_model() }));
    await expect(await comparison.findByRole('link', { name: label(gameId(414)) }, wait)).toBeVisible();
    await expect(comparison.getByText(label(lanternVersion.id))).toHaveAttribute('aria-current', 'page');
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(model).toHaveFocus());

    await userEvent.click(page.getByRole('button', { name: m.subject_asset_reuse() }));
    const evidence = within(page.getByRole('region', { name: m.subject_asset_reuse() }));
    await waitFor(() => expect(evidence.getByRole('heading')).toHaveFocus());
    await expect(evidence.getByRole('link', { name: label(gameId(415)) })).toBeVisible();
  },
};

export const GalleryArtwork: Story = {
  args: { view: 'gallery', media: gameSubjectMap.get(game.id)!.statements['rezics:galleryArtwork']![0]!.id },
};
export const Gallery: Story = { args: { view: 'gallery' } };
export const SharedScreenshot: Story = {
  args: {
    entry: 'visitor',
    view: 'gallery',
    media: gameSubjectMap.get(game.id)!.statements['rezics:galleryImage']![2]!.id,
  },
};
export const MissingSharedMedia: Story = {
  args: { entry: 'visitor', view: 'gallery', media: gameId(99999) },
};
export const GalleryFailure: Story = { args: { view: 'gallery', state: 'gallery-failure' } };
export const CoverCrops: Story = {
  name: 'Choose artwork for different frames',
  args: { state: 'covers' },
  parameters: {
    docs: {
      description: {
        story:
          'The landscape and square covers use one file. Propose another value, choose the landscape file and crop to 4:3. Cite the catalogue and compare with both existing frames. Switching files resets the crop position and zoom while keeping the citation and aspect ratio.',
      },
    },
  },
};
export const ChangeCoverFile: Story = {
  tags: ['!dev', 'interaction'],
  args: { state: 'covers' },
  play: async ({ canvas }) => {
    const square = await canvas.findByRole('button', { name: /1:1/ }, { timeout: 15_000 });
    await userEvent.click(square);
    await userEvent.click(await canvas.findByRole('button', { name: '4:3' }));
    const portrait = await canvas.findByRole('button', {
      name: (name) => name.startsWith(m.subject_artwork_choose_image({ index: 2 })),
    });
    await userEvent.click(portrait);
    const before = canvas.getByRole('region', { name: m.facts_review_current() });
    const after = canvas.getByRole('region', { name: m.facts_review_proposed() });
    await expect(before).toHaveTextContent('1:1');
    await expect(before).toHaveTextContent('120');
    await expect(after).toHaveTextContent('4:3');
    await expect(after).toHaveTextContent(m.subject_gallery_entry({ kind: m.subject_gallery_image(), index: 2 }));
    await expect(canvas.getAllByRole('slider').map((control) => control.getAttribute('aria-valuenow'))).toEqual([
      '50',
      '50',
      '100',
    ]);
    await expect(within(after).getByRole('link', { name: gameSource })).toHaveAttribute('href', gameSource);
  },
};
export const GalleryCorrection: Story = {
  name: 'Correct a late screenshot after a preview failure',
  args: {
    view: 'gallery',
    state: 'gallery-correction',
    media: gameSubjectMap.get(game.id)!.statements['rezics:galleryImage']!.at(-1)!.id,
  },
  play: async ({ args, canvas }) => {
    const name = m.subject_artwork_alt({ property: m.subject_gallery_screenshot(), title: gameGallery.at(-1)!.title });
    await waitFor(
      async () => {
        const gallery = within(canvas.getByRole('region', { name: m.subject_gallery() }));
        const image = gallery.getByRole<HTMLImageElement>('img', { name });
        await image.decode();
        await expect(image).toBeVisible();
        const link = gallery.getByRole<HTMLAnchorElement>('link', { name: m.correction_title() });
        await expect(new URL(link.href).searchParams.get('statement')).toBe(args.media);
      },
      { timeout: 15_000 },
    );
  },
  parameters: {
    docs: {
      description: {
        story:
          'Propose a correction to the last screenshot. Retry the preview without discarding a caption edit, compare a different image and return to the original selection.',
      },
    },
  },
};
// Reader admission can replace the initial gallery before the first image is available.
function admittedGallery(canvas: HTMLElement) {
  return waitFor(
    () => {
      const region = within(canvas).getByRole('region', { name: m.subject_gallery() });
      expect(within(region).getByRole('button', { name: m.document_image_inspect() })).toBeVisible();
      return region;
    },
    { timeout: 15_000 },
  );
}

export const GalleryNavigation: Story = {
  tags: ['!dev', 'interaction'],
  play: async ({ canvasElement }) => {
    const region = await admittedGallery(canvasElement);
    const gallery = within(region);
    const strip = within(gallery.getByRole('group', { name: m.subject_gallery_choose() }));
    await waitFor(() => expect(region.querySelector('[data-slot="scroll-area-thumb"]')).toBeVisible());
    const first = strip.getByRole('button', { name: '1. ' + gameGallery[0]!.title });
    first.focus();
    await userEvent.keyboard('{ArrowRight}');
    const expectTrailer = async (container: HTMLElement) => {
      const player = within(container);
      await expect(
        await player.findByRole('link', { name: gameSummary(gameId(930), getLocale()).label.value }),
      ).toBeVisible();
      await expect(container.querySelector('iframe')).toBeNull();
      await userEvent.click(
        await player.findByRole('button', { name: (name) => name.endsWith(m.document_video_choose()) }),
      );
      const sources = within(
        await within(canvasElement.ownerDocument.body).findByRole('dialog', { name: m.document_video_choose() }),
      );
      await userEvent.click(
        await sources.findByRole('button', { name: (name) => name.startsWith(m.video_player_youtube()) }),
      );
      await waitFor(async () => {
        const src = container.querySelector('iframe')?.src;
        await expect(src).toContain('https://www.youtube-nocookie.com/embed/');
        await expect(src).not.toContain('autoplay=1');
      });
    };
    await expectTrailer(region);
    const frame = region.querySelector('iframe');
    const expand = gallery.getByRole('button', { name: m.subject_gallery_expand() });
    await userEvent.click(expand);
    const viewer = await within(canvasElement.ownerDocument.body).findByRole('dialog');
    await waitFor(() => expect(viewer.querySelector('iframe')).toBe(frame));
    await expect(region.querySelector('iframe')).toBeNull();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(expand).toHaveFocus());
    await expect(region.querySelector('iframe')).toBe(frame);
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
    const artwork = { name: m.subject_artwork_alt({ property: m.subject_gallery_screenshot(), title: second }) };
    await waitFor(() => expect(within(dialog).getByRole('img', artwork)).toBeVisible(), { timeout: 15_000 });
    await expect(within(dialog).getByText('REZICS Harbour Lights fixture')).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(strip.getByRole('button', { name: '3. ' + second })).toHaveFocus());
  },
};
export const ReturnToTrailer: Story = {
  tags: ['!dev', 'interaction'],
  async play({ canvasElement }) {
    const page = within(canvasElement);
    const wait = { timeout: 15_000 };
    const gallery = within(await admittedGallery(canvasElement));
    const strip = within(gallery.getByRole('group', { name: m.subject_gallery_choose() }));
    await userEvent.click(strip.getAllByRole('button')[1]!);
    const name = gameSummary(gameId(930), getLocale()).label.value;
    await gallery.findByRole('button', playTrailer, wait);
    await userEvent.click(await gallery.findByRole('link', { name }, wait));
    await page.findByRole('heading', { name, level: 1 }, wait);
    canvasElement.ownerDocument.defaultView!.history.back();
    await waitFor(() => {
      const returned = within(page.getByRole('region', { name: m.subject_gallery() }));
      expect(returned.getByRole('button', playTrailer)).toBeVisible();
      expect(returned.getByRole('link', { name })).toHaveFocus();
    }, wait);
  },
};

export const Requirements: Story = { args: { view: 'requirements' } };
export const ProductComparison: Story = {
  name: 'Compare the base game, deluxe edition, Switch bundle and Windows DLC',
  args: { view: 'contents', entry: 'visitor' },
};
export const LimitedPlaytest: Story = {
  name: 'Apply for a playtest and review save transfer',
  args: { state: 'playtests', entry: 'playtest' },
};
export const EndedPlaytest: Story = {
  name: 'Expired playtest with feedback and a route to other releases',
  args: { state: 'playtests', entry: 'ended' },
};
export const HandheldRequirements: Story = {
  name: 'Compare handheld tests by build and input',
  args: { entry: 'download', view: 'requirements' },
};
export const SparseReleaseRequirements: Story = { args: { entry: 'release', view: 'requirements' } };
export const GameRelease: Story = {
  name: 'Game release with downloads',
  args: { entry: 'download' },
};
async function openGameRelease(canvasElement: HTMLElement, id: string) {
  const page = within(canvasElement);
  const wait = { timeout: 15_000 };
  const releases = await page.findByRole('link', { name: m.game_choose_release() }, wait);
  await userEvent.click(releases);
  const title = gameSummary(id, getLocale()).label.value;
  const release = () => page.getByRole('link', { name: (name) => name.startsWith(title) });
  const row = await waitFor(release, wait);
  await expect(row.getAttribute('href')).toContain('/subjects/' + id + '/');
  await userEvent.click(row);
  return release;
}

export const DownloadRelease: Story = {
  tags: ['!dev', 'interaction'],
  name: 'Signed-out work to release downloads',
  args: { entry: 'visitor' },
  play: async ({ canvasElement }) => {
    await openGameRelease(canvasElement, gameReleases[0]!.id);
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
  tags: ['!dev', 'interaction'],
  name: 'Buy from the exact game release',
  args: { entry: 'visitor' },
  play: async ({ canvasElement }) => {
    const row = await openGameRelease(canvasElement, gameReleases[1]!.id);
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
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(buy).toHaveFocus());
    await userEvent.click(within(canvasElement).getByRole('link', { name: m.recording_reader_return() }));
    await waitFor(() => expect(row()).toHaveFocus(), { timeout: 15_000 });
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
export const RetryDescription: Story = {
  tags: ['!dev'],
  args: { state: 'description-missing' },
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const retry = await page.findByRole('link', { name: m.subject_synopsis_retry() }, { timeout: 15000 });
    const article = await waitFor(
      () => {
        const about = canvasElement.querySelector('[data-slot="about-post"]');
        expect(about).toBeVisible();
        return about;
      },
      { timeout: 15000 },
    );
    await expect(canvasElement.querySelector('[data-slot="subject-introduction"]')).toBeNull();
    await userEvent.click(retry);
    await waitFor(() =>
      expect(canvasElement.querySelector('#subject-summary-reading')).toHaveTextContent('Iona returns to North Quay'),
    );
    await expect(article).toBeVisible();
  },
};
export const ShortAbout: Story = {
  name: 'Summary only',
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
        story: 'A related work with a Summary, one credited studio and an empty release window.',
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

export const GameAlerts: Story = {
  name: 'Harbour Lights · Preview a demo alert',
  async play({ canvasElement, globals }) {
    if (storyVisitor(globals) !== 'Signed In') return;
    await waitFor(() => expect(canvasElement.querySelector('[data-subject-label-access]')).toBeTruthy(), {
      timeout: 15_000,
    });
    const { menu } = await openPrivateLabels({ canvasElement });
    await userEvent.click(await menu.findByText(m.library_alert_title()));
    await userEvent.click(await menu.findByRole('combobox', { name: m.inbox_kind_unknown() }));
    const page = within(canvasElement.ownerDocument.body);
    await userEvent.click(await page.findByRole('option', { name: m.work_role_demo() }));
    await waitFor(() => expect(menu.getByRole('button', { name: m.feeds_author_updates_subscribe() })).toBeEnabled());
  },
  parameters: {
    admitted: [
      ...defaultStoryAdmissions,
      'library_label.assignment_list',
      'library_label.list',
      'library_label.create',
      'library_label.assign',
      'library_label.unassign',
      'search',
      'search_advanced',
    ],
  },
};
