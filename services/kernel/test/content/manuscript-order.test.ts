import { expect, test } from 'bun:test';
import type { HostedCommandValue, HostedPageView } from '../../src/content/hosted-chapters-model.ts';
import { manuscript, withManuscriptJourney } from './support/manuscript-journey.ts';

test('an order editor swaps the selected chapter occurrences only while the same grant is live', async () => {
  await withManuscriptJourney(async (f) => {
    const { other: editor, moderator: titleEditor } = f.system.actors;
    const opening = manuscript('Unpublished opening text', 'Private book name');
    const book = await f.createBook(opening);
    const { catalogueId, path, privatePath } = book;
    const title = privatePath + '/title';
    const order = privatePath + '/order';
    const management = order + '-editor';
    const shared = await book.chapter(manuscript('Private letter', 'The original letter'));
    const ending = await book.chapter(manuscript('Private reply', 'The original reply'));
    const removed = await book.chapter(manuscript('Discarded text'));

    // The Part occupies slot 15. Its last two children straddle the page boundary.
    const part = { kind: 'part', occurrenceId: f.id(), parentId: null, position: 15, title: 'Private section' };
    const chapter = (
      position: number,
      label: string,
      target = shared,
      parentId: string | null = part.occurrenceId,
    ) => ({
      kind: 'chapter' as const,
      occurrenceId: f.id(),
      parentId,
      position,
      title: label,
      target,
    });
    const isolated = chapter(0, 'No available neighbour');
    const erased = chapter(1, 'Deleted chapter label', removed);
    const earlier = chapter(2, 'Letter');
    const selected = chapter(3, 'Letter');
    const reply = chapter(4, 'Reply', ending);
    const east = chapter(16, 'East', shared, null);
    const west = chapter(17, 'West', ending, null);
    const draft = await f.post(path + ':revise', {
      expectedRevisionId: book.structure.revisionId,
      placements: [
        ...Array.from({ length: 15 }, (_, position) => ({ ...part, occurrenceId: f.id(), position })),
        part,
        isolated,
        erased,
        earlier,
        selected,
        reply,
        east,
        west,
      ],
    });
    await f.post(book.documentPath(removed.documentId) + ':trash', {}, { ifMatch: JSON.stringify(removed.revisionId) });

    const assign = async (resource: string, id: string | null) => {
      const { headers } = await f.request('GET', resource);
      const recipient = id === null ? null : { kind: 'account', id };
      const { value } = await f.request('PUT', resource, { recipient }, { ifMatch: headers.get('etag')! });
      expect(value).toEqual({ catalogueId });
    };
    await assign(title + '-editor', titleEditor.actor.accountId);
    await assign(management, editor.actor.accountId);
    const titleView = await f.request('GET', title, undefined, { as: titleEditor });
    expect(titleView.value).toEqual({ catalogueId, title: opening.title });
    await f.get(order, { as: titleEditor, status: 404 });
    for (const resource of [title, management, book.documentPath(shared.documentId), path + '/outline?kind=structure'])
      await f.get(resource, { as: editor, status: 404 });

    const item = ({ occurrenceId, title }: typeof selected, ordinal: number, canSwapNext: boolean) => ({
      occurrenceId,
      ordinal,
      title,
      canSwapNext,
    });
    const firstPage = {
      catalogueId,
      revisionId: draft.revisionId,
      items: [item(earlier, 18, true), item(selected, 19, false)],
      nextCursor: expect.any(String),
    };
    expect(await f.get(management)).toEqual({
      ...firstPage,
      recipient: { kind: 'account', id: editor.actor.accountId },
    });
    const read = async (query = '') => {
      const { value, headers } = await f.request<HostedCommandValue & { nextCursor: string | null }>(
        'GET',
        order + query,
        undefined,
        { as: editor },
      );
      expect(headers.get('cache-control')).toBe('private, no-store');
      return { value, ifMatch: headers.get('etag')! };
    };
    const first = await read();
    expect(first.value).toEqual(firstPage);
    const cursor = (token: string) => '?cursor=' + encodeURIComponent(token);
    const continuation = cursor(first.value.nextCursor!);
    await f.get(order + continuation + '&focus=' + selected.occurrenceId, { as: editor, status: 400 });
    const next = await read(continuation);
    expect(next.value).toEqual({
      catalogueId,
      revisionId: draft.revisionId,
      items: [item(selected, 19, true), item(reply, 20, false), item(east, 21, true), item(west, 22, false)],
      nextCursor: null,
    });

    const pair = (a: typeof selected, b: typeof selected) => ({
      firstOccurrenceId: a.occurrenceId,
      secondOccurrenceId: b.occurrenceId,
    });
    const swap = (body: ReturnType<typeof pair>, ifMatch: string, status = 200, key = crypto.randomUUID()) =>
      f.request<HostedCommandValue>('PUT', order, body, { as: editor, ifMatch, status, key });
    // Filtering cannot turn a gap into adjacency or a neighbouring root into a sibling.
    await swap(pair(isolated, earlier), first.ifMatch, 400);
    await swap(pair(reply, east), next.ifMatch, 400);
    const key = crypto.randomUUID();
    const retry = (status = 200) => swap(pair(selected, reply), next.ifMatch, status, key);
    const { value: saved } = await retry();
    expect(saved).toEqual({ catalogueId, revisionId: expect.any(String) });
    expect(saved.revisionId).not.toBe(draft.revisionId);
    expect((await retry()).value).toEqual(saved);
    await swap(pair(east, west), next.ifMatch, 412);

    const children = await f.get<HostedPageView>(path + '/children?kind=structure&parentId=' + part.occurrenceId);
    expect(children.revisionId).toBe(saved.revisionId);
    expect(children.items.map((child) => child.occurrenceId)).toEqual([
      isolated.occurrenceId,
      erased.occurrenceId,
      earlier.occurrenceId,
      reply.occurrenceId,
      selected.occurrenceId,
    ]);
    expect(children.items.slice(2)).toMatchObject([earlier, { ...reply, position: 3 }, { ...selected, position: 4 }]);

    const before = await read();
    expect(before.value).toEqual({
      ...firstPage,
      revisionId: saved.revisionId,
      items: [item(earlier, 18, true), item(reply, 19, false)],
    });
    await assign(management, null);
    await retry(404);
    await f.get(order, { as: editor, status: 404 });
    await assign(management, editor.actor.accountId);
    const restored = await read();
    expect(restored.value.revisionId).toBe(saved.revisionId);
    expect(restored.ifMatch).not.toBe(before.ifMatch);
    await swap(pair(earlier, reply), before.ifMatch, 404);
    await retry(404);
    // The journey helper assumes every 400 is invalid_request. Cursors have their own problem code.
    const stale = await f.system.kernel.handle(
      new Request('https://content.test' + order + cursor(before.value.nextCursor!), {
        headers: { authorization: 'Bearer ' + editor.bearer },
      }),
    );
    expect(stale.status).toBe(400);
    expect(await stale.json()).not.toHaveProperty('items');
    await swap(pair(earlier, reply), restored.ifMatch);

    // Reassigning order does not interrupt the other editor's existing title grant.
    await f.request(
      'PUT',
      title,
      { title: 'Letters from home' },
      { as: titleEditor, ifMatch: titleView.headers.get('etag')! },
    );
  });
}, 240_000);
