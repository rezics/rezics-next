import { requireChapterKindClaims } from './chapter-kind-claims.ts';
import {
  birthFields,
  simpleBookFacts,
  openedSubject,
  planBookBirth,
  prepareBirthHolder,
} from './subject-birth-opening.ts';
import { prepareBirthCanonicalCoverage } from './canonical-birth-coverage.ts';
import { IndirectSubjectBirth, subjectBirthInstall } from '../command/subject-birth.ts';
import { jsonParameter } from '../database/json.ts';
import { admitIdentityTerminalCapture, runIdentityTerminalCommand } from './identity-terminal-closure-command.ts';
import {
  beginSemanticRecordSourceSet,
  collectSemanticRecordFacts,
  prepareInitialBookBody,
  sealSemanticRecordSourceSet,
  writeInitialSubjectLabelBody,
  type SemanticRecordSourceSet,
} from './record-source-set.ts';
import {
  finishInitialSubjectPageLabel,
  publicState,
  retainSubjectPageSource,
} from './subject-page-publication-store.ts';
import {
  subjectPageFacts,
  recordSubjectPageDiff,
  invalidateSubjectPage,
  publishInitialBookFacts,
} from './subject-page-publication-native.ts';
import { disclosureAccount, keepStatementPrivate } from './statement-disclosure.ts';
import type { Source } from '@rezics/definitions/bulk';
import { SubjectRedirectError } from './contract/subject-errors.ts';
import { checkSubjectInput, checkSubjectStructure } from '@rezics/definitions/validate';
import type { DataType, Release } from '@rezics/definitions';
import type { Pool, PoolClient } from 'pg';
import {
  currentCommand,
  currentCommandReceipt,
  currentCommandResources,
  preflightCommandReceipt,
  principalCommandIdentity,
  type CommandAuthorization,
  type CommandTransaction,
  type LegacyCommandOptions,
} from '../command/command.ts';
import { requestDigest } from '../command/request.ts';
import type { AccessCheck, AccountActor, Resource } from '../request/access.ts';
import { anchorRoute, newId, partitionOf, routeOf } from '../route/route.ts';
import { type AgentSelfSource as CandidateAgentSelfSource } from './fences.ts';
import { nativeFactStore } from './adapters/fact-store.ts';
import { resolvedSemanticDomain } from './adapters/registry.ts';
import { factDataTypes, isRelationProperty, itemFacts, resolveItem, type FactRow, type Item } from './item.ts';
import { SubjectInputError } from './item.ts';
import { rejectBulkContent, rejectContent } from './rules.ts';
import { authoredAuthorization, installAuthoredStatement } from './authored.ts';
import {
  reserveSelectedFollowsCreation,
  stagedFollowsReservationEnabled,
} from './selected-follows-adoption-reservation.ts';
import { GLOBAL_SUBJECT_CONTEXT } from './contract/subject-values.ts';
import { LINK_KEYS_CHANGED, SUBJECT_REVISED } from './events.ts';
import { holderFacts } from './link-keys.ts';
import updateIdentity from './update-subject-identity.sql';
import readIdentitySubject from './candidates-read-adoption-subject.sql';
import { linkChangeEvents, linkChanges } from './link-changes.ts';
import { expandSlot, slotId } from './slots.ts';
import { matchesTarget } from './targets.ts';
import insertSubject from './create-subject.sql';
import changePartitionSubjectCount from './change-partition-subject-count.sql';
import readLabelChoicesStatement from './read-label-choices.sql';
import readSubjectStatement from './read-subject.sql';
import readSubjectIdentity from './read-subject-identity.sql';
import { readWriteItemDetails, type ItemTypeDetails } from './public-subject-facts.ts';
export { readItemDetails, readItemTypes, readLabels, type ItemTypeDetails } from './public-subject-facts.ts';
import { writeFacts } from './write-facts.ts';
import {
  AccountAgentLabelEditError,
  AccountAgentWriteDeniedError,
  accountAgentId,
  accountAgentsForSubjects,
} from './agents.ts';
import { initializeIdentitySubject } from './identity-adapters/subject-creation.ts';
import { initializeRevisionAuthorship, revisionResource } from './authorship.ts';
import { creationDeclares } from '../access/parent-creation.ts';
import { declareCommandHistory } from '../history/application/index.ts';
import { nativeSubjectReadingApplication } from './adapters/subject-reading.ts';
import { hasVerifiedReleaseDigest, type DefinitionReleaseSelection } from './definition-release-read.ts';

