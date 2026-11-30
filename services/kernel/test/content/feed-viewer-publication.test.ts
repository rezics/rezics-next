import { expect, mock, test } from 'bun:test';
import type { Pool } from 'pg';
import { AccessUnavailableError } from '../../src/access/unavailable.ts';
import type { FeedItem } from '../../src/content/feed-contract.ts';
import type { FeedEnrichmentPorts } from '../../src/content/feed-enrichment-ports.ts';
import { prepareFeedViewerPersonalActions } from '../../src/content/feed-viewer.ts';
import type { ViewerPersonalActionsPage } from '../../src/library/viewer-personal-actions.ts';
import { STANDARD_QUESTION_ID } from '../../src/rating/standard-question.ts';
import { routeOf } from '../../src/route/route.ts';

test('Home skips final Subject reads when no viewer action row can be disclosed', async () => {
  const id = '00000000-0000-7000-8000-000000000002';
  const deadline = new AccessUnavailableError('deadline');
  const current = mock(async () => {
    throw deadline;
  });
  const summary = { id, type: 'schema:Book', types: ['schema:Book'], label: null, creativeWork: true, cover: null };
  const item: FeedItem = {
    id: 'book',
    source: 'discovery',
    occurredAt: null,
    key: { owner: 'semantic', kind: 'schema:Book', route: routeOf(id)!, id },
    destination: { kind: 'subject', id, title: null },
    summary,
  };
  const observed: FeedEnrichmentPorts = {
    readSubjectSummaries: unexpectedIO,
    readVisibleRatingQuestion: unexpectedIO,
    standardQuestionId: STANDARD_QUESTION_ID,
    readSubjectSummaryObservation: async () => ({
      summaries: new Map([[id, summary]]),
      covers: new Map(),
      components: [],
      current,
    }),
  };
  function unexpectedIO(): never {
    throw new Error('Unexpected native read');
  }
  const prepare = (result: ViewerPersonalActionsPage) =>
    prepareFeedViewerPersonalActions(
      {
        pool: { query: unexpectedIO, connect: unexpectedIO } as unknown as Pool,
        routeKey: new Uint8Array(32),
        access: { authenticate: unexpectedIO, prepare: unexpectedIO, authorize: unexpectedIO },
        viewerPersonalActions: async () => result,
      },
      observed,
      { kind: 'account', accountId: id, clientId: 'home', scopes: [], requestedBy: null, authnEpoch: 0 },
      [item],
      Date.now() + 2_000,
      ['en'],
    );

  const unavailable = { state: 'unavailable', reason: 'response_limit', retryable: false } as const;
  expect(await (await prepare(unavailable))([item])).toBe(unavailable);
  const publish = await prepare({
    state: 'current',
    question: null,
    rows: [
      {
        rowKey: item.id,
        subjectId: id,
        entry: { state: 'absent' },
        vote: { state: 'absent', questionId: STANDARD_QUESTION_ID, questionRevision: 1 },
        actions: { state: 'current', allowed: [] },
      },
    ],
  });
  expect(await publish([])).toEqual({ state: 'current', question: null, rows: [] });
  expect(current).toHaveBeenCalledTimes(0);
  await expect(publish([item])).rejects.toBe(deadline);
  expect(current).toHaveBeenCalledTimes(1);
});
