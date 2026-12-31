import { changeReadNext, readNextHeader, ReadNextError } from '@rezics/client/read-next';
import {
  ChoiceSourceError,
  parseSeriesProposal,
  reviewSeries,
  selectedSubject,
  seriesEvidenceDigest,
  seriesOrderCursor,
  SeriesProposalSchema,
} from '@rezics/client/series-review';
import { createServerFn } from '@tanstack/react-start';
import { getRequest, setResponseHeader } from '@tanstack/react-start/server';
import { env } from 'cloudflare:workers';
import { Type as t } from 'typebox';
import { Value } from 'typebox/value';
import { kernelClient, requestLocale, type SessionEnv } from '../../kernel/client';
import { prepareExpectedReader } from '../../session/expected-reader';
import { isPlatformClosedError } from '../../session/reading-policy';
import { admitsCollectionOperation, readCollectionViewerActions } from '../collections/collection-records';
import type { Check, Receipt } from './contract';

const closed = { additionalProperties: false };
const id = t.String({ pattern: '^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$' });
const scope = { viewer: id, proposal: SeriesProposalSchema, cursor: t.Optional(seriesOrderCursor) };
const check = t.Object({ ...scope, includeQueue: t.Boolean() }, closed);
const add = t.Object(
  {
    ...scope,
    idempotencyKey: id,
    proof: t.String({ pattern: '^[0-9a-f]{64}$' }),
    queue: t.Union([
      t.Object({ collectionId: t.Null(), revision: t.Literal(0) }, closed),
      t.Object({ collectionId: id, revision: t.Integer({ minimum: 1, maximum: 2147483647 }) }, closed),
    ]),
  },
  closed,
);

async function prepare(accountId: string) {
  setResponseHeader('cache-control', 'private, no-store');
  const request = getRequest();
  const authorization = await prepareExpectedReader(request, env as Partial<SessionEnv>, {
    expectedReader: accountId,
    expectedCredential: request.headers.get('x-csrf-token') ?? '',
  });
  if (!authorization) throw new Error('Library reader changed');
  const language = requestLocale(request) ?? 'en';
  const client = kernelClient(language, authorization);
  const viewer = { accountId, authorization, signal: request.signal };
  async function destination() {
    const queue = await readNextHeader(client, viewer);
    if (!queue.collectionId) return queue;
    const actions = await readCollectionViewerActions(client, queue.collectionId, authorization);
    return admitsCollectionOperation(actions, 'collection:update', 'collection_member.create') ? queue : null;
  }
  return { client, viewer, language, destination };
}

export const checkSeriesProposal = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => {
    if (!Value.Check(check, input)) throw new Error('Invalid series selection');
    return { ...input, proposal: parseSeriesProposal(input.proposal) };
  })
  .handler(async ({ data }): Promise<Check> => {
    const { client, viewer, language, destination } = await prepare(data.viewer);
    const review = await reviewSeries(client, data.proposal, language, {
      accountId: viewer.accountId,
      signal: viewer.signal,
      ...(data.cursor && { cursor: data.cursor }),
    }).catch((error: unknown) => {
      if (!(error instanceof ChoiceSourceError)) throw error;
      if (error.status === 404 || error.status === 409 || (data.cursor && [400, 410, 422].includes(error.status)))
        return { kind: 'changed' } as const;
      return { kind: 'unavailable', ...(error.retryAfterSeconds && { wait: error.retryAfterSeconds }) } as const;
    });
    if ('kind' in review) return review;
    const rows = await Promise.all(
      review.rows.map(async (row) => ({
        ...row,
        proof: await seriesEvidenceDigest(row),
        ...(data.cursor && { cursor: data.cursor }),
      })),
    );
    const queue =
      data.includeQueue && rows.length
        ? await destination().catch((error: unknown) => {
            if (isPlatformClosedError(error) || (error instanceof ReadNextError && error.status === 401)) throw error;
            return null;
          })
        : null;
    return { ...review, rows, queue };
  });

export const addSeriesChoice = createServerFn({ method: 'POST', strict: false })
  .validator((input: unknown) => {
    if (!Value.Check(add, input) || input.proposal.items.length !== 1) throw new Error('Select one series entry');
    return input;
  })
  .handler(async ({ data }): Promise<Receipt> => {
    const { client, viewer, language, destination } = await prepare(data.viewer);
    let sent = false;
    try {
      const current = await destination();
      if (!current || (data.queue.collectionId && current.collectionId !== data.queue.collectionId))
        return { kind: 'changed' };
      const {
        rows: [row],
      } = await reviewSeries(client, data.proposal, language, {
        accountId: viewer.accountId,
        signal: viewer.signal,
        ...(data.cursor && { cursor: data.cursor }),
      });
      if (!row || (await seriesEvidenceDigest(row)) !== data.proof) return { kind: 'changed' };
      // A previous attempt may already have advanced the queue. Native receipt lookup precedes CAS.
      sent = true;
      const queue = await changeReadNext(client, viewer, {
        action: 'add',
        subjectId: selectedSubject(row.item),
        revision: data.queue.revision,
        idempotencyKey: data.idempotencyKey,
      });
      return { kind: 'saved', queue };
    } catch (error) {
      if (isPlatformClosedError(error)) throw error;
      if (
        !sent ||
        error instanceof ChoiceSourceError ||
        (error instanceof ReadNextError && [400, 401, 403, 404, 409, 412, 422].includes(error.status))
      )
        return { kind: 'changed' };
      return { kind: 'unknown' };
    }
  });