function composedDomain(pool?: Pool) {
  return resolvedSemanticDomain(pool);
}

export { writeFacts } from './write-facts.ts';

const BATCH_LIMIT = 256;

export const CREATE_SUBJECT = 'subject.create';
// Permanent Semantic owner-assigned receipt codec ID.
// Literal identity so this module can finish while definitions.ts is still evaluating.
const CONTEXT = '00000000-0000-8000-8000-000000000000';

export function subjectRoute(routeKey: Uint8Array, accountId: string, idempotencyKey: string) {
  return anchorRoute(routeKey, `${accountId}\n${CREATE_SUBJECT}\n${idempotencyKey}`);
}

/** Retries reach the partition holding their receipt while each attempt gets a new subject id. */
export function subjectTarget(routeKey: Uint8Array, accountId: string, idempotencyKey: string): Resource {
  const route = subjectRoute(routeKey, accountId, idempotencyKey);
  return { route, id: newId(route) };
}

export class SubjectAccessDeniedError extends Error {
  constructor() {
    super('Subject creation is not authorized');
    this.name = 'SubjectAccessDeniedError';
  }
}

export type SubjectComponent = { partition: number; epoch: number; position: bigint };
export type CreateSubjectResult = { subject: Item; component: SubjectComponent; replayed: boolean };
export type AgentSelfSource = CandidateAgentSelfSource;

export async function createSubject(
  pool: Pool,
  options: {
    actor: AccountActor;
    target: Resource;
    idempotencyKey: string;
    digest: Uint8Array;
    item: unknown;
    routeKey?: Uint8Array;
    release: DefinitionReleaseSelection;
    authorize?: AccessCheck;
    authorization?: CommandAuthorization;
    deadline?: number;
    clock?: () => Date;
    waitForContentionRetry?: LegacyCommandOptions['waitForContentionRetry'];
  },
): Promise<CreateSubjectResult> {
  const release = { ...options.release };
  let item: unknown;
  try {
    item = structuredClone(options.item);
  } catch (error) {
    const invalid = checkSubjectInput(options.item, release.release, rejectContent, true);
    if (invalid.violations.length) throw new SubjectInputError(invalid.violations);
    throw error;
  }
  const checked = checkSubjectInput(item, release.release, rejectContent, true);
  if (checked.violations.length && checkSubjectStructure(item).violations.length)
    throw new SubjectInputError(checked.violations);
  const target = { ...options.target };
  const { route, id: subjectId } = target;
  if (routeOf(subjectId) !== route) throw new RangeError('Subject target id must carry its route');
  const partition = partitionOf(route);
  const commandOptions: LegacyCommandOptions = {
    partition,
    ...(options.deadline === undefined ? {} : { deadline: options.deadline }),
    ...(options.waitForContentionRetry === undefined ? {} : { waitForContentionRetry: options.waitForContentionRetry }),
    receipt: {
      actorAccountId: options.actor.accountId,
      kind: CREATE_SUBJECT,
      key: options.idempotencyKey,
      digest: options.digest,
    },
    basis: {
      actorAccountId: options.actor.accountId,
      clientId: options.actor.clientId,
      requestedBy: options.actor.requestedBy,
    },
    authorization: authoredAuthorization(
      options.authorization ?? {
        action: 'subject:create',
        resource: target,
        denied: () => new SubjectAccessDeniedError(),
        async authorize(tx, attempt) {
          if (!options.authorize || !(await options.authorize(tx, attempt.time))) throw new SubjectAccessDeniedError();
          return 'execute';
        },
      },
      target,
    ),
    clock: options.clock,
  };
  // A current release can reject a previously committed, structurally valid input.
  // Let Core resolve its receipt under current authorization before returning that error.
  const validated = hasVerifiedReleaseDigest(release.release, release.digest) ? checked : undefined;
  const body = async (tx: CommandTransaction, { transactionId }: { transactionId: string }) => {
    const result = await writeSubjectNative(
      tx,
      transactionId,
      { target, item, release },
      { validated, routeKey: options.routeKey },
    );
    // Access supplies the admitted identity; bind every actual event, including publication events.
    await declareCommandHistory(tx, CREATE_SUBJECT, {
      response: { artifactType: 'command-receipt/v1', accounts: [] },
      events: result.events.map(() => ({ artifactType: 'outbox-event/v1' as const, accounts: [] })),
    });
    return result;
  };
  if (
    pool.options?.pipeline &&
    !checked.violations.length &&
    validated &&
    (item as { type?: string }).type === 'schema:Book' &&
    commandOptions.authorization?.finalize &&
    options.actor.requestedBy === null
  ) {
    // Pure planning is optional. Only the authorized receipt miss can turn
    // its immutable operands into an allocation or surface a validation error.
    try {
      planBookBirth(body, pool, target, item, release, checked);
    } catch {
      // An unsupported plan is evaluated through the original command body.
    }
  }
  const command = checked.violations.length
    ? await preflightCommandReceipt<Item>(pool, commandOptions)
    : await runIdentityTerminalCommand(pool, commandOptions, body);
  if (!command) throw new SubjectInputError(checked.violations);
  return {
    subject: command.value,
    component: { partition: command.partition, epoch: command.epoch, position: command.position },
    replayed: command.replayed,
  };
}

