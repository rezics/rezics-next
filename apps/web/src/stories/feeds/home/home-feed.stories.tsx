import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, userEvent, waitFor } from 'storybook/test';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { recordedContinueSessions } from '../../../kernel/fake/library-continue';
import { progressView } from '../../../library/progress-label';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { book, bookLong, bookSummary } from '../../../kernel/fixtures/book-showcase';
import { homeKindChoice } from '../../../features/pages/home-feed-kinds';
import { websiteSignInHref, websiteSignUpHref } from '../../../session/return-target';
import { PageStory, pagePaths, pageReady } from '../../page';
import {
  holdHomeFeedContinuation,
  homeKindStoryPage,
  homeQuestionStoryPage,
} from '../../../kernel/fake/home-feed-stories';
import { interfaceThreadTitle } from '../../../kernel/fake/realm-home-interface';
import { selectSharedOption } from '../../shared-select-interaction';

const meta = {
  title: 'Feeds/Home/Home Feed',
  id: 'pages-discovery-home',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Default Home route and consumer using the shared FeedResults region. Illustrative feed envelopes composed from recorded native owner summaries; these stories are not native feed acceptance evidence. Locale, theme and phone/desktop viewport use the catalogue globals.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

// The same play runs with the catalogue's desktop and phone viewport globals.
async function advanceHome(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const previous = [...canvasElement.querySelectorAll('[data-feed-id]')].map((row) => row.getAttribute('data-feed-id'));
  const held = holdHomeFeedContinuation();
  try {
    const next = canvas.getByRole('button', { name: m.library_next_page() });
    await userEvent.dblClick(next);
    await waitFor(() => expect(held.requests).toHaveLength(1));
    await expect(next).toBeDisabled();
    await expect(next).toHaveTextContent(m.home_feed_loading());
    await expect(canvasElement.querySelector('[data-home-feed-state]')).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="loading-feedback"]')).toBeVisible());
    await expect(
      [...canvasElement.querySelectorAll('[data-feed-id]')].map((row) => row.getAttribute('data-feed-id')),
    ).toEqual(previous);
    const query = held.requests[0]!.searchParams;
    await expect(Object.fromEntries(query)).toEqual({
      stream: 'home',
      limit: '20',
      cursor: 'illustrative-signed-frontier',
    });
    held.release();
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await waitFor(() =>
      expect(canvasElement.ownerDocument.activeElement).toBe(
        canvas.getByRole('region', { name: m.home_feed_discovery() }),
      ),
    );
    await expect(canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(1);
    await expect(canvasElement.querySelector('[data-home-outline]')).toBeNull();
    await waitFor(() => expect(canvasElement.querySelector('[data-slot="loading-feedback"]')).toBeNull());
    await expect(canvas.queryByRole('link', { name: 'Letters from B-612' })).toBeNull();
    await expect(canvas.queryByRole('button', { name: m.library_next_page() })).toBeNull();
    await expect(held.requests).toHaveLength(1);
  } finally {
    held.release();
  }
}

async function checkReadingPage(canvasElement: HTMLElement, long = false) {
  const canvas = within(canvasElement);
  const locale = getLocale();
  const work = bookSummary(long ? bookLong.id : book.id, locale);
  const title = await canvas.findByRole('heading', { level: 3, name: work.label.value });
  const row = title.closest('li')!;
  await expect(title).toHaveAttribute('lang', work.label.language);
  await expect(row.querySelector('[data-content-item-slot="visual"]')).toBeVisible();
  await expect(row.querySelector('[data-slot="list-row-link"]')?.getAttribute('href')).toContain(
    `/${locale}/subjects/${work.id}/`,
  );
  await expect(row.querySelector('[data-slot="feed-card-menu"] button')).toBeVisible();
  await expect(row.querySelector('[data-slot="feed-action-bar"] [data-slot="feed-library-action"]')).toBeVisible();
  const explore = within(canvas.getByRole('navigation', { name: m.rw_home_explore() }));
  for (const [label, path] of [
    [m.rw_home_books(), 'books'],
    [m.library_collections(), 'collections'],
    [m.board_directory_discussion(), 'discussions'],
  ] as const) {
    await expect(explore.getByRole('link', { name: label })).toHaveAttribute('href', `/${locale}/${path}`);
  }
  await expect(canvasElement.scrollWidth).toBeLessThanOrEqual(canvasElement.clientWidth);
  return row;
}

export const SignedIn: Story = {
  name: 'Member, one in-progress title',
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: interfaceThreadTitle });
    await checkReadingPage(canvasElement);
    const feed = canvas.getByRole('list', { name: m.home_feed_discovery() });
    const rows = [...feed.querySelectorAll('[data-feed-id]')];
    await expect(rows.map((row) => row.getAttribute('data-feed-source'))).toEqual([
      'continue',
      'following',
      'discovery',
      'following',
      'discovery',
      'discovery',
      'discovery',
    ]);
    const session = recordedContinueSessions(getLocale())[0]!;
    const progress = progressView(session, getLocale());
    if (!progress || !session.unitLabel) throw new Error('Expected the recorded progress with its localized unit');
    await expect(rows[0]!.querySelector('[data-content-item-slot="state"]')).toHaveTextContent(progress.text);
    await expect(rows[0]!.querySelector('[data-slot="home-resume"]')).toBeNull();
    await expect(rows[0]!.querySelector('[data-slot="home-work-collections"]')).toBeNull();
    await waitFor(() =>
      expect(rows[0]!.querySelector('[data-slot="feed-library-action"]')).toHaveTextContent(
        m.collection_viewer_heading(),
      ),
    );
    await expect(rows[0]!.querySelector('[data-slot="home-work-library-entry"]')).toBeVisible();
    await expect(rows[0]!.querySelector('[data-slot="home-work-library-score"]')).toBeNull();
    await expect(rows[1]!.querySelector('[data-slot="community-activity"]')).toBeVisible();
    await expect(rows[2]!.querySelector('[data-slot="feed-library-action"]')?.getAttribute('href')).toContain(
      '?slot=collections',
    );
    await waitFor(() =>
      expect(rows[3]!.querySelector('[data-slot="follow-control"]')).toHaveTextContent(m.library_following()),
    );
    await expect(rows[3]!.querySelector('[data-slot="follow-control"] button')).toBeNull();
    await expect(rows[5]!.querySelector('[data-slot="follow-control"]')).not.toHaveTextContent(m.library_following());
    await expect(rows[5]!.querySelector('[data-slot="follow-control"] button')).toBeNull();
    await expect(canvasElement.querySelector('main main')).toBeNull();
  },
};

