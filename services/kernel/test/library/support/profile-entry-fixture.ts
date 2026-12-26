import { expect } from 'bun:test';
import { randomUUID } from 'node:crypto';
import pg, { type Pool } from 'pg';
import { bundledRelease, bundledSources } from '@rezics/definitions/bundled';
import { releaseDigest, type Release } from '@rezics/definitions';
import { compileCatalogue } from '@rezics/definitions/compile';
import {
  fixture,
  compiledProfile,
  libraryLabels,
  libraryProfile,
  multiModeProfile,
  registryOf,
  unitData,
  type ProfileData,
} from '../../../../../packages/definitions/test/support/library-profiles.ts';
import {
  bootstrapGovernance,
  PLATFORM_GOVERNANCE_ROLE,
  PLATFORM_RESOURCE,
} from '../../../src/access/bootstrap-governance.ts';
import { createGrantCommands } from '../../../src/access/grant-commands.ts';
import { createLifecycleInternals, type ProvisioningEvidence } from '../../../src/access/lifecycle.ts';
import { resourceRoleCatalogue } from '../../../src/access/resource-roles.ts';
import { createSuspensionCommands } from '../../../src/access/suspension.ts';
import { createWriteRateLimiter } from '../../../src/access/write-rate.ts';
import { systemClock, type KernelClock } from '../../../src/clock.ts';
import type { SteamPlaytimeLookup } from '../../../src/footprint/steam.ts';
import { composeLibraryDomain } from '../../../src/composition/library.ts';
import { createPool } from '../../../src/database/pool.ts';
import { createKernel } from '../../../src/http/kernel.ts';
import { actionCatalogue } from '../../../src/http/request.ts';
import { createEntryCommands } from '../../../src/library/entries.ts';
import { accessCheck } from '../../../src/request/access-check.ts';
import { type Access, type AccountActor } from '../../../src/request/access.ts';
import { deadlineFor, withRequestDeadline } from '../../../src/request/deadline.ts';
import { newId, partitionOf, routeOf } from '../../../src/route/route.ts';
import { createSubjectIndex } from '../../../src/search/indices.ts';
import { createOpenSearch } from '../../../src/search/opensearch.ts';
import { linkProjection } from '../../../src/semantic/links.ts';
import { identityEpochStore } from '../../../src/semantic/identity-adapters/index.ts';
import { stepIdentityEpochAdmission } from '../../../src/semantic/identity-epoch-admission.ts';
import { installIdentityEpochBootstrap } from '../../../src/semantic/identity-epoch-bootstrap-install.ts';
import { stepIdentityEpochBootstrap } from '../../../src/semantic/identity-epoch-bootstrap.ts';
import type { IdentityJobRef } from '../../../src/semantic/identity-adapters/identity-epoch-contract.ts';
import { withReadTransaction } from '../../../src/semantic/read.ts';
import { subjectTarget } from '../../../src/semantic/subject.ts';
import { createWorkClient } from '../../../src/work/client.ts';
import { accountToken, admittedAccess, authenticateAccount } from '../../support/admitted-access.ts';
import { testReceiptKeys, testReceiptKeysEnv } from '../../support/receipt-keys.ts';
import { testRouteKey, testTokens } from '../../support/test-kernel.ts';
import { workerTestEnv } from '../../support/worker-env.ts';
import { readLibraryMergeDispatch, startErasureWorker } from './erasure-worker.ts';
import {
  createProfileHistoricalNativeFixture,
  createProfileReceiptObservations,
} from './profile-historical-native-fixture.ts';
export type ProfileVertical = 'game' | 'recipe' | 'record' | 'unprofiled';
export const entryTypes = { game: 'ex:Child', recipe: 'ex:Recipe', record: 'ex:Record', unprofiled: 'ex:Person' };
export const entryStates = { game: 'playing', recipe: 'cooking', record: 'listening' };
export const entryKey = () => randomUUID();
const global = { route: PLATFORM_RESOURCE.route, id: PLATFORM_RESOURCE.id };
const clientId = 'native-profile-entry';
const entryScopes = [
  'subject:create',
  'subject:read',
  'library_entry:read',
  'library_entry:list',
  'library_entry:update',
  'library_entry:delete',
  'progress_session:create',
  'progress_session:list',
  'progress_session:read',
  'progress_session:update',
  'follow:read',
  'follow:create',
  'follow:delete',
];

/** Data-only compatibility vocabulary for the original Library outcome journeys.
 * Book and edition still enter through Semantic, with real compiled accepting profiles.
 */
export async function compileLibraryOutcomeRelease(personLibraryProfile = false): Promise<Release> {
  const input = bundledSources();
  const book = Bun.YAML.parse(input.schemas['book.yaml']!) as {
    classes: Record<'Work' | 'Edition', { annotations: { library: ProfileData } }>;
  };
  const profiles = [book.classes.Work.annotations.library, book.classes.Edition.annotations.library];
  for (const profile of profiles) {
    // The old outcomes exercise every original mode/unit, plus independent lending.
    // Declare those choices in compiler input rather than defaulting arbitrary requests.
    profile.progress = multiModeProfile().progress;
    profile.copies.kinds = [
      { id: 'physical', statuses: ['ordered', 'owned', 'lent', 'disposed'].map((id) => ({ id })) },
      { id: 'digital', statuses: [{ id: 'owned' }] },
    ];
  }
  input.schemas['book.yaml'] = Bun.YAML.stringify(book);
  for (const [path, source] of Object.entries(input.presentation)) {
    if (!path.startsWith('book/')) continue;
    const labels = Bun.YAML.parse(source) as { libraryProfiles: Record<string, ProfileData> };
    const locale = path.slice('book/'.length) as Parameters<typeof libraryLabels>[1];
    for (const profile of profiles) labels.libraryProfiles[profile.id] = libraryLabels(profile, locale);
    input.presentation[path] = Bun.YAML.stringify(labels);
  }
  if (personLibraryProfile) {
    // Exercise implied follows only on a released type which supports a Library entry.
    const core = Bun.YAML.parse(input.schemas['core.yaml']!) as {
      classes: { Person: { annotations?: Record<string, unknown> } };
    };
    const profile = libraryProfile('fixture.person');
    core.classes.Person.annotations = { ...core.classes.Person.annotations, library: profile };
    input.schemas['core.yaml'] = Bun.YAML.stringify(core);
    for (const [path, source] of Object.entries(input.presentation)) {
      if (!path.startsWith('core/')) continue;
      const labels = Bun.YAML.parse(source) as { libraryProfiles?: Record<string, unknown> };
      const locale = path.slice('core/'.length) as Parameters<typeof libraryLabels>[1];
      (labels.libraryProfiles ??= {})[profile.id] = libraryLabels(profile, locale);
      input.presentation[path] = Bun.YAML.stringify(labels);
    }
  }
  return compileCatalogue(input);
}