type SubjectWriteOptions = Pick<Parameters<typeof createSubject>[1], 'target' | 'item' | 'release'> & {
  source?: Source | AgentSelfSource;
  routeKey?: Uint8Array;
};

/** The same creation work for individual writes and imported records. */
export function writeSubject(tx: CommandTransaction, transactionId: string, options: SubjectWriteOptions) {
  return writeSubjectNative(tx, transactionId, options);
}

async function writeSubjectNative(
  tx: CommandTransaction,
  transactionId: string,
  options: SubjectWriteOptions,
  ordinaryCreate?: { routeKey?: Uint8Array | undefined; validated: ReturnType<typeof checkSubjectInput> | undefined },
) {
  const opening = ordinaryCreate && openedSubject(tx);
  if (!opening) await admitIdentityTerminalCapture(tx, [options.target.id]);
  const { route, id: subjectId } = options.target;
  const input = options.item as Record<string, unknown>;
  const authored = options.source === undefined;
  const checked =
    ordinaryCreate?.validated ??
    checkSubjectInput(options.item, options.release.release, authored ? rejectContent : rejectBulkContent, authored);
  if (checked.violations.length) throw new SubjectInputError(checked.violations);
  const type = typeof input?.type === 'string' ? input.type : String(input.type);
  const domain = composedDomain(currentCommandResources(tx).pool);
  const plan =
    opening?.plan ??
    domain?.subjects.plan({
      subjectId,
      item: options.item,
      type,
      release: options.release.release,
      releaseDigest: options.release.digest,
    });
  const facts = [
    ...(opening?.facts ?? plan?.facts ?? itemFacts(subjectId, options.item, type, options.release.release)),
  ];
  const dataTypes =
    (plan?.dataTypes as Record<string, DataType> | undefined) ?? factDataTypes(options.release.release, facts);
  const statementSubjects = [subjectId, ...checked.targets.map((item) => item.id)];
  const label = facts[0];
  const ordinaryBookBirth =
    ordinaryCreate !== undefined && authored && type === 'schema:Book' && creationDeclares(tx, options.target);
  // The insert checks the original's agent at its exact key. A reference to
  // that same id still needs the ordinary target type and disclosure checks.
  const birthActor = ordinaryBookBirth ? (currentCommand(tx).basis?.actorAccountId ?? null) : null;
  const initialSourceSet =
    !ordinaryBookBirth && !stagedFollowsReservationEnabled(currentCommandResources(tx).pool)
      ? await beginSemanticRecordSourceSet(tx)
      : undefined;
  const itemDetails =
    opening?.details ??
    (await readWriteItemDetails(tx, birthActor === null ? statementSubjects : statementSubjects.slice(1)));
  const privateAccounts = new Map<string, string>();
  for (const fact of facts) {
    if (fact.kind !== 'statement') continue;
    const account = await disclosureAccount(tx, options.release.release, fact.property!, fact.body);
    if (account) privateAccounts.set(fact.statement_id!, account);
  }
  assertAgentStatementAccess(
    tx,
    [
      subjectId,
      ...checked.targets
        .filter((target) => {
          const parts = target.pointer.split('/');
          return !(
            options.release.release.properties[parts[2]!]?.disclosure === 'sourceOrConsent' &&
            parts.slice(4).join('/') === 'value/content'
          );
        })
        .map((target) => target.id),
    ],
    itemDetails,
  );
  const targetErrors = checked.targets.flatMap((item) => {
    const targetType = itemDetails.get(item.id)?.type;
    return targetType && matchesTarget(options.release.release, targetType, item.targets)
      ? []
      : [{ pointer: item.pointer, code: 'out_of_range' as const }];
  });
  if (targetErrors.length) throw new SubjectInputError(targetErrors);
  if (input.statements && Object.hasOwn(input.statements, 'rezics:chapter'))
    await requireChapterKindClaims(tx, ordinaryCreate?.routeKey ?? options.routeKey, facts);
  const finishFollowsReservation = await reserveSelectedFollowsCreation(tx, options.release, facts, !authored);
  const initializesAuthorship = authored && creationDeclares(tx, revisionResource(subjectId, 1));
  const nativeLabel =
    ordinaryCreate &&
    initializesAuthorship &&
    !options.routeKey &&
    !finishFollowsReservation &&
    facts.length === 1 &&
    label?.kind === 'label' &&
    label.operation === 'assert' &&
    label.property === null &&
    label.statement_id === null &&
    label.language &&
    typeof label.body === 'string'
      ? { language: label.language, slot: label.slot_id, sequence: label.log_seq, body: label.body }
      : undefined;
  const subjectInput = {
    route,
    subject_id: subjectId,
    type,
    transaction_id: transactionId,
    ...birthFields(facts, options.release, ordinaryBookBirth && initializesAuthorship),
    check_agent_for_actor: birthActor,
    source: options.source ?? accountSource(tx, statementSubjects),
  };
  const createInitialRevision = async (sourceHome: number | null) => {
    const inserted = await insertSubject.run(tx, { ...subjectInput, source_set_home: sourceHome });
    if (!inserted) throw new Error('Native Subject birth unavailable');
    if (inserted.denied) throw new AccountAgentWriteDeniedError(subjectId);
    return inserted.source_revision;
  };
  let sourceSet: SemanticRecordSourceSet;
  if (ordinaryBookBirth && !finishFollowsReservation) {
    // Target and disclosure validation precede birth. A staged topology
    // mutation keeps separate allocation.
    sourceSet = await beginSemanticRecordSourceSet(tx, async ({ partition, transaction }) => {
      if (transaction !== transactionId) throw new TypeError('Subject birth source transaction changed');
      const revision = opening?.revision ?? (await createInitialRevision(partition));
      return revision == null ? undefined : { revision };
    });
  } else {
    sourceSet = initialSourceSet ?? (await beginSemanticRecordSourceSet(tx));
    await createInitialRevision(null);
  }
  // Historic trusted callbacks carry no creation capability and acquire no author rights.
  if (initializesAuthorship)
    await initializeRevisionAuthorship(tx, {
      subject: subjectId,
      revision: 1,
      birthReceipt: ordinaryCreate ? currentCommandReceipt(tx).storageKey : undefined,
      batchInitialGrants: ordinaryCreate !== undefined && type === 'schema:Book',
      directBook:
        ordinaryBookBirth &&
        !finishFollowsReservation &&
        !options.routeKey &&
        subjectInput.source === null &&
        privateAccounts.size === 0 &&
        (!domain ||
          (domain.ports.facts.initializeIdentity === nativeFactStore().initializeIdentity &&
            domain.ports.facts.writeFacts === nativeFactStore().writeFacts)) &&
        simpleBookFacts(facts, options.release),
    });
  const install = subjectBirthInstall(tx);
  if (install) {
    install.operations.identity = () => initializeIdentitySubject(tx, subjectId);
    prepareBirthCanonicalCoverage(tx, install, options.target, facts.filter((fact) => fact.kind === 'label').length);
  } else if (domain) await domain.subjects.initializeIdentity(tx, subjectId);
  else await initializeIdentitySubject(tx, subjectId);
  const events: { type: string; subject: string; data: unknown }[] = [
    { type: 'com.rezics.subject.created.v1', subject: subjectId, data: { id: subjectId } },
  ];
  function result() {
    // Creation has the submitted facts. Public relation totals require a separate current disclosure proof.
    const metadata = { revision: 1, release: options.release.digest, context: CONTEXT, relationCounts: {} };
    return {
      value:
        domain && plan
          ? domain.subjects.project(plan, facts, metadata)
          : resolveItem(subjectId, facts, type, dataTypes, metadata),
      events,
    };
  }

  if (nativeLabel) {
    const after = publicState(nativeLabel.body);
    const { outcome, time } = await writeInitialSubjectLabelBody(tx, sourceSet, {
      subject: subjectId,
      route,
      ...nativeLabel,
      digest: after.digest,
    });
    if (outcome?.stage !== 'done') {
      await finishInitialSubjectPageLabel(
        tx,
        { subject: { route, id: subjectId }, changeId: transactionId, outbox: events },
        {
          component: { kind: 'label', key: nativeLabel.language },
          before: { shown: false, digest: null },
          after,
          dependencies: [],
        },
        time,
        outcome,
      );
      await sealSemanticRecordSourceSet(tx, sourceSet);
    }
    return result();
  }

  for (const fact of facts) {
    if (!authored || opening || fact.kind !== 'statement') continue;
    const installed = await installAuthoredStatement(
      tx,
      subjectId,
      options.release.release,
      {
        candidate: fact.statement_id!,
        revision: 1,
        body: fact.body,
      },
      fact.property!,
    );
    fact.body = installed.body;
    events.push(...installed.events);
  }
  // Keep the ordinary staged, private, imported and document paths. A single
  // bounded Page read can cover every target and candidate of this birth.
  const initialBook =
    ordinaryBookBirth &&
    initializesAuthorship &&
    !options.routeKey &&
    !finishFollowsReservation &&
    subjectInput.source === null &&
    !privateAccounts.size &&
    events.length === 1 &&
    facts.length <= BATCH_LIMIT &&
    facts.some((fact) => fact.kind === 'statement');
  const stored = () =>
    domain && plan
      ? domain.items.storedFacts(plan.facts, options.release.digest, options.release.release)
      : facts.map((fact) => ({
          ...fact,
          release: fact.kind === 'statement' ? options.release.digest : null,
          relation: fact.kind === 'statement' && isRelationProperty(options.release.release, fact.property!),
        }));
  const body =
    initialBook && (!domain || domain.ports.facts.writeFacts === nativeFactStore().writeFacts)
      ? await prepareInitialBookBody(tx, sourceSet, subjectId, stored())
      : undefined;
  if (install && !body) throw new IndirectSubjectBirth();
  if (!body) {
    await collectSemanticRecordFacts(tx, subjectId, facts, 1);
    if (domain && plan) {
      await domain.subjects.writePlannedFacts(
        {
          tx,
          route,
          subjectId,
          item: options.item,
          type,
          release: options.release.release,
          releaseDigest: options.release.digest,
          transactionId,
        },
        plan,
      );
    } else {
      await writeFacts(tx, {
        route,
        subject_id: subjectId,
        transaction_id: transactionId,
        facts: stored(),
      });
    }
  }
  for (const fact of facts) {
    const account = privateAccounts.get(fact.statement_id!);
    if (!account) continue;
    await expandSlot(
      tx,
      subjectId,
      fact.property!,
      transactionId,
      fact.slot_id,
      isRelationProperty(options.release.release, fact.property!),
    );
    await keepStatementPrivate(tx, {
      subject: subjectId,
      candidate: fact.statement_id!,
      slot: fact.slot_id,
      property: fact.property!,
      body: fact.body,
      account,
      revision: 1,
      release: options.release.release,
    });
  }
  await finishFollowsReservation?.();
  if (!initialBook) await changePartitionSubjectCount.run(tx, { partition_no: partitionOf(route), delta: 1 });
  const changes = linkChanges(
    [],
    facts.filter((fact) => !privateAccounts.has(fact.statement_id!)),
    dataTypes,
    {
      subject: subjectId,
      release: options.release.release,
      type,
    },
  );
  events.push(...linkChangeEvents(subjectId, 1, 0, changes));
  if (initialBook) {
    await publishInitialBookFacts(tx, subjectId, facts, options.release.release, sourceSet, events, body);
    if (install && events.length === 3) prepareBirthHolder(tx, install, subjectId, changes);
    return result();
  }
  if (options.source && 'source' in options.source && options.routeKey)
    await retainSubjectPageSource(tx, {
      subject: { route, id: subjectId },
      candidates: facts.flatMap((f) => (f.statement_id ? [f.statement_id] : [])),
      source: options.source,
      routeKey: options.routeKey,
    });
  await recordSubjectPageDiff(
    tx,
    subjectId,
    transactionId,
    new Map(),
    await subjectPageFacts(
      tx,
      subjectId,
      facts.filter((fact) => !privateAccounts.has(fact.statement_id!)),
      options.release.release,
      options.routeKey,
    ),
    events,
    { initialize: true },
  );
  await sealSemanticRecordSourceSet(tx, sourceSet, { verifyInScopedHistory: ordinaryBookBirth });
  return result();
}