export const MemberStreamReturn: Story = {
  name: 'Interaction · Following and back to reading',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const { canvasElement } = context;
    const canvas = within(canvasElement);
    await canvas.findByRole('heading', { name: interfaceThreadTitle });
    const feed = canvas.getByRole('list', { name: m.home_feed_discovery() });
    const initial = [...feed.querySelectorAll('[data-feed-id]')].map((row) => row.getAttribute('data-feed-id'));
    const resume = feed
      .querySelector('[data-feed-source="continue"] [data-slot="list-row-link"]')
      ?.getAttribute('href');
    if (!resume) throw new Error('Expected a current reading session before changing streams');
    const following = canvas.getByRole('button', { name: m.home_feed_following() });
    await userEvent.click(following);
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await expect(following).toHaveAttribute('aria-pressed', 'true');
    await expect(canvasElement.querySelector('[data-slot="home-resume"]')).toBeNull();
    const toolbar = following.closest('nav');
    if (!toolbar) throw new Error('Expected the Home stream switcher');
    const home = within(toolbar).getByRole('button', { name: m.nav_home() });
    await userEvent.click(home);
    await canvas.findByRole('heading', { name: interfaceThreadTitle });
    await expect(home).toHaveAttribute('aria-pressed', 'true');
    const restored = canvas.getByRole('list', { name: m.home_feed_discovery() });
    await expect(
      [...restored.querySelectorAll('[data-feed-id]')].map((row) => row.getAttribute('data-feed-id')),
    ).toEqual(initial);
    await expect(restored.querySelector('[data-feed-source="continue"] [data-slot="list-row-link"]')).toHaveAttribute(
      'href',
      resume,
    );
    await waitFor(() =>
      expect(restored.querySelector('[data-feed-source="following"] [data-slot="follow-control"]')).toHaveTextContent(
        m.library_following(),
      ),
    );
  },
};

