import { authoredReadingPage } from '../src/kernel/fake/thread-reading-page';
import type { ReadingPage } from '../src/threads/thread-page';
import { expect, test } from 'bun:test';
import { createKernelClient } from '@rezics/client';
import { loadThreadPage } from '../src/threads/thread-page';
import thread from '../src/kernel/recorded/thread.json';
import posts from '../src/kernel/recorded/thread-posts.json';
import realmRecord from '../src/kernel/recorded/board-realm-realm.json';

const request = new Request('https://example.test/');
const verification = { sitekey: '', scriptUrl: '' };
const realm = realmRecord.realm;

test('reads the publication Realm once regardless of post count and tolerates a missing Realm', async () => {
  for (const count of [1, posts.posts.length]) {
    for (const missing of [false, true]) {
      const calls: string[] = [];
      const client = createKernelClient('https://kernel.test', {
        fetch: async (input, init) => {
          const path = new URL(new Request(input, init).url).pathname;
          calls.push(path);
          if (path.endsWith('/reading-page'))
            return Response.json(
              authoredReadingPage(
                { ...thread.thread, placeId: realm.realmId } as ReadingPage['thread'],
                posts.posts
                  .slice(0, count)
                  .filter((post) => post.id !== thread.thread.firstPost.id) as ReadingPage['replies']['items'],
                [],
              ),
            );
          if (path === `/v1/realms/${realm.realmId}`)
            return missing ? new Response(null, { status: 404 }) : Response.json({ realm });
          throw new Error(`Unexpected native thread read ${path}`);
        },
      });
      const page = await loadThreadPage(client, request, {}, { id: thread.thread.id }, verification);
      expect(calls).toHaveLength(2);
      expect(calls.filter((path) => path === `/v1/realms/${realm.realmId}`)).toHaveLength(1);
      expect(page.realm?.title).toBe(missing ? undefined : realm.title);
    }
  }
});
