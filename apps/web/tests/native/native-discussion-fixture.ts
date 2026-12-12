import { PAGE_GLOBAL_CONTEXT } from '@rezics/composition';
import { fromPlainText } from '@rezics/document';
import { routeOf } from '../../../../services/kernel/src/route/route.ts';
import { trustAccount } from './publish-attachment-reply-fixture.ts';
import type { NativeWebStack } from './stack.ts';

export type NativeDiscussionThread = { id: string; title: string; authorId: string; firstPost: { id: string } };
export type NativeDiscussionFixture = {
  aliceId: string;
  bobId: string;
  publicRealmId: string;
  reviewSubjectId: string;
  banRealmId: string;
  removalRealmId: string;
  publicThreads: NativeDiscussionThread[];
  banThread: NativeDiscussionThread;
  removalThread: NativeDiscussionThread;
  grant(resourceId: string, accountId: string, actions: string[], persona?: string): Promise<void>;
  addMember(realmId: string, accountId: string, persona?: string): Promise<void>;
  createUnrelatedSubjects(count: number): Promise<void>;
};

async function checked<T>(response: Response, status: number, label: string): Promise<T> {
  const body = await response
    .clone()
    .json()
    .catch(async () => await response.text());
  if (response.status !== status)
    throw new Error(`${label}: expected ${status}, received ${response.status}: ${JSON.stringify(body)}`);
  return body as T;
}

function headers() {
  return { 'content-type': 'application/json', 'idempotency-key': JSON.stringify(crypto.randomUUID()) };
}

export async function createNativeDiscussionFixture(stack: NativeWebStack): Promise<NativeDiscussionFixture> {
  const [{ accountId: aliceId }, { accountId: bobId }] = await Promise.all([
    stack.authPersona('alice'),
    stack.authPersona('bob'),
  ]);

  async function grant(resourceId: string, accountId: string, actions: string[], persona = 'alice') {
    const route = routeOf(resourceId);
    if (route === null) throw new Error(`Cannot grant access to unrouted resource ${resourceId}`);
    await checked(
      await stack.kernel(
        '/v1/grants',
        {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({
            resource: { route, id: resourceId },
            subject: { kind: 'account', id: accountId },
            actions,
            valid: '(,)',
          }),
        },
        persona,
      ),
      201,
      `grant ${actions.join(',')} on ${resourceId}`,
    );
  }

  await grant(PAGE_GLOBAL_CONTEXT, aliceId, ['realm:create', 'subject:create'], 'governor');
  await Promise.all([trustAccount(stack, aliceId), trustAccount(stack, bobId)]);

  async function createBook(label: string): Promise<string> {
    const response = await checked<{ subject: { id: string } }>(
      await stack.kernel(
        '/v1/subjects',
        {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ type: 'schema:Book', labels: { en: label } }),
        },
        'alice',
      ),
      201,
      `create Book ${label}`,
    );
    return response.subject.id;
  }

  async function createRealm(title: string, visibility: 'public' | 'protected') {
    const { realm } = await checked<{ realm: { realmId: string } }>(
      await stack.kernel(
        '/v1/realms',
        {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ title, visibility, contextId: PAGE_GLOBAL_CONTEXT }),
        },
        'alice',
      ),
      201,
      `create ${visibility} Realm ${title}`,
    );
    return realm.realmId;
  }

  async function createThread(placeId: string, title: string, body: string) {
    const { thread } = await checked<{ thread: NativeDiscussionThread }>(
      await stack.kernel(
        '/v1/threads',
        {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({
            placeId,
            kind: 'discussion',
            title,
            body: fromPlainText(body),
            licence: 'CC-BY-4.0',
            visibility: 'published',
          }),
        },
        'alice',
      ),
      201,
      `create thread ${title}`,
    );
    return thread;
  }

  async function createReply(thread: NativeDiscussionThread, body: string, persona: string) {
    const { post } = await checked<{ post: { id: string; authorId: string } }>(
      await stack.kernel(
        `/v1/threads/${thread.id}/posts`,
        {
          method: 'POST',
          headers: headers(),
          body: JSON.stringify({ body: fromPlainText(body), licence: 'CC-BY-4.0', subjectIds: [] }),
        },
        persona,
      ),
      201,
      `create reply to ${thread.id}`,
    );
    return post;
  }

  async function addMember(realmId: string, accountId: string, persona = 'alice') {
    await checked(
      await stack.kernel(
        `/v1/realms/${realmId}/members`,
        { method: 'POST', headers: headers(), body: JSON.stringify({ accountId }) },
        persona,
      ),
      202,
      `add member ${accountId} to ${realmId}`,
    );
  }

  async function createUnrelatedSubjects(count: number) {
    for (let index = 0; index < count; index++)
      await createBook(`Unrelated growth subject ${index + 1}`);
  }

  const publicRealmId = await createRealm('Native public discussion', 'public');
  const reviewSubjectId = await createBook('Native review subject');
  const publicThreads: NativeDiscussionThread[] = [];
  for (let index = 1; index <= 21; index++) {
    const ordinal = String(index).padStart(2, '0');
    const thread = await createThread(publicRealmId, `Native discussion ${ordinal}`, `Opening post ${ordinal}`);
    publicThreads.push(thread);
  }
  await createReply(publicThreads[0]!, 'Attributed reply by Bob', 'bob');

  const banRealmId = await createRealm('Native ban Realm', 'protected');
  const banThread = await createThread(banRealmId, 'Protected ban target', 'Protected opening post');
  const removalRealmId = await createRealm('Native membership Realm', 'protected');
  const removalThread = await createThread(removalRealmId, 'Protected membership target', 'Membership opening post');

  return {
    aliceId,
    bobId,
    publicRealmId,
    reviewSubjectId,
    banRealmId,
    removalRealmId,
    publicThreads,
    banThread,
    removalThread,
    grant,
    addMember,
    createUnrelatedSubjects,
  };
}
