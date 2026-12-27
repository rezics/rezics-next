import { createHash } from 'node:crypto';
import canonicalize from 'canonicalize';
import { GrantDeniedError } from '../access/resource-access-errors.ts';
import {
  authoritativeTimeValue,
  principalCommandIdentity,
  runCommand,
  type AuthoritativeTime,
} from '../command/command.ts';
import { ProblemError } from '../http/problem-error.ts';
import { readPartitions } from '../partition/partition.ts';
import type { AccessCheck, AccountActor } from '../request/access.ts';
import { newId, partitionOf, routeOf } from '../route/route.ts';
import type { RealmBookLabelChange } from './contract/book-labels.ts';
import {
  accessCheck,
  accessCommandAttempt,
  admitGroup,
  deriveAccess,
  loadRelatedIdentities,
  readItemTypes,
  resourceAuthorization,
  subjectReadEligibility,
} from './domain-ports.ts';
import { realmGovernanceAuthorization } from './realm-governance.ts';
import { allowRealmRead, readRealmSettingsHead, realmReadEligibility } from './realm-read.ts';
import type { RealmContext, RealmDependencies } from './realm.ts';
import record from './book-label-decide.sql';

function identity(id: string) {
  const route = routeOf(id);
  if (route === null) throw new ProblemError('invalid_request');
  return { id, route };
}

/** Every attempt, including receipt replay, must still be able to see the Realm and both
 * originals, and manage this exact Realm. Prepare outside the command connection. */
function labelAuthorization(
  deps: RealmDependencies,
  actor: AccountActor,
  realm: ReturnType<typeof identity>,
  change: RealmBookLabelChange,
  deadline: number,
) {
  const subjects = [identity(change.bookId), identity(change.conceptId)];
  const ids = subjects.map(({ id }) => id);
  const homes = new Set(subjects.map(({ route }) => partitionOf(route)));
  const checks = new WeakMap<AuthoritativeTime, AccessCheck[]>();
  const access = deriveAccess(deps.access, {
    async prepare(reader, action, resource, context) {
      const attempt = accessCommandAttempt(context);
      if (!attempt || reader.kind !== 'account' || !reader.scopes.includes('realm:read')) throw new GrantDeniedError();
      await admitGroup({
        ...deps,
        access: () => deps.access,
        actor: reader,
        group: 'realm_book_labels',
        clientAction: action,
        deadline: context.deadline,
      });
      const primary = await deps.access.prepare?.(reader, action, resource, context);
      const reads = [
        await accessCheck(
          deps.access,
          reader,
          'realm:read',
          { ...realm, eligibility: realmReadEligibility(realm) },
          context,
        ),
      ];
      for (const subject of subjects)
        reads.push(
          await accessCheck(
            deps.access,
            reader,
            'subject:read',
            { ...subject, eligibility: subjectReadEligibility(subject) },
            context,
          ),
        );
      checks.set(attempt.time, reads);
      return primary;
    },
  });
  const authorization = resourceAuthorization({
    access,
    actor,
    action: 'realm:manage',
    anchor: {
      resource: realm,
      async validate(client, time) {
        const reads = checks.get(time);
        if (!reads) return false;
        for (const read of reads) if (!(await allowRealmRead(read, client, time))) return false;
        const placements = await readPartitions(client, [...homes]);
        if (placements.length !== homes.size || placements.some((home) => home.writeState !== 'active'))
          throw new ProblemError('partition_unavailable');
        const states = await loadRelatedIdentities(client, ids);
        if (!ids.every((id) => states.get(id)?.redirect === null)) return false;
        const types = await readItemTypes(client, ids);
        return types.get(change.bookId) === 'schema:Book' && types.get(change.conceptId) === 'skos:Concept';
      },
    },
    context: { pool: deps.pool, deadline, partition: partitionOf(realm.route) },
  });
  return realmGovernanceAuthorization(authorization, realm);
}

export function decideRealmBookLabel(
  deps: RealmDependencies,
  actor: AccountActor,
  realmId: string,
  change: RealmBookLabelChange,
  context: RealmContext,
) {
  const realm = identity(realmId);
  if (
    routeOf(change.expectedRealmHead) !== realm.route ||
    (change.expectedDecisionId !== null && routeOf(change.expectedDecisionId) !== realm.route)
  )
    throw new ProblemError('invalid_request');
  const principal = principalCommandIdentity(actor);
  const decisionId = newId(realm.route);
  return runCommand(
    deps.pool,
    {
      ...principal,
      clock: deps.clock,
      partition: partitionOf(realm.route),
      deadline: context.deadline,
      receipt: {
        kind: 'community.book-label.decide',
        key: context.idempotencyKey,
        digest: createHash('sha256')
          .update(canonicalize([principal, realmId, change])!)
          .digest(),
      },
      authorization: labelAuthorization(deps, actor, realm, change, context.deadline),
    },
    async (tx, command) => {
      const at = authoritativeTimeValue(command.time);
      const current = await readRealmSettingsHead(tx, realmId, at);
      if (current?.headRevisionId !== change.expectedRealmHead) throw new ProblemError('conflict');
      const moved = await record.run(tx, {
        route: realm.route,
        realm: realmId,
        book: change.bookId,
        property: change.property,
        concept: change.conceptId,
        decision: decisionId,
        expected: change.expectedDecisionId,
        endorsed: change.action === 'endorse',
        transaction_id: command.transactionId,
        at,
      });
      if (Array.isArray(moved) ? moved.length !== 1 : !moved) throw new ProblemError('conflict');
      return {
        value: { decisionId },
        events: [
          { type: 'com.rezics.community.book-label.decided.v1', subject: realmId, data: { realmId, decisionId } },
        ],
      };
    },
  );
}
