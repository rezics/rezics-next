import { dispatchContentEffects } from './dispatch-content-effects.ts';
import { readTestRealmSubjectIdentityMappings } from '../realm-identity-reader.ts';
import { DBOS } from '@dbos-inc/dbos-sdk';
import { randomUUID } from 'node:crypto';
import { fromPlainText } from '@rezics/document';
import { threadTarget } from '../../../src/content/commands.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { encodeReceiptKey } from '../../../src/command/receipt-key.ts';
import { SESSION_HEADER } from '../../../src/http/request.ts';
import { createContentWorkModule } from '../../../src/content/register.ts';

const registerContent = createContentWorkModule({
  readIdentityMappings: readTestRealmSubjectIdentityMappings,
  fetch: (request) => fetch(request),
  now: () => Date.now(),
});
import { type Effect } from '../../../src/events/effects.ts';
import { effectWorkflowId } from '../../../src/events/effect-workflow-id.ts';
import { readBatch, type Envelope } from '../../../src/events/log.ts';
import { newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import { createWorkClient } from '../../../src/work/client.ts';
import { composeWork } from '../../../src/composition/work.ts';
import { openGrowthDatabase, type GrowthDatabase } from '../../support/growth.ts';
import { testReceiptKeys } from '../../support/receipt-keys.ts';
import { workerTestEnv } from '../../support/worker-env.ts';
import { registerNativeContentAccount } from './native-system.ts';
import { createReactionRelayBase } from '../reaction-relay-convergence-fixture.ts';
import { observeSql, type SqlBarrier } from './sql-observer.ts';
import { accountDeletionRuntime, deletePersona } from '../../support/account-deletion.ts';

type Person = Readonly<{ accountId: string; bearer: string }>;
type ThreadTarget = Awaited<ReturnType<Awaited<ReturnType<typeof createReactionRelayBase>>['createThread']>>;
type QueueRecord = Readonly<{
  boardId: string;
  threadId: string;
  postId: string;
  reportId: string;
  decisionId: string;
  appealId: string;
}>;
export type AppealHistoryAxis = 'unrelated-pending' | 'retained-history' | 'identity-history' | 'authority-history';
export type DecisionPageHistoryAxis =
  | 'unrelated-decisions'
  | 'target-decisions'
  | 'appeals'
  | 'identity-history'
  | 'authority-history';

const retentionTimestamp = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

/** A private native HTTP, Access and registered-Content runtime for appeal queue growth acceptance. */
export async function createGrowthAppealBoundariesFixture() {
  const base = await createReactionRelayBase();
  const system = base.system;
  const databaseUrl = system.database.pool.options.connectionString!;
  let db: GrowthDatabase | undefined;
  let client: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  let work: Awaited<ReturnType<typeof composeWork>> | undefined;
  let closed = false;

  try {
    db = await openGrowthDatabase(databaseUrl);
    const observer = observeSql(db.pool);
    const originalAuthenticate = system.access.authenticate;
    system.access.authenticate = (token, boundary) => originalAuthenticate(token, { ...boundary, pool: db!.pool });

    const app = createKernel({
      pool: db.pool,
      access: system.access,
      routeKey: system.routeKey,
      tokens: system.tokenKeys,
      receiptKeys: testReceiptKeys(),
      writeRate: createWriteRateLimiter({
        secret: randomUUID() + randomUUID(),
        overrides: JSON.stringify({ 'new-account': { write: { maximum: 100_000, seconds: 86400 } } }),
      }),
      ratePeer: () => '127.0.0.1',
    });

    const suffix = randomUUID().replaceAll('-', '');
    const registeredReviewer = await registerNativeContentAccount(system, {
      key: `appeal-boundary-${suffix}`,
      handle: `appealboundary${suffix.slice(0, 12)}`,
      email: `appealboundary-${suffix}@content.test`,
      password: 'ordinary native registration password',
    });
    const reviewerCredential = await system.auth.issue({
      accountId: registeredReviewer.accountId,
      clientId: system.auth.ordinaryClient.id,
      scopes: system.auth.ordinaryScopes,
    });

    const people = {
      author: { accountId: base.author.accountId, bearer: base.author.bearer },
      reporter: { accountId: base.other.accountId, bearer: base.other.bearer },
      decider: { accountId: system.actors.moderator.actor.accountId, bearer: system.actors.moderator.bearer },
      reviewer: { accountId: registeredReviewer.accountId, bearer: reviewerCredential.bearer },
    } satisfies Record<string, Person>;

    client = await createWorkClient(databaseUrl, db.pool);
    const registered: Effect[] = [];
    const runnerPhases: Array<{ effect: string; type: string; subject?: string | undefined }> = [];
    await DBOS.shutdown({ deregister: true });
    work = await composeWork(
      [
        {
          name: registerContent.name,
          register(context) {
            return registerContent.register({
              ...context,
              addEffects(effects) {
                registered.push(...effects);
                context.addEffects(
                  effects.map((effect) => ({
                    ...effect,
                    async run(event) {
                      runnerPhases.push({ effect: effect.name, type: event.type, subject: event.subject });
                      return effect.run(event);
                    },
                  })),
                );
              },
            });
          },
        },
      ],
      {
        databaseUrl,
        pool: db.pool,
        client,
        executorId: `appeal-boundaries-${suffix}`,
        env: workerTestEnv({
          CONTENT_TEST_COLLECTION_PARTITIONS: '0',
          KERNEL_ROUTE_KEY: Buffer.from(system.routeKey).toString('base64url'),
        }),
      },
    );
    await work.launch();

    async function call(
      method: string,
      path: string,
      options: {
        bearer?: string;
        key?: string;
        body?: unknown;
        session?: string;
      } = {},
    ) {
      const headers = new Headers();
      if (options.bearer) headers.set('authorization', `Bearer ${options.bearer}`);
      if (options.session) headers.set(SESSION_HEADER, options.session);
      if (options.key !== undefined) headers.set('idempotency-key', JSON.stringify(options.key));
      if (options.body !== undefined) headers.set('content-type', 'application/json');
      const response = await app.handle(
        new Request(`https://appeal-boundaries.test${path}`, {
          method,
          headers,
          ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
        }),
      );
      const text = await response.text();
      let body: Record<string, any> | null = null;
      if (text) {
        try {
          body = JSON.parse(text) as Record<string, any>;
        } catch {
          body = null;
        }
      }
      return { response, body, text };
    }

    async function command<T>(
      method: string,
      path: string,
      body: unknown,
      options: { bearer: string; key?: string; expectedStatus: number },
    ) {
      const key = options.key ?? randomUUID();
      const result = await call(method, path, { bearer: options.bearer, key, body });
      if (result.response.status !== options.expectedStatus)
        throw new Error(`${method} ${path}: ${result.response.status} ${result.text}`);
      return { body: result.body as T, key, response: result.response };
    }

    async function completeRegisteredCommand(
      principalId: string,
      key: string,
      kind = 'content.moderation:takedown',
    ): Promise<void> {
      const receipt = (
        await db!.admin.query<{ partition_no: number; epoch: number; position: string }>(
          `SELECT partition_no,epoch,position::text AS position
           FROM core.receipt
           WHERE principal_kind='account' AND principal_id=$1 AND idempotency_key=$2 AND command_kind=$3`,
          [principalId, encodeReceiptKey(testReceiptKeys(), kind, { kind: 'account', id: principalId }, key), kind],
        )
      ).rows[0];
      if (!receipt) throw new Error(`Missing committed receipt for registered Content command ${key}`);

      const position = BigInt(receipt.position);
      const consumer = `appeal_boundary_${randomUUID().replaceAll('-', '')}`;
      await db!.pool.query(
        `INSERT INTO core.consumer_checkpoint (partition_no,consumer,epoch,position)
         VALUES ($1,$2,$3,$4)`,
        [receipt.partition_no, consumer, receipt.epoch, (position - 1n).toString()],
      );
      const envelopes: Envelope[] = [];
      const result = await readBatch(db!.pool, {
        consumer,
        partition: receipt.partition_no,
        envelopes: 1,
        apply: async (batch) => {
          envelopes.push(...batch);
        },
      });
      const envelope = envelopes[0];
      if (result.status !== 'read' || !envelope || BigInt(envelope.position) !== position)
        throw new Error(`Could not read the committed Content envelope for receipt ${key}`);

      await dispatchContentEffects(db!.pool, work!.effects, [envelope]);
      let completed = 0;
      for (const [eventSeq, event] of envelope.events.entries()) {
        for (const effect of registered.filter((candidate) => candidate.types.includes(event.type))) {
          await client!.retrieveWorkflow(effectWorkflowId(envelope, eventSeq, effect.name)).getResult({
            pollingIntervalMs: 10,
          });
          completed++;
        }
      }
      if (completed === 0) throw new Error(`No registered Content effect completed for receipt ${key}`);
    }

    function routed(id: string): number {
      const route = routeOf(id);
      if (route === null) throw new TypeError(`Expected a routed resource id: ${id}`);
      return route;
    }

    // Keep today's grant after all expired pressure intervals. An unbounded lower end
    // would overlap the retained history and lose the latest-start permission lookup.
    const currentGrant = '[2025-01-01T00:00:00Z,)';
    async function grant(resourceId: string, subjectId: string, actions: readonly string[]): Promise<void> {
      await command(
        'POST',
        '/v1/grants',
        {
          resource: { route: routed(resourceId), id: resourceId },
          subject: { kind: 'account', id: subjectId },
          actions,
          valid: currentGrant,
        },
        { bearer: base.governance.bearer, expectedStatus: 201 },
      );
    }

    async function createDecision(target: ThreadTarget, targetKind: 'thread' | 'post' = 'thread') {
      const targetId = targetKind === 'post' ? target.postId : target.threadId;
      await grant(targetId, people.decider.accountId, ['moderation:takedown']);
      await grant(targetId, people.reviewer.accountId, ['moderation:takedown']);
      const result = await command(
        'POST',
        `/v1/${targetKind === 'post' ? 'posts' : 'threads'}/${targetId}:takeDown`,
        { reason: 'Policy violation' },
        { bearer: people.decider.bearer, expectedStatus: 200 },
      );
      await completeRegisteredCommand(people.decider.accountId, result.key);
      const decision = (
        await db!.admin.query<{ decision_id: string }>(
          `SELECT decision_id FROM content.moderation_decision
           WHERE route=$1 AND target_id=$2 ORDER BY security_revision DESC LIMIT 1`,
          [routed(targetId), targetId],
        )
      ).rows[0];
      if (!decision) throw new Error(`Takedown did not create a moderation decision for ${targetId}`);
      return {
        target,
        targetId,
        targetKind,
        decisionId: decision.decision_id,
        path: `/v1/moderation-decisions/${decision.decision_id}`,
      };
    }

    async function submitAppeal(
      boardId: string,
      target: ThreadTarget,
      deliver = true,
      targetKind: 'thread' | 'post' = 'thread',
    ): Promise<{
      record: QueueRecord;
      reportReceipt: Awaited<ReturnType<typeof call>>;
      appeal: Awaited<ReturnType<typeof call>>;
      appealReplay: Awaited<ReturnType<typeof call>>;
      authorDecision: Awaited<ReturnType<typeof call>>;
      appealKey: string;
    }> {
      const targetId = targetKind === 'post' ? target.postId : target.threadId;
      await grant(targetId, people.reporter.accountId, ['report:create']);
      const report = await command<{ reportId: string }>(
        'POST',
        '/v1/reports',
        { target: { kind: targetKind, id: targetId }, reason: 'spam' },
        { bearer: people.reporter.bearer, expectedStatus: 201 },
      );
      await completeRegisteredCommand(people.reporter.accountId, report.key, 'content.report.create');

      const { decisionId, path } = await createDecision(target, targetKind);
      const appeal = await command<{ id: string }>(
        'POST',
        `${path}:appeal`,
        { statement: 'Please reconsider' },
        { bearer: people.author.bearer, expectedStatus: 201 },
      );
      const appealReplay = await call('POST', `${path}:appeal`, {
        bearer: people.author.bearer,
        key: appeal.key,
        body: { statement: 'Please reconsider' },
      });
      if (appealReplay.response.status !== 201)
        throw new Error(`POST ${path}:appeal replay: ${appealReplay.response.status}`);
      if (deliver) await completeRegisteredCommand(people.author.accountId, appeal.key, 'content.appeal');

      const reportReceipt = await call('GET', `/v1/reports/${report.body.reportId}`, {
        bearer: people.reporter.bearer,
      });
      const authorDecision = await call('GET', path, {
        bearer: people.author.bearer,
      });
      return {
        record: {
          boardId,
          threadId: target.threadId,
          postId: target.postId,
          reportId: report.body.reportId,
          decisionId,
          appealId: appeal.body.id,
        },
        reportReceipt,
        appeal: { response: appeal.response, body: appeal.body, text: '' },
        appealReplay,
        authorDecision,
        appealKey: appeal.key,
      };
    }

    async function resolveAppeal(record: QueueRecord, outcome: 'uphold' | 'reverse' = 'uphold'): Promise<void> {
      const result = await command(
        'POST',
        `/v1/moderation-appeals/${record.appealId}:resolve`,
        { outcome, statement: 'Reviewed independently' },
        { bearer: people.reviewer.bearer, expectedStatus: 200 },
      );
      await completeRegisteredCommand(people.reviewer.accountId, result.key, 'content.resolve-appeal');
    }

    // Queue rows remain keyed by policy. HTTP and moderation authority use the owning Realm.
    const places = new Map([[base.mainBoardId, base.mainTarget.realmId]]);
    function queuePlace(boardId: string) {
      const placeId = places.get(boardId);
      if (!placeId) throw new Error(`Unknown appeal policy ${boardId}`);
      return placeId;
    }
    function appealPath(boardId: string, options: { limit?: string; cursor?: string; inspect?: string } = {}) {
      const query = new URLSearchParams({ kind: 'discussion', limit: '2', ...options });
      return `/v1/publication-places/${queuePlace(boardId)}/appeals?${query}`;
    }
    async function listAppeals(boardId: string, bearer: string, cursor?: string) {
      return call('GET', appealPath(boardId, cursor ? { cursor } : {}), { bearer });
    }
    function grantQueue(boardId: string) {
      return grant(queuePlace(boardId), people.reviewer.accountId, ['moderation:read_reports']);
    }
    function revokeQueue(boardId: string) {
      return revokeTargetModeration(queuePlace(boardId), people.reviewer.accountId, 'moderation:read_reports');
    }

    const authorityOffsets = new Map<string, number>();
    const decisionPageAuthorityOffsets = new Map<string, number>();
    const decisionPageDecisionIds = new Map<string, string[]>();
    async function seedHistory(
      database: GrowthDatabase,
      axis: AppealHistoryAxis,
      tag: string,
      scale: number,
      previous: number,
      pressureBoardId: string,
      pressureThreadId: string,
    ): Promise<void> {
      const targetRoute = routed(pressureThreadId);
      const boardRoute = routed(pressureBoardId);
      const statement = `growth-appeal-boundaries:${tag}`;
      if (axis === 'identity-history') {
        const ids = Array.from({ length: scale - previous }, () => newId(routed(people.author.accountId)));
        await database.admin.query(
          `INSERT INTO access.account (route,account_id,kind,state,display_name,biography,transaction_id)
           SELECT $1,id,'actor','pending',$3,'Private identity sentinel',$4 FROM unnest($2::uuid[]) AS a(id)`,
          [routed(people.author.accountId), ids, statement, randomUUID()],
        );
        return;
      }
      if (axis === 'authority-history') {
        if (!authorityOffsets.has(tag)) authorityOffsets.set(tag, authorityOffsets.size * 1_000_000);
        const offset = authorityOffsets.get(tag)!;
        // Expired intervals on the same resource and principal must not change current queue authority.
        await database.admin.query(
          `INSERT INTO access.resource_grant
           (route,resource_id,subject_id,action,valid,transaction_id)
           SELECT $1,$2,$3,'moderation:read_reports',
             tstzrange('2000-01-01'::timestamptz + n * interval '1 second',
                       '2000-01-01'::timestamptz + (n+1) * interval '1 second','[)'),$4
           FROM generate_series($5::integer,$6::integer) AS n`,
          [
            boardRoute,
            queuePlace(pressureBoardId),
            people.reviewer.accountId,
            randomUUID(),
            offset + previous,
            offset + scale - 1,
          ],
        );
        return;
      }
      const existing = (
        await database.admin.query<{ count: number }>(
          `SELECT count(*)::integer AS count FROM content.moderation_appeal
           WHERE route=$1 AND thread_id=$2 AND statement=$3`,
          [targetRoute, pressureThreadId, statement],
        )
      ).rows[0]!.count;
      if (existing !== previous) throw new Error(`${tag} history is ${existing}; expected prior scale ${previous}`);
      const missing = scale - existing;
      if (missing <= 0) return;

      const decisionIds = Array.from({ length: missing }, () => newId(targetRoute));
      const appealIds = Array.from({ length: missing }, () => newId(targetRoute));
      const maximum = (
        await database.admin.query<{ revision: number }>(
          `SELECT COALESCE(max(security_revision),0)::integer AS revision
           FROM content.moderation_decision WHERE route=$1 AND target_id=$2`,
          [targetRoute, pressureThreadId],
        )
      ).rows[0]!.revision;
      await database.admin.query(
        `INSERT INTO content.moderation_decision
         (route,decision_id,target_kind,target_id,action,statement,decider_account_id,security_revision,decided_at,prior_visibility)
         SELECT $1,decision_id,'thread',$3,'takedown','Growth decision',$4,ordinality+$5,$6,'published'
         FROM unnest($2::uuid[]) WITH ORDINALITY AS d(decision_id,ordinality)`,
        [targetRoute, decisionIds, pressureThreadId, people.decider.accountId, maximum, retentionTimestamp],
      );
      await database.admin.query(
        `INSERT INTO content.moderation_appeal
         (route,appeal_id,decision_id,appellant_account_id,statement,thread_id,board_id,created_at)
         SELECT $1,appeal_id,decision_id,$4,$5,$6,$7,$8
         FROM unnest($2::uuid[],$3::uuid[]) AS a(appeal_id,decision_id)`,
        [
          targetRoute,
          appealIds,
          decisionIds,
          people.author.accountId,
          statement,
          pressureThreadId,
          pressureBoardId,
          retentionTimestamp,
        ],
      );
      await database.admin.query(
        `INSERT INTO content.moderation_appeal_board (route,board_id,appeal_id,created_at,pending)
         SELECT $1,$2,appeal_id,$3,$4 FROM unnest($5::uuid[]) AS a(appeal_id)`,
        [boardRoute, pressureBoardId, retentionTimestamp, axis === 'unrelated-pending', appealIds],
      );
    }

    async function growDecisionRows(
      database: GrowthDatabase,
      targetId: string,
      tag: string,
      scale: number,
      previous: number,
    ): Promise<string[]> {
      const targetRoute = routed(targetId);
      const statement = `decision-page-history:${tag}`;
      const existing = (
        await database.admin.query<{ count: number }>(
          `SELECT count(*)::integer AS count FROM content.moderation_decision
           WHERE route=$1 AND target_id=$2 AND statement=$3`,
          [targetRoute, targetId, statement],
        )
      ).rows[0]!.count;
      if (existing !== previous) throw new Error(`${tag} decisions are ${existing}; expected ${previous}`);
      const ids = decisionPageDecisionIds.get(tag) ?? [];
      if (ids.length !== previous) throw new Error(`${tag} decision keys are ${ids.length}; expected ${previous}`);
      const missing = scale - previous;
      if (missing <= 0) return ids;

      const decisionIds = Array.from({ length: missing }, () => newId(targetRoute));
      const maximum = (
        await database.admin.query<{ revision: number }>(
          `SELECT COALESCE(max(security_revision),0)::integer AS revision
           FROM content.moderation_decision WHERE route=$1 AND target_id=$2`,
          [targetRoute, targetId],
        )
      ).rows[0]!.revision;
      await database.admin.query(
        `INSERT INTO content.moderation_decision
         (route,decision_id,target_kind,target_id,action,statement,decider_account_id,security_revision,decided_at,prior_visibility)
         SELECT $1,decision_id,'thread',$3,'takedown',$4,$5,ordinality+$6,$7,'published'
         FROM unnest($2::uuid[]) WITH ORDINALITY AS d(decision_id,ordinality)`,
        [targetRoute, decisionIds, targetId, statement, people.decider.accountId, maximum, retentionTimestamp],
      );
      const all = [...ids, ...decisionIds];
      decisionPageDecisionIds.set(tag, all);
      return all;
    }

    async function seedDecisionPageDecisionHistory(
      database: GrowthDatabase,
      targetId: string,
      tag: string,
      count: number,
    ): Promise<void> {
      await growDecisionRows(database, targetId, tag, count, 0);
    }

    async function seedDecisionPageHistory(
      database: GrowthDatabase,
      axis: DecisionPageHistoryAxis,
      tag: string,
      scale: number,
      previous: number,
      boardId: string,
      selectedThreadId: string,
      unrelatedThreadId: string,
      authorityResourceId = selectedThreadId,
    ): Promise<void> {
      if (axis === 'identity-history') {
        const ids = Array.from({ length: scale - previous }, () => newId(routed(people.author.accountId)));
        await database.admin.query(
          `INSERT INTO access.account (route,account_id,kind,state,display_name,biography,transaction_id)
           SELECT $1,id,'actor','pending',$3,'Private identity sentinel',$4 FROM unnest($2::uuid[]) AS a(id)`,
          [routed(people.author.accountId), ids, `decision-page-history:${tag}`, randomUUID()],
        );
        return;
      }
      if (axis === 'authority-history') {
        if (!decisionPageAuthorityOffsets.has(tag))
          decisionPageAuthorityOffsets.set(tag, decisionPageAuthorityOffsets.size * 1_000_000);
        const offset = decisionPageAuthorityOffsets.get(tag)!;
        const resourceRoute = routed(authorityResourceId);
        await database.admin.query(
          `INSERT INTO access.resource_grant
           (route,resource_id,subject_id,action,valid,transaction_id)
           SELECT $1,$2,$3,'moderation:takedown',
             tstzrange('2000-01-01'::timestamptz + n * interval '1 second',
                       '2000-01-01'::timestamptz + (n+1) * interval '1 second','[)'),$4
           FROM generate_series($5::integer,$6::integer) AS n`,
          [
            resourceRoute,
            authorityResourceId,
            people.reviewer.accountId,
            randomUUID(),
            offset + previous,
            offset + scale - 1,
          ],
        );
        return;
      }
      if (axis !== 'appeals') {
        await growDecisionRows(
          database,
          axis === 'unrelated-decisions' ? unrelatedThreadId : selectedThreadId,
          tag,
          scale,
          previous,
        );
        return;
      }

      const ids = decisionPageDecisionIds.get(tag);
      if (!ids || ids.length < scale) throw new Error(`${tag} appeal decisions must be fixed before appeal growth`);
      const statement = `decision-page-appeal-history:${tag}`;
      const existing = (
        await database.admin.query<{ count: number }>(
          `SELECT count(*)::integer AS count FROM content.moderation_appeal
           WHERE route=$1 AND thread_id=$2 AND statement=$3`,
          [routed(selectedThreadId), selectedThreadId, statement],
        )
      ).rows[0]!.count;
      if (existing !== previous) throw new Error(`${tag} appeals are ${existing}; expected ${previous}`);
      const decisionIds = ids.slice(previous, scale);
      if (decisionIds.length === 0) return;
      const appealIds = decisionIds.map(() => newId(routed(selectedThreadId)));
      await database.admin.query(
        `INSERT INTO content.moderation_appeal
         (route,appeal_id,decision_id,appellant_account_id,statement,thread_id,board_id,created_at)
         SELECT $1,appeal_id,decision_id,$4,$5,$6,$7,$8
         FROM unnest($2::uuid[],$3::uuid[]) AS a(appeal_id,decision_id)`,
        [
          routed(selectedThreadId),
          appealIds,
          decisionIds,
          people.author.accountId,
          statement,
          selectedThreadId,
          boardId,
          retentionTimestamp,
        ],
      );
      await database.admin.query(
        `INSERT INTO content.moderation_appeal_board (route,board_id,appeal_id,created_at,pending)
         SELECT $1,$2,appeal_id,$3,true FROM unnest($4::uuid[]) AS a(appeal_id)`,
        [routed(boardId), boardId, retentionTimestamp, appealIds],
      );
    }

    async function removeGrant(pool: GrowthDatabase['pool'], resourceId: string, subjectId: string, action: string) {
      await pool.query(
        `DELETE FROM access.resource_grant
         WHERE route=$1 AND resource_id=$2 AND subject_kind='identity' AND subject_id=$3 AND subject_role=''
           AND action=$4 AND valid=$5::tstzrange`,
        [routed(resourceId), resourceId, subjectId, action, currentGrant],
      );
    }
    function revokeTargetModeration(resourceId: string, subjectId: string, action = 'moderation:takedown') {
      return removeGrant(db!.admin, resourceId, subjectId, action);
    }
    function revokeCurrentTargetModeration(resourceId: string, subjectId: string) {
      return removeGrant(db!.pool, resourceId, subjectId, 'moderation:takedown');
    }

    return {
      db,
      base,
      people,
      call,
      command,
      grant,
      submitAppeal,
      resolveAppeal,
      listAppeals,
      appealPath,
      grantQueue,
      revokeQueue,
      seedHistory,
      createDecision,
      seedDecisionPageDecisionHistory,
      seedDecisionPageHistory,
      revokeTargetModeration,
      revokeCurrentTargetModeration,
      completeRegisteredCommand,
      moderationEffect: registered.find((effect) => effect.name === 'content_moderation_decision')!,
      observer,
      runnerPhases,
      async waitForSource(barrier: SqlBarrier, request: Promise<unknown>) {
        await Promise.race([
          barrier.entered,
          request.then(() => {
            throw new Error('Moderation request ended before its final SQL boundary');
          }),
        ]);
      },
      async reviewerSession(deletion = false) {
        const clientId = `appeal_session_${randomUUID().replaceAll('-', '')}`;
        const scopes = [...new Set([...system.auth.ordinaryScopes, ...(deletion ? ['account:delete'] : [])])];
        await system.nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes });
        return system.auth.issue({ accountId: people.reviewer.accountId, clientId, scopes });
      },
      async deleteReviewer() {
        await deletePersona({ pool: db!.pool, auth: accountDeletionRuntime(system).auth }, people.reviewer);
      },
      async deleteAppellant() {
        const clientId = `appeal_deletion_${randomUUID().replaceAll('-', '')}`;
        const scopes = [...new Set([...system.auth.ordinaryScopes, 'account:delete'])];
        await system.nativeAuth.internal.registerClient({ clientId, firstParty: true, scopes });
        await system.auth.issue({ accountId: people.author.accountId, clientId, scopes });
        return deletePersona({ pool: db!.pool, auth: accountDeletionRuntime(system).auth }, people.author);
      },
      async createBoard(label: string) {
        const { boardId, realmId } = await base.createRealmTarget(label, 'public');
        places.set(boardId, realmId);
        return boardId;
      },
      async createThread(boardId: string, label: string, homeId?: string): Promise<ThreadTarget> {
        if (homeId === undefined) {
          for (let attempt = 0; attempt < 16; attempt++) {
            const target = await base.createThread(boardId, label);
            if (partitionOf(target.threadRoute) !== partitionOf(target.boardRoute)) return target;
          }
          throw new Error('Could not separate the decision source from its queue partition');
        }
        const route = routed(homeId);
        // Select the command key before creation; never rewrite a native target's home.
        for (let attempt = 0; attempt < 1_048_576; attempt++) {
          const key = randomUUID();
          const target = threadTarget(system.routeKey, people.author.accountId, key);
          if (target.route !== route) continue;
          const created = await base.command<{ thread: { id: string; firstPost: { id: string } } }>(
            'POST',
            '/v1/threads',
            {
              title: label,
              body: fromPlainText(`${label} first post`),
              licence: 'CC0-1.0',
              subjectIds: [],
              placeId: queuePlace(boardId),
              visibility: 'published',
            },
            { key },
          );
          const threadId = created.thread.id;
          const postId = created.thread.firstPost.id;
          if (threadId !== target.id || routed(threadId) !== route || routed(postId) !== route)
            throw new Error('Native thread creation did not retain the selected decision-page home');
          return { threadId, postId, boardId, threadRoute: route, postRoute: route, boardRoute: routed(boardId) };
        }
        throw new Error('Could not select a native thread key for the decision-page home');
      },
      routed,
      async close() {
        if (closed) return;
        closed = true;
        try {
          await work?.shutdown();
        } finally {
          try {
            await client?.close();
          } finally {
            try {
              await observer.close();
              await db?.close();
            } finally {
              await system.close();
            }
          }
        }
      },
    };
  } catch (error) {
    try {
      await work?.shutdown();
    } finally {
      try {
        await client?.close();
      } finally {
        try {
          await db?.close();
        } finally {
          await system.close();
        }
      }
    }
    throw error;
  }
}
