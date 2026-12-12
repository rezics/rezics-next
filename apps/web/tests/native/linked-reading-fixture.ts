import { expect } from 'bun:test';
import { fromPlainText } from '@rezics/document';
import { grantOrdinaryOwnerActions } from '../../../../services/importer/src/dev-fixtures/seed/ordinary-owner-grants.ts';
import { questionRealmOwnerScopes } from '../../scripts/first-public-scope-fixture.ts';
import { subjectHref } from '../../scripts/semantic-first-public-native.ts';
import { threadLocation } from '../../src/threads/thread-href.ts';
import { trustAccount } from './publish-attachment-reply-fixture.ts';
import type { NativeWebStack } from './stack.ts';

const context = '00000000-0000-8000-8000-000000000000';
const licence = 'CC0-1.0';
const characterLabel = 'Mara of the tide archive';
const workLabel = 'The last tide route';
const castLabel = 'Lumen Rivers';
export const citation = 'https://example.org/tide-archive/credits';
const headers = (key: string = crypto.randomUUID()) => ({
  'content-type': 'application/json',
  'idempotency-key': JSON.stringify(key),
});

type Character = { id: string; type: string; labels: Record<string, string>; statements: Record<string, unknown[]> };
type Thread = { id: string; title: string; firstPost: { id: string } };
type Post = { id: string; parentId: string | null; threadId: string };

export type ReadingFixture = Awaited<ReturnType<typeof prepareLinkedReading>>;
export type ReplyWindow = Awaited<ReturnType<typeof seedReplyWindow>>;

async function checked<T>(read: Promise<Response>, name: string, status: number): Promise<T> {
  const response = await read;
  if (response.status !== status) {
    const problem = (await response.json().catch(() => ({}))) as { code?: string };
    throw new Error(`${name} returned ${response.status} (${problem.code ?? 'no-code'})`);
  }
  return (await response.json()) as T;
}

const claim = (property: string, content: string) => ({
  property: { id: property },
  value: { type: 'value', content },
});

async function create(stack: NativeWebStack, type: string, label: string, statements?: Record<string, unknown[]>) {
  const { subject } = await checked<{ subject: Character }>(
    stack.kernel(
      '/v1/subjects',
      {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ type, labels: { en: label }, statements }),
      },
      'editor',
    ),
    `create ${type}`,
    201,
  );
  expect(subject.type).toBe(type);
  expect(subject.labels.en).toBe(label);
  return { id: subject.id, label, path: subjectHref(subject.id, label) };
}

/** The identity and work are public before any community can choose their presentation. */
export async function createCharacterAndCredit(stack: NativeWebStack) {
  const character = await create(stack, 'wd:Q95074', characterLabel, {
    'schema:url': [
      {
        ...claim('schema:url', 'https://example.org/tide-archive/mara'),
        references: [{ parts: [claim('schema:url', citation)] }],
      },
    ],
  });
  const cast = await create(stack, 'schema:Person', castLabel);
  const work = await create(stack, 'schema:VideoGame', workLabel, {
    'schema:character': [claim('schema:character', character.id)],
    'wdt:P725': [{ ...claim('wdt:P725', cast.id), qualifiers: [claim('wdt:P453', character.id)] }],
  });
  const current = async () => {
    const { subject } = await checked<{ subject: Character }>(
      stack.kernel(`/v1/subjects/${character.id}`),
      'public Character',
      200,
    );
    expect(subject.id).toBe(character.id);
    expect(subject.labels.en).toBe(characterLabel);
    expect(JSON.stringify(subject.statements['schema:url'])).toContain(citation);
    return subject;
  };
  const original = await current();
  console.info(
    'linked-reading-origin',
    JSON.stringify({
      character,
      work,
      cast,
      selected: original.statements['schema:url'],
      type: original.type,
    }),
  );
  return { character, work, cast, current, original };
}

const publicationScopes = [...questionRealmOwnerScopes, 'realm:publish'] as const;
type Publication = { publicationId: string; subjectId: string; realmId: string; verdict: string };

