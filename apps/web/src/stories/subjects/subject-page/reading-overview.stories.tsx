import { useLayoutEffect, useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, waitFor } from 'storybook/test';
import { pickText } from '@rezics/composition';
import { SubjectHeaderActions } from '../../../features/pages/subject-reactions-view';
import { SubjectPage } from '../../../features/pages/subject';
import { subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import { subjectTabs } from '../../../features/pages/views';
import { RatingControlContext, RatingsPreviewContext } from '../../../features/pages/subject-ratings-view';
import { SubjectLibrarySlot } from '../../../library/subject-slot-view';
import { AppShell } from '../../../shell/shell';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime';
import { subjectHref } from '../../../subject/subject-href';
import { ratingsFixtures } from '../../../kernel/fake/ratings';
import {
  readingOverviewExample,
  selectReadingOverviewExample,
  type ReadingExampleDomain,
  type ReadingExampleState,
} from '../../../kernel/fake/reading-overview';
import { prepareGameShowcase } from '../../../kernel/fake/game-showcase';
import { game, gameSummary, gameSparse } from '../../../kernel/fixtures/game-showcase';
import { PageStory, PatternStory } from '../../page';

function CompleteReadingPage({ domain, state }: { domain: ReadingExampleDomain; state: ReadingExampleState }) {
  const [fixture] = useState(() => readingOverviewExample(domain, state));
  const [ready, setReady] = useState(false);
  useLayoutEffect(() => {
    selectReadingOverviewExample(fixture);
    setReady(true);
    return () => selectReadingOverviewExample();
  }, [fixture]);
  if (!ready) return null;
  const locale = getLocale();
  const { identity, page, release } = fixture;
  const path = subjectHref({ id: identity.id, label: identity.title }, locale).href;
  const ratings = ratingsFixtures[state === 'sparse' ? 'subject-ratings-empty' : 'subject-ratings-global'].preview;
  return (
    <PatternStory visitor="Signed Out" path={path}>
      <AppShell>
        <RatingControlContext.Provider
          value={{ subjectId: identity.id, locale, session: 'signed-out', returnTo: path, own: undefined }}
        >
          <RatingsPreviewContext.Provider value={ratings}>
            <SubjectPage
              page={page}
              view="overview"
              locale={locale}
              messages={subjectPageMessages()}
              tabs={subjectTabs(page)}
              tabLabels={viewTabLabels()}
              typeLabel={pickText(release.types[identity.type]?.labels ?? {}, locale).text}
              renderJsonLd={false}
              actions={({ id, type }) => (
                <SubjectHeaderActions
                  id={id}
                  reactions={null}
                  signedIn={false}
                  returnTo={path}
                  canonicalHref={path}
                  verification={{
                    sitekey: '1x00000000000000000000AA',
                    scriptUrl: 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit',
                  }}
                >
                  <SubjectLibrarySlot
                    presentation={domain === 'book' ? 'book' : 'detail'}
                    subject={{ id, type, label: identity.title }}
                    locale={locale}
                    data={{
                      session: 'signed-out',
                      csrfToken: null,
                      entryAvailable: false,
                      entry: null,
                      publicCollections: null,
                      publicCollectionsNext: null,
                      collectionsLoaded: false,
                      collections: null,
                      labels: null,
                    }}
                  />
                </SubjectHeaderActions>
              )}
            />
          </RatingsPreviewContext.Provider>
        </RatingControlContext.Provider>
      </AppShell>
    </PatternStory>
  );
}

const meta = {
  title: 'Subjects/Subject Page/Reading First',
  id: 'pages-subjects-reading-first',
  parameters: {
    layout: 'fullscreen',
    docs: {
      description: {
        component:
          'Authored contract-shaped examples on the complete native Subject page, not recorded provider responses or publication evidence. Book comprehensive fixtures remain in the literary showcase. Cover, native media and hydration acceptance belong to their owners.',
      },
    },
  },
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function example(domain: ReadingExampleDomain, state: ReadingExampleState): Story {
  return {
    render: () => <CompleteReadingPage key={`${domain}:${state}`} domain={domain} state={state} />,
    play: async ({ canvasElement }) => {
      const fixture = readingOverviewExample(domain, state);
      const canvas = within(canvasElement);
      const title = await canvas.findByRole('heading', { level: 1, name: fixture.identity.title });
      const details = canvasElement.querySelector('[data-slot="reading-overview-tools"]');
      await expect(details).toBeInTheDocument();
      await expect(details).not.toHaveAttribute('open');
      const headers = canvasElement.querySelectorAll<HTMLElement>('[data-slot="subject-header"]');
      await expect(headers).toHaveLength(1);
      await waitFor(() => expect(headers[0]!.querySelector('[data-library-sign-in="collection"]')).toBeVisible());
      await expect(headers[0]!.querySelectorAll('[data-library-sign-in]')).toHaveLength(1);
      await expect(headers[0]!).not.toHaveTextContent(m.subject_rating_control_unavailable());
      await expect(within(headers[0]!).getByRole('button', { name: m.report_more() })).toBeVisible();
      await expect(title.textContent).not.toMatch(/schema:|wd:/);
      const base = subjectHref({ id: fixture.identity.id, label: fixture.identity.title }, getLocale()).href;
      const questions = canvas.getByRole('link', { name: m.subject_questions() });
      await expect(questions).toHaveAttribute('href', `${base}/questions`);
      await expect(questions.closest('[data-slot="reading-community"]')).toBeInTheDocument();
      await expect(canvasElement.querySelector('[data-slot="view-tabs"] a[href$="/questions"]')).toBeNull();
      if (state === 'rich') {
        await canvas.findByText('A quiet story with a lasting afterglow');
        const fourthReview = canvas.queryByText('Notes for a second visit');
        if (domain === 'book') {
          await expect(fourthReview).toBeVisible();
          const sources = await canvas.findByRole('region', { name: m.subject_sources() });
          await expect(within(sources).getByText('Generated preview illustration')).toBeVisible();
          await expect(headers[0]!.querySelector('[data-cover-credit]')).toBeNull();
        } else await expect(fourthReview).not.toBeInTheDocument();
      }
    },
  };
}

export const BookRich: Story = example('book', 'rich');
export const BookSparse: Story = example('book', 'sparse');
export const BookSectionFailure: Story = example('book', 'section-failure');
function gameVisit(sparse: boolean): Story {
  const id = sparse ? gameSparse.id : game.id;
  const prepareFixture = () => prepareGameShowcase(sparse ? 'sparse' : 'small-community');
  return {
    render: () => {
      const locale = getLocale();
      const path = subjectHref({ id, label: gameSummary(id, locale).label.value }, locale).href;
      return (
        <PageStory
          visitor="Signed Out"
          credentialMode="anonymous"
          path={path}
          prepareFixture={prepareFixture}
          ratingsFixture={sparse ? 'subject-ratings-empty' : 'subject-ratings-global'}
        />
      );
    },
    play: async ({ canvasElement }) => {
      const canvas = within(canvasElement);
      await canvas.findByRole('heading', { level: 1, name: gameSummary(id, getLocale()).label.value });
      await canvas.findByRole('link', { name: m.subject_community_review(), exact: true });
      if (!sparse) {
        await waitFor(() => expect(canvasElement.querySelectorAll('[data-star-band]')).toHaveLength(10));
        await expect(canvasElement.querySelectorAll('[data-slot="subject-review"]')).toHaveLength(3);
      }
    },
  };
}

export const GameRich = gameVisit(false);
export const GameSparse = gameVisit(true);
export const GameSectionFailure: Story = example('game', 'section-failure');
export const AnimeRich: Story = example('anime', 'rich');
export const AnimeSparse: Story = example('anime', 'sparse');
export const AnimeSectionFailure: Story = example('anime', 'section-failure');