/** Real compiler output, including a child whose structural bases are not primary types. */
export async function compileEntryRelease(
  version: 'original' | 'replacement',
  gameUnits?: readonly string[],
): Promise<Release> {
  const profiles = Object.fromEntries(
    Object.entries(entryStates).map(([vertical, state]) => {
      const profile = libraryProfile(`fixture.${vertical}`, vertical === 'record' ? 'track' : 'minute');
      profile.entryStateSet.states.push({ id: version === 'replacement' ? `${state}_again` : state, role: 'active' });
      return [vertical, profile];
    }),
  ) as Record<'game' | 'recipe' | 'record', ProfileData>;
  const input = fixture(profiles.game);
  const schema = JSON.parse(input.schemas['fixture.yaml']!);
  schema.version = version;
  // Collection API fixtures select from the bundled vocabulary. Keep that Type in
  // the actual compiled/activated fixture release, alongside the profile test Types.
  const presentationType = Object.keys(bundledRelease.types).sort()[0]!;
  const prefix = presentationType.split(':')[0]!;
  schema.prefixes[prefix] = bundledRelease.prefixes[prefix];
  schema.classes.CollectionPresentation = { class_uri: presentationType };
  // The identities provisioned by this fixture are people. The native Account
  // Agent effect resolves their type from the active release.
  const accountAgentType = 'schema:Person';
  schema.prefixes.schema = bundledRelease.prefixes.schema;
  schema.classes.AccountAgent = { class_uri: accountAgentType };
  schema.classes.Recipe = { class_uri: 'ex:Recipe', annotations: { library: profiles.recipe } };
  schema.classes.Record = {
    class_uri: 'ex:Record',
    ...(version === 'original' ? { annotations: { library: profiles.record } } : {}),
  };
  input.schemas['fixture.yaml'] = JSON.stringify(schema);
  for (const [key, text] of Object.entries(input.presentation)) {
    const labels = JSON.parse(text);
    const locale = key.split('/')[1] as Parameters<typeof libraryLabels>[1];
    Object.assign(labels.types, {
      'ex:Recipe': 'recipe',
      'ex:Record': 'record',
      [presentationType]: 'presentation selection',
      [accountAgentType]: bundledRelease.types[accountAgentType]!.labels[locale],
    });
    for (const profile of [profiles.recipe, ...(version === 'original' ? [profiles.record] : [])])
      labels.libraryProfiles[profile.id] = libraryLabels(profile, locale);
    input.presentation[key] = JSON.stringify(labels);
  }
  const release = await compileCatalogue(input);
  const game = gameUnits ? registryOf(release)?.['fixture.game'] : null;
  if (gameUnits && !game) throw new Error('Fixture release is missing the game profile registry entry');
  if (game) {
    game.progress.allowed[0].units = gameUnits!.map((unit) => unitData(unit));
    Object.assign(game, compiledProfile(game));
  }
  return release;
}

export type NativeProfileFixture = Awaited<ReturnType<typeof createProfileEntryFixture>>;

export function profileEntryWorkerEnvironment(
  routeKey: Uint8Array,
  environment: NodeJS.ProcessEnv = process.env,
  receiptKeys = testReceiptKeys(),
) {
  const referenceKey = Buffer.alloc(32, 44).toString('base64url');
  return {
    ...environment,
    ...workerTestEnv({
      KERNEL_ROUTE_KEY: Buffer.from(routeKey).toString('base64url'),
      KERNEL_WORKFLOW_REFERENCE_KEYS: JSON.stringify({ current: 1, keys: { 1: referenceKey } }),
      ...testReceiptKeysEnv(receiptKeys),
    }),
  };
}

export function profileEntryRouteKey(environment: NodeJS.ProcessEnv = process.env) {
  return Buffer.from(environment.KERNEL_ROUTE_KEY ?? '', 'base64url');
}

/** Build the complete native Access and Library composition used by the ordinary profile fixture. */
export async function composeProfileEntryLibrary(options: {
  pool: Pool;
  clock?: KernelClock;
  routeKey?: Uint8Array;
  steamPlaytime?: SteamPlaytimeLookup;
}) {
  const { pool } = options;
  const tokens = testTokens();
  const routeKey = options.routeKey ?? testRouteKey();
  const receiptKeys = testReceiptKeys();
  const clock = options.clock;
  const workerEnv = profileEntryWorkerEnvironment(routeKey, process.env, receiptKeys);
  let access!: Access;
  const kernel = createKernel({
    pool,
    tokens,
    routeKey,
    receiptKeys,
    ...(options.steamPlaytime ? { footprintSteamPlaytime: options.steamPlaytime } : {}),
    ...(clock === undefined ? {} : { clock }),
    requestDeadlineMs: 30_000,
    access(config) {
      return (access = admittedAccess(config));
    },
    onAccessReady(access) {
      composeLibraryDomain({ pool, access, routeKey, clock: clock ?? systemClock });
    },
    writeRate: createWriteRateLimiter({
      secret: 'native-profile-entry-test-rate-secret',
      overrides: JSON.stringify({ 'new-account': { write: { maximum: 100000, seconds: 86400 } } }),
    }),
  });
  // Resolve Access through the full mounted action catalogue before worker registration.
  await kernel.handle(new Request('http://kernel.test/v1/definitions/active'));
  expect(access).toBeDefined();
  return { access, kernel, tokens, routeKey, workerEnv };
}

