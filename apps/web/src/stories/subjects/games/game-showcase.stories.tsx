import { useMemo } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import accounts from '../../../kernel/recorded/accounts.json';
import { game, gameSparse, gameRelated, gameReleases, gameSummary } from '../../../kernel/fixtures/game-showcase';
import {
  gameReviewTitles,
  harbourShowcaseReviewId,
  selectGameShowcase,
  type GameShowcaseState,
} from '../../../kernel/fake/game-showcase';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import type { View } from '@rezics/composition';
import { subjectHref, subjectUrlForView } from '../../../subject/subject-href';
import { PageStory } from '../../page';
import { harbourShowcaseReviewer } from '../../../kernel/fake/book-review-fixtures';
import { SubjectReviewProfileStory } from '../../support/subject-review-profile-story';

function GameShowcase({
  state = 'rich',
  entry = 'work',
  view = 'overview',
}: {
  state?: GameShowcaseState;
  entry?: 'work' | 'release' | 'short';
  view?: View;
}) {
  const locale = getLocale();
  useMemo(() => selectGameShowcase(state), [state, entry, locale]);
  const id =
    entry === 'release'
      ? gameReleases[1]!.id
      : entry === 'short'
        ? gameRelated[0]!.id
        : state === 'sparse'
          ? gameSparse.id
          : game.id;
  const summary = gameSummary(id, locale);
  const address = subjectHref({ id, label: summary.label.value }, locale);
  const signedIn = state !== 'sparse';
  const page = (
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
    />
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

export const Main: Story = {
  name: 'Work Overview',
  play: async ({ canvasElement }) => {
    const heading = await within(canvasElement).findByRole('link', { name: gameReviewTitles[0]! }, { timeout: 15_000 });
    const row = heading.closest('article')!;
    const content = within(row);
    await expect(row.querySelector('details[open]')).toBeNull();
    await expect(content.getByText(m.subject_summary_expand(), { exact: true })).toBeVisible();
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
  parameters: {
    docs: {
      description: {
        story:
          'Browse the cover, rating, linked companies, short description and long About document. Open Editions to inspect a specific release, or use the subject tabs for the complete Editions, Credits, Relations and Reviews views.',
      },
    },
  },
};
export const SubjectTabJourney: Story = {
  parameters: {
    docs: { description: { story: 'Follow the mounted subject tabs through Credits, Editions and Reviews.' } },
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
      const link = await tab(view);
      const address = subjectHref({ id: game.id, label: gameSummary(game.id, getLocale()).label.value }, getLocale());
      await expect(link).toHaveAttribute('href', subjectUrlForView(address, view));
      link.focus();
      await userEvent.keyboard('{Enter}');
      await waitFor(async () => expect(await tab(view)).toHaveAttribute('aria-current', 'page'), { timeout: 15000 });
    }
  },
};
export const Gallery: Story = { args: { view: 'gallery' } };
export const GalleryFailure: Story = { args: { view: 'gallery', state: 'gallery-failure' } };
export const Requirements: Story = { args: { view: 'requirements' } };
export const SparseReleaseRequirements: Story = { args: { entry: 'release', view: 'requirements' } };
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
