import { readSnapshotPartitions } from '../database/read-snapshot.ts';
import { nativeQueryValues } from '../database/native-source-query.ts';
import { jsonParameter } from '../database/json.ts';
import { admitIdentityTerminalCapture, runIdentityTerminalCommand } from './identity-terminal-closure-command.ts';
import { recordSemanticProducerRole } from './erasure-producer.ts';
import { initializeSubjectPagePublication } from './subject-page-publication-store.ts';
import { subjectPageFacts, recordSubjectPageDiff } from './subject-page-publication-native.ts';
import type { Pool, PoolClient } from 'pg';
import {
  currentCommand,
  currentCommandReceipt,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { bindCommandHistoryEvidence, declareEventHistory } from '../history/application/index.ts';
import { ACCOUNT_ROLE_BITS } from '../history/contract/index.ts';
import { partitionOf, routeOf } from '../route/route.ts';
import { withReadTransaction } from './read.ts';
import { readPartition } from '../partition/partition.ts';
import type { AccountActor } from '../request/access.ts';
import { activeRelease } from './definition-release-read.ts';
import { GLOBAL_SUBJECT_CONTEXT as GLOBAL_CONTEXT } from './contract/subject-values.ts';
import { NoActiveDefinitionReleaseError } from './contract/identity-errors.ts';
import { itemFacts, resolveItem, type FactRow, type Item } from './item.ts';
import { accountAgentId, accountAgentsForSubjects, type AccountAgentLink } from './agents.ts';
import { AccountAgentScopeGrowthError, AccountAgentVerificationError } from './agents.ts';
import { SEMANTIC_ERASURE_CHECKPOINT, SUBJECT_REVISED } from './events.ts';
import claimSubjects from './agent-claim-subjects.sql';
import accountAgentSource from './account-agent-source.sql';
import commitAccountAgent from './account-agent-commit.sql';
import accountAgentSubject from './account-agent-subject.sql';
import insertAccountAgentSubject from './account-agent-subject-insert.sql';
import readAccountAgentRevocation from './account-agent-read-revocation.sql';
import changePartitionSubjectCount from './change-partition-subject-count.sql';
import syncLabel from './account-agent-sync-label.sql';
import insertSubject from './create-subject.sql';
import { identityEpochStore } from './identity-adapters/index.ts';

type Queryable = Pick<PoolClient, 'query'>;
type Account = string | Pick<AccountActor, 'accountId'>;
type AgentKind = 'person' | 'organization' | 'software';
type AgentMapping = AccountAgentLink;
type AgentSubjectRow = {
  id: string;
  type: string;
  revision: number;
  release: string;
  labels: Record<string, string>;
  redirect: string | null;
  redirect_receipt: string | null;
};

function listed<T>(result: T[] | T | null): T[] {
  if (result == null) return [];
  return Array.isArray(result) ? result : [result];
}

class NoAgentChange extends Error {
  constructor(readonly value: { subject: Item; created: boolean }) {
    super('Account agent is already current');
  }
}

function accountIdOf(account: Account): string {
  const id = typeof account === 'string' ? account : account?.accountId;
  if (typeof id !== 'string' || routeOf(id) === null) throw new TypeError('Account id must be a routed UUID');
  return id;
}

function agentFacts(labels: Record<string, string>): FactRow[] {
  return Object.entries(labels).map(([language, body]) => ({
    operation: 'assert',
    kind: 'label',
    language,
    property: null,
    statement_id: null,
    body,
  }));
}

async function readAgentSubject(tx: Queryable, subjectId: string): Promise<AgentSubjectRow | null> {
  const route = routeOf(subjectId);
  if (route === null) return null;
  const rows = listed(
    (await accountAgentSubject.run(tx as PoolClient, { route, subject_id: subjectId })) as
      | AgentSubjectRow[]
      | AgentSubjectRow
      | null,
  );
  return rows[0] ?? null;
}

async function createAccountAgentBackLink(
  tx: Queryable,
  account: string,
  route: number,
  subject: string,
): Promise<void> {
  await insertAccountAgentSubject.run(tx as PoolClient, {
    route,
    account_route: route,
    subject_id: subject,
    account_id: account,
    agent_id: subject,
  });
}

async function accountAgentForNode(client: Queryable, agentId: string): Promise<AccountAgentLink | null> {
  const node = await readAgentSubject(client, agentId);
  if (!node) return null;
  const current = node.redirect ? await currentSubject(client, node.id) : null;
  const subject = current?.row.id ?? agentId;
  return (await accountAgentsForSubjects(client, [subject])).get(subject) ?? null;
}

async function subjectFromRow(tx: Queryable, row: AgentSubjectRow): Promise<Item> {
  const labels = row.labels ?? {};
  return resolveItem(
    row.id,
    agentFacts(labels),
    row.type,
    {},
    {
      revision: row.revision,
      release: row.release,
      context: GLOBAL_CONTEXT,
    },
  );
}

async function currentSubject(tx: Queryable, subjectId: string): Promise<{ subject: Item; row: AgentSubjectRow }> {
  let id = subjectId;
  const visited = new Set<string>();
  for (let hop = 0; hop < 16; hop++) {
    if (visited.has(id)) throw new AccountAgentVerificationError('Account agent redirect cycle detected');
    visited.add(id);
    const row = await readAgentSubject(tx, id);
    if (!row) throw new AccountAgentVerificationError('Account agent subject is missing or hidden');
    if (!row.redirect) return { subject: await subjectFromRow(tx, row), row };
    id = row.redirect;
  }
  throw new AccountAgentVerificationError('Account agent redirect chain is too long');
}

async function syncAgentLabel(
  tx: CommandTransaction,
  transactionId: string,
  route: number,
  row: AgentSubjectRow,
  name: string | null,
  language: string,
  type = row.type,
): Promise<{ subject: Item; changed: boolean; events: { type: string; subject: string; data: unknown }[] }> {
  const labels = name === null ? {} : { [language]: name };
  if (
    row.type === type &&
    Object.keys(row.labels).length === Object.keys(labels).length &&
    (name === null || row.labels[language] === name)
  )
    return { subject: await subjectFromRow(tx, row), changed: false, events: [] };
  const facts = name === null ? [] : itemFacts(row.id, { labels });
  const release = await activeRelease(tx);
  if (!release) throw new Error('Global definition release is not active');
  await syncLabel.run(tx as PoolClient, {
    route,
    subject_id: row.id,
    type,
    release: release.digest,
    revision: row.revision + 1,
    transaction_id: transactionId,
    source: null,
    labels: jsonParameter(facts),
  });
  const subject = resolveItem(
    row.id,
    agentFacts(labels),
    type,
    {},
    {
      revision: row.revision + 1,
      release: release.digest,
      context: GLOBAL_CONTEXT,
    },
  );
  const publicationEvents: { type: string; subject: string; data: unknown }[] = [];
  await recordSubjectPageDiff(
    tx,
    row.id,
    transactionId,
    await subjectPageFacts(tx, row.id, agentFacts(row.labels), release.release),
    await subjectPageFacts(tx, row.id, agentFacts(labels), release.release),
    publicationEvents,
  );
  return {
    subject,
    changed: true,
    events: [
      ...publicationEvents,
      { type: SUBJECT_REVISED, subject: row.id, data: { id: row.id, revision: row.revision + 1, kind: 'identity' } },
    ],
  };
}

// Ordinary catalogue creation requires a label. A nameless account node has no label facts to validate or write.
async function createUnlabeledAgent(
  tx: CommandTransaction,
  transactionId: string,
  id: string,
  type: string,
  release: string,
) {
  const route = routeOf(id)!;
  await insertSubject.run(tx, {
    route,
    subject_id: id,
    type,
    transaction_id: transactionId,
    current_facts: 0,
    current_release: release,
    canonical_book_labels: null,
    check_agent_for_actor: null,
    source: null,
    source_set_home: null,
  });
  await identityEpochStore().initializeSubject(tx, id);
  await changePartitionSubjectCount.run(tx, { partition_no: partitionOf(route), delta: 1 });
  await initializeSubjectPagePublication(tx, { route, id });
  return {
    value: resolveItem(id, [], type, {}, { revision: 1, release, context: GLOBAL_CONTEXT }),
    events: [{ type: 'com.rezics.subject.created.v1', subject: id, data: { id } }],
  };
}

export type ClaimSubject = {
  id: string;
  type: 'schema:Person' | 'schema:Organization';
  label: string | null;
  linked: boolean;
  verified: boolean;
};

/** No account locator or submitted evidence crosses this adapter. */
export async function readClaimSubjects(client: Queryable, ids: readonly string[]): Promise<Map<string, ClaimSubject>> {
  if (ids.length > 50) throw new RangeError('An agent claim page accepts at most 50 subjects');
  const homes = new Map<number, string[]>();
  for (const id of new Set(ids)) {
    const route = routeOf(id);
    if (route === null) continue;
    const home = partitionOf(route);
    const group = homes.get(home) ?? [];
    group.push(id);
    homes.set(home, group);
  }
  const result = new Map<string, ClaimSubject>();
  if (homes.size) await readSnapshotPartitions(client, [...homes.keys()]);
  for (const [home, group] of homes) {
    const found = await claimSubjects.run(client, {
      partition_no: home,
      routes: group.map((id) => routeOf(id)!),
      subject_ids: group,
    });
    for (const row of listed(found as ClaimSubject[] | ClaimSubject | null)) result.set(row.id, row);
  }
  return result;
}

/** Like the primary Account agent producer, this trusted projection creates only
 * one exact new Person. Its input is a fresh, private self-update authorization.
 * The projection never installs a public account backlink or editorial grants.
 */
export function penNameProducer(owner: CommandAuthorization, subjectId: string): CommandAuthorization {
  const route = routeOf(subjectId);
  if (
    route === null ||
    routeOf(owner.resource.id) !== owner.resource.route ||
    owner.action !== 'account:update' ||
    owner.resource.id === subjectId
  )
    throw new TypeError('A new pen name requires its exact owner');
  return Object.freeze<CommandAuthorization>({
    ...owner,
    action: 'subject:create',
    resource: Object.freeze({ route, id: subjectId }),
    async authorize(tx, attempt, evidence) {
      if (attempt.basis?.actorAccountId !== owner.resource.id || attempt.basis.requestedBy !== null)
        throw owner.denied();
      return owner.authorize(tx, attempt, evidence);
    },
  });
}

export async function createPenNameSubject(
  tx: CommandTransaction,
  input: { accountId: string; subjectId: string; name: string; transactionId: string },
) {
  const command = currentCommand(tx);
  const { accountId, subjectId, name, transactionId } = input;
  const route = routeOf(subjectId);
  if (
    route === null ||
    routeOf(accountId) === null ||
    partitionOf(route) !== command.partition ||
    currentCommandReceipt(tx).kind !== 'access.agent-claim.create' ||
    command.basis?.actorAccountId !== accountId ||
    command.basis.requestedBy !== null ||
    command.transactionId !== transactionId ||
    command.authorization?.resource.id !== subjectId ||
    command.authorization.action !== 'subject:create' ||
    command.authorization.mode !== 'execute'
  )
    throw new TypeError('Invalid pen name projection');
  const active = await activeRelease(tx);
  const type = 'schema:Person';
  if (!active?.release.types[type]) throw new NoActiveDefinitionReleaseError();
  await admitIdentityTerminalCapture(tx, [subjectId]);
  await recordSemanticProducerRole(tx, transactionId, accountId, 'subject');
  const created = await createUnlabeledAgent(tx, transactionId, subjectId, type, active.digest);
  const labeled = await syncAgentLabel(
    tx,
    transactionId,
    route,
    {
      id: subjectId,
      type,
      revision: 1,
      release: active.digest,
      labels: {},
      redirect: null,
      redirect_receipt: null,
    },
    name,
    'und',
  );
  return [...created.events, ...labeled.events];
}

async function ensureInTransaction(
  tx: CommandTransaction,
  transactionId: string,
  options: { account: Account; kind: AgentKind; name: string | null; language?: string },
  projected = false,
  withdrawing = false,
): Promise<{
  value: { subject: Item; created: boolean };
  events: { type: string; subject: string; data: unknown }[];
  changed: boolean;
}> {
  const account = accountIdOf(options.account);
  if (!['person', 'organization', 'software'].includes(options.kind)) throw new TypeError('Invalid account agent kind');
  const agentId = accountAgentId(account);
  await admitIdentityTerminalCapture(tx, [agentId]);
  const agentRoute = routeOf(agentId)!;
  const language = options.language ?? 'und';
  const row = await readAgentSubject(tx, agentId);
  if (row?.redirect) {
    const linked = await currentSubject(tx, row.redirect);
    return { value: { subject: linked.subject, created: false }, events: [], changed: false };
  }
  if (!row) {
    if (withdrawing) throw new AccountAgentVerificationError('The withdrawal target is no longer visible');
    const active = await activeRelease(tx);
    if (!active) throw new NoActiveDefinitionReleaseError();
    const type =
      options.kind === 'person'
        ? 'schema:Person'
        : options.kind === 'organization'
          ? 'schema:Organization'
          : 'schema:SoftwareApplication';
    if (options.kind === 'software' && !active.release.types[type])
      throw new AccountAgentScopeGrowthError('packages/definitions/sources/vndb.yaml');
    if (!active.release.types[type])
      throw new AccountAgentVerificationError('The account agent kind is absent from the active definition release');
    const created = await createUnlabeledAgent(tx, transactionId, agentId, type, active.digest);
    // Account labels are a replaceable native projection, including at birth.
    // The authored catalogue writer enrolls retention/history that this derived
    // identity does not own and would retain prior account display names.
    const labeled =
      options.name === null
        ? null
        : await syncAgentLabel(
            tx,
            transactionId,
            agentRoute,
            (await readAgentSubject(tx, agentId))!,
            options.name,
            language,
          );
    await createAccountAgentBackLink(tx, account, agentRoute, agentId);
    return {
      value: { subject: labeled?.subject ?? created.value, created: true },
      events: [...created.events, ...(labeled?.events ?? [])],
      changed: true,
    };
  }

  const active = await activeRelease(tx);
  if (!active) throw new Error('Global definition release is not active');
  // The derived ID is the lookup key; successful creation installs its back link atomically.
  const wantedType =
    options.kind === 'person'
      ? 'schema:Person'
      : options.kind === 'organization'
        ? 'schema:Organization'
        : 'schema:SoftwareApplication';
  const type = withdrawing ? row.type : wantedType;
  if (row.type !== type) {
    // An operator change may reclassify the original node. A catalogue
    // survivor and an unrelated Subject never acquire an account's type.
    const link = (await accountAgentsForSubjects(tx, [agentId])).get(agentId);
    if (
      !projected ||
      !active.release.types[type] ||
      !['schema:Person', 'schema:SoftwareApplication'].includes(row.type) ||
      type === 'schema:Organization' ||
      link?.verified !== false ||
      link.account !== account ||
      link.subject !== agentId ||
      link.agent_id !== agentId
    )
      throw new AccountAgentVerificationError('Account agent kind does not match its native binding');
  }
  const label = await syncAgentLabel(tx, transactionId, agentRoute, row, options.name, language, type);
  return {
    value: { subject: label.subject, created: false },
    events: label.events,
    changed: label.changed,
  };
}

/** Trusted native client that maintains an account's own agent node; it is never request-supplied. */
const ACCOUNT_AGENT_PRODUCER = 'semantic-account-agent';

/** The agent's own account is the attributed principal of its producer command. The write basis then exists, so a
 * replaced label's erasure-source removal is recorded in this transaction. Evidence is bound only for that account.
 * A command with a basis that creates an exact-self subject must be authorized as `subject:create`; this trusted
 * authorization is never request-supplied. */
function accountAgentProducer(account: string, agentRoute: number, agentId: string): CommandAuthorization {
  return {
    action: 'subject:create',
    resource: Object.freeze({ route: agentRoute, id: agentId }),
    denied: () => new TypeError('Account agent producer authorization failed'),
    async authorize(tx) {
      bindCommandHistoryEvidence(tx, [
        {
          accountRoute: routeOf(account)!,
          accountId: account,
          roles: ACCOUNT_ROLE_BITS.principal | ACCOUNT_ROLE_BITS.actor | ACCOUNT_ROLE_BITS.subject,
        },
      ]);
      return 'execute';
    },
  };
}

/** Ensure one account graph agent at its deterministic account-partition id. */
export async function ensureAccountAgent(
  pool: Pool,
  options: { account: Account; deadline?: number } & (
    | { kind: AgentKind; name: string | null; language?: string }
    | { projection: { revision: string; mainPosition: string | null } }
  ),
): Promise<{ subject: Item; created: boolean }> {
  const account = accountIdOf(options.account);
  const agentId = accountAgentId(account);
  const agentRoute = routeOf(agentId)!;
  const explicit = 'projection' in options ? null : { ...options, account };
  const projection = 'projection' in options ? { ...options.projection } : null;
  const mainPosition = projection?.mainPosition ?? null;
  try {
    const outcome = await runIdentityTerminalCommand(
      pool,
      {
        partition: partitionOf(agentRoute),
        ...(mainPosition === null
          ? {
              principal: { kind: 'account' as const, id: account },
              basis: { clientId: ACCOUNT_AGENT_PRODUCER, requestedBy: null },
              authorization: accountAgentProducer(account, agentRoute, agentId),
            }
          : { maintenance: true as const }),
        ...(options.deadline !== undefined ? { deadline: options.deadline } : {}),
      },
      async (tx, { transactionId }) => {
        const state = await accountAgentSource.run(tx, { route: agentRoute, account_id: account });
        if (
          (state?.mainPosition ?? null) !== mainPosition ||
          (projection && (!state || state.revision !== projection.revision))
        )
          throw new AccountAgentVerificationError('Account projection changed during delivery');
        if (mainPosition !== null) bindCommandHistoryEvidence(tx, []);
        await recordSemanticProducerRole(tx, transactionId, account, 'subject');
        const withdrawing = !!state && (state.state !== 'active' || state.fenced);
        // Account text allows 4096 UTF-16 units. A catalogue label admits
        // 250, with no surrounding whitespace. Never truncate a name.
        const display = state?.displayName?.trim();
        const kind: AgentKind =
          state?.kind === 'organization' ? 'organization' : state?.automated ? 'software' : 'person';
        const name = display && display.length <= 250 ? display : (state?.handle ?? null);
        const effective = explicit
          ? { ...explicit, name: withdrawing ? null : explicit.name }
          : { account, kind, name: withdrawing ? null : name };
        const result = await ensureInTransaction(
          tx,
          transactionId,
          effective,
          !!projection,
          withdrawing && !!projection,
        );
        if (!result.changed) throw new NoAgentChange(result.value);
        // A split Main projection is a maintenance write. Its Source is
        // the exact original lifecycle slot, never an actor write basis.
        const params = nativeQueryValues(commitAccountAgent, {
          partition_no: partitionOf(agentRoute),
          transaction_id: transactionId,
          main_position: mainPosition === null ? null : BigInt(mainPosition),
          main_slot: state?.mainSlot ?? null,
        });
        const original = await tx.query(commitAccountAgent.sql, params);
        if (original.rowCount !== 1) throw new AccountAgentVerificationError();
        if (state?.state === 'deleted') {
          // Never publish a late projection for a deleted account. The
          // tombstone drives Search and the sealed local pass discovers this
          // label removal. A new agent or extra dependency must roll back.
          if (result.value.created || result.events.length !== 1 || result.events[0]?.type !== SUBJECT_REVISED)
            throw new AccountAgentVerificationError('Unexpected terminal account agent write');
          return { value: result.value, events: [{ type: SEMANTIC_ERASURE_CHECKPOINT, data: {} }] };
        }
        // Main has no implicit actor scope. Each projected slot belongs
        // to the account as subject, including the unlabeled birth slot.
        const accounts =
          mainPosition === null
            ? []
            : [{ accountRoute: agentRoute, accountId: account, roles: ACCOUNT_ROLE_BITS.subject }];
        await declareEventHistory(
          tx,
          result.events.map(() => ({ artifactType: 'outbox-event/v1', accounts })),
        );
        return { value: result.value, events: result.events };
      },
    );
    return outcome.value;
  } catch (error) {
    if (error instanceof NoAgentChange) return error.value;
    throw error;
  }
}

/** Link a verified catalogue agent to the account's existing graph node. */
export async function verifyAccountAgent(
  pool: Pool,
  options: { account: Account; catalogue: string; receipt: string },
): Promise<{
  survivor: string;
  redirected: string;
  revision: number;
  subject: Item;
  component: { partition: number; epoch: number; position: bigint };
}> {
  const account = accountIdOf(options.account);
  const agentId = accountAgentId(account);
  if (routeOf(options.catalogue) === null || options.catalogue === agentId) throw new AccountAgentVerificationError();
  await withReadTransaction(pool, async (tx) => {
    const node = await readAgentSubject(tx, agentId);
    const catalogue = await readAgentSubject(tx, options.catalogue);
    if (!node || !catalogue || catalogue.redirect)
      throw new AccountAgentVerificationError('The account agent and catalogue must be visible and complete');
    if (node.type !== 'schema:Person' && node.type !== 'schema:Organization')
      throw new AccountAgentVerificationError('Only person and organization account agents can be verified');
    if (node.type !== catalogue.type)
      throw new AccountAgentVerificationError('The catalogue subject must match the account agent kind');
    const current = node.redirect ? (await currentSubject(tx, node.redirect)).row.id : agentId;
    const links = await accountAgentsForSubjects(tx, [current, catalogue.id]);
    const before = links.get(current);
    // The original home has committed this receipt's redirect and removed its backlink.
    // Its destination home may still be pending when the same delivery resumes.
    if (!before && node.redirect === catalogue.id && node.redirect_receipt === options.receipt) return;
    if (!before || before.subject !== current || before.account !== account || before.agent_id !== agentId)
      throw new AccountAgentVerificationError('The account agent and catalogue must be visible and complete');
    if (before.verified) {
      if (before.subject !== options.catalogue || before.receipt_id !== options.receipt)
        throw new AccountAgentVerificationError('The account agent is already verified to another catalogue subject');
    } else if (node.redirect || before.subject !== agentId || links.has(catalogue.id))
      throw new AccountAgentVerificationError('The catalogue subject is already linked or the account agent is merged');
  });
  const { deliverAccountIdentity, loadAccountIdentitySource, accountIdentityUnavailable } =
    await import('../access/agent-verification-identity.ts');
  const receipt = { kind: 'account-agent.verify' as const, account, receipt: options.receipt };
  const source = await loadAccountIdentitySource(pool, receipt);
  if (source.input.intent.kind !== 'merge' || source.input.intent.survivor !== options.catalogue)
    throw accountIdentityUnavailable('caller catalogue does not match original verification');
  await deliverAccountIdentity(pool, receipt);
  const mapping = await accountAgentForNode(pool, agentId);
  if (
    !mapping?.verified ||
    mapping.account !== account ||
    mapping.agent_id !== agentId ||
    mapping.subject !== options.catalogue ||
    mapping.receipt_id !== options.receipt
  )
    throw accountIdentityUnavailable('published verification lacks its actual reciprocal back link');
  return existingVerification(pool, mapping, agentId);
}

/** Revoke a verified account-agent link and restore only the inbound links moved by that verification. */
export async function unverifyAccountAgent(
  pool: Pool,
  options: { account: Account; receipt: string },
): Promise<{
  survivor: string;
  redirected: string;
  revision: number;
  subject: Item;
  component: { partition: number; epoch: number; position: bigint };
}> {
  const account = accountIdOf(options.account);
  const agentId = accountAgentId(account);
  const { deliverAccountIdentity, loadAccountIdentitySource, accountIdentityUnavailable } =
    await import('../access/agent-verification-identity.ts');
  const receipt = { kind: 'account-agent.unverify' as const, account, receipt: options.receipt };
  const source = await loadAccountIdentitySource(pool, receipt);
  if (source.input.intent.kind !== 'unmerge') throw accountIdentityUnavailable('caller reversal direction differs');
  await deliverAccountIdentity(pool, receipt);
  const mapping = await accountAgentForNode(pool, agentId);
  const node = await readAgentSubject(pool, agentId);
  if (
    !mapping ||
    mapping.verified ||
    mapping.account !== account ||
    mapping.agent_id !== agentId ||
    mapping.subject !== agentId ||
    !node ||
    node.redirect
  )
    throw accountIdentityUnavailable('published reversal lacks its actual restored native back link');
  const prior = listed(
    await readAccountAgentRevocation.run(pool, {
      route: routeOf(agentId)!,
      subject_id: agentId,
      receipt_id: options.receipt,
    }),
  )[0];
  if (!prior?.survivor || prior.verification_receipt_id !== source.input.intent.verificationReceipt)
    throw accountIdentityUnavailable('published reversal lacks exact original revision provenance');
  const partition = await withReadTransaction(pool, (tx) => readPartition(tx, partitionOf(routeOf(agentId)!)));
  if (!partition || partition.writeState !== 'active') throw accountIdentityUnavailable('reversal owner moved');
  return {
    survivor: prior.survivor,
    redirected: agentId,
    revision: prior.revision,
    subject: await subjectFromRow(pool, node),
    component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
  };
}

async function existingVerification(
  pool: Pool,
  mapping: AgentMapping,
  agentId: string,
): Promise<{
  survivor: string;
  redirected: string;
  revision: number;
  subject: Item;
  component: { partition: number; epoch: number; position: bigint };
}> {
  const { subject, row } = await currentSubject(pool, mapping.subject);
  const partition = await withReadTransaction(pool, (client) => readPartition(client, partitionOf(routeOf(agentId)!)));
  if (!partition) throw new AccountAgentVerificationError('The account agent partition is unavailable');
  return {
    survivor: mapping.subject,
    redirected: agentId,
    revision: row.revision,
    subject,
    component: { partition: partition.partitionNo, epoch: partition.epoch, position: partition.position },
  };
}

/** Read account agent ids in one SQL statement per requested account partition. */
