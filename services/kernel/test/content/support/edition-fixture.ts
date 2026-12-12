import { expect } from 'bun:test';
import { createCurrentConsentReader } from '@rezics/auth/current-consent';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { randomUUID } from 'node:crypto';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import type { ContentEditionConsentReader } from '../../../src/content/edition-sale.ts';
import { createKernel, type Kernel } from '../../../src/http/kernel.ts';
import { bootstrapRelease, GLOBAL_CONTEXT } from '../../../src/semantic/definitions.ts';
import { routeOf } from '../../../src/route/route.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { seedGovernanceAuthority } from './disclosure-fixtures.ts';
import { createNativeContentSystem, type NativeContentSystem } from './native-system.ts';

export async function value<T>(response: Promise<Response>, status: number): Promise<T> {
  const result = await response;
  const text = await result.text();
  expect({ status: result.status, error: result.status === status ? null : text }).toEqual({ status, error: null });
  return JSON.parse(text) as T;
}

/** Give each suite its own kernel and close the native system even when seeding fails partway. */
export function editionFixtures() {
  let system: NativeContentSystem | undefined;
  let app: Kernel;

  async function close() {
    await system?.close();
    system = undefined;
  }

  async function wire(
    bearer: string,
    path: string,
    method = 'GET',
    body?: unknown,
    version?: string,
    key = randomUUID(),
    extra: Record<string, string> = {},
  ) {
    return app.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          authorization: `Bearer ${bearer}`,
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(key),
          ...(version ? { 'if-match': JSON.stringify(version) } : {}),
          ...extra,
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }

  async function fixture() {
    system = await createNativeContentSystem({ databaseUrl: process.env.DATABASE_URL! });
    const native = system;
    await bootstrapRelease(native.database.pool, bundledRelease);
    const consent = createCurrentConsentReader({ database: native.database.authPool });
    const readConsent: ContentEditionConsentReader = ({ actorAccountId, clientId }) =>
      consent.readCurrentConsent({ actorAccountId, clientId });
    async function currentActor(credential: typeof native.actors.author) {
      const actor = await native.access.authenticate(credential.bearer, {
        pool: native.database.pool,
        deadline: Date.now() + 10000,
      });
      if (actor.kind !== 'account' || actor.accountId !== credential.actor.accountId)
        throw new Error('Unexpected edition actor');
      return actor;
    }
    app = createKernel({
      pool: native.database.pool,
      routeKey: native.routeKey,
      tokens: native.tokenKeys,
      receiptKeys: testReceiptKeys(),
      access: native.access,
      writeRate: createWriteRateLimiter({ secret: 'native-edition-authorization-test-secret' }),
      content: { readConsent },
    });
    const author = native.actors.author;
    const buyer = native.actors.other;
    const token = author.bearer;
    const scheme = await value<{ subject: { id: string } }>(
      wire(token, '/v1/subjects', 'POST', {
        type: 'skos:ConceptScheme',
        labels: { en: 'Edition topics' },
      }),
      201,
    );
    const concept = await value<{ subject: { id: string } }>(
      wire(token, '/v1/subjects', 'POST', {
        type: 'skos:Concept',
        labels: { en: 'Edition source' },
        statements: {
          'skos:inScheme': [
            { property: { id: 'skos:inScheme' }, value: { type: 'value', content: scheme.subject.id } },
          ],
        },
      }),
      201,
    );
    const realm = await value<{ realm: { realmId: string; headRevisionId: string } }>(
      wire(token, '/v1/realms', 'POST', {
        title: 'Edition realm',
        visibility: 'public',
        contextId: GLOBAL_CONTEXT,
      }),
      201,
    );
    const body = fromPlainText('Exact authored edition snapshot');
    const created = await value<{
      thread: { id: string; firstPost: { id: string; revisionId: string; sha256: string } };
    }>(
      wire(token, '/v1/threads', 'POST', {
        title: 'Protected source',
        body,
        licence: 'CC0-1.0',
        subjectIds: [concept.subject.id],
        placeId: realm.realm.realmId,
        visibility: 'protected',
      }),
      201,
    );
    const thread = created.thread;
    const post = thread.firstPost;
    const route = routeOf(post.id)!;
    // Actual installed formula grants: the buyer can read the container, never the protected source post.
    await seedGovernanceAuthority(native.database.pool, route, thread.id, buyer.actor.accountId, ['thread:read']);
    const draft = await value<{ editionId: string; editionRevision: string }>(
      wire(token, '/v1/contentEditions', 'POST', {
        postId: post.id,
        revisionId: post.revisionId,
        targetSubjectId: concept.subject.id,
      }),
      201,
    );
    return {
      app,
      readConsent,
      currentActor,
      native,
      author,
      buyer,
      token,
      thread,
      post,
      route,
      draft,
      body,
      targetSubjectId: concept.subject.id,
      unassociatedSubjectId: scheme.subject.id,
    };
  }

  return { fixture, wire, close };
}