export const OutlineInteraction: Story = {
  name: 'Interaction · jump to a conversation',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed In"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const discussion = await canvas.findByRole('heading', { name: interfaceThreadTitle });
    await waitFor(() => expect(context.canvasElement.querySelector('[data-home-outline]')).not.toBeNull());
    const outline = canvas.queryByRole('navigation', { name: m.rw_home_further_down() });
    if (outline) {
      const choices = within(outline).getAllByRole('button');
      await expect(choices).toHaveLength(5);
      const jump = choices[0]!;
      await expect(jump).toHaveTextContent(interfaceThreadTitle);
      const before = window.location.href;
      jump.focus();
      await userEvent.keyboard('{Enter}');
      await expect(discussion.closest('li')!.querySelector('[data-slot="list-row-link"]')).toHaveFocus();
      await expect(window.location.href).toBe(before);
    }
  },
};

export const ContinuationInteraction: Story = {
  name: 'Interaction · member continuation',
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByRole('link', { name: 'Letters from B-612' })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).not.toBeNull();
    await expect(canvas.getByRole('region', { name: m.home_feed_discovery() })).toBeVisible();
    await expect(canvas.getByRole('list', { name: m.home_feed_discovery() })).toBeVisible();
    await expect(context.canvasElement.querySelector('main main')).toBeNull();
    const nativeOrder = [...context.canvasElement.querySelectorAll('[data-feed-id]')].map((row) =>
      row.getAttribute('data-feed-source'),
    );
    await expect(nativeOrder).toEqual(['discovery', 'following', 'continue']);
    await advanceHome(context.canvasElement);
  },
};
export const SignedOut: Story = {
  name: 'Signed out',
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    await checkReadingPage(context.canvasElement);
    await expect(context.canvasElement.querySelectorAll('[data-feed-source="discovery"]')).toHaveLength(4);
    await expect(
      context.canvasElement.querySelector('[data-feed-source="continue"], [data-slot="follow-control"]'),
    ).toBeNull();
    await expect(context.canvasElement.querySelector('[data-slot="home-work-library-entry"]')).toBeNull();
    await expect(within(context.canvasElement).queryByRole('button', { name: m.home_feed_following() })).toBeNull();
  },
};

export const LongTitle: Story = {
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="long-reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    await checkReadingPage(context.canvasElement, true);
  },
};

export const GuestLibrary: Story = {
  name: 'Interaction · guest Library return',
  tags: ['interaction'],
  render: () => (
    <PageStory
      visitor="Signed Out"
      path={pagePaths.home}
      homeFeedFixture="reading"
      prepareFixture={prepareStoryServerRequests}
    />
  ),
  play: async (context) => {
    await pageReady(context);
    const row = await checkReadingPage(context.canvasElement);
    const button = within(row).getByRole('button', { name: m.feed_action_library() });
    const destination = row.querySelector('[data-slot="list-row-link"]')?.getAttribute('href');
    if (!destination) throw new Error('A guest Library action requires the work destination');
    const before = window.location.href;
    button.focus();
    await userEvent.keyboard('{Enter}');
    const account = await within(row.ownerDocument.body).findByRole('dialog', {
      name: m.account_action_dialog_title(),
    });
    await expect(within(account).getByRole('link', { name: m.account_sign_in() })).toHaveAttribute(
      'href',
      websiteSignInHref(`${destination}?slot=collections`),
    );
    await expect(within(account).getByRole('link', { name: m.account_action_create_account() })).toHaveAttribute(
      'href',
      websiteSignUpHref(`${destination}?slot=collections`),
    );
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(button).toHaveFocus());
    await expect(window.location.href).toBe(before);
    await expect(row.querySelector('[data-slot="list-row-link"]')).toHaveAttribute('href', destination);
  },
};

