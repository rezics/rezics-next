import { readTestRealmSubjectIdentityMappings } from './realm-identity-reader.ts';
import { insertDeletionThread } from './support/post-deletion.ts';
import { createHash, randomUUID } from 'node:crypto';
import { fromPlainText, serializeDocument } from '@rezics/document';
import pg from 'pg';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { Effect, NativeEffect } from '../../src/events/effects.ts';
import { createImageJob } from '../../src/content/image-job.ts';
import {
  contentWorkDependencies,
  ContentDependencyUnavailableError,
  createContentWorkModule,
} from '../../src/content/register.ts';

const registerContent = createContentWorkModule({
  readIdentityMappings: readTestRealmSubjectIdentityMappings,
  fetch: (request) => fetch(request),
  now: () => Date.now(),
});
import { CONTENT_WORKFLOWS } from '../../src/content/work-contract.ts';
import {
  CONTENT_BOARD_RANK_SCHEDULE,
  BOARD_SLOW_RECOVERY_SCHEDULE,
  BOARD_SLOW_RETENTION_SCHEDULE,
  CONTENT_COLLECTION_SCHEDULE,
  CONTENT_CONVERSATION_ACTIVITY_REPAIR_SCHEDULE,
  CONTENT_NOTICE_RETENTION_SCHEDULE,
} from '../../src/content/work.ts';
import { OWN_DRAFT_REPAIR_WORKFLOW } from '../../src/content/own-drafts-index.ts';
import {
  KNOWLEDGE_LIFECYCLE_RESTORE_STEP,
  KNOWLEDGE_LIFECYCLE_RESTORE_WORKFLOW,
} from '../../src/content/knowledge-lifecycle-work.ts';
import { REVIEW_CENSUS_SCHEDULE, REVIEW_CENSUS_WORKFLOW } from '../../src/content/review-census-work.ts';
import {
  REALM_SUBJECT_CENSUS_SCHEDULE,
  REALM_SUBJECT_CENSUS_WORKFLOW,
} from '../../src/content/realm-subject-lifecycle.ts';
import { runCommand } from '../../src/command/command.ts';
import { newId, partitionOf } from '../../src/route/route.ts';
import { createWorkClient } from '../../src/work/client.ts';
import { composeWork } from '../../src/composition/work.ts';
import { WORK_QUEUES } from '../../src/work/queues.ts';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error('DATABASE_URL must name the migrated test database');