type SubjectReadRow = {
  id: string;
  account: string | null;
  redirect: string | null;
  type: string;
  revision: number;
  security_revision: string;
  release: string;
  fact_revision: number | null;
  fact_release: string | null;
  slot_id: string | null;
  log_seq: number | null;
  operation: FactRow['operation'] | null;
  kind: FactRow['kind'] | null;
  language: string | null;
  property: string | null;
  statement_id: string | null;
  body: unknown;
};

function listed<T>(result: T[] | T | null): T[] {
  if (result == null) return [];
  return Array.isArray(result) ? result : [result];
}

export type RelatedState = import('./subject-reading-application.ts').RelatedState;
export type { SubjectReadOptions, SubjectReadResult } from './subject-reading-application.ts';

export function readSubject(
  pool: Pool,
  id: string,
  authorize: (client: PoolClient) => Promise<boolean>,
  context = GLOBAL_SUBJECT_CONTEXT,
  routeKey: Uint8Array,
  options: import('./subject-reading-application.ts').SubjectReadOptions = {},
) {
  return nativeSubjectReadingApplication().readSubject(pool, id, authorize, context, routeKey, options);
}

export { readRelated, loadRelated } from './related-subject-read.ts';

export function accountSource(tx: CommandTransaction, statementSubjects: readonly string[]): AgentSelfSource | null {
  const basis = currentCommand(tx).basis;
  if (!basis || basis.actorAccountId === null) return null;
  const subject = accountAgentId(basis.actorAccountId);
  return statementSubjects.includes(subject) ? { kind: 'agent', subject } : null;
}

