import { fromPlainText } from '@rezics/document';
import { startAuthStack, type NativeAuthStack } from './auth-stack.ts';
import { startNativeWebStack, type NativeWebStack } from './stack.ts';

const globalContext = '00000000-0000-8000-8000-000000000000';
const realmOwner = 'document-realm-owner';
const creationActions = ['space:create', 'realm:create'];
const realmOwnerScopes = [
  ...creationActions,
  'space:manage',
  'context:read',
  'realm:read',
  'realm:manage',
  'realm:participate',
];

type Account = Awaited<ReturnType<NativeWebStack['authPersona']>>;
type ApiObject = Record<string, unknown>;

async function requireStatus(response: Response, status: number, label: string): Promise<ApiObject> {
  const text = await response.text();
  if (response.status !== status) throw new Error(`${label} returned ${response.status}: ${text}`);
  return text ? (JSON.parse(text) as ApiObject) : {};
}

async function write(
  stack: NativeWebStack,
  actor: string | Account,
  path: string,
  body: unknown,
  { ifMatch, status = 201 }: { ifMatch?: string; status?: number } = {},
): Promise<ApiObject> {
  const headers = new Headers({
    'content-type': 'application/json',
    'idempotency-key': JSON.stringify(crypto.randomUUID()),
  });
  if (ifMatch !== undefined) headers.set('if-match', JSON.stringify(ifMatch));
  if (typeof actor !== 'string') headers.set('authorization', actor.authorization);
  return requireStatus(
    await stack.kernel(
      path,
      { method: 'POST', headers, body: JSON.stringify(body) },
      typeof actor === 'string' ? actor : undefined,
    ),
    status,
    `POST ${path}`,
  );
}

export type NativeDocumentAuthoringFixture = {
  stack: NativeWebStack;
  auth: NativeAuthStack;
  spaceId: string;
  realmId: string;
  alice: Account;
  aliceHandle: string;
  bob: Account;
  bobHandle: string;
  growthWriters: { persona: string; accountId: string }[];
};

export async function seedDocumentHistory(fixture: NativeDocumentAuthoringFixture) {
  const { stack, realmId } = fixture;
  const licence = 'LicenseRef-rezics-terms';
  const originalText = 'Unicode 雪 café authored whitespace  bold';
  const created = await write(stack, 'alice', '/v1/threads', {
    title: 'Unicode document round trip',
    body: fromPlainText(originalText, 'blocks'),
    licence,
    subjectIds: [],
    placeId: realmId,
    kind: 'discussion',
    visibility: 'published',
  });
  const thread = created.thread as { id: string; firstPost: { id: string; revisionId: string } };
  const { id: postId, revisionId } = thread.firstPost;
  await write(
    stack,
    'alice',
    `/v1/posts/${postId}/revisions`,
    { body: fromPlainText(`${originalText}\nEdited in the served editor`, 'blocks'), licence, mediaIds: [] },
    { ifMatch: revisionId, status: 200 },
  );
  return { threadId: thread.id, postId };
}

/** Create a public Realm with its native discussion publication policy. */
export async function createNativeDocumentAuthoringFixture(): Promise<NativeDocumentAuthoringFixture> {
  const stack = await startNativeWebStack();
  const auth = await startAuthStack(stack);
  const [alice, bob, owner, editor] = await Promise.all([
    stack.authPersona('alice'),
    stack.authPersona('bob'),
    stack.authPersona(realmOwner),
    stack.authPersona('editor'),
  ]);

  await write(stack, 'governor', '/v1/grants', {
    resource: { route: 0, id: globalContext },
    subject: { kind: 'account', id: owner.accountId },
    actions: creationActions,
    valid: '(,)',
  });
  // The ordinary Space and Realm owner roles authorize the remaining fixture writes.
  const creator = await stack.authPersona(realmOwner, realmOwnerScopes);

  const spaceResponse = await write(stack, creator, '/v1/spaces', {
    title: 'Native document authoring space',
  });
  const space = spaceResponse.space as { spaceId: string };
  if (!space?.spaceId) throw new Error('Native space response did not contain its space id');

  const realmResponse = await write(stack, creator, '/v1/realms', {
    spaceId: space.spaceId,
    title: 'Native document authoring realm',
    visibility: 'public',
    contextId: globalContext,
  });
  const realm = realmResponse.realm as { realmId: string };
  if (!realm?.realmId) throw new Error('Native Realm response did not contain its id');

  const growthWriters = [
    { persona: 'alice', accountId: alice.accountId },
    { persona: 'bob', accountId: bob.accountId },
    { persona: 'editor', accountId: editor.accountId },
    { persona: realmOwner, accountId: owner.accountId },
  ];

  const accountsResponse = await stack.kernel(
    `/v1/accounts?ids=${encodeURIComponent(`${alice.accountId},${bob.accountId}`)}`,
    undefined,
    'editor',
  );
  const accountBody = await requireStatus(accountsResponse, 200, 'GET /v1/accounts');
  const accountList = accountBody.accounts as { id: string; handle: string | null }[] | undefined;
  const aliceAccount = accountList?.find((account) => account.id === alice.accountId);
  const bobAccount = accountList?.find((account) => account.id === bob.accountId);
  if (!aliceAccount?.handle || !bobAccount?.handle)
    throw new Error("Native account read did not expose Alice and Bob's active public handles");

  return {
    stack,
    auth,
    spaceId: space.spaceId,
    realmId: realm.realmId,
    alice,
    aliceHandle: aliceAccount.handle,
    bob,
    bobHandle: bobAccount.handle,
    growthWriters,
  };
}
