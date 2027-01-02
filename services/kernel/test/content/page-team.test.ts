import { defaultBlogTheme, type PageSettings } from '@rezics/blog';
import { expect, test } from 'bun:test';
import { postPublicationFixture } from './support/post-publication-fixture.ts';

test('a private Page checks current membership before replay and restores the same enabled blog', async () => {
  const f = await postPublicationFixture();
  try {
    const owner = '/v1/accounts/' + f.author.actor.accountId + '/pages';
    const accountId = f.system.actors.other.actor.accountId;
    const member = '/v1/accounts/' + accountId + '/pages';
    const settings: PageSettings = {
      name: 'Group journal',
      description: '',
      visibility: 'private',
      language: 'en',
      blogEnabled: false,
      commentsEnabled: true,
    };
    await f.command(owner, { op: 'createPage', settings: { ...settings, description: 'malformed\0text' } }, 400);
    const { pageId, versionId } = await f.command(owner, { op: 'createPage', settings }, 200);
    const address = '/v1/pages?op=page&pageId=' + pageId;
    const desk = '/v1/pages?op=manage&pageId=' + pageId;
    const mine = '/v1/pages?op=mine';
    const asMember = { other: true };
    const enabled = {
      op: 'updatePage',
      pageId,
      expectedVersionId: versionId,
      settings: { ...settings, blogEnabled: true },
    };
    const blog = await f.command(owner, enabled, 200);
    await f.command(owner, enabled, 412);
    expect((await f.call('GET', address, undefined, { anonymous: true })).status).toBe(404);
    const team = { op: 'setTeam', pageId, expectedVersionId: blog.versionId };
    const granted = await f.command(owner, { ...team, grants: [{ accountId, role: 'designer' }] }, 200);
    expect((await f.call('GET', desk, undefined, asMember)).value.page).toMatchObject({
      id: pageId,
      role: 'designer',
      blogEnabled: true,
      grants: [],
    });
    expect((await f.call('GET', mine, undefined, asMember)).value.items).toMatchObject([
      { id: pageId, role: 'designer' },
    ]);
    expect((await f.call('POST', member, { ...enabled, expectedVersionId: granted.versionId }, asMember)).status).toBe(
      403,
    );
    const design = { ...defaultBlogTheme, accent: '#234567' };
    const key = crypto.randomUUID();
    const submit = () =>
      f.call(
        'POST',
        member,
        { op: 'setTheme', pageId, theme: design, expectedVersionId: granted.versionId },
        { other: true, key },
      );
    const saved = await submit();
    expect(saved.status).toBe(200);
    expect(await submit()).toEqual(saved);
    const revoked = await f.command(owner, { ...team, expectedVersionId: saved.value.versionId, grants: [] }, 200);
    expect((await submit()).status).toBe(404);
    expect((await f.call('GET', mine, undefined, asMember)).value.items).toEqual([]);
    const trashed = await f.command(owner, { op: 'trashPage', pageId, expectedVersionId: revoked.versionId }, 200);
    expect((await f.call('GET', address)).status).toBe(404);
    expect((await f.call('GET', mine)).value.items).toEqual([]);
    expect((await f.call('GET', mine + '&deleted=yes')).value.items).toMatchObject([
      { id: pageId, role: 'owner', versionId: trashed.versionId },
    ]);
    await f.command(owner, { op: 'restorePage', pageId, expectedVersionId: trashed.versionId }, 200);
    expect((await f.call('GET', address)).value.page).toMatchObject({ id: pageId, blogEnabled: true, theme: design });
    expect((await f.call('GET', address, undefined, asMember)).status).toBe(404);
  } finally {
    await f.close();
  }
}, 180_000);
