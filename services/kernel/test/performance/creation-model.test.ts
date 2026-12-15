import { expect, test } from 'bun:test';
import type { Pool } from 'pg';
import { checkSubjectInput } from '@rezics/definitions/validate';
import { createResourceCreationManifest } from '../../src/access/creation-manifest.ts';
import { parentCreationAuthorization } from '../../src/access/parent-creation.ts';
import { initializeSubjectBirthGrants } from '../../src/access/resource-initialization.ts';
import {
  CommandUnavailableError,
  currentCommand,
  runCommand,
  type CommandTransaction,
} from '../../src/command/command.ts';
import { requestDigest } from '../../src/command/request.ts';
import { commandTimingSnapshot, withCommandTiming } from '../../src/command/timing.ts';
import { composeBirthCanonicalCoverage } from '../../src/composition/rating.ts';
import { createPool } from '../../src/database/pool.ts';
import { declareCommandHistory } from '../../src/history/application/index.ts';
import { createKernel } from '../../src/http/kernel.ts';
import type { Access, Resource } from '../../src/request/access.ts';
import { partitionOf } from '../../src/route/route.ts';
import { matchesEnrolledSubjectBirth, revisionResource } from '../../src/semantic/authorship.ts';
import { globalContextAnchor } from '../../src/semantic/context.ts';
import { effectiveRelease } from '../../src/semantic/definition-release-read.ts';
import { GLOBAL_CONTEXT } from '../../src/semantic/definitions.ts';
import { factDataTypes, itemFacts, resolveItem } from '../../src/semantic/item.ts';
import { readWriteItemDetails } from '../../src/semantic/public-subject-facts.ts';
import { rejectContent } from '../../src/semantic/rules.ts';
import { CREATE_SUBJECT, createSubject, subjectTarget } from '../../src/semantic/subject.ts';
import { matchesTarget } from '../../src/semantic/targets.ts';
import { createSemanticDriver } from '../semantic/outcome-driver.ts';
import { discoveryKey, discoveryStatement } from '../support/released-discovery.ts';
import { seedSignedBookPopulation } from './support/signed-book-population.ts';
import { measureBirthOverlap } from './support/birth-overlap.ts';

// Measure a counterfactual on a disposable, unpublished database. The small
// writer deliberately omits identity, erasure, Page, projection and repair.
// No worker or application may consume these experimental originals.
type Mode = 'expanded' | 'envelope';
type Writer = { accountId: string; bearer: string };
type Cpu = { total: number; application: number; postgres: number };
type Host = {
  access: Access;
  pool: Pool;
  routeKey: Uint8Array;
  keyword: string;
  background: number;
  service?: () => { cpuUs: Cpu };
};
function item(key: string, keyword: string) {
  return {
    type: 'schema:Book',
    labels: { en: 'Mountain journal ' + key },
    statements: {
      'schema:keywords': [discoveryStatement('schema:keywords', keyword)],
      'schema:wordCount': [discoveryStatement('schema:wordCount', { amount: '+100002', unit: '1' })],
    },
  };
}

