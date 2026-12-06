import { afterAll, beforeAll, expect, setDefaultTimeout, spyOn, test } from 'bun:test';
import { bundledRelease } from '@rezics/definitions/bundled';
import { documentText, fromPlainText, serializeDocument } from '@rezics/document';
import { revisePost } from '../../src/content/commands.ts';
import { MAX_DOCUMENT_BYTES } from '../../src/content/document-limits.ts';
import { restrictPostRevision } from '../../src/content/moderation.ts';
import readChain from '../../src/content/read-chain.sql';
import * as revisionPages from '../../src/content/revision-pages.ts';
import { setupContent } from '../../src/content/setup.ts';
import { SESSION_HEADER } from '../../src/http/request.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { installIdentityEpochBootstrap } from '../../src/semantic/identity-epoch-bootstrap-install.ts';
import { decodeCursor } from '../../src/tokens/cursor.ts';
import {
  createNativeContentSystemWithWriteRateOverrides,
  nativeGrantor,
  type NativeContentSystem,
} from './support/native-system.ts';
import { observeSql } from './support/sql-observer.ts';

setDefaultTimeout(180_000);
let system: NativeContentSystem;
beforeAll(async () => {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated Kernel template');
  system = await createNativeContentSystemWithWriteRateOverrides(
    { databaseUrl },
    JSON.stringify({ 'new-account': { write: { maximum: 1000, seconds: 3600 } } }),
  );
  const identity = await installIdentityEpochBootstrap(system.database.pool);
  expect(identity.mode).toBe('absence');
  await bootstrapRelease(system.database.pool, bundledRelease);
  await setupContent(system.database.pool);
});
afterAll(async () => system?.close());

type PostIdentity = { id: string; revisionId: string };

async function write<T>(path: string, body: unknown, status: number, ifMatch?: string): Promise<T> {
  const response = await system.kernel.handle(
    new Request(`https://content.test${path}`, {
      method: 'POST',
      headers: {
        authorization: `Bearer ${system.actors.author.bearer}`,
        'content-type': 'application/json',
        'idempotency-key': JSON.stringify(crypto.randomUUID()),
        ...(ifMatch === undefined ? {} : { 'if-match': JSON.stringify(ifMatch) }),
      },
      body: JSON.stringify(body),
    }),
  );
  const text = await response.text();
  expect(response.status, text).toBe(status);
  return JSON.parse(text) as T;
}

async function fixture() {
  const { thread } = await write<{ thread: { id: string } }>(
    '/v1/threads',
    {
      title: 'History fixture discussion',
      body: fromPlainText('Conversation opening'),
      placeId: GLOBAL_CONTEXT,
      visibility: 'published',
      licence: 'MIT',
    },
    201,
  );
  const { post } = await write<{ post: PostIdentity }>(
    `/v1/threads/${thread.id}/posts`,
    {
      body: fromPlainText('First revision'),
      licence: 'MIT',
    },
    201,
  );
  const path = `/v1/posts/${post.id}/revisions`;
  let head = post.revisionId;
  return {
    thread,
    post,
    path,
    async edit(body: string) {
      const { post: revised } = await write<{ post: PostIdentity }>(path, { body: fromPlainText(body) }, 200, head);
      head = revised.revisionId;
      return head;
    },
  };
}

async function read(path: string, persona: 'anonymous' | 'author' = 'anonymous') {
  const actor = persona === 'anonymous' ? null : system.actors[persona];
  return system.kernel.handle(
    new Request(`https://content.test${path}`, {
      headers: actor ? { authorization: `Bearer ${actor.bearer}` } : {},
    }),
  );
}
async function page(path: string) {
  const response = await read(path);
  expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('private, no-store');
  expect(response.headers.get(SESSION_HEADER)).toBeTruthy();
  return response.json();
}

async function readAcrossSelection(path: string, change: () => Promise<unknown>) {
  const reached = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const select = revisionPages.pageRevisionCandidates;
  const observation = spyOn(revisionPages, 'pageRevisionCandidates').mockImplementationOnce(async (...args) => {
    const selected = await select(...args);
    reached.resolve();
    await release.promise;
    return selected;
  });
  const pending = read(path);
  try {
    await Promise.race([
      reached.promise,
      pending.then((response) => {
        throw new Error(`History missed native selection (${response.status})`);
      }),
    ]);
    // Use a separate request and checkout outside the held read's native context.
    await change();
    release.resolve();
    return await pending;
  } finally {
    release.resolve();
    await pending.catch(() => {});
    observation.mockRestore();
  }
}

