import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type CommandAuthorization,
  type CommandTransaction,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import type { AccessCheck, AccountActor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import {
  accessCheck,
  accessCommandAuthorization,
  commandAccessContext,
  declareRealmSubjectHistory,
} from './domain-ports.ts';
import { withManagementReadConnection } from './management-read-connection.ts';
import { allowRealmRead, realmReadEligibility } from './realm-read.ts';
import type { AdmissionReceipt, OwnAdmissionInput } from './admission-contract.ts';
import {
  activeAccount,
  canApply,
  canInvite,
  conflict,
  entryState,
  missing,
  realmResource,
  settlement,
  type AdmissionDependencies,
  type AdmissionKey,
  type AdmissionRow,
  type PositiveDecision,
} from './admission-source.ts';
import lock from './membership-realm.sql';
import blocked from './admission-ban.sql';
import member from './membership-current.sql';
import point from './admission-point.sql';
import open from './admission-open.sql';
import decide from './admission-decide.sql';

type RealmLock = NonNullable<Awaited<ReturnType<typeof lock.run>>>;
type WriteDependencies = Pick<AdmissionDependencies, 'access' | 'pool' | 'clock'>;
type Context = { deadline: number; idempotencyKey: string };
type Decision = OwnAdmissionInput | { action: 'reject' | 'revoke'; id: string; accountId: string };
type Observation = { realm: RealmLock; key: AdmissionKey; previous: AdmissionRow | null };

export function admissionEvent(realmId: string, admissionId: string) {
  return {
    type: 'com.rezics.community.realm.admission.changed.v1',
    subject: realmId,
    data: { realmId, admissionId },
  };
}

/** Prepare independent Account and read evidence before checkout. Check the
 * exact Realm and ban under the same lock as publication, including on replay.
 * A prospective member needs join authority; the manager must also be a reader. */
export function admissionAuthorization(
  deps: WriteDependencies,
  actor: AccountActor,
  accountId: string,
  input: Decision | PositiveDecision,
  deadline: number,
  base: CommandAuthorization,
) {
  const manager = base.action === 'realm:manage';
  const resource = base.resource;
  let read: AccessCheck | undefined;
  let eligible = false;
  let issuer: string | undefined;
  let observation: Observation | undefined;
  const authorization: CommandAuthorization = {
    ...base,
    async prepare(attempt) {
      observation = undefined;
      read = undefined;
      eligible = false;
      issuer = undefined;
      const proof = await base.prepare!(attempt);
      if (manager) {
        if (actor.accountId === accountId) throw new ProblemError('forbidden');
        eligible = await activeAccount(deps.pool, accountId, deadline);
        read = await accessCheck(
          deps.access,
          actor,
          'realm:read',
          { ...resource, eligibility: realmReadEligibility(resource) },
          commandAccessContext({ pool: deps.pool, deadline }, attempt),
        );
      } else if (input.action === 'accept') {
        // Release the Realm checkout before asking Accounts about the exact
        // issuer. The command binds this evidence back to the locked invitation.
        const observed = await withManagementReadConnection(deps.pool, deadline, (client) =>
          point.run(client, {
            route: resource.route,
            realm_id: resource.id,
            account_id: accountId,
            at: authoritativeTimeValue(attempt.time),
          }),
        );
        if (
          observed?.admission_id === input.id &&
          observed.kind === 'invitation' &&
          observed.initiator_account_id &&
          (await activeAccount(deps.pool, observed.initiator_account_id, deadline))
        )
          issuer = observed.initiator_account_id;
      }
      return proof;
    },
    async authorize(tx, attempt, proof) {
      const mode = await base.authorize(tx, attempt, proof);
      const at = authoritativeTimeValue(attempt.time);
      const realm = await lock.run(tx, { ...resource, at });
      if (
        !realm ||
        realm.ownership_state !== 'owned' ||
        (manager && (!read || !(await allowRealmRead(read, tx, attempt.time))))
      )
        throw missing();
      const key = { route: resource.route, realm_id: resource.id, account_id: accountId, at };
      if (manager && (!eligible || (await blocked.run(tx, { ...key, account_id: actor.accountId })))) throw missing();
      if (await blocked.run(tx, key)) throw missing();
      const previous = await point.run(tx, key);
      if (
        !manager &&
        realm.discoverability === 'hidden' &&
        (!('id' in input) ||
          previous?.kind !== 'invitation' ||
          previous.admission_id !== input.id ||
          previous.admission_epoch !== realm.admission_epoch ||
          !(entryState(previous) === 'pending' || previous.state === 'accepted' || previous.state === 'declined'))
      )
        throw missing();
      if (
        input.action === 'accept' &&
        previous?.admission_id === input.id &&
        previous.kind === 'invitation' &&
        (!issuer || previous.initiator_account_id !== issuer || (await blocked.run(tx, { ...key, account_id: issuer })))
      )
        throw missing();
      observation = { realm, key, previous: previous ?? null };
      return mode;
    },
  };
  return {
    authorization,
    observed(): Observation {
      if (!observation) throw missing();
      return observation;
    },
  };
}

async function createEntry(
  tx: CommandTransaction,
  { realm, key, previous }: Observation,
  input: { kind: 'request' | 'invitation'; message: string; id: string; operationId: string | null },
) {
  if (input.kind === 'request' ? !canApply(realm.join_policy, realm.discoverability) : !canInvite(realm.join_policy))
    throw conflict();
  if (await member.run(tx, key)) throw conflict();
  if (
    previous?.admission_epoch === realm.admission_epoch &&
    (entryState(previous) === 'pending' || (await settlement(tx, previous, false)) === 'processing')
  )
    throw conflict();
  const row = await open.run(tx, {
    ...key,
    kind: input.kind,
    id: input.id,
    message: input.message,
    epoch: realm.admission_epoch,
    operation_id: input.operationId,
    previous: previous?.admission_id ?? null,
  });
  if (!row) throw conflict();
}

async function decideEntry(
  tx: CommandTransaction,
  { realm, key, previous }: Observation,
  input: {
    id: string;
    state: 'withdrawn' | 'accepted' | 'declined' | 'rejected' | 'revoked' | 'approved';
    operationId?: string;
  },
) {
  const request = input.state === 'withdrawn' || input.state === 'approved' || input.state === 'rejected';
  if (request ? !canApply(realm.join_policy, realm.discoverability) : !canInvite(realm.join_policy)) throw conflict();
  if (
    previous?.admission_id !== input.id ||
    previous.admission_epoch !== realm.admission_epoch ||
    entryState(previous) !== 'pending' ||
    (await member.run(tx, key))
  )
    throw conflict();
  const result = await decide.run(tx, {
    ...key,
    epoch: realm.admission_epoch,
    id: input.id,
    kind: request ? 'request' : 'invitation',
    state: input.state,
    operation_id: input.operationId ?? null,
  });
  if (!result) throw conflict();
  return previous;
}

/** A manager approval or invitation commits together with its durable
 * membership operation. An invitation still requires the recipient's decision. */
export async function writeManagedAdmission(
  tx: CommandTransaction,
  source: Observation,
  decision: PositiveDecision,
  operationId: string,
): Promise<string> {
  if (decision.action === 'invite') {
    const id = newId(source.key.route);
    await createEntry(tx, source, { id, kind: 'invitation', message: '', operationId });
    return id;
  }
  await decideEntry(tx, source, { id: decision.id, state: 'approved', operationId });
  return decision.id;
}

type Response = AdmissionReceipt & { operationId?: string };

export async function changeAdmission(
  deps: WriteDependencies,
  actor: AccountActor,
  realmId: string,
  input: Decision,
  context: Context,
): Promise<Response> {
  const resource = realmResource(realmId);
  const accountId = 'accountId' in input ? input.accountId : actor.accountId;
  const accountRoute = routeOf(accountId);
  if (accountRoute === null) throw missing();
  if (input.action === 'request' && input.message?.includes('\0')) throw new ProblemError('invalid_request');
  const base = await accessCommandAuthorization(
    deps.access,
    actor,
    'accountId' in input ? 'realm:manage' : 'realm:join',
    resource,
    { pool: deps.pool, deadline: context.deadline },
    missing,
  );
  const gate = admissionAuthorization(deps, actor, accountId, input, context.deadline, base);
  const identity = principalCommandIdentity(actor);
  const kind = 'community.realm.admission';
  const result = await runCommand<Response>(
    deps.pool,
    {
      ...identity,
      partition: partitionOf(resource.route),
      clock: deps.clock,
      deadline: context.deadline,
      receipt: {
        kind,
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([identity, kind, realmId, input])!)
          .digest(),
      },
      authorization: gate.authorization,
    },
    async (tx) => {
      const source = gate.observed();
      const id = input.action === 'request' ? newId(resource.route) : input.id;
      const events = [admissionEvent(realmId, id)];
      await declareRealmSubjectHistory(tx, kind, { accountId, accountRoute });
      if (input.action === 'request') {
        await createEntry(tx, source, { id, kind: 'request', message: input.message?.trim() ?? '', operationId: null });
        return { value: { id, state: 'pending', workflowId: null }, events };
      }
      const state = {
        withdraw: 'withdrawn',
        accept: 'accepted',
        decline: 'declined',
        reject: 'rejected',
        revoke: 'revoked',
      } as const;
      const decided = state[input.action];
      const previous = await decideEntry(tx, source, { id, state: decided });
      if (decided === 'accepted') {
        if (!previous.operation_id || !previous.workflow_id) throw conflict();
        return {
          value: { id, state: decided, operationId: previous.operation_id, workflowId: previous.workflow_id },
          events,
        };
      }
      return { value: { id, state: decided, workflowId: null }, events };
    },
  );
  return result.value;
}