const followingIssue = () => m.home_feed_source_unavailable({ source: m.home_feed_following() });

async function partialSourceActions(canvasElement: HTMLElement) {
  const canvas = within(canvasElement);
  const partial = (await canvas.findByText(followingIssue())).closest('[role="status"]');
  if (!partial) throw new Error('The unavailable source must appear in the feed status');
  await expect(partial).toHaveAttribute('role', 'status');
  const results = canvas.getByRole('region', { name: m.home_feed_discovery() });
  await expect(results.querySelector('[data-feed-source="discovery"]')).toBeVisible();
  const actions = partial.nextElementSibling;
  if (!(actions instanceof HTMLElement)) throw new Error('The partial feed needs a recovery action group');
  const retry = within(actions).getByRole('button', { name: m.library_follow_retry() });
  await expect(retry).toBeEnabled();
  return { canvas, results, retry };
}

export const PartialSources: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="partial" />,
  play: async (context) => {
    await pageReady(context);
    await partialSourceActions(context.canvasElement);
  },
};
export const PartialSourcesRetryInteraction: Story = {
  name: 'Interaction · partial sources retry',
  tags: ['interaction'],
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="partial" />,
  play: async (context) => {
    await pageReady(context);
    const { canvas, results, retry } = await partialSourceActions(context.canvasElement);
    await userEvent.click(retry);
    await expect(results.querySelector('[data-feed-source="discovery"]')).toBeVisible();
    await expect(await canvas.findByText(followingIssue())).toBeVisible();
  },
};
export const Preparing: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="preparing" />,
  play: pageReady,
};
export const Unavailable: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="unavailable" />,
  play: pageReady,
};
export const Empty: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="empty" />,
  play: pageReady,
};
export const Following: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    const following = await canvas.findByRole('button', { name: m.home_feed_following() });
    await expect(following).toBeEnabled();
    await userEvent.click(following);
    await expect(await canvas.findByRole('link', { name: 'Books I come back to' })).toBeVisible();
    await expect(context.canvasElement.querySelector('[data-feed-source="discovery"]')).toBeNull();
  },
};

async function selectBooks(canvas: ReturnType<typeof within>) {
  const dialog = within(await canvas.findByRole('dialog', { name: m.home_filter_title() }));
  await userEvent.click(dialog.getByRole('button', { name: m.home_kinds_load() }));
  const kind = dialog.getByRole('combobox', { name: m.home_kind_label() });
  const label = homeKindChoice(homeKindStoryPage().values[0]!, getLocale()).text;
  await waitFor(() => expect(kind).toBeEnabled());
  await selectSharedOption(kind, label);
  await expect(kind).toHaveTextContent(label);
  return { kind, label };
}

export const KindSelection: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    await selectBooks(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.search_close_filters() }));
    await expect(canvas.getByRole('list', { name: m.refinement_selected() })).toBeVisible();
    await expect(canvas.getByRole('button', { name: m.search_filters() })).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).not.toBeNull());
    await expect(canvas.queryByRole('link', { name: 'Letters from B-612' })).toBeNull();
  },
};
export const KindChoicesUnavailable: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="kinds-unavailable" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    await userEvent.click(await canvas.findByRole('button', { name: m.home_kinds_load() }));
    await expect(await canvas.findByText(m.home_kinds_unavailable())).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(canvas.getByRole('link', { name: 'Letters from B-612' })).toBeVisible();
  },
};
export const KindChoicesNextPage: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="kinds-next" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    const { kind, label } = await selectBooks(canvas);
    await waitFor(() => expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).not.toBeNull());
    await userEvent.click(canvas.getByRole('button', { name: m.home_kinds_next() }));
    const account = homeKindChoice(homeKindStoryPage('next').values[0]!, getLocale());
    await userEvent.click(kind);
    await expect(await canvas.findByRole('option', { name: account.text })).toBeVisible();
    await userEvent.keyboard('{Escape}');
    await expect(kind).toHaveTextContent(label);
  },
};

