import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, within, waitFor } from 'storybook/test';
import { PAGE_GLOBAL_CONTEXT, planReads, platformRegistry, type CompositionDocument } from '@rezics/composition';
import { pageContext, subjectPageTitle, type SubjectPageData } from '../../../features/pages/subject';
import { SubjectFrame, SubjectViewPage, subjectFrame } from '../../../features/pages/subject-frame';
import { subjectPageMessages, viewTabLabels } from '../../../features/pages/route-support';
import { subjectTabs } from '../../../features/pages/views';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import { AppShell } from '../../../shell/shell';
import { subjectHref } from '../../../subject/subject-href';
import recording from '../../../kernel/recorded/subject-page.json';
import realmRecording from '../../../kernel/recorded/realm.json';
import { communityAuthor, prepareNovelClubReading } from '../../../kernel/fake/subject-community';
import { PageStory, PatternStory } from '../../page';

/** Constructed caller states reuse recorded subject values and delivered Realm metadata; they assert no grant. */
function reading(fallback = false): SubjectPageData {
  const page = structuredClone(recording) as unknown as SubjectPageData;
  page.requestedRealm = realmRecording.realm.realmId;
  page.context = fallback
    ? { id: PAGE_GLOBAL_CONTEXT, population: { kind: 'global' } }
    : {
        id: realmRecording.realm.contextId,
        population: { kind: 'realm', id: realmRecording.realm.realmId, title: realmRecording.realm.title },
      };
  for (const read of Object.values(page.reads)) {
    const body = read.body as { subject?: { context: string } };
    if (body.subject) body.subject.context = page.context.id;
  }
  return page;
}

const longRealmTitle = `${realmRecording.realm.title} — Literature, translations and long-running reading discussions / 読書と翻訳について語り合うコミュニティ`;
const continuation = { node: 'editions', cursor: 'current-native-cursor' };

function continuedAddress(locale: string) {
  const label = subjectPageTitle(reading(), locale);
  const { href } = subjectHref({ id: recording.subject, label }, locale);
  const search = new URLSearchParams({ ...continuation, realm: realmRecording.realm.realmId });
  return `${href}/editions?${search}`;
}

const scenarios = {
  selected: () => prepareNovelClubReading(),
  fallback: () => prepareNovelClubReading({ fallback: true }),
  long: () => prepareNovelClubReading({ title: longRealmTitle }),
  recovery: () => prepareNovelClubReading({ refuseReviews: true }),
};

function ContextPage({ scenario }: { scenario?: keyof typeof scenarios }) {
  const locale = getLocale();
  const entry = subjectHref({ id: recording.subject, label: subjectPageTitle(reading(), locale) }, locale).href;
  return (
    <PageStory
      visitor="Signed In"
      credentialMode="session"
      accountId={communityAuthor.id}
      path={scenario ? entry + '?realm=' + realmRecording.realm.realmId : entry}
      {...(scenario ? { prepareFixture: scenarios[scenario] } : {})}
      ratingsFixture={scenario === 'long' ? 'subject-ratings-global' : 'subject-ratings-realms'}
      previewNewTabs
    />
  );
}

function ContinuedGroup({ fallback = false }: { fallback?: boolean }) {
  const overview = reading(fallback);
  const locale = getLocale();
  const frame = subjectFrame(overview, locale)!;
  const document: CompositionDocument = {
    root: { props: {} },
    content: [
      {
        type: 'SubjectList',
        props: {
          id: 'editions',
          title: m.subject_editions(),
          property: 'schema:exampleOfWork',
          limit: 12,
          paged: true,
        },
      },
      {
        type: 'SubjectList',
        props: { id: 'works', title: m.subject_works(), property: 'schema:author', limit: 12, paged: true },
      },
    ],
  };
  const page: SubjectPageData = {
    ...overview,
    document,
    continuation,
    streams: {
      selected: continuation.node,
      entries: [
        { node: 'editions', property: 'schema:exampleOfWork', direction: 'inverse' },
        { node: 'works', property: 'schema:author', direction: 'inverse' },
      ],
    },
    reads: {},
  };
  const plan = planReads(platformRegistry, document, pageContext(page));
  page.reads[plan.nodes.editions!] = { status: 200, body: { links: [], next: 'next-native-cursor' } };
  page.reads[plan.nodes.works!] = { status: 204, body: {} };
  return (
    <SubjectViewPage
      page={page}
      subjectLabel={subjectPageTitle(overview, locale)}
      locale={locale}
      view="editions"
      label={m.subject_editions()}
      messages={subjectPageMessages()}
      renderJsonLd={false}
      frame={
        <SubjectFrame
          frame={frame}
          locale={locale}
          realm={page.requestedRealm}
          unlabelled={m.subject_value_unlabelled()}
          tabs={subjectTabs(overview)}
          tabLabels={viewTabLabels()}
          view="editions"
        />
      }
    />
  );
}