export function assertAgentStatementAccess(
  tx: CommandTransaction,
  ids: readonly string[],
  details: ReadonlyMap<string, ItemTypeDetails>,
): void {
  const basis = currentCommand(tx).basis;
  if (!basis) return;
  for (const id of new Set(ids)) {
    const agent = details.get(id);
    if (agent?.agentAccountId && !agent.agentVerified && agent.agentAccountId !== basis.actorAccountId)
      throw new AccountAgentWriteDeniedError(id);
  }
}

function assertBatch(ids: readonly string[], message: string): void {
  if (ids.length > BATCH_LIMIT) throw new TypeError(message);
}

function groupsOf(ids: readonly string[]): Map<number, string[]> {
  const groups = new Map<number, string[]>();
  const seen = new Set<string>();
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const route = routeOf(id);
    if (route === null) continue;
    const partition = partitionOf(route);
    const group = groups.get(partition) ?? [];
    group.push(id);
    groups.set(partition, group);
  }
  return groups;
}

/** Chosen-label inputs use one statement per partition, including the original-language slot. */
export async function readLabelChoices(
  pool: Pool,
  ids: readonly string[],
): Promise<Map<string, { labels: Item['labels']; original: string | null }>> {
  assertBatch(ids, 'A label fill accepts at most 256 ids');
  const labels = new Map<string, { labels: Item['labels']; original: string | null }>();
  await Promise.all(
    [...groupsOf(ids)].map(async ([partition, subjectIds]) => {
      const rows = (await readLabelChoicesStatement.run(pool, {
        partition_no: partition,
        context_id: GLOBAL_SUBJECT_CONTEXT,
        subjects: subjectIds.map((id) => ({ route: routeOf(id)!, id, original: slotId(id, 'schema:inLanguage') })),
      })) as { id: string; labels: Record<string, string>; original: string | null }[];
      for (const row of rows) labels.set(row.id, { labels: row.labels ?? {}, original: row.original });
    }),
  );
  return labels;
}

