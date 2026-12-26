import { createKernelClient } from '@rezics/client';
import { releaseStoryChapter, releaseStoryChapterTitle } from '../src/kernel/fake/hosted-book-release-story.ts';
import { catalogueStressId, harborBook } from '../src/kernel/fixtures/book-catalogue-stress.ts';
import manifest from './book-coverage-example.json';

type ExampleChapter = Pick<
  Awaited<ReturnType<typeof releaseStoryChapter>>,
  'identity' | 'occurrence' | 'exactDocument'
>;

/** Invented associations for an offline pilot. This transport never falls through to a network fetch. */
export async function coverageExample(chapter?: ExampleChapter) {
  const { identity, occurrence, exactDocument } = chapter ?? (await releaseStoryChapter('current'));
  const print = { id: catalogueStressId(970_201), type: 'bf:Instance', labels: { en: harborBook.label } };
  const digital = { ...print, id: catalogueStressId(970_202) };
  const french = { id: catalogueStressId(970_203), type: 'bf:Instance', labels: { fr: releaseStoryChapterTitle } };
  const publication = '/v1/hostedCatalogues/' + identity.catalogueId;
  const placement = publication + '/occurrences/' + occurrence.occurrenceId;
  let withdrawOnRead = false;
  let withdrawn = false;
  const client = createKernelClient('https://kernel.test', {
    fetch: (async (input) => {
      const url = new URL(input instanceof Request ? input.url : input.toString());
      const path = url.pathname;
      if (path === '/v1/subjects:search')
        return Response.json({ subjects: [print], next: 'another-page', as_of: '2026-10-10T00:00:00Z' });
      if (path === '/v1/subjects/isbn' && url.searchParams.get('isbn') === '9780306406157')
        return Response.json({
          complete: true,
          editions: [
            { id: digital.id, label: digital.labels.en },
            { id: french.id, label: french.labels.fr },
          ],
        });
      for (const subject of [print, digital, french]) {
        const entry = '/v1/subjects/' + subject.id;
        if (path === entry) return Response.json({ subject });
        if (path === entry + '/hostedCatalogues') {
          withdrawOnRead = subject === french;
          const linked = subject === digital || (subject === french && !withdrawn);
          return Response.json({
            subjectId: subject.id,
            items: linked ? [{ ...identity, threadId: null }] : [],
            nextCursor: null,
          });
        }
      }
      if (path === publication) return Response.json(identity);
      if (path === placement + '/metadata') return Response.json({ ...identity, occurrence });
      if (path === placement + '/navigation') return Response.json({ ...identity, items: [], nextCursor: null });
      if (path === placement + '/body') {
        if (withdrawOnRead) withdrawn = true;
        return Response.json({ ...identity, occurrence, selectedLanguage: 'fr', document: exactDocument });
      }
      return new Response(null, { status: 404 });
    }) as typeof fetch,
  });
  return { client, manifest };
}
