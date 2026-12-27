import { storyKernelOrigin } from '../../../../.storybook/kernel-origin';
import { prepareUntrackedClassics } from '../../../kernel/fake/classic-books';
import { setLibraryMemberStoryState } from '../../../kernel/fake/library-entries-story';
import { memberShelfFixture } from '../../../kernel/fake/library-member-fixture';
import { classicBooks, classicSummary } from '../../../kernel/fixtures/classic-books';
import { getLocale } from '../../../paraglide/runtime.js';

/** Use the same four routed works on the public directory, the Subject and the private shelf. */
export function prepareFirstLibrary() {
  // Begin both readers together once per visit. A rerender while saving must not clear the private shelf.
  setLibraryMemberStoryState('first-use');
  const release = prepareUntrackedClassics();
  const previous = globalThis.fetch;
  const visit = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(input instanceof Request ? input.url : String(input), window.location.href);
    if (url.origin !== storyKernelOrigin) return previous(input, init);
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET');
    const result = await previous(input, init);
    if (!result.ok || globalThis.fetch !== visit) return result;
    if (method === 'POST' && url.pathname === '/v1/pages:read') {
      const page = await result.clone().json();
      if (page.template?.scope === 'route' && page.template.key === '/' && page.reads.r0?.body?.subjects) {
        page.reads.r0.body.subjects = classicBooks.map(({ id, title }) => ({
          id,
          type: 'schema:Book',
          labels: title,
          summary: classicSummary(id, getLocale()),
        }));
        return Response.json(page);
      }
    }
    const id = url.pathname.split('/').at(-1);
    if (id && url.pathname === `/v1/libraryEntries/${id}` && classicBooks.some((book) => book.id === id)) {
      if (method === 'PUT') {
        const { libraryEntry } = await result.clone().json();
        // The subsequent shelf read resolves the title in the visitor's language independently of the write.
        if (globalThis.fetch === visit && libraryEntry?.subjectId === id)
          memberShelfFixture.acceptFirstSave(id, { ...libraryEntry, subject: classicSummary(id, getLocale()) });
      }
      if (method === 'DELETE') memberShelfFixture.acceptFirstSave(id);
    }
    return result;
  }) as typeof fetch;
  globalThis.fetch = visit;
  return () => {
    if (globalThis.fetch === visit) {
      globalThis.fetch = previous;
      memberShelfFixture.select(null);
    }
    release();
  };
}