/** No server, remote driver, policy map or raw account/subject/grant inserts. */
export async function createProfileEntryFixture(
  options: {
    clock?: KernelClock;
    pool?: Pool;
    databaseUrl?: string;
    singleConnection?: boolean;
    projectLinks?: boolean;
    gameUnits?: readonly string[];
    ownerScopes?: readonly string[];
    openLibraryPortability?: boolean;
    growthSubjectCount?: number;
    steamPlaytime?: SteamPlaytimeLookup;
  } = {},
) {
  const url = options.databaseUrl ?? process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL must name the migrated test database');
  const databaseUrl = url;
  const pool = options.pool ?? createPool(databaseUrl);
  if (options.singleConnection) pool.options.max = 1;
  // Assertions cannot observe an uncommitted writer connection or mutate the fixture.
  const reader = new pg.Pool({ connectionString: databaseUrl, max: 1, options: '-c default_transaction_read_only=on' });
  try {
    const { access, kernel, tokens, routeKey, workerEnv } = await composeProfileEntryLibrary({
      pool,
      ...(options.clock === undefined ? {} : { clock: options.clock }),
      ...(options.steamPlaytime ? { steamPlaytime: options.steamPlaytime } : {}),
    });
    // Native commands use the domain installed with lazy Access above.
    const projection = linkProjection(pool);
    const partitions = new Set([0]);
    const mappedHomes = new Set<number>();
    let identityHomesReady = false;
    // Run the real relay for scenarios that consume Semantic link projections.
    // Direct source-reference scenarios can leave this unrelated worker asynchronous.
    async function drainSubjectLinks() {
      if (options.projectLinks === false) return;
      for (let step = 0; step < 20; step++) {
        let pending = false;
        for (const partition of partitions) {
          const result = await projection.run(partition);
          if (result.status === 'stopped')
            throw new Error(
              `Semantic link projection stopped in partition ${partition} at ${result.position}: ${result.reason}`,
            );
          pending ||= result.status === 'busy' || result.envelopes > 0;
        }
        if (!pending) return;
      }
      throw new Error('Native Semantic link projection did not drain');
    }
    function isIdentityPrearmHold(error: unknown) {
      if (!(error instanceof Error)) return false;
      const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
      return (
        error.message.includes('identity_epoch_unavailable') ||
        code === 'identity_epoch_unavailable' ||
        (code === 'P0001' && error.message.includes('identity_epoch'))
      );
    }
    async function identityDirty(home: number, original?: string) {
      return original
        ? (
            await pool.query(
              `SELECT 1 FROM semantic.identity_epoch_dirty
                WHERE route=$1 AND original=$2 AND revision>captured_revision LIMIT 1`,
              [routeOf(original), original],
            )
          ).rowCount
        : (
            await pool.query(
              `SELECT 1 FROM semantic.identity_epoch_dirty
                WHERE route BETWEEN $1 AND $2 AND revision>captured_revision LIMIT 1`,
              [home * 16, home * 16 + 15],
            )
          ).rowCount;
    }
    async function heldPrearmJobs(home: number): Promise<IdentityJobRef[]> {
      // Mapping gates retain their exact job and epoch after publication for replay.
      // The bridge, group and control rows still report any admission holds awaiting release.
      const pins = (
        await pool.query<{ job_id: string }>(
          `SELECT DISTINCT job_id::text AS job_id FROM (
             SELECT job_id FROM semantic.identity_epoch_prearm_bridge
              WHERE partition_no=$1 AND job_id IS NOT NULL
             UNION ALL
             SELECT pending_job FROM semantic.identity_epoch_group
              WHERE partition_no=$1 AND pending_job IS NOT NULL
             UNION ALL
             SELECT pending_job FROM semantic.identity_epoch_control
              WHERE partition_no=$1 AND pending_job IS NOT NULL
             UNION ALL
             SELECT prepare_job FROM semantic.identity_epoch_control
              WHERE partition_no=$1 AND prepare_job IS NOT NULL
             UNION ALL
             SELECT g.pending_job FROM semantic.identity_epoch_home_gate g
              WHERE g.route BETWEEN $2 AND $3 AND g.pending_job IS NOT NULL
                AND NOT EXISTS (
                  SELECT 1 FROM semantic.identity_epoch_job j
                  JOIN core.partition p ON p.partition_no=j.partition_no AND p.write_state='active'
                  WHERE j.partition_no=(get_byte(uuid_send(g.pending_job),10)*256+get_byte(uuid_send(g.pending_job),11))/16
                    AND j.job_id=g.pending_job AND j.epoch=g.pending_epoch AND j.state='published'
                )
             UNION ALL
             SELECT job_id FROM semantic.identity_epoch_job
              WHERE partition_no=$1 AND state NOT IN ('published','cancelled')
           ) pins(job_id)
           WHERE job_id IS NOT NULL`,
          [home, home * 16, home * 16 + 15],
        )
      ).rows;
      const jobs: IdentityJobRef[] = [];
      for (const pin of pins) {
        const saved = (
          await pool.query<{ epoch: string }>(
            `SELECT epoch::text AS epoch FROM semantic.identity_epoch_job
              WHERE job_id=$1::uuid ORDER BY epoch DESC LIMIT 1`,
            [pin.job_id],
          )
        ).rows[0];
        jobs.push({ jobId: pin.job_id, epoch: saved ? BigInt(saved.epoch) : 0n });
      }
      return jobs;
    }
    async function homeCapacityOccupied(home: number) {
      const control = (
        await pool.query<{ pending_job: string | null; prepare_job: string | null }>(
          `SELECT pending_job::text AS pending_job, prepare_job::text AS prepare_job
             FROM semantic.identity_epoch_control WHERE partition_no=$1`,
          [home],
        )
      ).rows[0];
      return Boolean(control?.pending_job || control?.prepare_job || (await heldPrearmJobs(home)).length);
    }
    async function catchUpIdentity(home: number, onStep?: (step: number) => void) {
      const drained = new Set<string>();
      const keyOf = (job: IdentityJobRef) => `${job.jobId}:${job.epoch.toString()}`;
      for (let n = 0; n < 1000; n++) {
        // Birth mappings and already-installed epochs stay current. Another bootstrap
        // generation would rewrite published_epoch and invalidate reviewed identity.
        if (!(await identityDirty(home)) && !(await homeCapacityOccupied(home))) return;
        const held = await heldPrearmJobs(home);
        for (const job of held) {
          if (drained.has(keyOf(job))) continue;
          await drainIdentityJob(job);
          drained.add(keyOf(job));
        }
        if (!(await identityDirty(home)) && !(await homeCapacityOccupied(home))) return;
        try {
          const progress = await stepIdentityEpochBootstrap(pool, home);
          onStep?.(n + 1);
          if (progress.state === 'caught-up' && !(await identityDirty(home)) && !(await homeCapacityOccupied(home)))
            return;
        } catch (error) {
          if (!isIdentityPrearmHold(error)) throw error;
          const retry = await heldPrearmJobs(home);
          if (retry.length) {
            for (const job of retry) {
              if (drained.has(keyOf(job))) continue;
              await drainIdentityJob(job);
              drained.add(keyOf(job));
            }
            continue;
          }
          if (!(await identityDirty(home)) && !(await homeCapacityOccupied(home))) return;
        }
      }
      throw new Error('Native identity bootstrap did not finish');
    }
    async function recaptureMappedHomes() {
      for (const home of mappedHomes) await catchUpIdentity(home);
    }
    const commands = createEntryCommands({ pool, access, tokens, ...options });
    const context = (actor: AccountActor) => ({ pool, actor, deadline: deadlineFor(30_000) });

    // This trusted adapter establishes test identities at the documented native provisioning
    // boundary only. It cannot authorize an end-user command, grant or Semantic create.
    const proofs = new WeakMap<object, ProvisioningEvidence>();
    const lifecycle = createLifecycleInternals({
      pool,
      routeKey,
      ...(options.clock === undefined ? {} : { clock: options.clock }),
      provisioningEvidence: async (proof) =>
        typeof proof === 'object' && proof !== null ? (proofs.get(proof) ?? null) : null,
      recoveryEvidence: async () => null,
    });
    async function identity(scopes: readonly string[], partition?: number, exactRoute?: number) {
      if (partition !== undefined && (!Number.isInteger(partition) || partition < 0 || partition >= 4096))
        throw new RangeError('Identity partition must be between 0 and 4095');
      if (
        exactRoute !== undefined &&
        (!Number.isInteger(exactRoute) ||
          exactRoute < 0 ||
          exactRoute >= 65536 ||
          (partition !== undefined && partitionOf(exactRoute) !== partition))
      )
        throw new RangeError('Identity route must be between 0 and 65535 and in the requested partition');
      // Select the registration request key, never forge or rewrite the producer's account ID.
      let key = entryKey();
      let accountId = lifecycle.registrationTarget(key);
      while (
        routeOf(accountId) === 0 ||
        (partition !== undefined && partitionOf(routeOf(accountId)!) !== partition) ||
        (exactRoute !== undefined && routeOf(accountId) !== exactRoute)
      ) {
        key = entryKey();
        accountId = lifecycle.registrationTarget(key);
      }
      const home = partitionOf(routeOf(accountId)!);
      partitions.add(home);
      const handle = `profile_${key.replaceAll('-', '')}`;
      const reservation = await lifecycle.reserveHandle({ accountId, handle, key });
      const input = { accountId, handle, reservationId: reservation.value.reservationId, key };
      const pending = await lifecycle.createPending(input);
      const proof = Object.freeze({});
      proofs.set(proof, {
        accountId,
        registrationId: pending.value.registrationId,
        authIdentityId: accountId,
        authnEpoch: 1,
      });
      await lifecycle.claimHandle({ ...input, key: entryKey(), evidence: proof });
      await lifecycle.activate({ accountId, key: entryKey(), evidence: proof });
      const claims = { accountId, clientId, scopes };
      // Partition 0 is the Global question/control home. Sealing it before the first
      // Subject exists leaves later creations past the bootstrap cursor with captured
      // dirty, so catch it up only after createHomeSubject/admitSubjectMerge.
      if (identityHomesReady && (home !== 0 || mappedHomes.has(0))) await catchUpIdentity(home);
      // Authenticate after provisioning and any home catch-up so the five-minute fixture
      // identity is current when the caller admits its first native command.
      // Use wall time, not deadlineFor: a leaked request ALS deadline is the kernel's 30s budget.
      const actor = await authenticateAccount(access, { pool, deadline: Date.now() + 300_000 }, claims);
      return { actor, bearer: await accountToken(claims) };
    }
    async function refresh(person: { actor: AccountActor; bearer: string }) {
      const claims = {
        accountId: person.actor.accountId,
        clientId: person.actor.clientId,
        scopes: person.actor.scopes,
        authnEpoch: person.actor.authnEpoch,
        requestedBy: person.actor.requestedBy,
      };
      const bearer = await accountToken(claims);
      const actor = await access.authenticate(bearer, { pool, deadline: Date.now() + 300_000 });
      if (actor.accountId !== claims.accountId) throw new Error('Reauthentication changed the fixture account');
      person.actor = actor;
      person.bearer = bearer;
      return person;
    }
    // Grant-routes and outcome-driver admit platform.governance only on a token
    // that carries the complete mounted catalogue plus gate:any. A reduced sibling
    // list is denied even when the role row exists. media:complete stays off the
    // token; it is reserved to the confidential website client.
    const steward = await identity([
      ...new Set([...actionCatalogue(kernel).keys()].filter((scope) => scope !== 'media:complete').concat('gate:any')),
    ]);
    const owner = await identity([...entryScopes, ...(options.ownerScopes ?? [])], 0);
    const other = await identity(entryScopes, 0);
    await bootstrapGovernance(pool, steward.actor.accountId);
    // platform.governance is the first Global holder. Ordinary grant commands then
    // create the steward's definition and library grants; no test-only grant rows.
    // Grant-routes authenticates that original bearer onto a fresh command boundary
    // and records the live account/resource/role binding. gate:any on those original
    // scopes covers library-gate delegation; a minted sibling token does not.
    const grants = createGrantCommands({
      pool,
      access,
      managementAction: 'access:grant',
      ...(options.clock === undefined ? {} : { clock: options.clock }),
    });
    const grantReceiptKeys = new Map<string, string>();
    const grantIntent = (
      operation: 'create' | 'revoke',
      subject: { kind: 'account'; id: string } | { kind: 'active_accounts' },
      actions: readonly string[],
    ) => JSON.stringify([operation, subject, [...actions].sort(), '(,)']);
    function grantReceiptKey(
      operation: 'create' | 'revoke',
      subject: { kind: 'account'; id: string } | { kind: 'active_accounts' },
      actions: readonly string[],
    ) {
      const intent = grantIntent(operation, subject, actions);
      let key = grantReceiptKeys.get(intent);
      if (!key) grantReceiptKeys.set(intent, (key = entryKey()));
      return key;
    }
    async function grantFacts(
      actor: AccountActor,
      granted: readonly string[],
      boundary: { pool: typeof pool; deadline: number },
    ) {
      const roles = await reader.query(
        `SELECT grant_role AS fact, subject_kind, subject_id::text AS subject
           FROM access.resource_role_grant
          WHERE route = 0 AND resource_id = $1 AND subject_id = $2
          ORDER BY grant_role`,
        [global.id, steward.actor.accountId],
      );
      const held = await reader.query(
        `SELECT action AS fact, subject_kind, subject_id::text AS subject
           FROM access.resource_grant
          WHERE route = 0 AND resource_id = $1 AND (subject_id = $2 OR subject_kind = 'active_accounts')
          ORDER BY action, subject_kind, subject`,
        [global.id, steward.actor.accountId],
      );
      const account = await reader.query(
        `SELECT kind, state, authn_fenced AS fenced, membership_inverse_complete AS complete
           FROM access.account WHERE route = $1 AND account_id = $2`,
        [routeOf(steward.actor.accountId), steward.actor.accountId],
      );
      const roleActions = [...(resourceRoleCatalogue(access)?.roles.get(PLATFORM_GOVERNANCE_ROLE) ?? [])];
      const needed = ['access:grant', 'gate:any', ...granted];
      const permitted: Record<string, boolean | string> = {};
      for (const action of needed) {
        try {
          permitted[action] = await (await accessCheck(access, actor, action, global, boundary))(pool);
        } catch (error) {
          permitted[action] = error instanceof Error ? error.message : String(error);
        }
      }
      return {
        role: PLATFORM_GOVERNANCE_ROLE,
        roleActions,
        roles: roles.rows,
        grants: held.rows,
        account: account.rows[0] ?? null,
        actor: { accountId: actor.accountId, clientId: actor.clientId, requestedBy: actor.requestedBy },
        bound: actor.accountId === steward.actor.accountId && actor.clientId === steward.actor.clientId,
        resource: global,
        requested: granted,
        deadline: boundary.deadline,
        scopes: actor.scopes.length,
        tokenScopes: needed.filter((action) => actor.scopes.includes(action)),
        missingFromToken: needed.filter((action) => !actor.scopes.includes(action)),
        missingFromRole: needed.filter((action) => !roleActions.includes(action)),
        permitted,
      };
    }
    async function grantOnDeadline(
      subject: { kind: 'account'; id: string } | { kind: 'active_accounts' },
      actions: readonly string[],
      revoke = false,
    ) {
      // grant-routes authenticates the original steward bearer onto a fresh wall-clock
      // boundary, then spreads that same object into the command. deadlineFor can
      // reuse a leaked request ALS deadline; a minted sibling token drops coverage.
      const boundary = { pool, deadline: Date.now() + 10_000 };
      const actor = await access.authenticate(steward.bearer, boundary);
      let requestedActions = [...new Set(actions)].sort();
      if (!revoke && subject.kind === 'account' && subject.id === actor.accountId) {
        const held = await Promise.all(
          requestedActions.map(async (action) => (await accessCheck(access, actor, action, global, boundary))(pool)),
        );
        requestedActions = requestedActions.filter((_, index) => !held[index]);
      }
      if (!revoke && requestedActions.length === 0) return;
      const input = {
        resource: global,
        subject,
        actions: requestedActions,
        valid: '(,)',
        key: grantReceiptKey(revoke ? 'revoke' : 'create', subject, requestedActions),
      };
      const command = { ...boundary, actor };
      try {
        if (revoke) await grants.revoke(command, input);
        else await grants.create(command, input);
        grantReceiptKeys.delete(grantIntent(revoke ? 'create' : 'revoke', subject, requestedActions));
      } catch (error) {
        throw new Error(
          `Grant ${revoke ? 'revoke' : 'create'} denied: ${error instanceof Error ? error.message : String(error)} facts=${JSON.stringify(await grantFacts(actor, actions, boundary))}`,
          { cause: error },
        );
      }
    }
    await grantOnDeadline({ kind: 'account', id: steward.actor.accountId }, [
      'definitions:publish',
      'definitions:activate',
      'subject:merge',
      'gate:personal_library',
    ]);
    // Governance bootstrap already performed the Global parent's one-time installation.
    // Extend its standing creation authority through ordinary, fully authorized grants.
    await grantOnDeadline({ kind: 'active_accounts' }, ['subject:create', 'statement:propose']);
    const original = await compileEntryRelease('original', options.gameUnits);
    const originalDigest = releaseDigest(original);
    const growthSubjects = Array.from({ length: options.growthSubjectCount ?? 0 }, () =>
      newId(routeOf(owner.actor.accountId)!),
    );
    if (growthSubjects.length > 0) {
      // The documented legacy-import window closes when native identity installation commits.
      // Seed only Semantic source rows here; Library entries still use native commands.
      const source = JSON.stringify(
        growthSubjects.map((subjectId) => ({ subject_id: subjectId, transaction_id: randomUUID() })),
      );
      await pool.query(
        `WITH source AS (
           SELECT $1::integer AS route, subject_id::uuid, transaction_id::uuid
           FROM jsonb_to_recordset($2::jsonb) AS input(subject_id text, transaction_id text)
         ), created AS (
           INSERT INTO semantic.subject
             (route,subject_id,type,recorded_transaction_id,current_facts,current_release)
           SELECT route,subject_id,'ex:Child',transaction_id,0,$3::text FROM source
           RETURNING route,subject_id,recorded_transaction_id
         )
         INSERT INTO semantic.revision
           (route,subject_id,revision,kind,release,recorded_transaction_id)
         SELECT route,subject_id,1,'create',$3::text,recorded_transaction_id FROM created`,
        [routeOf(owner.actor.accountId), source, originalDigest],
      );
      process.stderr.write(`Library growth fixture: seeded ${growthSubjects.length} historical Semantic subjects\n`);
    }
    await installIdentityEpochBootstrap(pool);
    identityHomesReady = true;
    for (const home of partitions) {
      if (home === 0) continue;
      await catchUpIdentity(home);
    }
    const grantAccountActions = (accountId: string, actions: readonly string[]) =>
      grantOnDeadline({ kind: 'account', id: accountId }, actions);

    async function sendWithHeaders(
      persona: 'owner' | 'other' | 'steward' | 'anonymous' | string,
      method: string,
      path: string,
      body?: unknown,
      extraHeaders: HeadersInit = {},
    ) {
      await drainSubjectLinks();
      await recaptureMappedHomes();
      const bearer =
        persona === 'owner'
          ? owner.bearer
          : persona === 'other'
            ? other.bearer
            : persona === 'steward'
              ? steward.bearer
              : persona === 'anonymous'
                ? null
                : persona;
      const headers = new Headers(extraHeaders);
      if (bearer) headers.set('authorization', `Bearer ${bearer}`);
      if (!headers.has('idempotency-key')) headers.set('idempotency-key', JSON.stringify(entryKey()));
      if (body !== undefined && !headers.has('content-type')) headers.set('content-type', 'application/json');
      return kernel.handle(
        new Request(`http://kernel.test${path}`, {
          method,
          headers,
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
    }
    async function send(
      persona: 'owner' | 'other' | 'steward' | 'anonymous' | string,
      method: string,
      path: string,
      body?: unknown,
      key: string = entryKey(),
    ) {
      return sendWithHeaders(persona, method, path, body, { 'idempotency-key': JSON.stringify(key) });
    }
    async function readHead(): Promise<{ digest: string; head: number } | null> {
      const response = await send('anonymous', 'GET', '/v1/definitions/active');
      if (response.status === 404) return null;
      expect(response.status).toBe(200);
      return response.json();
    }
    async function setLibraryOpen(open: boolean) {
      const response = await send(
        'steward',
        'POST',
        `/v1/platform/exposure/personal_library:${open ? 'open' : 'close'}`,
      );
      expect(response.status).toBe(200);
    }
    async function publish(release: Release) {
      const before = await readHead();
      const digest = releaseDigest(release);
      const response = await send('steward', 'POST', '/v1/definitions/releases', { release });
      expect(response.status).toBe(201);
      expect(await response.json()).toEqual({ digest });
      expect(await readHead()).toEqual(before);
      const read = await send('anonymous', 'GET', `/v1/definitions/releases/${digest}`);
      expect(read.status).toBe(200);
      expect(await read.json()).toEqual({ digest, release });
      return digest;
    }
    async function activate(digest: string) {
      const before = await readHead();
      const response = await send('steward', 'POST', `/v1/definitions/releases/${digest}:activate`, {
        expected_head: before?.head ?? null,
      });
      expect(response.status).toBe(200);
      const active = await readHead();
      expect(active?.digest).toBe(digest);
      return active!;
    }
    async function drainIdentityJob(job: IdentityJobRef) {
      if (job.epoch === 0n) return;
      const readJob = () => withReadTransaction(pool, (tx) => identityEpochStore().readJob(tx, job));
      const saved = await readJob();
      if (!saved) throw new Error('Native identity job is unavailable');
      if (saved.state === 'cancelled') return;
      if (saved.state === 'published') {
        await stepIdentityEpochAdmission(pool, job);
        return;
      }

      const searchUrl = workerEnv.OPENSEARCH_URL;
      if (!searchUrl) throw new Error('Native identity publication requires OPENSEARCH_URL');
      const searchPrefix = `library-identity-${entryKey().slice(0, 8)}-`;
      await createSubjectIndex(createOpenSearch(searchUrl), searchPrefix, 1);
      const client = await createWorkClient(databaseUrl);
      let worker: Awaited<ReturnType<typeof startErasureWorker>> | undefined;
      try {
        worker = await startErasureWorker(databaseUrl, client, { ...workerEnv, KERNEL_SEARCH_PREFIX: searchPrefix });
        const deadline = Date.now() + 60_000;
        do {
          const current = await readJob();
          if (current?.state === 'published') {
            // Release the original admission holds before running the inline bootstrap again.
            await stepIdentityEpochAdmission(pool, job);
            return;
          }
          if (current?.state === 'cancelled') return;
          await Bun.sleep(100);
        } while (Date.now() < deadline);
        const dispatch = await readLibraryMergeDispatch(pool, client, job.jobId, worker.effectsQueueWarning);
        throw new Error(`Native identity publication did not finish: ${JSON.stringify(dispatch)}\n${worker.output}`);
      } finally {
        try {
          await worker?.close();
        } finally {
          await client.close();
        }
      }
    }
    async function drainIdentityMerge(jobId: string) {
      const found = (
        await pool.query<{ epoch: string }>(
          `SELECT epoch::text AS epoch FROM semantic.identity_epoch_job
            WHERE partition_no=$1 AND job_id=$2::uuid ORDER BY epoch DESC LIMIT 1`,
          [partitionOf(routeOf(jobId)!), jobId],
        )
      ).rows[0];
      if (!found) throw new Error('Native merge identity job was not retained');
      await drainIdentityJob({ jobId, epoch: BigInt(found.epoch) });
    }
    async function awaitCurrentIdentity(subjectId: string) {
      const home = partitionOf(routeOf(subjectId)!);
      partitions.add(home);
      mappedHomes.add(home);
      for (let attempt = 0; attempt < 64; attempt++) {
        await catchUpIdentity(home);
        const mapping = await identityEpochStore().readMapping(pool, subjectId);
        const occupied = await homeCapacityOccupied(home);
        if (mapping.state === 'mapped' && !(await identityDirty(home)) && !occupied) return;
        if (mapping.state === 'pending') {
          await drainIdentityJob(mapping.job);
          continue;
        }
        const held = await heldPrearmJobs(home);
        if (held.length) {
          for (const job of held) await drainIdentityJob(job);
        }
      }
      throw new Error('Native identity mapping did not become current');
    }
    async function admitSubjectMerge(canonical: string, selected: string) {
      for (const id of [canonical, selected]) await awaitCurrentIdentity(id);
      const opened = await send('steward', 'POST', '/v1/platform/exposure/subject_identity:open');
      expect(opened.status).toBe(200);
      const mergeActions = ['subject:merge', 'gate:subject_identity'] as const;
      await grantOnDeadline({ kind: 'account', id: steward.actor.accountId }, mergeActions);
      const mergeBearer = await accountToken({
        ...steward.actor,
        scopes: [...new Set([...steward.actor.scopes, ...mergeActions])],
      });
      const response = await sendWithHeaders(
        mergeBearer,
        'POST',
        '/v1/subjects:merge',
        { subjects: [canonical, selected] },
        { 'idempotency-key': JSON.stringify(entryKey()) },
      );
      expect(response.status).toBe(202);
      const body = (await response.json()) as { operation: { id: string } };
      const location = `/v1/subjectIdentityOperations/${body.operation.id}`;
      expect(response.headers.get('location')).toBe(location);
      await drainIdentityMerge(body.operation.id);
      for (const id of [canonical, selected]) await awaitCurrentIdentity(id);
      const completed = await send(mergeBearer, 'GET', location);
      expect(completed.status).toBe(200);
      expect(await completed.json()).toMatchObject({
        operation: { id: body.operation.id, done: true, result: { survivor: canonical, redirected: selected } },
      });
    }
    async function createSubject(vertical: ProfileVertical, label: string = vertical) {
      const response = await send('owner', 'POST', '/v1/subjects', {
        type: entryTypes[vertical],
        labels: { en: label },
      });
      expect(response.status).toBe(201);
      const body = (await response.json()) as { subject: { id: string; type: string } };
      expect(body.subject.type).toBe(entryTypes[vertical]);
      const id = body.subject.id;
      partitions.add(partitionOf(routeOf(id)!));
      await drainSubjectLinks();
      await awaitCurrentIdentity(id);
      return id;
    }
    function homeKey(accountId: string, home = partitionOf(routeOf(accountId)!)) {
      let key = entryKey();
      let route = subjectTarget(routeKey, accountId, key).route;
      while (partitionOf(route) !== home || route === 0) {
        key = entryKey();
        route = subjectTarget(routeKey, accountId, key).route;
      }
      return key;
    }
    async function createHomeSubject(
      vertical: ProfileVertical,
      person: { actor: AccountActor; bearer: string },
      home = partitionOf(routeOf(person.actor.accountId)!),
      label: string = vertical,
    ) {
      partitions.add(home);
      const key = homeKey(person.actor.accountId, home);
      const response = await send(
        person.bearer,
        'POST',
        '/v1/subjects',
        {
          type: entryTypes[vertical],
          labels: { en: label },
        },
        key,
      );
      expect(response.status).toBe(201);
      const body = (await response.json()) as { subject: { id: string; type: string } };
      expect(body.subject.type).toBe(entryTypes[vertical]);
      expect(partitionOf(routeOf(body.subject.id)!)).toBe(home);
      partitions.add(home);
      await drainSubjectLinks();
      await awaitCurrentIdentity(body.subject.id);
      return body.subject.id;
    }
    async function inspect(accountId = owner.actor.accountId) {
      const client = await reader.connect();
      try {
        await client.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const rows = async (sql: string, parameters: unknown[] = [routeOf(accountId), accountId]) =>
          (await client.query(sql, parameters)).rows;
        const result = {
          entries: await rows(
            'SELECT to_jsonb(f) AS row FROM library.entry f WHERE route=$1 AND account_id=$2 ORDER BY subject_id',
          ),
          deletedEntries: await rows(
            'SELECT to_jsonb(f) AS row FROM library.entry_deleted f WHERE route=$1 AND account_id=$2 ORDER BY deletion_id',
          ),
          ownerCounter: await rows(
            'SELECT to_jsonb(f) AS row FROM library.owner_write_counter f WHERE route=$1 AND account_id=$2',
          ),
          factSourceHead: await rows(
            'SELECT to_jsonb(f) AS row FROM library.fact_source_head f WHERE route=$1 AND account_id=$2',
          ),
          sessions: await rows(
            'SELECT to_jsonb(f) AS row FROM library.progress_session f WHERE route=$1 AND account_id=$2 ORDER BY session_id',
          ),
          copies: await rows(
            'SELECT to_jsonb(f) AS row FROM library.copy f WHERE route=$1 AND account_id=$2 ORDER BY copy_id',
          ),
          entitlements: await rows(
            'SELECT to_jsonb(f) AS row FROM commerce.entitlement f WHERE route=$1 AND account_id=$2 ORDER BY entitlement_id',
          ),
          follows: await rows(
            'SELECT to_jsonb(f) AS row FROM library.follow f WHERE route=$1 AND account_id=$2 ORDER BY target_id',
          ),
          receipts: await rows(
            'SELECT to_jsonb(f) AS row FROM core.receipt f WHERE partition_no=$1 AND principal_id=$2 ORDER BY command_kind,idempotency_key',
            [partitionOf(routeOf(accountId)!), accountId],
          ),
          events: await rows(
            'SELECT to_jsonb(f) AS row FROM core.outbox f WHERE partition_no=$1 AND subject=$2 ORDER BY position,event_seq',
            [partitionOf(routeOf(accountId)!), accountId],
          ),
          partition: await rows('SELECT to_jsonb(p) AS row FROM core.partition p WHERE partition_no=$1', [
            partitionOf(routeOf(accountId)!),
          ]),
        };
        await client.query('COMMIT');
        return result;
      } catch (error) {
        await client.query('ROLLBACK');
        throw error;
      } finally {
        client.release();
      }
    }
    const replacement = await compileEntryRelease('replacement', options.gameUnits);
    await publish(original);
    const replacementDigest = await publish(replacement);
    await activate(originalDigest);
    await setLibraryOpen(true);
    if (options.openLibraryPortability) {
      const opened = await send('steward', 'POST', '/v1/platform/exposure/library_portability:open');
      expect(opened.status).toBe(200);
    }
    // A native, authorized baseline must finish before any expected missing profile behavior.
    const baseline = await createSubject('game');
    const accepted = await withRequestDeadline(Date.now() + 30_000, () =>
      commands.putEntry(owner.actor, baseline, { state: 'planned' }, entryKey()),
    );
    expect(accepted.value.entry.subjectId).toBe(baseline);
    await awaitCurrentIdentity(baseline);
    if (growthSubjects.length > 0) {
      const home = partitionOf(routeOf(growthSubjects[0]!)!);
      mappedHomes.add(home);
      let reported = 0;
      await catchUpIdentity(home, (step) => {
        if (step >= reported + 4) {
          reported = step;
          process.stderr.write(`Library growth fixture: identity bootstrap step ${step}\n`);
        }
      });
    }
    await Promise.all([refresh(steward), refresh(owner), refresh(other)]);
    expect((await commands.readEntry(owner.actor, baseline)).state).toBe('planned');
    expect((await send('owner', 'GET', `/v1/libraryEntries/${baseline}`)).status).toBe(200);

    return {
      handle: (request: Request) => kernel.handle(request),
      pool,
      access,
      workerEnv,
      tokens,
      commands,
      owner,
      other,
      steward,
      original,
      replacement,
      originalDigest,
      replacementDigest,
      baselineSubject: baseline,
      growthSubjects,
      identity,
      refresh,
      send,
      sendWithHeaders,
      createSubject,
      createHomeSubject,
      homeKey,
      catchUpIdentity,
      recaptureMappedHomes,
      awaitCurrentIdentity,
      admitSubjectMerge,
      drainIdentityMerge,
      publish,
      activate,
      readHead,
      inspect,
      async historical(identity: { actor: AccountActor; bearer: string }) {
        const open = await send('steward', 'POST', '/v1/platform/exposure/reading_progress:open');
        expect(open.status).toBe(200);
        const receipts = createProfileReceiptObservations(pool);
        return {
          receipts,
          ...createProfileHistoricalNativeFixture({
            pool,
            actor: identity.actor,
            ...(options.clock === undefined ? {} : { clock: options.clock }),
            createSubject: () => createSubject('game'),
            send: (method, path, body, key) => send(identity.bearer, method, path, body, key),
            receipts,
          }),
        };
      },
      setLibraryOpen,
      async grantLibraryGate(accountId: string) {
        await grantOnDeadline({ kind: 'account', id: accountId }, ['gate:personal_library']);
      },
      grantAccountActions,
      async revokeLibraryGate(accountId: string) {
        await grantOnDeadline({ kind: 'account', id: accountId }, ['gate:personal_library'], true);
      },
      unknownSubject: () => newId(0x6e31),
      async suspend(accountId: string) {
        await createSuspensionCommands({ pool, access, clock: options.clock ?? (() => new Date()) }).suspend(
          context(steward.actor),
          {
            accountId,
            key: entryKey(),
          },
        );
      },
      async revokeIdentity(accountId: string) {
        await lifecycle.raiseFence({ accountId, key: entryKey() });
      },
      async close() {
        await Promise.all([...(options.pool ? [] : [pool.end()]), reader.end()]);
      },
    };
  } catch (error) {
    await Promise.all([...(options.pool ? [] : [pool.end()]), reader.end()]);
    throw error;
  }
}
