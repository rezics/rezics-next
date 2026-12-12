import { expect } from 'bun:test';
import { createCurrentConsentReader } from '@rezics/auth/current-consent';
import { bundledRelease } from '@rezics/definitions/bundled';
import { fromPlainText } from '@rezics/document';
import { randomUUID } from 'node:crypto';
import type { ContentEditionConsentReader } from '../../../src/content/edition-sale.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { bootstrapRelease } from '../../../src/semantic/definitions.ts';
import { value } from '../../content/support/edition-fixture.ts';
import { createEditionSource } from '../../content/support/edition-source.ts';
import type { NativeContentSystem } from '../../content/support/native-system.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';

export type SaleRequests = Awaited<ReturnType<typeof createSaleKernel>>['wire'];

export async function createSaleKernel(
  system: Pick<NativeContentSystem, 'database' | 'routeKey' | 'tokenKeys' | 'access' | 'actors'>,
) {
  await bootstrapRelease(system.database.pool, bundledRelease);
  const consent = createCurrentConsentReader({ database: system.database.authPool });
  const readConsent: ContentEditionConsentReader = ({ actorAccountId, clientId }) =>
    consent.readCurrentConsent({ actorAccountId, clientId });
  const app = createKernel({
    pool: system.database.pool,
    routeKey: system.routeKey,
    tokens: system.tokenKeys,
    receiptKeys: testReceiptKeys(),
    access: system.access,
    content: { readConsent },
  });
  async function wire(
    path: string,
    method: 'GET' | 'POST' = 'GET',
    body?: unknown,
    bearer: string | null = system.actors.author.bearer,
    version?: string,
  ) {
    return app.handle(
      new Request(`https://content.test${path}`, {
        method,
        headers: {
          ...(bearer ? { authorization: `Bearer ${bearer}` } : {}),
          'content-type': 'application/json',
          'idempotency-key': JSON.stringify(randomUUID()),
          ...(version ? { 'if-match': JSON.stringify(version) } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      }),
    );
  }
  return { wire, readConsent };
}

export async function createSaleSource(wire: SaleRequests, visibility: 'protected' | 'published') {
  const { subjectId, placeId } = await createEditionSource(
    (path, body) => value(wire(path, 'POST', body), 201),
    'Native edition',
  );
  const { thread } = await value<{ thread: { id: string; firstPost: { id: string; revisionId: string } } }>(
    wire('/v1/threads', 'POST', {
      title: 'Native source',
      body: fromPlainText('Immutable sale revision'),
      licence: 'CC0-1.0',
      placeId,
      kind: 'discussion',
      subjectId,
      visibility,
    }),
    201,
  );
  expect(thread).toMatchObject({ placeId, visibility, firstPost: { subjectIds: [subjectId] } });
  const { id: postId, revisionId } = thread.firstPost;
  return {
    subjectId,
    threadId: thread.id,
    postId,
    // A new pair of acquisition offers needs a fresh edition of the same immutable revision.
    async publish() {
      const draft = await value<{ editionId: string; editionRevision: string }>(
        wire('/v1/contentEditions', 'POST', { postId, revisionId, targetSubjectId: subjectId }),
        201,
      );
      expect(draft.editionRevision).toBe('1');
      const published = await value(
        wire(`/v1/contentEditions/${draft.editionId}:publish`, 'POST', {}, undefined, draft.editionRevision),
        200,
      );
      expect(published).toEqual({ editionId: draft.editionId, editionRevision: '2' });
      return draft.editionId;
    },
  };
}
