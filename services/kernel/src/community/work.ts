import type { CommunityAmbient } from './ambient.ts';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { registerDiscoveryWork } from './discovery-register.ts';
import { registerNativeRealmDiscoveryTupleProducer } from './realm-discovery-publisher.ts';
import { registerCommunityAccountErasureWork } from './account-erasure.ts';
import { createHash } from 'node:crypto';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { MembershipWorkInput, MembershipWorkResult } from '@rezics/auth-contract';
import { enqueueMembership, AuthenticationError, createFollowCommands } from './domain-ports.ts';
import type { Access } from '../request/access.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import type { WorkContext, WorkModule } from '../work/registry.ts';
import { REALM_JOIN_WORKFLOW, REALM_LEAVE_WORKFLOW, type RealmMembershipWorkInput } from './join.ts';

/** Accounts accepts `^[A-Za-z0-9][A-Za-z0-9:_/-]{0,199}$`; hash the parent and step into a valid child id. */
export function realmMembershipWorkflowId(
  parentWorkflowId: string,
  step: 'join.membership' | 'leave.membership',
): string {
  const digest = createHash('sha256').update(`${parentWorkflowId}\0${step}`).digest('hex');
  return `realm:membership:${digest}`;
}

function membershipInput(input: RealmMembershipWorkInput): MembershipWorkInput {
  return {
    kind: 'membership',
    principal: { kind: 'realm', id: input.realmId },
    memberAccountId: input.memberAccountId,
    role: input.role,
    ...(input.reservationId === undefined ? {} : { reservationId: input.reservationId }),
    authorization: input.authorization,
  };
}

const followAccess: Access = {
  async authenticate() {
    throw new AuthenticationError(401, 'Bearer');
  },
  async authorize() {
    return false;
  },
};

/** Registers the Realm join and leave workflows. Accounts must already be registered. */
export function registerCommunityWork({ pool, client, clock }: WorkContext): void {
  const follows = createFollowCommands({ pool, access: followAccess, clock });
  const enqueueJoin = DBOS.registerStep(
    async (input: RealmMembershipWorkInput, childId: string) => {
      await enqueueMembership(client, childId, membershipInput(input));
    },
    { name: 'community.join.membership', retriesAllowed: false },
  );
  const follow = DBOS.registerStep(
    async (
      accountId: string,
      realmId: string,
      stepKey: string,
      membership: { realmId: string; reservationId: string },
    ) => {
      await follows.followForMembership({ accountId, realmId, stepKey }, membership);
    },
    { name: 'community.join.follow', ...COMMAND_STEP_RETRIES },
  );
  const enqueueLeave = DBOS.registerStep(
    async (input: RealmMembershipWorkInput, childId: string) => {
      await enqueueMembership(client, childId, membershipInput(input));
    },
    { name: 'community.leave.membership', retriesAllowed: false },
  );
  DBOS.registerWorkflow(
    async (input: RealmMembershipWorkInput) => {
      const childId = realmMembershipWorkflowId(DBOS.workflowID!, 'join.membership');
      await enqueueJoin(input, childId);
      const result = await DBOS.retrieveWorkflow<MembershipWorkResult>(childId).getResult();
      if (result?.status !== 'completed') throw new Error('Realm membership did not complete');
      await follow(input.memberAccountId, input.realmId, `${DBOS.workflowID!}:follow`, {
        realmId: input.realmId,
        reservationId: result.reservationId,
      });
    },
    { name: REALM_JOIN_WORKFLOW },
  );
  DBOS.registerWorkflow(
    async (input: RealmMembershipWorkInput) => {
      const childId = realmMembershipWorkflowId(DBOS.workflowID!, 'leave.membership');
      await enqueueLeave(input, childId);
      const result = await DBOS.retrieveWorkflow<MembershipWorkResult>(childId).getResult();
      if (result?.status !== 'completed') throw new Error('Realm membership did not complete');
    },
    { name: REALM_LEAVE_WORKFLOW },
  );
}

/** Community's worker registration. Domain time comes from the work context; `ambient` supplies the request deadline clock. */
export function createCommunityWorkModule(ambient: CommunityAmbient): WorkModule {
  return {
    name: 'community',
    async register(context) {
      // Search can choose a physical population as soon as registration completes.
      if (!context.drainOriginals) {
        try {
          await registerNativeRealmDiscoveryTupleProducer(context.pool);
        } catch (error) {
          if (!(error instanceof CommandUnavailableError)) throw error;
          // The bounded dependency worker retries a fenced or busy producer.
        }
      }
      registerCommunityWork(context);
      registerCommunityAccountErasureWork(context, ambient);
      await registerDiscoveryWork(context, ambient);
    },
  };
}