const meta = {
  title: 'Subjects/Subject Page/Context',
  id: 'pages-subjects-context',
  parameters: { layout: 'fullscreen' },
  decorators: [
    (Story, { parameters }) =>
      parameters.continued ? (
        <PatternStory visitor="Signed In" path={continuedAddress(getLocale())}>
          <AppShell>
            <Story />
          </AppShell>
        </PatternStory>
      ) : (
        <Story />
      ),
  ],
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

async function readingContext(canvasElement: HTMLElement) {
  const region = await within(canvasElement).findByRole('navigation', { name: m.subject_context_navigation() });
  await expect(region).toBeVisible();
  return within(region);
}

export const SelectedRealm: Story = {
  render: () => <ContextPage scenario="selected" />,
  play: async ({ canvasElement }) => {
    const context = await readingContext(canvasElement);
    const { title, realmId } = realmRecording.realm;
    await expect(context.getByRole('link', { name: m.subject_context_selected({ title }) })).toHaveAttribute(
      'href',
      `/${getLocale()}/realms/${realmId}`,
    );
    const entry = subjectHref(
      { id: recording.subject, label: subjectPageTitle(reading(), getLocale()) },
      getLocale(),
    ).href;
    const book = new URL(entry, document.baseURI).pathname;
    await expect(context.getByRole('link', { name: m.subject_context_switch_global() })).toHaveAttribute('href', book);
    await waitFor(() =>
      expect(canvasElement.querySelector('[data-slot="work-rating-panel"]')).toHaveAttribute('data-source', realmId),
    );
    await expect(canvasElement.querySelector('[data-star-band="9"]')).toHaveAttribute(
      'href',
      `${book}/reviews?reviewPlace=${realmId}&stars=9`,
    );
    const reviews = within(canvasElement.querySelector<HTMLElement>('[data-slot="review-list"]')!);
    await expect(reviews.getByRole('link', { name: m.work_global_reviews() })).toHaveAttribute(
      'href',
      `${book}/reviews`,
    );
    await expect(canvasElement.querySelector('[data-slot="review-list"] a[href*="/publish/"]')).toHaveAttribute(
      'href',
      expect.stringContaining(`/publish/${realmId}/review`),
    );
  },
};

export const GlobalFallback: Story = {
  render: () => <ContextPage scenario="fallback" />,
  play: async ({ canvasElement }) => {
    const context = await readingContext(canvasElement);
    await expect(context.getByText(m.subject_context_global())).toBeVisible();
    await expect(context.getByRole('link', { name: m.subject_context_retry() })).toHaveAttribute(
      'href',
      expect.stringContaining(`realm=${realmRecording.realm.realmId}`),
    );
    const reviews = await within(canvasElement).findByRole('link', { name: m.work_global_reviews() });
    await expect(reviews).toHaveAttribute('href', expect.stringMatching(/\/reviews$/));
    await waitFor(() =>
      expect(canvasElement.querySelector<HTMLAnchorElement>('[data-slot="work-rating-headline"]')?.href).toBe(
        (reviews as HTMLAnchorElement).href,
      ),
    );
    await expect(
      canvasElement.querySelector(`[data-slot="work-ratings"] a[href*="${realmRecording.realm.realmId}"]`),
    ).toBeNull();
  },
};

/** This Realm has reviews but no member figure. Its long title must wrap beside a labeled Global score. */
export const LongRealmTitle: Story = {
  render: () => <ContextPage scenario="long" />,
};

export const NormalGlobal: Story = {
  render: () => <ContextPage />,
};

export const ReviewRecovery: Story = {
  render: () => <ContextPage scenario="recovery" />,
};

export const FallbackContinuation: Story = {
  parameters: { continued: true },
  render: () => <ContinuedGroup fallback />,
};

export const IndependentContinuation: Story = {
  parameters: { continued: true },
  render: () => <ContinuedGroup />,
  play: async ({ canvasElement }) => {
    const streams = await within(canvasElement).findByRole('navigation', { name: m.subject_relations() });
    const continueLink = canvasElement.querySelector('[data-node="editions"] [data-slot="continue-group"]');
    await expect(continueLink).toHaveAttribute(
      'href',
      expect.stringContaining(`node=editions&cursor=next-native-cursor&realm=${realmRecording.realm.realmId}`),
    );
    const works = within(streams).getByRole('link', { name: m.subject_works() });
    const href = new URL(works.getAttribute('href')!, 'https://rezics.invalid');
    await expect(href.pathname).toMatch(/\/editions$/);
    await expect(Object.fromEntries(href.searchParams)).toEqual({ node: 'works', realm: realmRecording.realm.realmId });
    await expect(href.hash).toBe('#works');
  },
};
