import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { releaseStoryChapter } from '../../../kernel/fake/hosted-book-release-story';
import { chapterReaderId, prepareFirstChapterSave } from '../../../kernel/fake/library-checkpoint-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { prepareRoutedReadingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { catalogueStressId, harborBook } from '../../../kernel/fixtures/book-catalogue-stress';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Personal Library/Chapters since adding an edition',
  id: 'pages-library-revisit',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'reading_progress', 'collections'] },
  beforeEach() {
    setLibraryMemberStoryState('sparse');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  },
} satisfies Meta;
export default meta;

type Visit = 'available' | 'retry' | 'same-title';
const otherEdition = catalogueStressId(970_201);

function prepare(visit: Visit) {
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(chapterReaderId);
  const empty = prepareFirstChapterSave(harborBook.id);
  let interrupt = visit === 'retry';
  const previous = globalThis.fetch;
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    if (url.pathname === '/v1/libraryEntries') {
      const response = await previous(input, init);
      const shelf = (await response.json()) as { libraryEntries: Record<string, unknown>[] };
      const editions = visit === 'same-title' ? [otherEdition, harborBook.id] : [harborBook.id];
      for (const [index, id] of editions.entries()) {
        shelf.libraryEntries[index] = {
          ...shelf.libraryEntries[index],
          subjectId: id,
          subject: {
            id,
            creativeWork: true,
            type: 'bf:Instance',
            types: ['bf:Instance'],
            label: { value: harborBook.label, language: 'en' },
            cover: null,
          },
          audience: 'private',
          state: id === otherEdition ? 'completed' : 'planned',
          finishedAt: id === otherEdition ? '2026-03-07T12:00:00Z' : null,
          activeProgressSession: null,
          createdAt: id === otherEdition ? '2026-03-03T10:30:00.000000Z' : '2026-03-02 11:00:00.123456+01',
          updatedAt: '2026-03-08T12:00:00Z',
          lastActivityAt: '2026-03-08T12:00:00Z',
        };
      }
      return Response.json(shelf);
    }
    const [, , family, id, operation] = url.pathname.split('/');
    if (
      family !== 'subjects' ||
      operation !== 'hostedCatalogues' ||
      !url.searchParams.has('includeLatestChapter') ||
      (id !== harborBook.id && id !== otherEdition)
    )
      return previous(input, init);
    const page = (items: unknown[], nextCursor: string | null = null) =>
      Response.json({ subjectId: id, items, nextCursor });
    if (visit === 'retry') {
      if (!url.searchParams.has('cursor')) return page([], 'after-concealed');
      if (url.searchParams.get('cursor') !== 'after-concealed') return new Response(null, { status: 400 });
      if (interrupt) {
        interrupt = false;
        return new Response(null, { status: 503 });
      }
    }
    const {
      identity,
      occurrence: {
        title,
        selectedLanguage,
        occurrenceId,
        target: { threadId, ...body },
      },
    } = await releaseStoryChapter('current');
    // The first of two identically named editions has only an old, retitled chapter.
    if (id === otherEdition)
      return page([
        {
          ...identity,
          catalogueId: catalogueStressId(970_202),
          revisionId: catalogueStressId(970_203),
          threadId,
          title: 'Port lights',
          latestChapter: {
            title: 'Revised introduction',
            language: 'en',
            occurrenceId: catalogueStressId(970_204),
            releasedAt: '2026-03-01T10:00:00.000000Z',
            body,
          },
        },
      ]);
    return page([
      {
        ...identity,
        threadId,
        title: harborBook.label,
        latestChapter: {
          title,
          language: selectedLanguage,
          occurrenceId,
          body,
          releasedAt: '2026-03-06T10:05:00.000001Z',
        },
      },
    ]);
  }) as typeof fetch;
  globalThis.fetch = fixture;
  return () => {
    if (globalThis.fetch === fixture) globalThis.fetch = previous;
    empty();
    settings();
    requests();
  };
}

function shelf(visit: Visit) {
  return (
    <PageStory
      path="/library?layout=list"
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      prepareFixture={() => prepare(visit)}
    />
  );
}
export const Available: StoryObj<typeof meta> = {
  name: 'French chapter after entry creation',
  render: () => shelf('available'),
};
export const Retry: StoryObj<typeof meta> = {
  name: 'Empty page then an interrupted continuation',
  render: () => shelf('retry'),
};
export const SameTitle: StoryObj<typeof meta> = {
  name: 'Same title, only the second edition qualifies',
  render: () => shelf('same-title'),
};
