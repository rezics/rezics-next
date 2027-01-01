import { memoizedValue } from '../memoized.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { withConnection } from '../database/pool.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { REALM_DISCOVERY_NATIVE_EVENTS, realmDiscoveryInvalidation } from './native-bindings.ts';
import singleSubjectKeys from './discovery-single-subject-keys.sql';
import type { DiscoveryKey } from './discovery.ts';
import type { DiscoveryProjection } from './account-discovery.ts';
import type { CreditDependents } from './credit-dependent-run.ts';
import type { Pool } from 'pg';
import { createProjectionIntake, projectBatch, type Envelope } from '../events/log.ts';
import { lookupEventType } from '../events/catalogue.ts';
import { SEARCH_GLOBAL_CONTEXT as GLOBAL_CONTEXT } from './global-context.ts';
import { STANDARD_QUESTION_ID } from '../rating/standard-question.ts';
import type { Relay } from '../events/relays.ts';
import type { BookBirthAdmission } from './discovery-book-dispatch.ts';
import { isScheduledRelay, settleRelayInputs } from '../events/relay-inputs.ts';
import { prepareBoundedSortKeys } from './bounded-sort-keys.ts';
import { documentActions, validateIndexObservation } from './document.ts';
import { SEARCH_IDENTITY_WRITER_CHUNK } from './contract/indexing.ts';
import type { SearchWriterGuard } from './writer-guard.ts';
import type { SubjectBirthObservation } from './subject-birth-custody.ts';
import type { OpenSearch } from './opensearch.ts';
import { subjectPartition, type SubjectListingSource, type SubjectSource } from './source.ts';
import { writeIndexActions } from './write-actions.ts';
import { readCreditIndexSnapshot } from './credit-index.ts';
import {
  CANONICAL_GENERATION_COMMITTED,
  CANONICAL_GENERATION_CONTINUATION,
  CANONICAL_GENERATION_DELIVERED,
  CANONICAL_GENERATION_REBUILD_CONTINUED,
} from '../semantic/canonical-generation-events.ts';
import {
  CREDIT_HOLDER_REFRESH,
  LINKS_CHANGED,
  LINKS_PROJECTED,
  SEMANTIC_LOCATOR_ADVANCED,
  SUBJECT_PAGE_DEPENDENCIES_CHANGED,
  SUBJECT_PAGE_WORK_COMMITTED,
} from '../semantic/events.ts';
import { TEMPLATE_CHANGED } from '../templates/events.ts';
import { DISCOVERY_CREDIT_POSITION_ADVANCED } from './query-events.ts';
import { SEARCH_IDENTITY_WRITER_CHANGED } from './identity-epoch-participant-events.ts';

export { IndexWriteError } from './write-actions.ts';

/** Internal composition only: admission must reject or await the same real apply exactly once. */
export type SubjectApplyGuard = (
  partition: number,
  envelopes: readonly Envelope[],
  apply: () => Promise<void>,
) => Promise<void>;

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export { validateIndexObservation as validateObservation } from './document.ts';

const SUBJECT_LISTED = 'com.rezics.library.subject.listed.v1';

/** Lifecycle invalidations carry only the native subject/candidate identities.
 * Context lifecycle events have the same event names but are not subject mutations. */
export function subjectChanged(event: Envelope['events'][number]): boolean {
  if (event.type === CREDIT_HOLDER_REFRESH) return true;
  if (event.type.startsWith('com.rezics.subject.') || event.type === SUBJECT_LISTED) return true;
  if (!['com.rezics.semantic.record.deleted.v1', 'com.rezics.semantic.record.restored.v1'].includes(event.type))
    return false;
  return (
    lookupEventType(event.type)?.Check(event.data) === true &&
    record(event.data) &&
    event.data.kind === 'candidate' &&
    event.data.subject === event.subject
  );
}

// Only this parsed batch can offer custody to its own scheduled writer.
// A copied observation, adapter or direct invocation retains positioned admission.
// PostgreSQL independently confirms the exact pending slots in both transactions.
const issuedBirths = new WeakMap<
  SubjectBirthObservation,
  { writer: SearchWriterGuard; partition: number; id: string; obligation: bigint }
>();

export function claimSubjectBirth(
  writer: SearchWriterGuard,
  partition: number,
  id: string,
  obligation: bigint,
  observation?: SubjectBirthObservation,
) {
  if (!observation) return undefined;
  const grant = issuedBirths.get(observation);
  if (grant?.writer !== writer || grant.partition !== partition || grant.id !== id || grant.obligation !== obligation)
    return undefined;
  issuedBirths.delete(observation);
  return observation;
}

