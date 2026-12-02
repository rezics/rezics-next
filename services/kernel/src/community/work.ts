import type { CommunityAmbient } from './ambient.ts';
import { CommandUnavailableError } from '../access/unavailable.ts';
import { registerDiscoveryWork } from './discovery-register.ts';
import {
  publishNativeSpaceDiscoveryWitness,
  registerNativeSpaceDiscoveryTupleProducer,
} from './space-discovery-publisher.ts';
import {
  initializeSpaceDiscoveryDependencies,
  nextSpaceDiscoveryDependencyInstall,
} from './space-discovery-dependencies.ts';
import {
  nextSpaceDiscoveryTupleWitnessWork,
  repairSpaceDiscoveryTupleWitness,
} from './space-discovery-source-fences.ts';
import {
  drainSpaceDiscoveryFrontier,
  openSpaceDiscoveryFrontier,
  pendingSpaceDiscoveryFrontiers,
  type SpaceDiscoveryFrontier,
} from './space-discovery-frontier.ts';
import { SPACE_DISCOVERY_INVALIDATED } from './space-discovery-events.ts';
import { maintainRealmMemberCounts, nextRealmMemberCountHome } from './member-count.ts';
import { PARTITIONS, partitionOf } from '../route/route.ts';
import { registerCommunityAccountErasureWork } from './account-erasure.ts';
import { communityDeclaredEffects } from './adapters/effects.ts';
import { createHash } from 'node:crypto';
import { DBOS } from '@dbos-inc/dbos-sdk';
import type { MembershipWorkInput, MembershipWorkResult } from '@rezics/auth-contract';
import { enqueueMembership, AuthenticationError, createFollowCommands } from './domain-ports.ts';
import type { Access } from '../request/access.ts';
import { COMMAND_STEP_RETRIES } from '../work/retries.ts';
import type { Effect } from '../events/effects.ts';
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
      spaceId: string,
      stepKey: string,
      membership: { realmId: string; reservationId: string },
    ) => {
      await follows.followForMembership({ accountId, spaceId, stepKey }, membership);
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
      await follow(input.memberAccountId, input.spaceId, `${DBOS.workflowID!}:follow`, {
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
      context.addEffects(
        communityDeclaredEffects({
          pool: context.pool,
          clock: context.clock,
          client: context.client,
        }) as Effect[],
      );
      await registerSpaceDiscoveryDependencies(context);
      registerCommunityWork(context);
      // Use the existing maintenance queue and native command segments. DBOS
      // retains partition locators/continuation only; source progress stays native.
      const countSegment = DBOS.registerStep(
        async (start: number): Promise<number | boolean> => {
          const home = await nextRealmMemberCountHome(context.pool, start);
          if (home === PARTITIONS) return home;
          return (await maintainRealmMemberCounts(context.pool, home)) ? home : home + 1;
        },
        {
          name: 'community.member-count.segment',
          ...COMMAND_STEP_RETRIES,
        },
      );
      const continueCount = DBOS.registerStep(
        async (partition: number) => {
          await context.client.enqueue(
            {
              workflowName: 'community.member-count.continue',
              queueName: 'maintenance',
              workflowID: `community:member-count:${createHash('sha256').update(`${DBOS.workflowID}:${partition}`).digest('hex')}`,
              workflowIDReusePolicy: 'return-existing',
            },
            partition,
          );
        },
        { name: 'community.member-count.enqueue', ...COMMAND_STEP_RETRIES },
      );
      const countBatch = async (start: number) => {
        let partition = start;
        // Bound workflow history as well as each native segment. Only the home
        // locator crosses the continuation; the source frontier stays native.
        for (let segment = 0; segment < 50 && partition < PARTITIONS; segment++) {
          const next = await countSegment(partition);
          // DBOS can replay a boolean written by a worker before indexed discovery.
          if (typeof next === 'number') partition = next;
          else if (!next) partition++;
        }
        if (partition < PARTITIONS) await continueCount(partition);
      };
      DBOS.registerWorkflow(countBatch, { name: 'community.member-count.continue' });
      DBOS.registerWorkflow(
        async () => {
          await countBatch(0);
        },
        { name: 'community.member-count.upkeep' },
      );
      await context.client.applySchedules([
        {
          scheduleName: 'community.member-count.every-10-minutes',
          workflowName: 'community.member-count.upkeep',
          schedule: '*/10 * * * *',
          queueName: 'maintenance',
          cronTimezone: 'UTC',
          automaticBackfill: false,
        },
      ]);
      registerCommunityAccountErasureWork(context, ambient);
      await registerDiscoveryWork(context, ambient);
    },
  };
}

const SPACE_DEPENDENCY_UPKEEP = 'community.space-dependencies.upkeep';

/** A workflow performs at most twenty native pages. Continuations and periodic
 * recovery carry locators only; the durable owner frontier decides completion.
 */