async function write({ pool, access, routeKey, keyword }: Host, writer: Writer, mode: Mode, key: string) {
  const deadline = Date.now() + 10_000;
  // Each authenticated identity belongs to this exact request, deadline and pool.
  const actor = await access.authenticate(writer.bearer, { pool, deadline });
  if (actor.kind !== 'account' || actor.accountId !== writer.accountId) throw new Error('Unexpected writer');
  const body = item(key, keyword);
  const release = await effectiveRelease(pool, GLOBAL_CONTEXT, true, deadline);
  if (!release) throw new Error('Missing active release');
  const subject = subjectTarget(routeKey, actor.accountId, key);
  const revision = revisionResource(subject.id, 1);
  const inserted = new WeakSet<CommandTransaction>();
  const entry = (resource: Resource, type: string) => ({
    resource,
    type,
    creator: actor.accountId,
    creation: {
      async validate(tx: CommandTransaction, candidate: Readonly<Resource>) {
        const command = currentCommand(tx);
        if (
          command.basis?.actorAccountId !== actor.accountId ||
          command.authorization?.mode !== 'execute' ||
          candidate.route !== resource.route ||
          candidate.id !== resource.id
        )
          return false;
        return mode === 'expanded' ? matchesEnrolledSubjectBirth(tx, subject.id, 1, type, resource) : inserted.has(tx);
      },
    },
  });
  const first = entry(subject, 'semantic.subject');
  const manifest = createResourceCreationManifest([first, entry(revision, 'semantic.revision')]);
  const authorization = parentCreationAuthorization({
    access,
    actor,
    action: 'subject:create',
    parent: globalContextAnchor,
    context: { pool, deadline, resource: subject, creation: first.creation, manifest },
  });
  const digest = requestDigest(CREATE_SUBJECT, actor, body);
  if (mode === 'expanded') {
    return createSubject(pool, {
      actor,
      target: subject,
      idempotencyKey: key,
      digest,
      item: body,
      release,
      authorization,
      deadline,
    });
  }
  const checked = checkSubjectInput(body, release.release, rejectContent, true);
  if (checked.violations.length || checked.targets.length !== 1 || checked.targets[0]?.id !== keyword)
    throw new Error('Unexpected control shape');
  const facts = itemFacts(subject.id, body, body.type, release.release);
  const command = await runCommand(
    pool,
    {
      partition: partitionOf(subject.route),
      deadline,
      authorization,
      receipt: { actorAccountId: actor.accountId, kind: CREATE_SUBJECT, key, digest },
      basis: { actorAccountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
    },
    async (tx, context) => {
      const target = (await readWriteItemDetails(tx, [keyword])).get(keyword);
      if (!target || !matchesTarget(release.release, target.type, checked.targets[0]!.targets))
        throw new Error('Cannot resolve original keyword');
      const value = resolveItem(subject.id, facts, body.type, factDataTypes(release.release, facts), {
        revision: 1,
        release: release.digest,
        context: GLOBAL_CONTEXT,
        relationCounts: {},
      });
      const committed = await tx.query({
        name: 'study_insert_original_v1',
        text: `INSERT INTO creation_model.original(route,id,revision_id,writer,transaction_id,release,facts)
        VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb) RETURNING id,revision_id,transaction_id`,
        values: [
          subject.route,
          subject.id,
          revision.id,
          actor.accountId,
          context.transactionId,
          release.digest,
          JSON.stringify(facts),
        ],
      });
      const row = committed.rows[0];
      if (
        committed.rowCount !== 1 ||
        row.id !== subject.id ||
        row.revision_id !== revision.id ||
        row.transaction_id !== context.transactionId
      )
        throw new Error('Unproved original');
      inserted.add(tx);
      await initializeSubjectBirthGrants(tx, { subject, revision, creator: actor.accountId });
      await declareCommandHistory(tx, CREATE_SUBJECT, {
        response: { artifactType: 'command-receipt/v1', accounts: [] },
        events: [{ artifactType: 'outbox-event/v1', accounts: [] }],
      });
      return {
        value,
        events: [{ type: 'com.rezics.subject.created.v1', subject: subject.id, data: { id: subject.id } }],
      };
    },
  );
  return {
    subject: command.value,
    component: { partition: command.partition, epoch: command.epoch, position: command.position },
    replayed: command.replayed,
  };
}

async function trial(host: Host, actors: Writer[], mode: Mode, width: number, count: number, round: number) {
  const startWal = (await host.pool.query('SELECT pg_current_wal_insert_lsn() AS start')).rows[0].start;
  const successful: string[] = [];
  const latencies: number[] = [];
  const phaseMs: Record<string, number> = {};
  let retries = 0;
  let next = 0;
  const before = host.service?.().cpuUs;
  const start = performance.now();
  const failures: string[] = [];
  const attempts = Array.from({ length: width }, async () => {
    for (;;) {
      const at = next++;
      if (at >= count) return;
      await withCommandTiming(async () => {
        const key = [mode, round, width, at].join('-');
        try {
          const result = await write(host, actors[at % actors.length]!, mode, key);
          if (
            result.replayed ||
            result.subject.labels.en !== item(key, host.keyword).labels.en ||
            result.subject.revision !== 1
          )
            throw new Error('Unexpected original result');
          successful.push(result.subject.id);
        } catch (error) {
          if (!(error instanceof CommandUnavailableError) || error.reason !== 'contention') throw error;
          failures.push(error.reason);
        } finally {
          const timing = commandTimingSnapshot()!;
          retries += timing.contention_retries;
          latencies.push(timing.elapsed_ms);
          for (const [key, ms] of Object.entries(timing.phases_ms)) phaseMs[key] = (phaseMs[key] ?? 0) + ms;
        }
      });
    }
  });
  const finished = await Promise.allSettled(attempts);
  const elapsedMs = performance.now() - start;
  const after = host.service?.().cpuUs;
  for (const result of finished) if (result.status === 'rejected') throw result.reason;
  const { rows } = await host.pool.query('SELECT pg_wal_lsn_diff(pg_current_wal_insert_lsn(),$1)::float8 AS wal', [
    startWal,
  ]);
  expect(successful.length).toBeGreaterThan(0);
  expect(successful.length + failures.length).toBe(count);
  expect(new Set(successful).size).toBe(successful.length);
  latencies.sort((a, b) => a - b);
  const percentile = (q: number) => latencies[Math.ceil(q * count) - 1];
  console.info(
    'Creation model',
    JSON.stringify({
      mode,
      width,
      round,
      count,
      background: host.background,
      ...(before &&
        after && {
          cpuUs: {
            total: after.total - before.total,
            application: after.application - before.application,
            postgres: after.postgres - before.postgres,
          },
        }),
      committed: successful.length,
      failed: failures.length,
      retries,
      elapsedMs,
      wal: rows[0].wal,
      p50: percentile(0.5),
      p95: percentile(0.95),
      phaseMs,
    }),
  );
  return successful.length;
}

test.skipIf(!process.env.REZICS_CREATION_STUDY)(
  'price a durable single-image original against full native creation before publication',
  async () => {
    const count = Number(process.env.REZICS_CREATION_STUDY);
    const background = Number(process.env.REZICS_CREATION_BACKGROUND ?? 0);
    if (!Number.isSafeInteger(background) || background < 0 || background > 10000)
      throw new Error('Invalid signed background population');
    if (!Number.isSafeInteger(count) || count < 8 || count > 512 || process.env.KERNEL_CHECK_DURABLE_DATABASE !== '1')
      throw new Error('Use 8 to 512 signed originals per arm on a durable test database');
    let access!: Access;
    let pool!: Pool;
    const driver = await createSemanticDriver(
      (deps) =>
        createKernel({
          ...deps,
          onAccessReady(current, viewer) {
            access = current;
            deps.onAccessReady?.(current, viewer);
          },
        }),
      {
        isolatedAuth: true,
        linkProjection: 'external',
        strictCleanup: true,
        kernelPool(url) {
          pool = createPool(url, { max: 8, min: 8, pipeline: true });
          composeBirthCanonicalCoverage(pool);
          return pool;
        },
      },
    );
    try {
      const { fixtures } = driver;
      const {
        rows: [settings],
      } = await pool.query(`SELECT current_setting('fsync') AS fsync,
       current_setting('synchronous_commit') AS sync, current_setting('full_page_writes') AS pages`);
      expect(settings).toEqual({ fsync: 'on', sync: 'on', pages: 'on' });
      const tag = await driver.request(
        'editor',
        'POST',
        '/v1/subjects',
        { type: 'skos:Concept', labels: { en: 'Alpine notes' } },
        discoveryKey(),
      );
      expect(tag.status).toBe(201);
      const actors: Writer[] = [];
      for (let i = 0; i < 16; i++) {
        const writer = await fixtures.person('modelwriter' + i);
        await fixtures.grantAccount(writer, ['subject:create'], GLOBAL_CONTEXT);
        await fixtures.renewCredential(writer, 180_000);
        actors.push(writer);
      }
      const keyword = (tag.body.subject as { id: string }).id;
      if (background) {
        const writers = [...actors];
        while (writers.length < 100) {
          const base = writers.length;
          writers.push(
            ...(await Promise.all(
              Array.from({ length: Math.min(6, 100 - base) }, async (_, i) => {
                const writer = await fixtures.person('modelwriter' + (base + i));
                await fixtures.grantAccount(writer, ['subject:create'], GLOBAL_CONTEXT);
                return writer;
              }),
            )),
          );
        }
        const seeded = await seedSignedBookPopulation(driver, {
          writers,
          count: background,
          keyPrefix: 'creation-background',
          keywordId: keyword,
        });
        expect(seeded.ids.length).toBe(background);
        console.info('Creation background', background, seeded.writeMs, seeded.analyzeMs);
      }
      for (const actor of actors) await fixtures.renewCredential(actor, 60_000);
      const mod = new URL('../../../../scripts/performance/native-capacity.mjs', import.meta.url);
      const { capacityService } = await import(mod.href);
      const host: Host = {
        pool,
        access,
        routeKey: Buffer.from(fixtures.runtime.routeKey, 'base64url'),
        keyword,
        background,
        service: capacityService(),
      };
      if (process.env.REZICS_CREATION_OVERLAP === '1') {
        const separate = process.env.REZICS_CREATION_SEPARATION === '1';
        await measureBirthOverlap(pool, fixtures.pool, count, async (round) => {
          if (round && round % 32 === 0) for (const actor of actors) await fixtures.renewCredential(actor, 60_000);
          // Vary only the second idempotency key. Keep the same authority,
          // hot target and route derivation. Pick both before either begins.
          const order = ['any', 'near', 'far', 'far', 'near', 'any'] as const;
          const placement = separate ? order[round % order.length]! : 'any';
          const writers = [0, 1].map((side) => actors[(round * 2 + side) % actors.length]!);
          const keys = ['overlap-' + round + '-0', 'overlap-' + round + '-1'];
          const home = (side: number) =>
            partitionOf(subjectTarget(host.routeKey, writers[side]!.accountId, keys[side]!).route);
          const first = home(0);
          const accepts = (gap: number) =>
            placement === 'any' || (placement === 'near' ? gap > 0 && gap <= 16 : gap >= 1536);
          for (let n = 1; !accepts(Math.abs(first - home(1))); n++) {
            if (n > 16384) throw new Error('Unable to locate comparison home');
            keys[1] = 'overlap-' + round + '-1-' + n;
          }
          const submit = (side: number) =>
            withCommandTiming(async () => {
              const actor = writers[side]!;
              const key = keys[side]!;
              const result = await write(host, actor, 'expanded', key);
              expect(result.replayed).toBe(false);
              expect(result.subject.labels.en).toBe(item(key, keyword).labels.en);
              expect(result.component.partition).toBe(home(side));
              return { retries: commandTimingSnapshot()!.contention_retries, home: result.component.partition };
            });
          return { placement, submit };
        });
        return;
      }
      await pool.query(`CREATE SCHEMA creation_model;
      CREATE TABLE creation_model.original (
        route integer NOT NULL,id uuid NOT NULL,revision_id uuid NOT NULL,writer uuid NOT NULL,transaction_id uuid NOT NULL,
        release text NOT NULL,facts jsonb NOT NULL,PRIMARY KEY(route,id)
      )`);
      const modes: Mode[] = ['expanded', 'envelope'];
      for (const mode of modes) {
        const key = 'model-replay-' + mode;
        const first = await write(host, actors[0]!, mode, key);
        const second = await write(host, actors[0]!, mode, key);
        expect(first.replayed).toBe(false);
        expect(second).toEqual({ ...first, replayed: true });
      }
      let images = 1;
      for (const [round, widths] of [
        [1, 2, 4, 8],
        [8, 4, 2, 1],
      ].entries()) {
        for (const width of widths) {
          for (const mode of round ? modes.toReversed() : modes) {
            for (const actor of actors) await fixtures.renewCredential(actor, 60_000);
            const committed = await trial(host, actors, mode, width, count, round);
            if (mode === 'envelope') images += committed;
          }
        }
      }
      const check = await fixtures.pool.query(`SELECT count(*)::int AS total,
           count(*) FILTER (WHERE jsonb_array_length(facts)=3)::int AS complete FROM creation_model.original`);
      expect(check.rows).toEqual([{ total: images, complete: images }]);
    } finally {
      await driver.close();
    }
  },
  1_200_000,
);