function subjectBirth(event: Envelope['events'][number]): boolean {
  return (
    event.type === 'com.rezics.subject.created.v1' &&
    lookupEventType(event.type)?.Check(event.data) === true &&
    record(event.data) &&
    event.data.id === event.subject
  );
}

function birthReceipt({ events }: Envelope): boolean {
  if (events.length !== 1) return false;
  const { type } = events[0]!;
  return type === SEARCH_IDENTITY_WRITER_CHANGED || type === LINKS_PROJECTED || type === SUBJECT_PAGE_WORK_COMMITTED;
}

// A backlog can combine independent originals into a bulk repair. Isolate
// them only when the *entire* read is distinct births and known inert work.
// Keep every edit, erasure, mixed owner and repeated key on the full path.
function birthPrefix(envelopes: readonly Envelope[], owner: 'subject' | 'discovery'): number {
  const ids = new Set<string>();
  let first = -1;
  let second = -1;
  for (const [index, envelope] of envelopes.entries()) {
    const [birth, ...rest] = envelope.events;
    if (!birth) return envelopes.length;
    if (birthReceipt(envelope)) continue;
    const id = birth.subject;
    if (
      !id ||
      !subjectBirth(birth) ||
      ids.has(id) ||
      routeOf(id) === null ||
      subjectPartition(id) !== envelope.partition ||
      rest.length > 15 ||
      rest.some(
        (event) =>
          event.subject !== id || (event.type !== LINKS_CHANGED && event.type !== SUBJECT_PAGE_DEPENDENCIES_CHANGED),
      )
    )
      return envelopes.length;
    ids.add(id);
    if (first < 0) first = index;
    else if (second < 0) second = index;
  }
  if (first < 0) return envelopes.length;
  // Subject's native reservation checks checkpoint = origin - 1. A
  // maintenance prefix must commit before the birth may even be nominated.
  if (owner === 'subject' && first > 0) return first;
  // Keep trailing receipts with their original. Recovery needs the full
  // captured floor and its normal maintenance look-ahead after applying.
  return second < 0 ? envelopes.length : second;
}

// Both projections use the same closed payload. Refuse the entire page on any foreign
// address before a writer sees it. A hint supplies no name or membership evidence.
function creditHolders(event: Envelope['events'][number], partition: number): string[] {
  if (event.subject != null || lookupEventType(event.type)?.Check(event.data) !== true)
    throw new TypeError('Invalid search holder refresh');
  const { subjects } = event.data as { subjects: string[] };
  if (subjects.some((id) => routeOf(id) === null || subjectPartition(id) !== partition))
    throw new TypeError('Invalid search holder home');
  return subjects;
}

function subjectIndexKeys(partition: number, envelopes: readonly Envelope[]): string[] {
  const ids: string[] = [];
  const seen = new Set<string>();
  for (const envelope of envelopes) {
    if (envelope.partition !== partition) continue;
    for (const event of envelope.events) {
      if (event.type === CREDIT_HOLDER_REFRESH) {
        for (const id of creditHolders(event, partition)) {
          if (seen.has(id)) continue;
          seen.add(id);
          ids.push(id);
        }
        continue;
      }
      if (subjectChanged(event)) {
        if (!event.subject || seen.has(event.subject)) continue;
        if (subjectPartition(event.subject) !== partition) continue;
        seen.add(event.subject);
        ids.push(event.subject);
        continue;
      }
      if (event.type !== 'com.rezics.rating.public_figure.changed.v1') continue;
      const validator = lookupEventType(event.type);
      if (!validator?.Check(event.data)) continue;
      const data = event.data as { questionId: string; populationId: string; subjectId: string };
      // Event metadata is an invalidation hint only. Accept its anchor after proving the
      // registered identity agrees with the envelope and the current public contract.
      if (
        data.questionId !== STANDARD_QUESTION_ID ||
        data.populationId !== GLOBAL_CONTEXT.id ||
        event.subject !== data.subjectId ||
        seen.has(data.subjectId)
      )
        continue;
      try {
        if (subjectPartition(data.subjectId) !== partition) continue;
      } catch {
        continue;
      }
      seen.add(data.subjectId);
      ids.push(data.subjectId);
    }
  }
  return ids;
}