test('mounted History cuts at the admitted body budget and preserves the raw continuation', async () => {
  const { thread, post, path } = await fixture();
  const { pool } = system.database;
  const dependencies = { pool, access: system.access, routeKey: system.routeKey, clock: () => new Date() };
  const command = () => ({
    idempotencyKey: crypto.randomUUID(),
    requestId: crypto.randomUUID(),
    deadline: Date.now() + 30_000,
  });
  const revise = async (text: string) =>
    (
      await revisePost(
        dependencies,
        system.actors.author.actor,
        {
          threadId: thread.id,
          itemId: post.id,
          body: fromPlainText(text),
        },
        command(),
      )
    ).value.revisionId;
  const large = await revise('a'.repeat((MAX_DOCUMENT_BYTES * 3) / 4));
  const hidden = await revise('b'.repeat((MAX_DOCUMENT_BYTES * 3) / 4));
  const bodyOverhead = Buffer.byteLength(serializeDocument(fromPlainText('c'))) - 1;
  const maximum = await revise('c'.repeat(MAX_DOCUMENT_BYTES - bodyOverhead));
  const tail = await revise('Continuation after the maximum body');
  const head = await revise('Current head');
  await restrictPostRevision(
    dependencies,
    nativeGrantor(system).actor,
    {
      postId: post.id,
      revisionId: hidden,
      mode: 'hard',
      reason: 'Keep the historical body concealed',
    },
    command(),
  );

  const observer = observeSql(pool);
  const bodyProbes = () =>
    observer.records
      .filter(
        ({ statement, parameters }) =>
          statement === readChain.sql && parameters[readChain.params.indexOf('include_body')],
      )
      .map(({ parameters }) => parameters[readChain.params.indexOf('id')]);
  try {
    const first = await page(`${path}?limit=100`);
    expect(first.revisions.map((entry: { revisionId: string }) => entry.revisionId)).toEqual([post.revisionId, large]);
    const firstBodyBytes = first.revisions.reduce(
      (bytes: number, entry: { body: Parameters<typeof serializeDocument>[0] }) =>
        bytes + Buffer.byteLength(serializeDocument(entry.body)),
      0,
    );
    expect(firstBodyBytes).toBeLessThan(MAX_DOCUMENT_BYTES);
    expect(bodyProbes().filter((id) => id === maximum)).toHaveLength(3);
    expect(bodyProbes()).not.toContain(hidden);
    expect(bodyProbes()).not.toContain(tail);
    const decoded = decodeCursor(
      system.tokenKeys,
      {
        operation: 'content.revisions',
        parameters: { threadId: thread.id, postId: post.id, viewer: null },
      },
      first.next,
    );
    expect(decoded.ok && decoded.after[1]).toBe(hidden);

    const second = await page(`${path}?limit=100&cursor=${encodeURIComponent(first.next)}`);
    expect(second.revisions.map((entry: { revisionId: string }) => entry.revisionId)).toEqual([maximum]);
    expect(Buffer.byteLength(serializeDocument(second.revisions[0].body))).toBe(MAX_DOCUMENT_BYTES);
    expect(bodyProbes()).not.toContain(tail);
    expect((await read(`${path}?cursor=${encodeURIComponent(second.next)}`, 'author')).status).toBe(400);

    const final = await page(`${path}?limit=100&cursor=${encodeURIComponent(second.next)}`);
    expect(final.revisions.map((entry: { revisionId: string }) => entry.revisionId)).toEqual([tail, head]);
    expect(final.next).toBeNull();
  } finally {
    await observer.close();
  }
});

test('a changed source withholds all selected bodies and same-cursor retry retains exact keys', async () => {
  const { path, edit } = await fixture();
  const secondId = await edit('Second revision');
  const first = await page(`${path}?limit=1`);
  const nextPath = `${path}?limit=1&cursor=${encodeURIComponent(first.next)}`;
  const response = await readAcrossSelection(nextPath, () => edit('Changed during selection'));
  expect(response.status).toBe(404);
  expect(response.headers.get(SESSION_HEADER)).toBeNull();
  expect(await response.text()).not.toContain('Second revision');
  const retry = await page(nextPath);
  expect(retry.revisions[0].revisionId).toBe(secondId);
  expect(documentText(retry.revisions[0].body)).toBe('Second revision');
});
