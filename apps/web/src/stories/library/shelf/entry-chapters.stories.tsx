import type { Meta, StoryObj } from '@storybook/react-vite';
import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareStoryServerRequests } from '../../../../.storybook/react-start';
import { releaseStoryChapter } from '../../../kernel/fake/hosted-book-release-story';
import { chapterReaderId, prepareFirstChapterSave } from '../../../kernel/fake/library-checkpoint-story';
import { setContinueStorySize } from '../../../kernel/fake/library-continue';
import { setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { recordedProgressPresentation } from '../../../kernel/fake/library-progress-labels';
import recording from '../../../kernel/recorded/subject.json';
import progress from '../../../kernel/recorded/library-progress-sessions.json';
import { subjectHref } from '../../../subject/subject-href';
import { getLocale } from '../../../paraglide/runtime.js';
import { setLibraryNavigationStoryState } from '../../../kernel/fake/library-pins';
import { prepareRoutedReadingFixture } from '../../../kernel/fake/settings-preferences-reading';
import { catalogueStressId, harborBook } from '../../../kernel/fixtures/book-catalogue-stress';
import { PageStory } from '../../page';

const meta = {
  title: 'Library/Shelf/New chapters',
  id: 'pages-library-revisit',
  parameters: { layout: 'fullscreen', admitted: ['personal_library', 'reading_progress', 'collections'] },
  beforeEach() {
    setLibraryMemberStoryState('sparse');
    setContinueStorySize(0);
    setLibraryNavigationStoryState({ pinCount: 0, builtins: 'none', collectionCount: 0 });
  },
} satisfies Meta;
export default meta;

type Visit = 'available' | 'retry' | 'same-title' | 'dated' | 'changes';
const otherEdition = catalogueStressId(970_201);

function prepare(visit: Visit) {
  const requests = prepareStoryServerRequests();
  const settings = prepareRoutedReadingFixture(chapterReaderId);
  const empty = prepareFirstChapterSave(harborBook.id);
  let interrupt = visit === 'retry' || visit === 'changes';
  const previous = globalThis.fetch;
  const dated = visit === 'dated' || visit === 'changes';
  const paired = visit === 'same-title' || dated;
  const editions = paired ? [otherEdition, harborBook.id] : [harborBook.id];
  const reading = (id: string) => ({
    ...progress.progressSessions[0]!,
    id: catalogueStressId(id === otherEdition ? 970_301 : 970_302),
    subjectId: id,
    position: id === otherEdition ? '12' : '42',
    locator: null,
    startedAt: '2026-03-05T12:00:00Z',
    presentation: recordedProgressPresentation('cursor_position', 'chapter', getLocale()),
    subject: { id, type: 'bf:Instance', types: ['bf:Instance'], label: harborBook.label, cover: null },
  });
  const fixture = (async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    if (url.pathname === '/v1/libraryEntries') {
      const response = await previous(input, init);
      const shelf = (await response.json()) as { libraryEntries: Record<string, unknown>[] };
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
          state: paired ? 'in_progress' : 'planned',
          finishedAt: null,
          activeProgressSession: paired ? reading(id) : null,
          facts: dated ? { 'schema:datePublished': [{ kind: 'time', year: index === 0 ? 1998 : 2023 }] } : {},
          createdAt: '2026-03-02 11:00:00.123456+01',
          updatedAt: '2026-03-08T12:00:00Z',
          lastActivityAt: '2026-03-08T12:00:00Z',
        };
      }
      return Response.json(shelf);
    }
    if (paired && url.pathname === '/v1/progressSessions') {
      const subjectId = url.searchParams.get('subjectId');
      if (subjectId && editions.includes(subjectId))
        return Response.json({ progressSessions: [reading(subjectId)], next: null });
    }
    const [, , family, id, operation, revision] = url.pathname.split('/');
    if (visit === 'changes' && family === 'subjects' && id && editions.includes(id)) {
      const { release, context } = recording.subject;
      const terms = [
        { field: 'labels', languages: ['fr'] },
        { field: 'descriptions', languages: ['en', 'ja'] },
      ];
      if (!operation)
        return Response.json({
          subject: {
            id,
            type: 'bf:Instance',
            revision: 12,
            labels: { en: harborBook.label },
            statements: {},
            descriptions: {},
            aliases: {},
            sourceRecords: [],
            relationCounts: {},
            resolution: {},
            context,
            release,
          },
          related: {},
        });
      if (operation === 'revisions') {
        if (id === otherEdition) return new Response(null, { status: 404 });
        const aliases = [{ field: 'aliases', languages: ['ja'] }];
        if (revision === '12' || revision === '7')
          return Response.json({
            subject: id,
            revision: { revision: Number(revision), kind: 'terms', release },
            change: { kind: 'terms', fields: revision === '12' ? terms : aliases },
          });
        if (revision === '8' || revision === '10') {
          const decision = { head: 1, verdict: 'accept', revision: 10 };
          return Response.json({
            subject: id,
            revision: { revision: Number(revision), kind: revision === '8' ? 'propose' : 'accept', release },
            change: {
              ...(revision === '8' ? { kind: 'candidate' } : { kind: 'decision', head: 1, verdict: 'accept' }),
              context,
              property: 'schema:contributor',
              candidate: catalogueStressId(970_450),
              reading: { selected: false, rank: null, decision },
            },
          });
        }
        if (revision === '11' || revision === '6')
          return Response.json({
            subject: id,
            revision: { revision: Number(revision), kind: 'adopt', release },
            change: {
              kind: 'adoption',
              context,
              property: 'schema:contributor',
              mode: 'suppress',
              head: revision === '11' ? 2 : 1,
              selection: [],
            },
          });
        if (revision) return new Response(null, { status: 404 });
        const item = (revision: number, kind: string) => ({ revision, kind, source: null, release });
        const cursor = url.searchParams.get('cursor');
        if (!cursor)
          return Response.json({
            revisions: [{ ...item(12, 'terms'), terms }, item(11, 'adopt'), item(10, 'accept')],
            next: 'before-ten',
          });
        if (cursor === 'before-ten') return Response.json({ revisions: [], next: 'before-nine' });
        if (cursor !== 'before-nine') return new Response(null, { status: 400 });
        if (interrupt) {
          interrupt = false;
          return new Response(null, { status: 503 });
        }
        return Response.json({
          revisions: [item(8, 'propose'), { ...item(7, 'terms'), terms: aliases }, item(6, 'adopt')],
          next: null,
        });
      }
    }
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

function revisionPath() {
  return subjectHref({ id: harborBook.id, label: harborBook.label }, getLocale()).href + '/changes';
}

function revisionTab(url: URL) {
  const revision = url.searchParams.get('revision');
  if (url.pathname !== revisionPath() || !revision || !/^([678]|1[012])$/.test(revision)) return;
  const tab = new URL('iframe.html', window.location.href);
  tab.searchParams.set('viewMode', 'story');
  tab.searchParams.set('id', 'pages-library-revisit--catalogue-revision');
  tab.searchParams.set('globals', 'locale:' + getLocale());
  tab.searchParams.set('revision', revision);
  return tab;
}

function shelf(visit: Visit) {
  return (
    <PageStory
      path="/library?layout=list"
      visitor="Signed In"
      accountId={chapterReaderId}
      credentialMode="session"
      prepareFixture={() => prepare(visit)}
      previewNewTabs={visit === 'changes' ? revisionTab : false}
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

export const EditionProgress: StoryObj<typeof meta> = {
  name: 'Same title and status, distinguish progress by publication year',
  render: () => shelf('dated'),
};

export const CatalogueChanges: StoryObj<typeof meta> = {
  name: 'Catalogue changes after revision 6, sparse page and retry',
  render: () => shelf('changes'),
};

export const CatalogueRevision: StoryObj<typeof meta> = {
  name: 'Reopen the disclosed catalogue revision',
  render: () => {
    const value = new URLSearchParams(window.location.search).get('revision');
    const revision = value && /^([678]|1[012])$/.test(value) ? value : '12';
    return (
      <PageStory
        path={revisionPath() + '?revision=' + revision}
        visitor="Signed In"
        accountId={chapterReaderId}
        credentialMode="session"
        prepareSessionOnEntry
        prepareFixture={() => prepare('changes')}
      />
    );
  },
};