export function createSubjectIndexer(options: {
  pool: Pool;
  search: OpenSearch;
  source: SubjectSource;
  listing: SubjectListingSource;
  index: string;
  consumer: string;
  aroundApply?: SubjectApplyGuard;
  /** Trusted native runner composition; independent of aroundApply/privacy repair. */
  writer?: SearchWriterGuard;
  wakeCatalogue?: (index: string) => void | Promise<void>;
  envelopes?: number;
}): Relay {
  const intake =
    options.writer && !options.aroundApply ? createProjectionIntake(options.pool, options.consumer) : undefined;
  return {
    consumer: options.consumer,
    ...(intake &&
      options.envelopes === undefined && {
        projectionPage: {
          intake,
          unaffected: (envelopes: readonly Envelope[]) =>
            subjectIndexKeys(envelopes[0]!.partition, envelopes).length === 0,
        },
      }),
    run(partition, trace) {
      let selected: string[] | undefined;
      return projectBatch(options.pool, {
        consumer: options.consumer,
        partition,
        ...(intake && { intake }),
        ...(intake &&
          options.writer?.writeBornSubject &&
          options.envelopes === undefined &&
          isScheduledRelay(options.pool) && {
            prefixLength: (input: readonly Envelope[]) => birthPrefix(input, 'subject'),
          }),
        ...(trace ? { trace } : {}),
        ...(options.envelopes === undefined ? {} : { envelopes: options.envelopes }),
        ...(options.writer && !options.aroundApply && { checkpointMaintenanceEvent: SEARCH_IDENTITY_WRITER_CHANGED }),
        // An independent coverage guard can have work even when no document changes.
        ...(options.aroundApply
          ? {}
          : {
              noEffects(envelopes: readonly Envelope[]) {
                selected = subjectIndexKeys(partition, envelopes);
                return selected.length === 0;
              },
            }),
        apply: async (envelopes) => {
          const apply = async () => {
            const ids = selected ?? subjectIndexKeys(partition, envelopes);
            if (ids.length === 0) return;

            // Every chunk must cover the entire captured batch that this apply will acknowledge.
            const obligation = envelopes.at(-1)!.position;
            const [id] = ids;
            if (
              !options.aroundApply &&
              options.writer?.writeBornSubject &&
              ids.length === 1 &&
              id &&
              isScheduledRelay(options.pool) &&
              envelopes.some(({ events }) => events.some((event) => event.subject === id && subjectBirth(event)))
            ) {
              const first = envelopes[0]!;
              const [birth] = first.events;
              // Custody observes one birth. The Source must still cover
              // the last receipt, including an interrupted writer's marker.
              const singleton =
                envelopes.every((entry, n) => !n || birthReceipt(entry)) &&
                first.partition === partition &&
                first.events.length <= 16 &&
                birth?.subject === id &&
                subjectBirth(birth) &&
                first.events.every(
                  (event, n) =>
                    n === 0 ||
                    (event.type !== 'com.rezics.subject.created.v1' &&
                      event.type !== 'com.rezics.history.minimized.v1'),
                );
              if (!singleton) return options.writer.writeBornSubject(partition, id, obligation);
              const observation = Object.freeze({
                epoch: first.epoch,
                position: String(first.position),
                ids: Object.freeze(first.events.map((event) => event.id)),
              });
              issuedBirths.set(observation, { writer: options.writer, partition, id, obligation });
              try {
                await options.writer.writeBornSubject(partition, id, obligation, observation);
              } finally {
                issuedBirths.delete(observation);
              }
              return;
            }
            for (let offset = 0; offset < ids.length; offset += 1000)
              await applySubjectKeys(options, partition, ids.slice(offset, offset + 1000), obligation);
          };
          await guardedApply(options.aroundApply, partition, envelopes, apply);
          // The writer completed this batch. The receiver independently checks
          // the durable reduction, physical delete and original publication.
          if (
            options.wakeCatalogue &&
            envelopes.some(({ events }) =>
              events.some(
                ({ type, data }) =>
                  type === 'com.rezics.subject.visibility_changed.v1' &&
                  record(data) &&
                  (data.visibility === 'hidden' || data.visibility === 'taken_down'),
              ),
            )
          ) {
            const notice = options.wakeCatalogue(options.index);
            if (notice) await notice;
          }
        },
      });
    },
  };
}