async function registerSpaceDiscoveryDependencies(context: WorkContext): Promise<void> {
  // Register authored provenance before Search starts choosing its physical population.
  // Native upkeep still owns the installation census, tuple repairs and recovery.
  if (!context.drainOriginals) {
    try {
      await registerNativeSpaceDiscoveryTupleProducer(context.pool);
    } catch (error) {
      if (!(error instanceof CommandUnavailableError)) throw error;
      // A fenced or busy native command can be retried by the existing upkeep.
    }
  }
  const drain = DBOS.registerStep((key: SpaceDiscoveryFrontier) => drainSpaceDiscoveryFrontier(context.pool, key), {
    name: 'community.space-dependencies.drain',
    ...COMMAND_STEP_RETRIES,
  });
  const enqueueFrontier = async (key: SpaceDiscoveryFrontier) => {
    await context.client.enqueue(
      {
        workflowName: 'community.space-dependencies.continue',
        queueName: 'maintenance',
        workflowID: `space-dependencies:${createHash('sha256').update(`${DBOS.workflowID}:${key.obligation}`).digest('hex')}`,
        workflowIDReusePolicy: 'return-existing',
      },
      key,
    );
  };
  const enqueue = DBOS.registerStep(enqueueFrontier, {
    name: 'community.space-dependencies.enqueue',
    ...COMMAND_STEP_RETRIES,
  });
  DBOS.registerWorkflow(
    async (key: SpaceDiscoveryFrontier) => {
      for (let page = 0; page < 20; page++) {
        if ((await drain(key)) !== 'draining') return;
      }
      await enqueue(key);
    },
    { name: 'community.space-dependencies.continue' },
  );
  context.addEffects([
    {
      name: 'community_space_dependency_frontiers',
      types: [SPACE_DISCOVERY_INVALIDATED],
      async run(event) {
        const key = await openSpaceDiscoveryFrontier(context.pool, event);
        if (key) await enqueueFrontier(key);
      },
    },
  ]);
  const initialize = DBOS.registerStep(
    async () => {
      const partition = await nextSpaceDiscoveryDependencyInstall(context.pool);
      if (partition === null) return false;
      await initializeSpaceDiscoveryDependencies(context.pool, partition);
      return true;
    },
    { name: 'community.space-dependencies.initialize', ...COMMAND_STEP_RETRIES },
  );
  const repairTupleWitness = DBOS.registerStep(
    async () => {
      const locator = await nextSpaceDiscoveryTupleWitnessWork(context.pool);
      if (!locator) return false;
      await repairSpaceDiscoveryTupleWitness(context.pool, partitionOf(locator.route), locator.spaceId);
      return true;
    },
    { name: 'community.space-dependencies.tuple-witness', ...COMMAND_STEP_RETRIES },
  );
  const recover = DBOS.registerStep(() => pendingSpaceDiscoveryFrontiers(context.pool), {
    name: 'community.space-dependencies.recover',
    ...COMMAND_STEP_RETRIES,
  });
  const publishNativeWitness = DBOS.registerStep(() => publishNativeSpaceDiscoveryWitness(context.pool), {
    name: 'community.space-dependencies.publish-native-witness',
    ...COMMAND_STEP_RETRIES,
  });
  const continueInitialization = DBOS.registerStep(
    async () => {
      await context.client.enqueue({
        workflowName: SPACE_DEPENDENCY_UPKEEP,
        queueName: 'maintenance',
        workflowID: `space-dependencies:init:${createHash('sha256').update(DBOS.workflowID!).digest('hex')}`,
        workflowIDReusePolicy: 'return-existing',
      });
    },
    { name: 'community.space-dependencies.initialize-next', ...COMMAND_STEP_RETRIES },
  );
  DBOS.registerWorkflow(
    async () => {
      for (let page = 0; page < 20; page++) {
        if (await repairTupleWitness()) continue;
        if (!(await initialize())) {
          if (await publishNativeWitness()) continue;
          for (const key of await recover()) await enqueue(key);
          return;
        }
      }
      await continueInitialization();
    },
    { name: SPACE_DEPENDENCY_UPKEEP },
  );
  await context.client.applySchedules([
    {
      scheduleName: 'community.space-dependencies.every-minute',
      workflowName: SPACE_DEPENDENCY_UPKEEP,
      schedule: '* * * * *',
      queueName: 'maintenance',
      cronTimezone: 'UTC',
      automaticBackfill: false,
    },
  ]);
  // Provision the first upkeep during registration. Every executor converges on the same durable launch.
  await context.client.enqueue({
    workflowName: SPACE_DEPENDENCY_UPKEEP,
    queueName: 'maintenance',
    workflowID: `${SPACE_DEPENDENCY_UPKEEP}:bootstrap`,
    workflowIDReusePolicy: 'return-existing',
  });
}
