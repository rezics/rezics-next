import { expect, test } from 'bun:test';
import { ficTitle, ficDocument, type FicAttachment } from '@rezics/operations/fic-post';
import { realmBoardWorld } from './realm-board-create-support.ts';

test('a Fic reply discloses one current layer at a time and closes when its Realm becomes public', async () => {
  const w = await realmBoardWorld();
  try {
    const realmId = w.realm.realmId;
    const visibility = (value: string, head: string) =>
      w.checked('PATCH', '/v1/realms/' + realmId, { visibility: value }, 200, {
        headers: { 'if-match': JSON.stringify(head) },
      });
    const protectedGroup = await visibility('protected', w.realm.headRevisionId);
    const realmRevisionId = protectedGroup.realm.headRevisionId;
    const common = { licence: 'MIT', body: ficDocument() };
    const request = await w.checked('POST', '/v1/threads', {
      ...common,
      placeId: realmId,
      visibility: 'published',
      title: ficTitle,
      fic: { realmId, realmRevisionId, words: { kind: 'request', text: 'Only friendship stories, please.' } },
    });
    const parent = request.thread.firstPost;
    const fic: FicAttachment = {
      realmId,
      realmRevisionId,
      parentRevisionId: parent.revisionId,
      words: { kind: 'recommendation', title: 'One more sunny day', text: 'A quiet truce.' },
      waiting: { version: 'Book one', unit: 'chapter', chapter: 8 },
      remark: { after: 3, text: 'The painted boat returns.' },
    };
    const path = '/v1/threads/' + request.thread.id + '/posts';
    const reply = { ...common, parentId: parent.id, fic };
    await w.checked('POST', path, { ...reply, body: ficDocument(w.owner.accountId) }, 400);
    const { post } = await w.checked('POST', path, reply);
    const point = '/v1/posts/' + post.id;
    const get = (query: string) => w.checked('GET', point + '/fic?view=' + query, undefined, 200);
    const current = '&revisionId=' + post.revisionId;
    const ordinary = await w.checked('GET', point, undefined, 200);
    expect(ordinary.post.body.doc.content[0].content).toEqual([{ type: 'text', text: ficTitle }]);
    expect(JSON.stringify(ordinary)).not.toContain(fic.words.text);
    const card = await get('card');
    expect(card.waiting).toEqual(fic.waiting);
    expect(card.words).toBeUndefined();
    expect(card.remark).toBeUndefined();
    expect(card.remarkAfter).toBeUndefined();
    const details = await get('details' + current);
    expect(details.words).toEqual(fic.words);
    expect(details.remarkAfter).toBe(3);
    expect(details.remark).toBeUndefined();
    const later = await get('remark' + current);
    expect(later.remark).toEqual(fic.remark);
    expect(later.words).toBeUndefined();
    const edit = { headers: { 'if-match': JSON.stringify(post.revisionId) } };
    await w.checked('POST', point + '/revisions', common, 400, edit);
    const corrected = await w.checked(
      'POST',
      point + '/revisions',
      {
        ...common,
        fic: {
          ...fic,
          words: { ...fic.words, text: 'The truce comes after chapter nine.' },
          waiting: { ...fic.waiting, chapter: 9 },
        },
      },
      200,
      edit,
    );
    expect((await get('card')).revisionId).toEqual(corrected.post.revisionId);
    await w.checked('GET', point + '/fic?view=remark' + current, undefined, 404);
    await visibility('public', realmRevisionId);
    await w.checked('GET', point + '/fic?view=card', undefined, 404);
    await w.checked('DELETE', point, undefined, 204);
  } finally {
    await w.close();
  }
}, 120_000);