function discoveryMaintenanceEvents(): ReadonlySet<string> {
  return memoizedValue(
    discoveryMaintenanceEvents,
    () =>
      new Set([
        // These confirm receipt by other projections. Discovery invalidations
        // arrive from the changed original, never from this derived bookkeeping.
        LINKS_PROJECTED,
        SUBJECT_PAGE_WORK_COMMITTED,
        CANONICAL_GENERATION_COMMITTED,
        CANONICAL_GENERATION_CONTINUATION,
        CANONICAL_GENERATION_DELIVERED,
        CANONICAL_GENERATION_REBUILD_CONTINUED,
        SEMANTIC_LOCATOR_ADVANCED,
        SEARCH_IDENTITY_WRITER_CHANGED,
        DISCOVERY_CREDIT_POSITION_ADVANCED,
      ]),
  );
}

async function readDiscoverySubjectKeys(
  pool: Pool,
  { prefix, generation }: DiscoveryProjection['target'],
  partition: number,
  ids: readonly string[],
): Promise<DiscoveryKey[]> {
  // Both tables enforce the UUID route. Expose one exact key to the planner
  // without dropping retained kinds when the Subject changes or disappears.
  const route = ids.length === 1 ? routeOf(ids[0]!) : null;
  const keys: DiscoveryKey[] = [];
  for (let offset = 0; offset < ids.length; offset += 256) {
    const rows = await withConnection(pool, async (client) => {
      const query =
        route !== null && partitionOf(route) === partition
          ? {
              name: 'search_discovery_single_subject_keys_v2',
              text: singleSubjectKeys.sql,
              values: nativeQueryValues(singleSubjectKeys, {
                route,
                id: ids[0]!,
                prefix,
                generation: BigInt(generation),
              }),
            }
          : {
              ...(ids.length === 1 && { name: 'search_discovery_single_subject_keys_v1' }),
              text: `SELECT subject_id::text AS id,route,type AS kind FROM semantic.subject WHERE route >= $1 AND route < $2 AND subject_id=ANY($3::uuid[])
             UNION SELECT source_id::text,route,kind FROM search.discovery_copy WHERE prefix=$4 AND generation=$5
             AND route >= $1 AND route < $2 AND source_id=ANY($3::uuid[]) AND kind <> 'account'`,
              values: [partition * 16, (partition + 1) * 16, ids.slice(offset, offset + 256), prefix, generation],
            };
      return (await client.query<{ id: string; route: number; kind: string }>(query)).rows;
    });
    keys.push(...rows.map((row): DiscoveryKey => ({ owner: 'semantic', ...row })));
  }
  return keys;
}

