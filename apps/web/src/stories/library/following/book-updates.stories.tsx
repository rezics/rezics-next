import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { FeedBrowsingMode } from '../../../features/feed/browsing';
import { prepareTideArchive, savedStoryChapter } from '../../../kernel/fake/book-catalogue-stress';
import { releaseStoryChapter } from '../../../kernel/fake/hosted-book-release-story';
import { prepareRoutedReadingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { harborBook } from '../../../kernel/fixtures/book-catalogue-stress';
import { bookSeries, bookSubjectRead, bookSummary, seriesVolumes } from '../../../kernel/fixtures/book-showcase';
import { m } from '../../../paraglide/messages.js';
import { getLocale } from '../../../paraglide/runtime.js';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Following/Book updates',
  id: 'pages-library-book-updates',
  parameters: { layout: 'fullscreen' },
} satisfies Meta;
export default meta;
const accountId = '0193ca00-0000-7000-8000-000000000101';

type Visit = 'available' | 'retry' | 'withdrawn';
function prepareBooks(visit: Visit) {
  let interrupted = visit === 'retry';
  let withdrawn = false;
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(accountId);
  const archive = prepareTideArchive();
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    const locale = getLocale();
    const query = url.searchParams;
    if (url.pathname === '/v1/libraryHostedReading/metadata') {
      const subjectId = query.get('subjectId');
      if (subjectId === harborBook.id || seriesVolumes.some((volume) => volume.id === subjectId))
        return Response.json({ state: 'none', subjectId, revision: '0' });
    }
    if (url.pathname === '/v1/follows' && query.get('targetType') === 'subject' && !query.has('accountKind'))
      return Response.json({
        follows: (withdrawn ? [harborBook] : [bookSeries, harborBook]).map(({ id }) => ({
          targetType: 'subject',
          targetId: id,
          state: 'following',
          reason: 'explicit',
          target: bookSummary(id, locale),
        })),
        next: null,
      });
    const [, , family, id, operation] = url.pathname.split('/');
    if (family !== 'subjects' || !id) return previous(input, init);
    if (!operation && (id === bookSeries.id || id === harborBook.id || seriesVolumes.some((row) => row.id === id)))
      return Response.json(bookSubjectRead(id, locale));
    if (operation === 'links' && (id === bookSeries.id || id === harborBook.id)) {
      const start = Number(query.get('cursor') ?? 0);
      const end = start + Number(query.get('limit'));
      const rows = id === bookSeries.id ? seriesVolumes : [];
      const links = rows.slice(start, end).map((volume) => {
        const assertion = volume.statements['wdt:P179']![0]!;
        const summary = bookSummary(volume.id, locale);
        return {
          subject: volume.id,
          type: volume.type,
          label: summary.label.value,
          property: assertion.property.id,
          statement: assertion.id,
          assertion,
          summary,
        };
      });
      return Response.json({
        links,
        next: end < rows.length ? String(end) : null,
        freshness: { consistency: 'eventual', target_seconds: 10, caught_up: true },
      });
    }
    if (operation !== 'hostedCatalogues' || !query.has('includeLatestChapter')) return previous(input, init);
    const page = (items: unknown[], nextCursor: string | null = null) =>
      Response.json({ subjectId: id, items, nextCursor });
    if (id === harborBook.id) {
      const {
        identity,
        occurrence: {
          title,
          selectedLanguage,
          occurrenceId,
          target: { threadId, ...body },
        },
      } = await releaseStoryChapter('current');
      return page([
        {
          ...identity,
          threadId,
          title: harborBook.label,
          latestChapter: { title, language: selectedLanguage, occurrenceId, body, releasedAt: '2026-07-12T10:05:00Z' },
        },
      ]);
    }
    const volume = seriesVolumes.findIndex((row) => row.id === id);
    if (volume < 0) return page([]);
    // Concealed publications consume both places in the third volume's first catalogue window.
    if (volume === 2) {
      if (!query.has('cursor')) {
        withdrawn = visit === 'withdrawn';
        return page([], 'third-publication');
      }
      if (interrupted) {
        interrupted = false;
        return new Response(null, { status: 503 });
      }
    }
    const chapter = await savedStoryChapter(id, 2, new Request(url));
    if (!chapter || !('postId' in chapter.metadata.target)) return page([]);
    const {
      title,
      occurrenceId,
      target: { threadId, ...body },
    } = chapter.metadata;
    return page([
      {
        ...chapter.publication,
        title: bookSummary(id, locale).label.value,
        threadId,
        latestChapter: {
          title,
          occurrenceId,
          body,
          language: null,
          releasedAt: '2026-07-' + (11 + volume) + 'T08:30:00Z',
        },
      },
    ]);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    archive();
    settings();
    requests();
  };
}

function updates(visit: Visit = 'available') {
  return (
    <PageStory
      path="/feeds/books"
      visitor="Signed In"
      accountId={accountId}
      credentialMode="session"
      prepareFixture={() => prepareBooks(visit)}
    />
  );
}

export const Chapters: StoryObj<typeof meta> = {
  name: 'Chapters across four volumes and a French publication',
  render: () => updates(),
};

export const RetryPublication: StoryObj<typeof meta> = {
  name: 'Retry the third volume’s later publication',
  render: () => updates('retry'),
};

export const ReturnAcrossBatches: StoryObj<typeof meta> = {
  tags: ['!dev', 'interaction'],
  decorators: [
    (Story) => (
      <FeedBrowsingMode value="continuous">
        <Story />
      </FeedBrowsingMode>
    ),
  ],
  render: RetryPublication.render!,
  play: async ({ canvasElement }) => {
    const page = within(canvasElement);
    const more = async () => {
      (await page.findByRole('button', { name: m.home_feed_more() })).focus();
      await userEvent.keyboard('{Enter}');
    };
    await expect(await page.findByText(m.feeds_book_scope(), { exact: false })).toHaveTextContent(
      m.feeds_batch_newer(),
    );
    await more();
    await page.findByRole('link', { name: /A year on the water/ });
    await more();
    const retry = await page.findByRole('button', { name: m.library_follow_retry() });
    await waitFor(() => expect(retry).toHaveFocus());
    await userEvent.keyboard('{Enter}');
    // The 2026 chapter starts a new batch immediately after a 2018 release.
    const chapter = async () => {
      const link = await page.findByRole('link', { name: /The lantern boat/ });
      await waitFor(() => expect(link).toHaveFocus());
      await expect(link).toHaveAccessibleDescription(m.feeds_batch_next() + ' · ' + m.library_sort_newest());
    };
    await chapter();
    await userEvent.keyboard('{Enter}');
    await page.findByRole('heading', { name: 'The lantern boat' });
    canvasElement.ownerDocument.defaultView!.history.back();
    await chapter();
  },
};

export const WithdrawnSeries: StoryObj<typeof meta> = {
  name: 'Series unfollowed before the last publication',
  render: () => updates('withdrawn'),
};
