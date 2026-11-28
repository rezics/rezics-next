import { expect, test } from 'bun:test';
import { createNativeSuggestionWorkContextReader } from '../../src/search/suggestion-context-native.ts';
import { createListPresentationFixture } from '../semantic/support/list-presentation-fixture.ts';

test('default suggestion languages disclose a current author and recheck withdrawal', async () => {
  const fixture = await createListPresentationFixture();
  try {
    const author = await fixture.create('schema:Person', {}, { en: 'Public author' });
    const book = await fixture.create('schema:Book', { 'schema:author': author });
    const reader = createNativeSuggestionWorkContextReader(await fixture.deps());
    const read = (languages: string[]) => reader({ subjectIds: [book], languages, deadline: Date.now() + 30_000 });
    const implicit = await read([]);
    const explicit = await read(['en']);
    for (const visit of [implicit, explicit]) {
      expect(visit.contexts).toMatchObject([
        {
          subjectId: book,
          status: 'available',
          creator: { id: author, label: { value: 'Public author', language: 'en' }, property: 'schema:author' },
        },
      ]);
      expect(await visit.isCurrent()).toBe(true);
    }
    await fixture.hide(author);
    expect(await implicit.isCurrent()).toBe(false);
    expect(await explicit.isCurrent()).toBe(false);
  } finally {
    await fixture.close();
  }
}, 90_000);