// Interactive source stories: use the actual exact-address control; no synthetic native-proof claim.
export const SpaceSelection: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Look up home-reading-room, review its current title/address, then use the Space. Next, retry, refresh and clear use the default Home consumer.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="space-selection" />,
};
export const SpaceUnavailable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Look up home-reading-room. Its illustrative native point response has no readable Realm; it cannot be selected or treated as an empty feed.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="space-unavailable" />,
};
export const SpaceIdentityChanged: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Look up and select home-reading-room, then refresh. The Realm changes independently while the head remains equal, retiring the displayed page and cursor.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="space-identity-changed" />,
};

const firstQuestionPage = homeQuestionStoryPage();
const firstQuestion = firstQuestionPage.ratingQuestions[0]!;
const secondQuestion = homeQuestionStoryPage(firstQuestionPage.next!).ratingQuestions[0]!;

async function loadQuestionFilters(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByRole('button', { name: m.search_filters() }));
  const dialog = within(await canvas.findByRole('dialog', { name: m.home_filter_title() }));
  await userEvent.click(dialog.getByRole('button', { name: m.home_questions_load() }));
  await waitFor(() => expect(dialog.getByRole('button', { name: m.home_questions_next() })).toBeEnabled());
  return dialog;
}

export const QuestionSelection: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Load questions and select a returned question. The actual default consumer refreshes its identity, reads the selected feed, and supports clear and refresh. Envelopes are illustrative, not native evidence.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-selection" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    const dialog = await loadQuestionFilters(canvas);
    await selectSharedOption(dialog.getByRole('combobox', { name: m.home_question_label() }), firstQuestion.label);
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-home-feed-state="ready"][aria-busy="false"]')).not.toBeNull(),
    );
    await expect(dialog.getByRole('list', { name: m.refinement_selected() })).toHaveTextContent(firstQuestion.label);
    await userEvent.click(dialog.getByRole('button', { name: m.search_close_filters() }));
    const selected = canvas.getByRole('list', { name: m.refinement_selected() });
    await expect(selected).toBeVisible();
    await expect(selected).toHaveTextContent(firstQuestion.label);
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    const summary = dialog.getByText(m.home_presentation_question_information());
    const details = summary.closest('details')!;
    await expect(details).not.toHaveAttribute('open');
    const information = details.querySelector('p')!;
    await expect(information).not.toBeVisible();
    await userEvent.click(summary);
    await expect(information).toBeVisible();
    await expect(information).toHaveTextContent(m.home_question_work());
    await expect(information).toHaveTextContent(firstQuestion.label);
    await expect(information).toHaveTextContent('100');
  },
};
export const QuestionChoicesUnavailable: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Load questions to see the unavailable response and retry action while the existing mixed Home remains usable.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-unavailable" />,
};
export const QuestionChoicesNextPage: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Select the first question and open the next directory page. The first selection stays visible until you choose the second question. Choose All questions to return to the unfiltered Home feed.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-next" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    const dialog = await loadQuestionFilters(canvas);
    const questions = dialog.getByRole('region', { name: m.home_question_label() });
    const select = within(questions).getByRole('combobox', { name: m.home_question_label() });
    const next = dialog.getByRole('button', { name: m.home_questions_next() });
    const chip = (label: string) => dialog.findByRole('button', { name: m.refinement_remove({ value: label }) });

    await selectSharedOption(select, firstQuestion.label);
    await expect(await chip(firstQuestion.label)).toBeVisible();
    await userEvent.click(next);
    await waitForLastQuestionPage(dialog);
    await expect(select).toHaveTextContent(firstQuestion.label);
    await expect(await chip(firstQuestion.label)).toBeVisible();

    await selectSharedOption(select, secondQuestion.label);
    await waitFor(() => expect(select).toHaveTextContent(secondQuestion.label));
    await expect(await chip(secondQuestion.label)).toBeVisible();
    await expect(
      dialog.queryByRole('button', { name: m.refinement_remove({ value: firstQuestion.label }) }),
    ).toBeNull();
    await waitFor(() =>
      expect(context.canvasElement.querySelector('[data-home-feed-state="ready"][aria-busy="false"]')).not.toBeNull(),
    );

    await selectSharedOption(select, m.home_question_all());
    await expect(select).toHaveTextContent(m.home_question_all());
    await expect(dialog.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
    await userEvent.click(dialog.getByRole('button', { name: m.search_close_filters() }));
    await expect(await canvas.findByRole('link', { name: 'Letters from B-612' })).toBeVisible();
    await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
  },
};

