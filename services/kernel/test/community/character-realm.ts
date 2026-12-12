import { fromPlainText } from '@rezics/document';
import { settleJourneyEffects } from '../performance/support/settle-journey-effects.ts';
import type { Account, CommunityDriver, Publication, Realm, Thread } from '../../../../specs/community-driver.ts';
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
  return publishCharacter(driver, actor, subjectId, realm);
}

export async function publishCharacter(driver: CommunityDriver, actor: Account, subjectId: string, realm: Realm) {
  const submit = performance.now();
  const { publication } = await characterRequest<{ publication: Publication }>(
    driver,
    { method: 'POST', actor, path: `/v1/realms/${realm.realmId}/publications`, body: { subjectId } },
    201,
  );
  const ack = performance.now();
  // The command durably acknowledges the Realm decision. A separate effect
  // projects the Subject-home candidate. Count each visit before convergence.
  const visits: { atMs: number; elapsedMs: number; present: boolean }[] = [];
  let present = false;
  do {
    const start = performance.now();
    const directory = await characterRequest<{ realms: { id: string }[] }>(driver, {
      actor: null,
      method: 'GET',
      path: `/v1/subjects/${subjectId}/community-realms`,
    });
    present = directory.realms.some(({ id }) => id === realm.realmId);
    visits.push({ atMs: start - ack, elapsedMs: performance.now() - start, present });
    if (!present) await Bun.sleep(50);
  } while (!present && performance.now() - ack < 30_000);
  console.info(
    'character-discovery',
    JSON.stringify({ ackMs: ack - submit, firstVisibleMs: present ? performance.now() - ack : null, visits }),
  );
  if (!present) throw new Error('The published Character did not appear in the visitor directory within 30 seconds');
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
        subjectId,
        visibility,
      })
    ).thread;
  const discussion = await thread('Why does Baoyu carry jade?', 'published');
  const privateDiscussion = await thread('Spoilers for next week', 'protected');
  await settleJourneyEffects();
  return { discussion, privateDiscussion };
}