/** The shared relay captures both owners in one 64-envelope checkpoint obligation. */
export function createDiscoveryIndexer(pool: Pool, projection: DiscoveryProjection, consumer: string): Relay {
  const intake = createProjectionIntake(pool, consumer);
  const maintenanceEvents = discoveryMaintenanceEvents();
  const unaffected = (envelopes: readonly Envelope[]) =>
    envelopes.every(({ events }) => events.every(({ type }) => maintenanceEvents.has(type)));
  let admitBirth: ReturnType<DiscoveryProjection['createBookBirthAdmission']> | undefined;
  return {
    consumer,
    projectionPage: { unaffected, intake },
    run(partition, trace) {
      let admission: BookBirthAdmission | undefined;
      return projectBatch(pool, {
        consumer,
        partition,
        intake,
        ...(isScheduledRelay(pool) && {
          prefixLength: (input: readonly Envelope[]) => birthPrefix(input, 'discovery'),
        }),
        ...(trace ? { trace } : {}),
        checkpointMaintenanceEvent: SEARCH_IDENTITY_WRITER_CHANGED,
        noEffects: unaffected,
        apply: async (envelopes) => {
          const subjects = new Set<string>(),
            births = new Set<string>(),
            accounts = new Set<string>(),
            collections = new Set<string>(),
            templates = new Set<string>(),
            realms = new Set<string>();
          const changedCreators = new Set<string>();
          let creatorChanged = false;
          for (const envelope of envelopes)
            for (const event of envelope.events) {
              if (REALM_DISCOVERY_NATIVE_EVENTS.includes(event.type)) {
                const invalidation = await realmDiscoveryInvalidation(event);
                if (invalidation?.target.kind === 'realm' && subjectPartition(invalidation.target.id) === partition)
                  realms.add(invalidation.target.id);
              }
              if (event.type === TEMPLATE_CHANGED) {
                if (
                  !event.subject ||
                  routeOf(event.subject) === null ||
                  subjectPartition(event.subject) !== partition ||
                  lookupEventType(event.type)?.Check(event.data) !== true ||
                  !record(event.data) ||
                  event.data.templateId !== event.subject
                )
                  throw new TypeError('Invalid routed template discovery event');
                templates.add(event.subject);
                continue;
              }
              if (event.type === CREDIT_HOLDER_REFRESH) {
                for (const id of creditHolders(event, partition)) subjects.add(id);
                continue;
              }
              const changedSubject = subjectChanged(event);
              const changedAccount = [
                'com.rezics.access.account-discovery-changed.v1',
                'com.rezics.access.account-updated.v1',
                'com.rezics.access.account-tombstoned.v1',
              ].includes(event.type);
              const changedCollection = [
                'com.rezics.library.collection.updated.v1',
                'com.rezics.library.collection.deleted.v1',
                'com.rezics.library.collection.listing.changed.v1',
              ].includes(event.type);
              if (
                !changedSubject &&
                !changedAccount &&
                !changedCollection &&
                event.type !== 'com.rezics.rating.public_figure.changed.v1'
              )
                continue;
              if (!event.subject || subjectPartition(event.subject) !== partition) continue;
              if (changedSubject) {
                subjects.add(event.subject);
                changedCreators.add(event.subject);
                if (event.type !== SUBJECT_LISTED) creatorChanged = true;
              }
              if (envelope.partition === partition && subjectBirth(event)) births.add(event.subject);
              if (event.type === 'com.rezics.rating.public_figure.changed.v1') {
                const data = event.data;
                if (
                  record(data) &&
                  data.questionId === STANDARD_QUESTION_ID &&
                  data.populationId === GLOBAL_CONTEXT.id &&
                  data.subjectId === event.subject
                ) {
                  subjects.add(event.subject);
                  changedCreators.add(event.subject);
                }
              }
              if (changedAccount) accounts.add(event.subject);
              if (
                changedCollection &&
                lookupEventType(event.type)?.Check(event.data) === true &&
                record(event.data) &&
                typeof event.data.collectionId === 'string' &&
                event.data.collectionId === event.subject &&
                routeOf(event.subject) !== null
              )
                collections.add(event.subject);
            }
          const keys: DiscoveryKey[] = [...accounts].map((id) => ({
            owner: 'accounts',
            kind: 'account',
            id,
            route: routeOf(id)!,
          }));
          if (
            isScheduledRelay(pool) &&
            subjects.size === 1 &&
            births.size === 1 &&
            !accounts.size &&
            !collections.size &&
            !templates.size &&
            !realms.size &&
            !envelopes.some(({ events }) => events.some(({ type }) => type === 'com.rezics.definitions.activated.v1'))
          )
            admission = (admitBirth ??= projection.createBookBirthAdmission())(partition);
          let dependents: CreditDependents = [];
          if (subjects.size) {
            const ids = [...subjects];
            // Both readers use the captured IDs. The native kind and old copy keys are only
            // needed when assembling the writes. Keep the grant until their SQL has released.
            // Listing counts and standard figures change the local document, never a credited
            // creator's name witness. Mixed batches retain the complete invalidation set.
            const readReverse = creatorChanged
              ? Promise.resolve().then(() => projection.creditDependents({ creators: [...changedCreators] }))
              : Promise.resolve<CreditDependents>([]);
            const [local, remote] = await settleRelayInputs(
              pool,
              readDiscoverySubjectKeys(pool, projection.target, partition, ids),
              [readReverse],
            );
            if (local.status === 'rejected') throw local.reason;
            if (remote.status === 'rejected') throw remote.reason;
            keys.push(...local.value);
            dependents = remote.value;
          }
          // A creator change also nominates indexed credit hits in other partitions.
          const byHome = new Map<number, DiscoveryKey[]>([[partition, keys]]);
          function collect(rows: CreditDependents) {
            for (const dependent of rows) {
              const home = partitionOf(dependent.route);
              const group = byHome.get(home);
              if (group) group.push(dependent);
              else byHome.set(home, [dependent]);
            }
          }
          let merged = false;
          if (dependents.length) {
            admission?.skip();
            admission = undefined;
          }
          // An activated release can change every credited name's release stamp. Only its own partition's relay
          // sees the event, so each stale work is refreshed once for the whole family.
          for (const envelope of envelopes)
            for (const event of envelope.events)
              if (
                envelope.partition === partition &&
                event.type === 'com.rezics.definitions.activated.v1' &&
                lookupEventType(event.type)?.Check(event.data) === true &&
                record(event.data) &&
                typeof event.data.digest === 'string'
              ) {
                const stale = await projection.creditDependents({ staleRelease: event.data.digest });
                if (!stale.length) continue;
                if (!merged && !dependents.length) dependents = stale;
                else {
                  // Different walks can nominate the same work. Keep the original whole-home union.
                  if (!merged) {
                    collect(dependents);
                    dependents = [];
                    merged = true;
                  }
                  collect(stale);
                }
              }
          if (!merged && Array.isArray(dependents)) collect(dependents);
          const groups = !merged && !Array.isArray(dependents) ? dependents.batches(partition, keys) : byHome;
          // Only the event's own home inherits its captured outbox position.
          for (const [home, group] of groups) {
            const through = home === partition ? (envelopes.at(-1)?.position ?? 0n) : 0n;
            if (home === partition && births.size)
              await projection.project(home, group, through, false, births, admission);
            else if (home !== partition) await projection.project(home, group, through, 'credit-dependent');
            else await projection.project(home, group, through);
          }
          if (collections.size > 0 && projection.metadataProducers?.collection)
            await projection.projectOwner('collection', partition, [...collections]);
          if (templates.size > 0 && projection.metadataProducers?.template) {
            const ids = [...templates];
            for (let offset = 0; offset < ids.length; offset += 100)
              await projection.projectOwner('template', partition, ids.slice(offset, offset + 100));
          }
          if (realms.size > 0 && projection.metadataProducers?.realm)
            await projection.projectOwner('realm', partition, [...realms]);
        },
      }).finally(() => admission?.skip());
    },
  };
}

