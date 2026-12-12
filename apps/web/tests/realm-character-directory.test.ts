import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { withComposedCommunity } from '../src/features/pages/subject-community';
import { loadViewPages, subjectFrame } from '../src/features/pages/subject-frame-model';
import { subjectTabs } from '../src/features/pages/views';
import { createStoryRecordedKernelFetch } from '../src/kernel/fake';
import { interfaceRealmHome, interfaceRealmId, interfaceWork } from '../src/kernel/fake/realm-home-interface';
import { communityCharacter } from '../src/kernel/fake/subject-community';
import { classicBooks } from '../src/kernel/fixtures/classic-books';

test('Readers Across Languages opens the supplied Characters in the same Realm and keeps the general shelf intact', async () => {
  const client = createKernelClient('https://kernel.invalid', { fetch: createStoryRecordedKernelFetch() });
  const shelf = client.realms({ realmId: interfaceRealmId }).publicationShelf;
  const all = await shelf.get({ query: { languages: ['en'] } });
  expect(all.data?.items.map((item) => item.summary.id)).toEqual([interfaceWork.id]);
  const read = async (locale: string) => {
    const result = await shelf.get({ query: { category: 'characters', languages: [locale] } });
    if (!result.data) throw new Error(`Character shelf returned ${result.status}`);
    expect(result.data.category?.key).toBe('characters');
    return result.data.items;
  };
  const items = await read('zh-Hant');
  const english = await read('en');
  expect(items.map((item) => item.publication)).toEqual(english.map((item) => item.publication));
  expect(new Set(items.map((item) => item.publication.publicationId)).size).toBe(5);
  expect(english.map((item) => item.summary.label?.value)).toEqual([
    communityCharacter.label,
    'Lin Daiyu',
    'Jean Valjean',
    'Prince Nikolai Bolkonsky',
    'Stephen Dedalus',
  ]);
  expect(items[0]?.summary.id).toBe(communityCharacter.id);
  expect(items[1]?.summary.label?.value).toBe('林黛玉');
  for (const work of classicBooks) {
    expect(work.characters.some((character) => items.some((item) => item.summary.id === character.id))).toBe(true);
  }
  const { realm } = interfaceRealmHome(false);
  for (const { publication, summary } of items) {
    expect(publication.subjectId).toBe(summary.id);
    expect(summary.type).toBe('wd:Q95074');
    const loaded = await loadViewPages(client, summary.id, 'discussion', 'zh-Hant', undefined, {
      realm: interfaceRealmId,
    });
    if (loaded.kind !== 'page') throw new Error(`Missing Character page for ${summary.id}`);
    expect(subjectFrame(loaded.overview, 'zh-Hant')?.title.text).toBe(summary.label?.value);
    expect(subjectTabs(loaded.overview).map((tab) => tab.view)).toContain('discussion');
    expect(loaded.overview.context).toEqual({
      id: realm.contextId,
      population: { kind: 'realm', id: realm.realmId, title: realm.title },
    });
    const discussion = await withComposedCommunity(client, loaded);
    if (discussion.kind !== 'page') throw new Error(`Missing Character discussion for ${summary.id}`);
    expect(discussion.page.community?.regions.discussion).toMatchObject({
      state: 'ready',
      context: {
        subjectId: summary.id,
        subjectLabel: summary.label?.value,
        place: { kind: 'realm', id: realm.realmId, title: realm.title },
      },
      entry: { action: 'sign-in' },
    });
  }
});