async function waitForLastQuestionPage(dialog: ReturnType<typeof within>) {
  const questions = dialog.getByRole('region', { name: m.home_question_label() });
  await waitFor(() => {
    expect(questions).toHaveAttribute('aria-busy', 'false');
    expect(within(questions).getByRole('button', { name: m.home_questions_next() })).toBeDisabled();
  });
}

export const QuestionChoicesSparseContinuation: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A valid empty directory page keeps its native continuation. Continue deliberately to replace it with the next bounded page; the empty copy is page-local.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-sparse" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    await expect(await dialog.findByText(m.home_questions_empty())).toBeVisible();
    const next = dialog.getByRole('button', { name: m.home_questions_next() });
    await expect(next).toBeEnabled();
    await userEvent.click(next);
    await waitForLastQuestionPage(dialog);
    await userEvent.click(dialog.getByRole('combobox', { name: m.home_question_label() }));
    await expect(await dialog.findByRole('option', { name: secondQuestion.label })).toBeVisible();
    await userEvent.keyboard('{Escape}');
  },
};

export const QuestionChoicesSameInputRetry: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The next bounded page fails operationally once, then explicit retry repeats that page and selection without resetting the directory.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-same-input-retry" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    const select = dialog.getByRole('combobox', { name: m.home_question_label() });
    await selectSharedOption(select, firstQuestion.label);
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_next() }));
    await expect(await dialog.findByText(m.home_questions_unavailable())).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_retry() }));
    await waitForLastQuestionPage(dialog);
    await userEvent.click(select);
    await expect(await dialog.findByRole('option', { name: secondQuestion.label })).toBeVisible();
    await expect(dialog.getByRole('option', { name: firstQuestion.label })).toHaveAttribute('aria-selected', 'true');
    await userEvent.keyboard('{Escape}');
    await expect(select).toHaveTextContent(firstQuestion.label);
  },
};

export const QuestionChoicesRestart: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A stale native cursor keeps its explicit restart action. Restart removes the cursor and preserves the selected question identity.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="questions-restart" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    const select = dialog.getByRole('combobox', { name: m.home_question_label() });
    await selectSharedOption(select, firstQuestion.label);
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_next() }));
    await expect(await dialog.findByText(m.home_questions_restart())).toBeVisible();
    await userEvent.click(dialog.getByRole('button', { name: m.home_questions_restart_action() }));
    await waitFor(() => expect(dialog.getByRole('button', { name: m.home_questions_next() })).toBeEnabled());
    await userEvent.click(select);
    await expect(await dialog.findByRole('option', { name: firstQuestion.label })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    await userEvent.keyboard('{Escape}');
    await expect(select).toHaveTextContent(firstQuestion.label);
  },
};