/** Invoke the supplied native writer guard exactly once; this wrapper creates no authority. */
async function guardedApply(
  guard: SubjectApplyGuard | undefined,
  partition: number,
  envelopes: readonly Envelope[],
  apply: () => Promise<void>,
): Promise<void> {
  if (!guard) return apply();
  let applied: Promise<void> | undefined;
  let duplicate = false;
  let open = true;
  let guardFailure: unknown;
  let guardFailed = false;
  try {
    await guard(partition, envelopes, () => {
      if (!open) throw new Error('Subject apply guard has already returned');
      if (applied) {
        duplicate = true;
        throw new Error('Subject apply may only run once');
      }
      const running = apply();
      applied = running;
      // The guard may reject while this work is pending, so observe its rejection immediately.
      void running.catch(() => undefined);
      return running;
    });
  } catch (error) {
    guardFailed = true;
    guardFailure = error;
  } finally {
    open = false;
  }

  let applyFailure: unknown;
  let applyFailed = false;
  if (applied) {
    try {
      await applied;
    } catch (error) {
      applyFailed = true;
      applyFailure = error;
    }
  }

  if (guardFailed) throw guardFailure;
  if (duplicate || !applied) throw new Error('Subject apply guard must run apply exactly once');
  if (applyFailed) throw applyFailure;
}

/** The sole ordinary writer path, shared by finite cold population and event replay. */
export async function applySubjectKeys(
  options: Pick<Parameters<typeof createSubjectIndexer>[0], 'search' | 'source' | 'listing' | 'index' | 'writer'>,
  partition: number,
  ids: readonly string[],
  obligation: bigint,
  guard?: SubjectApplyGuard,
): Promise<void> {
  if (ids.length > 1000) throw new RangeError('A public population step accepts at most 1000 keys');
  await guardedApply(guard, partition, [], async () => {
    const chunkSize = options.writer ? SEARCH_IDENTITY_WRITER_CHUNK : 256;
    for (let offset = 0; offset < ids.length; offset += chunkSize) {
      const chunk = ids.slice(offset, offset + chunkSize);
      if (options.writer) {
        await options.writer.write(partition, chunk, obligation);
        continue;
      }
      const snapshot = await readCreditIndexSnapshot(options.source, partition, chunk);
      const subjects = validateIndexObservation(snapshot, partition, chunk, obligation);
      const indexIds = chunk.filter((id) => {
        const subject = subjects.get(id);
        return subject?.visibility === 'visible' && subject.redirect === null;
      });
      const counts = indexIds.length === 0 ? undefined : await options.listing.read(partition, indexIds);
      const actions = await prepareBoundedSortKeys(
        options.search,
        options.index,
        documentActions(snapshot, chunk, counts),
      );
      await writeIndexActions(options.search, options.index, actions);
    }
  });
}