const routeKey = Buffer.alloc(32, 7).toString('base64url');
const canary = 'do-not-log-content-secret';
const contentEnv = {
  CONTENT_R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`,
  CONTENT_R2_BUCKET: 'content-media',
  CONTENT_R2_ACCESS_KEY_ID: 'private-access-id',
  CONTENT_R2_SECRET_ACCESS_KEY: 'private-secret',
  CONTENT_SOURCE_HOSTS: 'images.example.org,covers.example.net',
  KERNEL_AUTH_CONSENT_URL: 'https://consent.example.test/internal/v1/consents:read',
  CF_ACCESS_CLIENT_ID: 'access-client-id',
  CF_ACCESS_CLIENT_SECRET: 'access-client-secret',
  CONTENT_MODERATION_CLASSIFIER_URL: 'https://moderation.example.test/assess',
  CONTENT_MODERATION_CLASSIFIER_TOKEN: 'private-classifier-secret',
  CONTENT_MODERATION_CLASSIFIER_MODEL: 'fixture-classifier',
};

type Registration = {
  workflows: string[];
  steps: string[];
  queues: Array<{ name: string; parameters: object }>;
  schedules: Array<{
    scheduleName: string;
    workflowName: string;
    schedule: string;
    queueName: string;
    cronTimezone: string;
    automaticBackfill: boolean;
  }>;
  effects: Array<{ name: string; types: string[] }>;
};

function workEnvironment(mode: 'empty' | 'full'): Record<string, string | undefined> {
  // The worker kernel that supplies Access needs its trusted receipt, session and membership-reference rings.
  return {
    DATABASE_URL: databaseUrl,
    KERNEL_ROUTE_KEY: routeKey,
    KERNEL_SESSION_KEYS: `1:${Buffer.alloc(32, 2).toString('base64url')}`,
    KERNEL_RECEIPT_KEYS: `1:${Buffer.alloc(32, 17).toString('base64url')}`,
    KERNEL_WORKFLOW_REFERENCE_KEYS: JSON.stringify({
      current: 1,
      keys: { '1': Buffer.alloc(32, 19).toString('base64url') },
    }),
    AUTH_ISSUER: 'https://worker-auth.test',
    AUTH_AUDIENCE: 'https://worker-api.test',
    AUTH_JWKS_URL: 'https://worker-auth.test/jwks',
    CONTENT_CANARY: canary,
    ...(mode === 'full' ? contentEnv : {}),
  };
}

async function composeRegistration(mode: 'empty' | 'full'): Promise<Registration> {
  const workflows: string[] = [];
  const steps: string[] = [];
  const queues: Registration['queues'] = [];
  const schedules: Registration['schedules'] = [];
  const effects: Registration['effects'] = [];
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 4 });
  const registerWorkflow = DBOS.registerWorkflow.bind(DBOS);
  const registerStep = DBOS.registerStep.bind(DBOS);
  const dbos = DBOS as unknown as {
    registerWorkflow: typeof DBOS.registerWorkflow;
    registerStep: typeof DBOS.registerStep;
  };
  dbos.registerWorkflow = ((func, config) => {
    workflows.push(config?.name ?? func.name);
    return registerWorkflow(func, config);
  }) as typeof DBOS.registerWorkflow;
  dbos.registerStep = ((func, config) => {
    steps.push(config?.name ?? func.name);
    return registerStep(func, config);
  }) as typeof DBOS.registerStep;
  let client: Awaited<ReturnType<typeof createWorkClient>> | undefined;
  try {
    client = await createWorkClient(databaseUrl!, pool);
    const registerQueue = client.registerQueue.bind(client);
    const applySchedules = client.applySchedules.bind(client);
    client.registerQueue = (async (name: string, parameters?: object) => {
      queues.push({ name, parameters: parameters ?? {} });
      return registerQueue(name, parameters);
    }) as typeof client.registerQueue;
    client.applySchedules = (async (items: Registration['schedules']) => {
      schedules.push(...items);
      return applySchedules(items);
    }) as typeof client.applySchedules;
    await composeWork(
      [
        {
          name: registerContent.name,
          async register(context) {
            // The composed context is frozen. A Proxy cannot replace addEffects without breaking
            // the invariant for its non-writable property, so record on a plain wrapper instead.
            await registerContent.register({
              ...context,
              addEffects(items: Effect[]) {
                for (const effect of items) effects.push({ name: effect.name, types: [...effect.types] });
                context.addEffects(items);
              },
              addNativeEffects(items: NativeEffect[]) {
                for (const effect of items) effects.push({ name: effect.name, types: [...effect.types] });
                context.addNativeEffects!(items);
              },
            });
          },
        },
      ],
      {
        databaseUrl: databaseUrl!,
        pool,
        client,
        env: workEnvironment(mode),
      },
    );
    return { workflows, steps, queues, schedules, effects };
  } finally {
    dbos.registerWorkflow = registerWorkflow;
    dbos.registerStep = registerStep;
    try {
      await client?.close();
    } finally {
      await pool.end();
    }
  }
}

if (process.argv.includes('--content-registration')) {
  try {
    const mode = process.env.CONTENT_REGISTRATION_MODE;
    if (mode !== 'empty' && mode !== 'full') throw new Error('CONTENT_REGISTRATION_MODE must be empty or full');
    const { installNativeTestComposition } = await import('../support/native-history-composition.ts');
    await installNativeTestComposition();
    const registration = await composeRegistration(mode);
    console.log(`CONTENT_REGISTRATION_JSON:${JSON.stringify(registration)}`);
    process.exit(0);
  } catch (error) {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exit(1);
  }
} else {
  const { expect, test } = await import('bun:test');

  function absenceLines(output: string): string[] {
    return output.split('\n').filter((line) => line.startsWith('content ') && line.includes('group is absent'));
  }

  async function spawnRegistration(mode: 'empty' | 'full'): Promise<{ registration: Registration; output: string }> {
    const child = Bun.spawn([process.execPath, import.meta.path, '--content-registration'], {
      env: { ...process.env, CONTENT_REGISTRATION_MODE: mode, CONTENT_CANARY: canary },
      stdout: 'pipe',
      stderr: 'pipe',
    });
    const timer = setTimeout(() => child.kill(), 45_000);
    try {
      const [exitCode, stdout, stderr] = await Promise.all([
        child.exited,
        new Response(child.stdout).text(),
        new Response(child.stderr).text(),
      ]);
      const output = `${stdout}${stderr}`;
      expect(exitCode, output).toBe(0);
      const line = stdout.split('\n').find((item) => item.startsWith('CONTENT_REGISTRATION_JSON:'));
      expect(line, output).toBeDefined();
      return {
        registration: JSON.parse(line!.slice('CONTENT_REGISTRATION_JSON:'.length)) as Registration,
        output,
      };
    } finally {
      clearTimeout(timer);
      child.kill();
    }
  }

  const captured = Promise.all([spawnRegistration('empty'), spawnRegistration('full')]);

  test('with no content variable set the worker registers content and reports each absent group without values', async () => {
    const { registration, output } = (await captured)[0];
    expect(registration.workflows).toEqual(
      expect.arrayContaining([
        CONTENT_WORKFLOWS.image,
        CONTENT_WORKFLOWS.purge,
        CONTENT_WORKFLOWS.collect,
        CONTENT_WORKFLOWS.authorErase,
        CONTENT_WORKFLOWS.importFromUrl,
        'content.board-rank.refresh',
        'content.notice-retention',
        'content.board-slow.recovery',
        'content.board-slow.retention',
        'content.publication-frequency.retention',
        'content.publication-frequency.shadow',
        KNOWLEDGE_LIFECYCLE_RESTORE_WORKFLOW,
      ]),
    );
    expect(registration.steps).toEqual(
      expect.arrayContaining([
        KNOWLEDGE_LIFECYCLE_RESTORE_STEP,
        'content.collect.page',
        'content.notice-retention.page',
        'content.review-census.window',
      ]),
    );
    expect(registration.workflows).not.toContain('content.collect.partition');
    expect(registration.workflows).not.toContain('content.notice-retention.partition');
    expect(registration.workflows).not.toContain('content.review-census.partition');
    expect(registration.workflows).not.toContain('content.erasePostRevisions');
    expect(registration.workflows).not.toContain('content.moderation.assess-publication');
    expect(registration.effects.map((effect) => effect.name)).toEqual([
      'content_review_discovery_source',
      'content_review_discovery_dispatch',
      'content_account_erasure',
      'content_media_image',
      'content_media_purge',
      'content_url_import',
      'content_post_erased',
      'content_realm_discovery_source',
      'content_reaction_count',
      'content_subject_thread',
      'content_hosted_catalogue_subject',
      'content_manuscript_discovery',
      'content_author_item',
      'content_report_reporter',
      'content_community_poll_ballot_locator',
      'content_creator_edition',
      'content_party_locator',
      'content_account_upload_index',
      'content_report_locator_installation',
      'content_publication_frequency',
      'content_publication_frequency_shadow',
      'content_conversation_activity',
      'content_board_thread',
      'content_report_target',
      'content_report_assignment',
      'content_report_outcome',
      'content_moderation_decision',
      'content_author_erasure',
      'content_subject_reaction_merge',
      'content_realm_subject_lifecycle',
      'content_knowledge_lifecycle_restore',
      'content_mention_notice',
      'content_reply_notice',
      'content_thread_watch_notice',
      'content_board_watch_notice',
      'content_discussion_change_notice',
      'content_feed_activity',
    ]);
    expect(absenceLines(output)).toEqual([
      'content storage group is absent: CONTENT_R2_ENDPOINT, CONTENT_R2_BUCKET, CONTENT_R2_ACCESS_KEY_ID, CONTENT_R2_SECRET_ACCESS_KEY',
      'content sources group is absent: CONTENT_SOURCE_HOSTS',
      'content consent group is absent: KERNEL_AUTH_CONSENT_URL, CF_ACCESS_CLIENT_ID, CF_ACCESS_CLIENT_SECRET',
    ]);
    expect(output).not.toContain(canary);
    expect(output).not.toContain(routeKey);
    expect(output).not.toContain(databaseUrl!);
    expect(output).not.toContain(contentEnv.CONTENT_R2_SECRET_ACCESS_KEY);
    expect(output).not.toContain(contentEnv.CF_ACCESS_CLIENT_SECRET);
    expect(output).not.toContain(contentEnv.CONTENT_R2_ENDPOINT);
  });

  test('the registration set is identical with and without configuration', async () => {
    const [empty, full] = await captured;
    expect(empty.registration.workflows).toEqual(full.registration.workflows);
    expect(empty.registration.steps).toEqual(full.registration.steps);
    expect(empty.registration.queues).toEqual(full.registration.queues);
    expect(empty.registration.schedules).toEqual(full.registration.schedules);
    expect(empty.registration.effects).toEqual(full.registration.effects);
    expect(empty.registration.queues.map((queue) => queue.name)).toEqual(Object.keys(WORK_QUEUES));
    expect(empty.registration.schedules).toEqual([
      {
        scheduleName: REVIEW_CENSUS_SCHEDULE,
        workflowName: REVIEW_CENSUS_WORKFLOW,
        schedule: '0 * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: 'content.discussion-classification.every-minute',
        workflowName: 'content.discussion-classification.repair',
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: 'content.ownDrafts.every-minute',
        workflowName: OWN_DRAFT_REPAIR_WORKFLOW,
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: REALM_SUBJECT_CENSUS_SCHEDULE,
        workflowName: REALM_SUBJECT_CENSUS_WORKFLOW,
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: CONTENT_COLLECTION_SCHEDULE,
        workflowName: CONTENT_WORKFLOWS.collect,
        schedule: '0 * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: CONTENT_BOARD_RANK_SCHEDULE,
        workflowName: 'content.board-rank.refresh',
        schedule: '*/10 * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: CONTENT_CONVERSATION_ACTIVITY_REPAIR_SCHEDULE,
        workflowName: 'content.conversation-activity.repair',
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: CONTENT_NOTICE_RETENTION_SCHEDULE,
        workflowName: 'content.notice-retention',
        schedule: '0 * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: BOARD_SLOW_RECOVERY_SCHEDULE,
        workflowName: 'content.board-slow.recovery',
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: BOARD_SLOW_RETENTION_SCHEDULE,
        workflowName: 'content.board-slow.retention',
        schedule: '0 2 * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: 'content.publication-frequency.retention.every-minute',
        workflowName: 'content.publication-frequency.retention',
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      ...['content.benchmark.execute', 'content.video.process', 'content.files.retire'].map((workflowName) => ({
        scheduleName: workflowName + '.every-minute',
        workflowName,
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      })),
      {
        scheduleName: 'content.publication-frequency.shadow.every-minute',
        workflowName: 'content.publication-frequency.shadow',
        schedule: '* * * * *',
        queueName: 'maintenance',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
      {
        scheduleName: 'content.feedRetention',
        workflowName: 'content.feedRetentionSweep',
        schedule: '0 * * * *',
        queueName: 'workflows',
        cronTimezone: 'UTC',
        automaticBackfill: false,
      },
    ]);
    expect(empty.registration.steps).toEqual(
      expect.arrayContaining([
        'content.image.step',
        'content.purge.step',
        'content.import.step',
        'content.authorErase.step',
        'content.collect.page',
        'content.hosted-publication-retention.page',
        'content.notice-retention.page',
        'content.board-slow.recovery.page',
        'content.board-slow.retention.page',
        'content.publication-frequency.retention.page',
        'content.publication-frequency.shadow.settle',
        'content.publication-frequency.shadow.prune',
      ]),
    );
    expect(absenceLines(full.output)).toEqual([]);
    expect(full.output).not.toContain(canary);
    expect(full.output).not.toContain(contentEnv.CONTENT_R2_SECRET_ACCESS_KEY);
    expect(full.output).not.toContain(contentEnv.CF_ACCESS_CLIENT_SECRET);
    expect(full.output).not.toContain(contentEnv.CONTENT_R2_ACCESS_KEY_ID);
    expect(full.output).not.toContain(contentEnv.CONTENT_MODERATION_CLASSIFIER_TOKEN);
    expect(full.output).not.toContain(contentEnv.CONTENT_MODERATION_CLASSIFIER_URL);
  });

  test('an absent storage or consent group fails closed at use and changes no media or operation state', async () => {
    const targetRoute = 0x5c20;
    const mediaId = newId(targetRoute);
    const containerId = newId(targetRoute);
    const uploaderId = newId(targetRoute + 1);
    const operationId = newId(targetRoute);
    const threadId = newId(targetRoute);
    const anchorPostId = newId(targetRoute);
    const revisionId = newId(targetRoute);
    const accountId = newId(0x1010);
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const digest = createHash('sha256').update(bytes).digest('hex');
    const pool = new pg.Pool({ connectionString: databaseUrl, max: 4 });
    const transport = async (_request: Request): Promise<Response> => {
      throw new Error('content transport must not be called');
    };
    try {
      await runCommand(
        pool,
        { maintenance: true, partition: partitionOf(targetRoute), deadline: Date.now() + 10_000 },
        async (tx, context) => {
          await tx.query(
            `INSERT INTO content.media (route,media_id,container_id,uploader_id,reservation_request_id,purpose,media_type,byte_count,actual_byte_count,sha256,state,key,transaction_id)
           VALUES ($1,$2,$3,$4,$5,'post-image','image/png',$6,$6,$7,'uploaded',$8,$9)`,
            [
              targetRoute,
              mediaId,
              containerId,
              uploaderId,
              randomUUID(),
              bytes.byteLength,
              digest,
              `m/${mediaId}/original`,
              context.transactionId,
            ],
          );
          return {
            value: mediaId,
            events: [
              {
                type: 'com.rezics.content.media.uploaded.v1',
                subject: mediaId,
                data: { mediaId, containerId, actorId: uploaderId },
              },
            ],
          };
        },
      );
      const anchorBody = Buffer.from(serializeDocument(fromPlainText('Content registration erasure fixture')));
      const setup = await pool.connect();
      try {
        await setup.query('BEGIN');
        const policyId = await insertDeletionThread(setup, targetRoute, accountId, threadId, anchorPostId);
        await setup.query(
          `INSERT INTO content.post
             (route,thread_id,post_id,author_account_id,head_revision_id,visibility,security_revision,recorded_transaction_id)
           VALUES ($1,$2,$3,$4,$5,'published',1,$6)`,
          [targetRoute, threadId, anchorPostId, accountId, revisionId, randomUUID()],
        );
        await setup.query(
          `INSERT INTO content.revision
             (route,thread_id,post_id,revision_id,body,body_sha256,search_text,licence,subject_ids,board_id,availability,recorded_transaction_id)
           VALUES ($1,$2,$3,$4,$5,sha256($5),'Content registration erasure fixture','CC0-1.0','{}',$6,'available',$7)`,
          [targetRoute, threadId, anchorPostId, revisionId, anchorBody, policyId, randomUUID()],
        );
        await setup.query(
          `INSERT INTO content.operation
             (route,operation_id,initiator_account_id,author_account_id,thread_id,anchor_post_id,actor_kind,actor_account_id,
              actor_client_id,actor_scopes,actor_authn_epoch,empty_scope,requested_at,recorded_transaction_id)
           VALUES ($1,$2,$3,$3,$4,$5,'account',$3,'content-register-test',ARRAY['content:write'],1,true,now(),$6)`,
          [targetRoute, operationId, accountId, threadId, anchorPostId, randomUUID()],
        );
        await setup.query('COMMIT');
      } catch (error) {
        await setup.query('ROLLBACK');
        throw error;
      } finally {
        setup.release();
      }
      const before = await contentState(pool, mediaId, operationId);
      expect(before.media).toEqual([
        { state: 'uploaded', decision: null, unclaimed: true, erased: false, collection_pending: false, variants: 0 },
      ]);
      expect(before.operation).toHaveLength(1);

      const dependencies = contentWorkDependencies({}, transport);
      expect(dependencies.config.storage).toBeNull();
      expect(dependencies.absentGroups.map((group) => group.name)).toContain('consent');
      expect(dependencies.fetchConfig.allowedHosts).toEqual([]);

      const image = await createImageJob(pool, dependencies.storage)
        .process(mediaId)
        .then(
          () => undefined,
          (error: unknown) => error,
        );
      const consentRead = await dependencies
        .readConsent({ actorAccountId: accountId, clientId: 'content-register-test', deadline: Date.now() + 1_000 })
        .then(
          () => undefined,
          (error: unknown) => error,
        );
      const stored = await dependencies.storage.get(`m/${mediaId}/original`).then(
        () => undefined,
        (error: unknown) => error,
      );
      const written = await dependencies.storage.put(`m/${mediaId}/original`, bytes, { mediaType: 'image/png' }).then(
        () => undefined,
        (error: unknown) => error,
      );
      const deleted = await dependencies.storage.deletePrefix(`m/${mediaId}/`).then(
        () => undefined,
        (error: unknown) => error,
      );

      expect(image).toBeInstanceOf(ContentDependencyUnavailableError);
      expect(consentRead).toBeInstanceOf(ContentDependencyUnavailableError);
      expect(stored).toBeInstanceOf(ContentDependencyUnavailableError);
      expect(written).toBeInstanceOf(ContentDependencyUnavailableError);
      expect(deleted).toBeInstanceOf(ContentDependencyUnavailableError);
      for (const error of [image, consentRead, stored, written, deleted]) {
        expect((error as ContentDependencyUnavailableError).code).toBe('dependency_unavailable');
        expect((error as Error).message).toBe('dependency_unavailable');
      }
      expect(await contentState(pool, mediaId, operationId)).toEqual(before);
    } finally {
      await pool.end();
    }
  });
}

async function contentState(pool: pg.Pool, mediaId: string, operationId: string) {
  const media = await pool.query<{
    state: string;
    decision: string | null;
    unclaimed: boolean;
    erased: boolean;
    collection_pending: boolean;
    variants: number;
  }>(
    `SELECT state, decision, claimed_at IS NULL AS unclaimed, erased, collection_pending,
            (SELECT count(*)::int FROM content.media_variant v WHERE v.media_id = m.media_id) AS variants
     FROM content.media m WHERE m.media_id = $1`,
    [mediaId],
  );
  const operation = await pool.query<{ row: unknown }>(
    `SELECT to_jsonb(o) AS row FROM content.operation o WHERE o.operation_id = $1`,
    [operationId],
  );
  const terminal = await pool.query<{ count: number }>(
    `SELECT count(*)::int AS count FROM core.outbox
     WHERE type IN ('com.rezics.content.media.available.v1', 'com.rezics.content.media.rejected.v1')`,
    [],
  );
  const partition = await pool.query<{ position: string }>(
    `SELECT position::text FROM core.partition WHERE partition_no = $1`,
    [partitionOf(0x5c20)],
  );
  return {
    media: media.rows,
    operation: operation.rows,
    terminal: terminal.rows[0]?.count ?? null,
    position: partition.rows[0]?.position ?? null,
  };
}