export const QuestionSelectionRetired: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'An exact selected point returns generated Realm provenance and retired lifecycle metadata. Global Home keeps the identity visible as lost and does not load a fallback feed.',
      },
    },
  },
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="question-retired" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    const select = dialog.getByRole('combobox', { name: m.home_question_label() });
    await selectSharedOption(select, firstQuestion.label);
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.home_questions_lost());
    await expect(select).toHaveTextContent(firstQuestion.label);
    await expect(context.canvasElement.querySelectorAll('[data-feed-id]')).toHaveLength(0);
  },
};

export const QuestionSelectionLost: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="question-lost" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const dialog = await loadQuestionFilters(canvas);
    await selectSharedOption(dialog.getByRole('combobox', { name: m.home_question_label() }), firstQuestion.label);
    await expect(await dialog.findByRole('alert')).toHaveTextContent(m.home_questions_lost());
    await expect(dialog.getByRole('list', { name: m.refinement_selected() })).toHaveTextContent(firstQuestion.label);
    await expect(canvas.getAllByRole('alert')).toHaveLength(1);
    await expect(canvas.queryByText(m.home_feed_unavailable())).toBeNull();
    await expect(canvas.getByRole('button', { name: m.home_question_refresh() })).toBeEnabled();
    await expect(canvas.getByRole('button', { name: m.home_question_clear() })).toBeEnabled();
    await userEvent.click(canvas.getByRole('button', { name: m.home_question_clear() }));
    await expect(canvas.queryByRole('list', { name: m.refinement_selected() })).toBeNull();
  },
};

export const ExpiredPageRecovery: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="expired-page" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await canvas.findByRole('link', { name: 'Letters from B-612' });
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    const { kind, label } = await selectBooks(canvas);
    await userEvent.click(canvas.getByRole('button', { name: m.search_close_filters() }));
    const selected = canvas.getByRole('list', { name: m.refinement_selected() });
    await expect(selected).toHaveTextContent(label);
    await userEvent.click(await canvas.findByRole('button', { name: m.library_next_page() }));
    await expect(await canvas.findByText(m.home_feed_cursor())).toBeVisible();
    await expect(m.home_feed_cursor()).not.toMatch(/cursor/i);
    await userEvent.click(canvas.getByRole('button', { name: m.home_feed_restart() }));
    await waitFor(() => expect(context.canvasElement.querySelector('[data-feed-source="continue"]')).toBeVisible());
    await expect(canvas.queryByRole('link', { name: 'Letters from B-612' })).toBeNull();
    await expect(selected).toHaveTextContent(label);
    await userEvent.click(canvas.getByRole('button', { name: m.search_filters() }));
    await expect(kind).toHaveTextContent(label);
  },
};

export const SparseContinuation: Story = {
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="sparse" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    await expect(await canvas.findByText(m.home_feed_sparse())).toBeVisible();
    await expect(canvas.queryByText(m.home_feed_empty())).toBeNull();
    await advanceHome(context.canvasElement);
  },
};

export const RealmDiscussion: Story = {
  name: 'The same discussion on Home',
  render: () => <PageStory visitor="Signed In" path={pagePaths.home} homeFeedFixture="realm-discussion" />,
  play: async (context) => {
    await pageReady(context);
    const canvas = within(context.canvasElement);
    const title = await canvas.findByRole('heading', { name: interfaceThreadTitle });
    const row = title.closest('li')!;
    await expect(row.querySelector('[data-slot="vote-control"] output')?.textContent).toBe('288');
    await expect(row.querySelector('[data-slot="community-activity"]')?.textContent).toBe('4');
    await userEvent.click(row.querySelector<HTMLAnchorElement>('[data-slot="community-activity"]')!);
    await expect(await canvas.findByRole('heading', { level: 1, name: interfaceThreadTitle })).toBeVisible();
  },
};
