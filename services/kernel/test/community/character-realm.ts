import { fromPlainText } from '@rezics/document';
import type {
  Account,
  Board,
  CommunityDriver,
  Publication,
  Realm,
  Thread,
} from '../../../../specs/community-driver.ts';
import { characterRequest } from './character-journey.ts';

/** One pre-existing Subject, with a fresh local editorial Context per Realm. */
export async function adoptCharacter(driver: CommunityDriver, actor: Account, subjectId: string, title: string) {
  const { context } = await characterRequest<{ context: { id: string } }>(
    driver,
    { method: 'POST', actor, path: '/v1/contexts', body: { labels: { en: title } } },
    201,
  );
  const { realm } = await characterRequest<{ realm: Realm }>(
    driver,
    { method: 'POST', actor, path: '/v1/realms', body: { title, visibility: 'public', contextId: context.id } },
    201,
  );
  const { publication } = await characterRequest<{ publication: Publication }>(
    driver,
    { method: 'POST', actor, path: `/v1/realms/${realm.realmId}/publications`, body: { subjectId } },
    201,
  );
  return { realm, publication };
}

export async function discussCharacter(driver: CommunityDriver, actor: Account, subjectId: string, realm: Realm) {
  const create = <T>(path: string, body: unknown) =>
    characterRequest<T>(driver, { actor, method: 'POST', path, body }, 201);
  const thread = async (title: string, visibility: 'published' | 'protected') =>
    (
      await create<{ thread: Thread }>('/v1/threads', {
        placeId: realm.realmId,
        title,
        body: fromPlainText(title),
        licence: 'CC0-1.0',
        subjectIds: [subjectId],
        visibility,
      })
    ).thread;
  const discussion = await thread('Why does Baoyu carry jade?', 'published');
  const privateDiscussion = await thread('Spoilers for next week', 'protected');
  await driver.settle();
  return { discussion, privateDiscussion };
}