const UPDATE_SUBJECT_IDENTITY = 'subject.update_identity';

/** Update communal identity facts and retain their source history with the projection events. */
export async function updateSubjectIdentity(
  pool: Pool,
  options: {
    subject: string;
    labels?: Record<string, string>;
    type?: string;
    release: { digest: string; release: Release };
    actor: AccountActor;
    idempotencyKey: string;
    authorization: CommandAuthorization;
    deadline?: number;
    clock?: () => Date;
  },
) {
  const { subject, type: requestedType, actor, idempotencyKey, authorization } = options;
  const route = routeOf(subject);
  if (route === null) throw new SubjectInputError([{ pointer: '/subject', code: 'invalid_format' }]);
  const authority = authorization.resource;
  if (
    authorization.action !== 'subject:create' ||
    !(
      (authority.route === route && authority.id === subject) ||
      (authority.route === 0 && authority.id === GLOBAL_SUBJECT_CONTEXT)
    )
  )
    throw new SubjectAccessDeniedError();
  const release = { ...options.release };
  const labels = options.labels && structuredClone(options.labels);
  const partition = partitionOf(route);
  const digest = requestDigest(UPDATE_SUBJECT_IDENTITY, actor, {
    subject,
    labels,
    type: requestedType,
    release: release.digest,
  });
  return runIdentityTerminalCommand(
    pool,
    {
      ...principalCommandIdentity(actor),
      receipt: { kind: UPDATE_SUBJECT_IDENTITY, key: idempotencyKey, digest },
      partition,
      ...(options.clock === undefined ? {} : { clock: options.clock }),
      ...(options.deadline === undefined ? {} : { deadline: options.deadline }),
      authorization: {
        ...authorization,
        async authorize(tx, attempt, evidence) {
          const mode = await authorization.authorize(tx, attempt, evidence);
          // Replays still owe the same live resource and derived-agent checks.
          const identity = await readSubjectIdentity.run(tx, {
            route,
            subject_id: subject,
            partition_no: partition,
            link_consumer: '',
            observe_global_heads: false,
          });
          if (identity?.visibility !== 'visible') throw new SubjectAccessDeniedError();
          if (identity.redirect) throw new SubjectRedirectError(subject, identity.redirect);
          if (labels !== undefined) {
            const agent = (await accountAgentsForSubjects(tx, [subject])).get(subject);
            if (agent && agent.agent_id === subject && !agent.verified) throw new AccountAgentLabelEditError();
          }
          return mode;
        },
      },
    },
    async (tx, { transactionId }) => {
      const sourceSet = await beginSemanticRecordSourceSet(tx);
      const before = await holderFacts(tx, subject, release.release);
      const type = requestedType ?? before.type;
      if (!release.release.types[type]) throw new SubjectInputError([{ pointer: '/type', code: 'unsupported' }]);
      const facts = labels === undefined ? [] : itemFacts(subject, { labels });
      const latest = listed(
        (await readSubjectStatement.run(tx, {
          route,
          subject_id: subject,
          probe_global_properties: false,
          public_detail: false,
          include_term_sources: false,
        })) as SubjectReadRow[] | SubjectReadRow | null,
      );
      const state = await readIdentitySubject.run(tx, { route, subject_id: subject });
      if (
        !state ||
        state.current_facts + facts.length > 512 ||
        facts.some((fact) => latest.some((row) => row.slot_id === fact.slot_id && (row.log_seq ?? 0) >= 32))
      )
        throw new SubjectInputError([{ pointer: '/labels', code: 'out_of_range' }]);
      const revision = (latest[0]!.revision ?? 0) + 1;
      await updateIdentity.run(tx, {
        route,
        subject_id: subject,
        type,
        release: release.digest,
        revision,
        transaction_id: transactionId,
        source: null,
        labels: jsonParameter(
          facts.map((fact) => ({ slot_id: fact.slot_id, language: fact.language, body: fact.body })),
        ),
      });
      const keysChanged = labels !== undefined || type !== before.type;
      const publicationEvents: { type: string; subject: string; data: unknown }[] = [];
      await recordSubjectPageDiff(
        tx,
        subject,
        transactionId,
        await subjectPageFacts(
          tx,
          subject,
          before.facts.filter((f) => f.kind === 'label'),
          release.release,
        ),
        await subjectPageFacts(
          tx,
          subject,
          (await holderFacts(tx, subject, release.release)).facts.filter((f) => f.kind === 'label'),
          release.release,
        ),
        publicationEvents,
      );
      if (type !== before.type) await invalidateSubjectPage(tx, subject, transactionId, publicationEvents);
      await sealSemanticRecordSourceSet(tx, sourceSet);
      const events = [
        ...publicationEvents,
        {
          type: SUBJECT_REVISED,
          subject,
          data: { id: subject, revision, kind: 'identity' },
        },
        ...(keysChanged
          ? (['holder', 'target'] as const).map((direction) => ({
              type: LINK_KEYS_CHANGED,
              subject,
              data: {
                subject,
                direction,
                revision,
                security_revision: Number(latest[0]!.security_revision),
                cursor: [],
              },
            }))
          : []),
      ];
      await declareCommandHistory(tx, UPDATE_SUBJECT_IDENTITY, {
        response: { artifactType: 'command-receipt/v1', accounts: [] },
        events: events.map(() => ({ artifactType: 'outbox-event/v1', accounts: [] })),
      });
      return { value: { revision }, events };
    },
  );
}