/** The second community selects its own editorial Context and inherits the shared facts. */
export async function adoptCharacter(
  stack: NativeWebStack,
  catalogue: Awaited<ReturnType<typeof createCharacterAndCredit>>,
  title: string,
  separateContext = false,
) {
  const editor = await stack.authPersona('editor');
  // The native editor already has context:create. The first adoption grants realm:create for both Realms.
  if (!separateContext)
    await grantOrdinaryOwnerActions({
      accountId: editor.accountId,
      actions: ['realm:create'],
      async post({ path, body, idempotencyKey }) {
        const response = await stack.kernel(
          path,
          {
            method: 'POST',
            headers: headers(idempotencyKey),
            body: JSON.stringify(body),
          },
          'governor',
        );
        await response.body?.cancel();
        return { status: response.status, text: '' };
      },
    });
  const creator = await stack.authPersona(
    'editor',
    separateContext ? [...publicationScopes, 'context:create'] : publicationScopes,
  );
  expect(creator.accountId).toBe(editor.accountId);
  const ownerWrite = <T>(path: string, body: object) =>
    checked<T>(
      stack.kernel(path, {
        method: 'POST',
        headers: { ...headers(), authorization: creator.authorization },
        body: JSON.stringify(body),
      }),
      path,
      201,
    );
  const contextId = separateContext
    ? (await ownerWrite<{ context: { id: string } }>('/v1/contexts', { labels: { en: title } })).context.id
    : context;
  const { realm } = await ownerWrite<{ realm: { realmId: string } }>('/v1/realms', {
    title,
    visibility: 'public',
    contextId,
  });
  const { realmId } = realm;
  const start = performance.now();
  const { publication } = await ownerWrite<{ publication: Publication }>(`/v1/realms/${realmId}/publications`, {
    subjectId: catalogue.character.id,
  });
  expect(publication).toMatchObject({ subjectId: catalogue.character.id, realmId, verdict: 'adopt' });
  console.info(
    'linked-reading-adoption',
    JSON.stringify({ subjectId: catalogue.character.id, realmId, contextId, commandMs: performance.now() - start }),
  );
  const after = await catalogue.current();
  expect(after.statements).toEqual(catalogue.original.statements);
  return { title, realmId, contextId, publication };
}

export async function withdrawCharacter(stack: NativeWebStack, previous: Publication) {
  const { subjectId, realmId, publicationId } = previous;
  const { authorization } = await stack.authPersona('editor', publicationScopes);
  const start = performance.now();
  const { publication } = await checked<{ publication: Publication }>(
    stack.kernel(`/v1/realms/${realmId}/publications/${subjectId}:withdraw`, {
      method: 'POST',
      headers: { ...headers(), authorization, 'if-match': JSON.stringify(publicationId) },
      body: JSON.stringify({}),
    }),
    'withdraw Character from one Realm',
    200,
  );
  expect(publication).toMatchObject({ subjectId, realmId, verdict: 'withdraw' });
  console.info(
    'linked-reading-withdrawal',
    JSON.stringify({ subjectId, realmId, commandMs: performance.now() - start }),
  );
}

export async function prepareLinkedReading(
  stack: NativeWebStack,
  catalogue: Awaited<ReturnType<typeof createCharacterAndCredit>>,
) {
  const adoption = await adoptCharacter(stack, catalogue, 'Tide archive readers');
  const { realmId } = adoption;
  await trustAccount(stack, (await stack.authPersona('alice')).accountId);
  const title = 'The navigator in the final chapter';
  const thread = await publishCharacterThread(stack, realmId, catalogue.character.id, title);
  return {
    ...catalogue,
    adoption,
    realmId,
    thread,
    discussionPath: `${catalogue.character.path}/discussion?realm=${realmId}`,
  };
}

export async function publishCharacterThread(
  stack: NativeWebStack,
  realmId: string,
  characterId: string,
  title: string,
) {
  const { thread } = await checked<{ thread: Thread }>(
    stack.kernel(
      '/v1/threads',
      {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({
          placeId: realmId,
          subjectIds: [characterId],
          title,
          body: fromPlainText('Which route does Mara take?'),
          licence,
          visibility: 'published',
        }),
      },
      'alice',
    ),
    'publish Character discussion',
    201,
  );
  expect(thread.title).toBe(title);
  return thread;
}

export async function reply(stack: NativeWebStack, threadId: string, text: string, parentId?: string) {
  const { post } = await checked<{ post: Post }>(
    stack.kernel(
      `/v1/threads/${threadId}/posts`,
      {
        method: 'POST',
        headers: headers(),
        body: JSON.stringify({ parentId, body: fromPlainText(text), licence, subjectIds: [] }),
      },
      'alice',
    ),
    'publish reply',
    201,
  );
  expect(post.threadId).toBe(threadId);
  if (parentId) expect(post.parentId).toBe(parentId);
  return post;
}

/** Select the same 20-reply window shape with different amounts of earlier history. */
export async function seedReplyWindow(stack: NativeWebStack, thread: Thread, previous: number) {
  const parentText = `Chart note ${previous}: the inner channel is closed.`;
  const targetText = `Route ${previous}: Mara takes the outer channel.`;
  const parent = await reply(stack, thread.id, parentText);
  for (let index = 0; index < previous; index++) await reply(stack, thread.id, `Earlier tide report ${index}`);
  const target = await reply(stack, thread.id, targetText, parent.id);
  const expected = [target.id];
  const forecast = (hour: number) => `Forecast after route ${previous}, hour ${hour}`;
  for (let index = 0; index < 20; index++) {
    const post = await reply(stack, thread.id, forecast(index + 1));
    expected.push(post.id);
  }
  const path = threadLocation('en', thread, undefined, target.id);
  return { parent, parentText, target, targetText, nextText: forecast(20), expected, path };
}
