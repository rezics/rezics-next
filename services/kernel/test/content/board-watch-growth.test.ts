import { testRouteKey } from '../support/test-kernel.ts';
import { expect, test } from 'bun:test';
import { processBoardWatchNoticePage, BOARD_WATCH_RECIPIENT_BUDGET } from '../../src/content/board-watch-notices.ts';
import { createContentWorkAccess } from '../../src/content/register.ts';
import { eraseAccountNoticesPage } from '../../src/content/notices.ts';
import { newId, routeOf } from '../../src/route/route.ts';
import type { CloudEvent } from '../../src/events/log.ts';
import { assertGrowthAccessPaths, checkGrowth } from '../support/growth.ts';
import { replyNoticeFixture } from './support/reply-notice-fixture.ts';
import {
  captureWatchAccess,
  interceptThreadSnapshot,
  watchPageByteEvidence,
} from './support/watch-management-fixture.ts';

test('watch management and delivery stay bounded across unrelated, selected, source and authority histories', async () => {
  // Keep large list and delivery pages in separate captures under the fixed native-plan budget.
  for (const step of [
    'publication-state',
    'publication-list',
    'thread-list',
    'remove',
    'cold-thread-retry',
    'opening',
    'erase',
  ]) {
    const f = await replyNoticeFixture();
    const accessCounts = captureWatchAccess(f.accounts.access);
    try {
      const owner = f.accounts.actor;
      const ownerRoute = routeOf(owner)!;
      const openingFixtureRecipientCount = BOARD_WATCH_RECIPIENT_BUDGET - 3;
      const openingRecipients =
        step === 'opening' ? Array.from({ length: openingFixtureRecipientCount }, () => newId(0x7654)) : [];
      const openingWatchIds = Array.from({ length: openingRecipients.length }, () => newId(0x7654));
      const erasing = newId(0x7655);
      const boardPath = `/v1/publication-places/${f.placeId}/watch?kind=discussion`;
      for (const account of [owner, f.accounts.principal, f.accounts.recipient])
        expect((await f.call(account, 'PUT', boardPath, { watching: true, expectedRevision: 0 })).status).toBe(200);
      expect(
        (
          await f.call(f.accounts.principal, 'PATCH', `/v1/accounts/${f.accounts.principal}/preferences`, {
            expectedVersion: 0,
            notifications: { publication_activity: false },
          })
        ).status,
      ).toBe(200);
      const watched = await f.thread();
      expect((await f.call(owner, 'PUT', `/v1/threads/${watched.id}/watch`)).status).toBe(204);
      const missingBoards = [newId(0x7865), newId(0x7865)];
      const missingBoardWatchIds = missingBoards.map(() => newId(ownerRoute));
      await f.db.admin.query(
        `INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at)
         SELECT $1,$2,board,watch,true,1,clock_timestamp()+ordinal*interval '1 day'
         FROM unnest($3::uuid[],$4::uuid[]) WITH ORDINALITY n(board,watch,ordinal)`,
        [ownerRoute, owner, missingBoards, missingBoardWatchIds],
      );
      const missingThreads = [newId(0x7865), newId(0x7865)];
      const missingThreadWatchIds = missingThreads.map(() => newId(ownerRoute));
      await f.db.admin.query(
        `INSERT INTO content.thread_watch(route,watcher_account_id,thread_id,watch_id,created_at)
         SELECT $1,$2,thread,watch,clock_timestamp()+ordinal*interval '1 day'
         FROM unnest($3::uuid[],$4::uuid[]) WITH ORDINALITY n(thread,watch,ordinal)`,
        [ownerRoute, owner, missingThreads, missingThreadWatchIds],
      );
      const retryReader = f.accounts.principal;
      let retryTarget: string | undefined;
      let retryTargetPostId: string | undefined;
      let unrelatedSourceThreadId: string | undefined;
      let unrelatedSourcePostId: string | undefined;
      let retryCursor = '';
      if (step === 'cold-thread-retry') {
        const first = await f.thread();
        const later = await f.thread();
        retryTarget = later.id;
        retryTargetPostId = later.firstPost.id;
        for (const thread of [first, later])
          expect((await f.call(retryReader, 'PUT', `/v1/threads/${thread.id}/watch`)).status).toBe(204);
        await f.db.admin.query(
          `UPDATE content.thread_watch SET created_at=CASE thread_id WHEN $1 THEN '2026-11-01T00:00:00Z'::timestamptz
             ELSE '2026-11-02T00:00:00Z'::timestamptz END
           WHERE watcher_account_id=$2 AND thread_id=ANY($3::uuid[])`,
          [first.id, retryReader, [first.id, later.id]],
        );
      }
      if (step === 'thread-list') {
        const unrelatedSource = await f.thread();
        unrelatedSourceThreadId = unrelatedSource.id;
        unrelatedSourcePostId = unrelatedSource.firstPost.id;
      }
      const access = createContentWorkAccess(() => new Date(), f.db.pool);
      let source: CloudEvent;
      const commandKey = crypto.randomUUID();
      const removeKeys = { publication: crypto.randomUUID(), thread: crypto.randomUUID() };
      const hidden: Partial<Record<'publication' | 'thread', { id: string; revision: number }>> = {};
      async function prepare() {
        if (step === 'remove') {
          hidden.publication = { id: missingBoardWatchIds[0]!, revision: 1 };
          hidden.thread = { id: missingThreadWatchIds[0]!, revision: 1 };
        }
        if (step === 'cold-thread-retry') {
          const first = await f.call(retryReader, 'GET', `/v1/accounts/${retryReader}/watches?kind=thread&limit=1`);
          expect(first.status).toBe(200);
          expect(first.value.next).toBeString();
          retryCursor = first.value.next as string;
        }
        if (step === 'opening' && source)
          await f.db.admin.query('DELETE FROM content.publication_watch_notice_work WHERE route=$1 AND post_id=$2', [
            routeOf((source.data as { itemId: string }).itemId),
            (source.data as { itemId: string }).itemId,
          ]);
      }
      async function operation() {
        accessCounts.reset();
        let pageBytes = { materializedDtoBytes: 0, retainedItemBytes: 0, serializedUtf8Bytes: 0 };
        let recipientCandidates = 0;
        let erasedSubscriptions = 0;
        if (step === 'publication-state') {
          expect((await f.call(owner, 'GET', boardPath)).value.viewer).toMatchObject({ watching: true, revision: 1 });
          for (let retry = 0; retry < 2; retry++)
            expect(
              (await f.call(owner, 'PUT', boardPath, { watching: true, expectedRevision: 1 }, commandKey)).status,
            ).toBe(200);
        }
        if (step.endsWith('-list')) {
          const kind = step.split('-')[0];
          const result = await f.call(owner, 'GET', `/v1/accounts/${owner}/watches?kind=${kind}&limit=2`);
          expect(result.status).toBe(200);
          expect(result.value.items.map((item: { state: string }) => item.state)).toEqual(['available', 'unavailable']);
          expect(result.value.next).toBeString();
          pageBytes = watchPageByteEvidence(result.value);
          expect(accessCounts.snapshot().preparations).toBeGreaterThan(0);
          expect(accessCounts.snapshot().evaluations).toBeGreaterThan(0);
        }
        if (step === 'remove') {
          for (const kind of ['publication', 'thread'] as const) {
            const item = hidden[kind]!;
            const key = removeKeys[kind];
            for (let retry = 0; retry < 2; retry++)
              expect(
                (
                  await f.call(
                    owner,
                    'DELETE',
                    `/v1/accounts/${owner}/watches/${item.id}?kind=${kind}`,
                    { expectedRevision: item.revision },
                    key,
                  )
                ).status,
              ).toBe(200);
          }
        }
        if (step === 'cold-thread-retry') {
          const retryPath = `/v1/accounts/${retryReader}/watches?kind=thread&limit=1&cursor=${encodeURIComponent(retryCursor)}`;
          const gate = interceptThreadSnapshot(f.db.pool, retryTarget!, 'fail');
          try {
            const pending = f.call(retryReader, 'GET', retryPath);
            await gate.reached;
            expect((await pending).status).toBe(503);
          } finally {
            gate.restore();
          }
          const retry = await f.call(retryReader, 'GET', retryPath);
          expect(retry.status).toBe(200);
          expect(retry.value.items.map((item: { state: string }) => item.state)).toEqual(['available']);
          expect(retry.value.next).toBeNull();
          pageBytes = watchPageByteEvidence(retry.value);
          expect(accessCounts.snapshot().preparations).toBeGreaterThan(0);
          expect(accessCounts.snapshot().evaluations).toBeGreaterThan(0);
        }
        if (step === 'opening') {
          const page = await processBoardWatchNoticePage(f.db.pool, access, source!, testRouteKey());
          expect(page).toEqual({ done: false, scanned: BOARD_WATCH_RECIPIENT_BUDGET });
          recipientCandidates = page.scanned;
        }
        if (step === 'erase') {
          const erased = await eraseAccountNoticesPage(
            { pool: f.db.pool },
            erasing,
            JSON.stringify({
              version: 1,
              accountId: erasing,
              stage: 'board-watches',
              noticeAfter: null,
              finalizationAfter: null,
            }),
          );
          expect(erased).toMatchObject({ found: 50, pending: 1, next: expect.any(String) });
          erasedSubscriptions = erased.found;
        }
        return {
          recipientCandidates,
          residentRecipients: recipientCandidates,
          erasedSubscriptions,
          accessPreparations: accessCounts.snapshot().preparations,
          accessEvaluations: accessCounts.snapshot().evaluations,
          ...pageBytes,
          registeredRunnerPhases: 0,
        };
      }
      const report = await checkGrowth(f.db, {
        name: `native watch management and opening delivery: ${step}`,
        scales: [256, 1024, 4096],
        bounds: { rows: 'constant', blocks: 'logarithmic', statements: 'constant' },
        byteBounds: { requestBytes: 'constant', responseBytes: 'constant' },
        repetitions: 1,
        warmups: 1,
        counted: {
          read: (value) =>
            value as {
              recipientCandidates: number;
              residentRecipients: number;
              erasedSubscriptions: number;
              accessPreparations: number;
              accessEvaluations: number;
              materializedDtoBytes: number;
              retainedItemBytes: number;
              serializedUtf8Bytes: number;
              registeredRunnerPhases: number;
            },
          limits: {
            recipientCandidates: BOARD_WATCH_RECIPIENT_BUDGET,
            residentRecipients: BOARD_WATCH_RECIPIENT_BUDGET,
            erasedSubscriptions: 50,
            accessPreparations: 4096,
            accessEvaluations: 4096,
            materializedDtoBytes: 65_536,
            retainedItemBytes: 65_536,
            serializedUtf8Bytes: 65_536,
            registeredRunnerPhases: 0,
          },
          bounds: {
            recipientCandidates: 'constant',
            residentRecipients: 'constant',
            erasedSubscriptions: 'constant',
            accessPreparations: 'constant',
            accessEvaluations: 'constant',
            materializedDtoBytes: 'constant',
            retainedItemBytes: 'constant',
            serializedUtf8Bytes: 'constant',
            registeredRunnerPhases: 'constant',
          },
        },
        async grow(db, scale, previous) {
          const count = scale - previous;
          const resources = Array.from({ length: count }, () => newId(0x7865));
          const oldCreatedAt = "'2000-01-01T00:00:00Z'::timestamptz";
          const afterSelectedCreatedAt = "clock_timestamp()+interval '100 years'";
          const identityCreatedAt = step === 'cold-thread-retry' ? oldCreatedAt : afterSelectedCreatedAt;
          const identityKinds: readonly ('publication' | 'thread')[] =
            step === 'publication-list'
              ? ['publication']
              : step === 'thread-list' || step === 'cold-thread-retry'
                ? ['thread']
                : step === 'remove'
                  ? ['publication', 'thread']
                  : [];
          for (const identityKind of identityKinds) {
            const selectedAccount = step === 'cold-thread-retry' ? retryReader : owner;
            const unrelatedAccount = step === 'cold-thread-retry' ? owner : f.accounts.recipient;
            const selectedRoute = routeOf(selectedAccount)!;
            const unrelatedRoute = routeOf(unrelatedAccount)!;
            const selectedWatchIds = Array.from({ length: count }, () => newId(selectedRoute));
            const unrelatedWatchIds = Array.from({ length: count }, () => newId(unrelatedRoute));
            const growSelectedIdentity = step === 'remove';
            if (identityKind === 'publication') {
              const insertBoardHistory = `
                INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at)
                SELECT $1,$2,board,watch,true,1,${identityCreatedAt}
                FROM unnest($3::uuid[],$4::uuid[]) n(board,watch)`;
              if (growSelectedIdentity)
                await db.admin.query(insertBoardHistory, [selectedRoute, selectedAccount, resources, selectedWatchIds]);
              await db.admin.query(insertBoardHistory, [
                unrelatedRoute,
                unrelatedAccount,
                resources,
                unrelatedWatchIds,
              ]);
            } else {
              const insertThreadHistory = `
                INSERT INTO content.thread_watch(route,watcher_account_id,thread_id,watch_id,created_at)
                SELECT $1,$2,thread,watch,${identityCreatedAt}
                FROM unnest($3::uuid[],$4::uuid[]) n(thread,watch)`;
              if (growSelectedIdentity)
                await db.admin.query(insertThreadHistory, [
                  selectedRoute,
                  selectedAccount,
                  resources,
                  selectedWatchIds,
                ]);
              await db.admin.query(insertThreadHistory, [
                unrelatedRoute,
                unrelatedAccount,
                resources,
                unrelatedWatchIds,
              ]);
            }
          }
          if (step === 'opening') {
            const selectedCount = previous === 0 ? openingRecipients.length : 0;
            if (selectedCount > 0)
              await db.admin.query(
                `INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at)
                 SELECT $1,recipient,$2,watch,true,1,'2000-01-01T00:00:00Z'::timestamptz+history.ordinal*interval '1 microsecond'
                 FROM unnest($3::uuid[],$4::uuid[]) WITH ORDINALITY history(recipient,watch,ordinal)`,
                [0x7654, f.boardId, openingRecipients, openingWatchIds],
              );
            const unrelatedCount = count - selectedCount;
            if (unrelatedCount > 0) {
              const recipients = Array.from({ length: unrelatedCount }, () => newId(0x7654));
              const recipientWatches = Array.from({ length: unrelatedCount }, () => newId(0x7654));
              await db.admin.query(
                `WITH stored AS (
                 INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at,choice_ids)
                 SELECT $1,recipient,$2,watch,true,1,
                        CASE WHEN history.ordinal%2=0 THEN '1999-01-01T00:00:00Z'::timestamptz ELSE ${afterSelectedCreatedAt} END
                          + history.ordinal*interval '1 microsecond',
                        CASE WHEN history.ordinal%2=0 THEN ARRAY[$5::uuid] ELSE '{}'::uuid[] END
                 FROM unnest($3::uuid[],$4::uuid[]) WITH ORDINALITY history(recipient,watch,ordinal)
                 RETURNING *
                 )
                 INSERT INTO content.publication_watch_choice(route,watcher_account_id,board_id,watch_id,enrolled_at,choice_id)
                 SELECT route,watcher_account_id,board_id,watch_id,created_at,unnest(choice_ids) FROM stored`,
                [0x7654, f.boardId, recipients, recipientWatches, crypto.randomUUID()],
              );
            }
          }
          if (step === 'erase')
            await db.admin.query(
              `INSERT INTO content.publication_watch(route,watcher_account_id,board_id,watch_id,watching,revision,created_at)
               SELECT $1,$2,board,watch,false,2,${oldCreatedAt}
               FROM unnest($3::uuid[],$4::uuid[]) n(board,watch)`,
              [routeOf(erasing), erasing, resources, Array.from({ length: count }, () => newId(routeOf(erasing)!))],
            );
          const revisionPosts =
            step === 'thread-list'
              ? [watched.firstPost.id, unrelatedSourcePostId!]
              : step === 'cold-thread-retry'
                ? [retryTargetPostId!]
                : [];
          for (const postId of revisionPosts) {
            const revisionRoute = routeOf(postId)!;
            const historicalRevisions = Array.from({ length: count }, () => newId(revisionRoute));
            const historicalTransactions = historicalRevisions.map(() => newId(revisionRoute));
            await db.admin.query(
              `INSERT INTO content.revision(
                 route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,
                 availability,recorded_transaction_id,recorded_at,media_ids,vote_citation)
               SELECT source.route,source.thread_id,source.post_id,history.revision_id,source.body,source.body_sha256,
                      source.search_text,source.licence,source.subject_ids,source.board_id,source.availability,
                      history.transaction_id,source.recorded_at-history.ordinal*interval '1 second',
                      source.media_ids,source.vote_citation
               FROM (SELECT * FROM content.revision WHERE post_id=$1 ORDER BY recorded_at DESC LIMIT 1) source
               CROSS JOIN unnest($2::uuid[],$3::uuid[]) WITH ORDINALITY history(revision_id,transaction_id,ordinal)`,
              [postId, historicalRevisions, historicalTransactions],
            );
          }
          const authority =
            step === 'publication-list'
              ? [
                  { resourceId: f.boardId, route: routeOf(f.boardId)!, action: 'board:read', subject: owner },
                  {
                    resourceId: f.boardId,
                    route: routeOf(f.boardId)!,
                    action: 'board:read',
                    subject: f.accounts.recipient,
                  },
                ]
              : step === 'thread-list'
                ? [
                    { resourceId: watched.id, route: routeOf(watched.id)!, action: 'thread:read', subject: owner },
                    {
                      resourceId: unrelatedSourceThreadId!,
                      route: routeOf(unrelatedSourceThreadId!)!,
                      action: 'thread:read',
                      subject: f.accounts.recipient,
                    },
                  ]
                : step === 'cold-thread-retry'
                  ? [
                      {
                        resourceId: retryTarget!,
                        route: routeOf(retryTarget!)!,
                        action: 'thread:read',
                        subject: retryReader,
                      },
                    ]
                  : [];
          for (const { resourceId, route: grantRoute, action, subject } of authority) {
            const transactions = Array.from({ length: count }, () => newId(grantRoute));
            await db.admin.query(
              `UPDATE access.resource_grant SET valid=tstzrange(clock_timestamp() - interval '1 day',NULL,'[)')
               WHERE route=$1 AND resource_id=$2 AND subject_id=$3 AND action=$4 AND valid @> clock_timestamp()`,
              [grantRoute, resourceId, subject, action],
            );
            await db.admin.query(
              `INSERT INTO access.resource_grant(route,resource_id,subject_id,action,valid,transaction_id)
               SELECT $1,$2,$3,$4,
                      tstzrange('2000-01-01T00:00:00Z'::timestamptz - ($6 + ordinal)*interval '2 hours',
                                '2000-01-01T01:00:00Z'::timestamptz - ($6 + ordinal)*interval '2 hours','[)'),transaction_id
               FROM unnest($5::uuid[]) WITH ORDINALITY history(transaction_id,ordinal)`,
              [grantRoute, resourceId, subject, action, transactions, previous],
            );
          }
          if (step === 'opening' && previous === 0) {
            const thread = await f.thread();
            source = (await f.envelope(thread.firstPost.id)).events.find(Boolean)!;
          }
        },
        prepare,
        async warmup() {
          await prepare();
          return undefined;
        },
        operation,
      });
      expect(report.samples.map((sample) => sample.scale)).toEqual([256, 1024, 4096]);
      assertGrowthAccessPaths(report.name, report.samples, [
        'content.publication_watch',
        'content.publication_watch_choice',
        'content.thread_watch',
        'content.revision',
        'access.resource_grant',
      ]);
      expect(report.samples.every((sample) => sample.cost.controlStatements > 0)).toBe(true);
      expect(
        report.samples.every(
          ({ cost }) =>
            cost.statements > 0 &&
            cost.rows > 0 &&
            typeof cost.requestBytes === 'number' &&
            typeof cost.responseBytes === 'number' &&
            (cost.backgroundStatements ?? 0) === 0,
        ),
      ).toBe(true);
      expect(report.counted).toHaveProperty('accessPreparations');
      expect(report.counted).toHaveProperty('materializedDtoBytes');
      if (step === 'opening') {
        expect(
          (await f.notices((source!.data as { itemId: string }).itemId)).filter(
            (notice) => notice.kind === 'publication_activity',
          ),
        ).toMatchObject([{ recipient_id: owner }]);
        const progress = (
          await f.db.admin.query(
            `SELECT cursor_created_at IS NOT NULL AS advanced,done
      FROM content.publication_watch_notice_work WHERE post_id=$1`,
            [(source!.data as { itemId: string }).itemId],
          )
        ).rows;
        expect(progress).toEqual([{ advanced: true, done: false }]);
      }
    } finally {
      // standingFixture owns this setup table; the next native operation creates its own fixture.
      accessCounts.restore();
      await f.db.admin.query('DROP TABLE public.standing_resource');
      await f.close();
    }
  }
}, 1_800_000);
