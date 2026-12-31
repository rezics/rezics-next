import { bindDirectSemanticAuthority, declareAuthoredHistory } from './account-erasure-roles.ts';
import { jsonParameter } from '../database/json.ts';
import { publicationLimits, releaseAdmission, releaseDigest, validateRelease, type Release } from '@rezics/definitions';
import type { Pool } from 'pg';
import {
  principalCommandIdentity,
  preflightCommandReceipt,
  runCommand,
  type CommandAuthorization,
  type CommandOutcome,
} from '../command/command.ts';
import { systemClock } from '../clock.ts';
import type { AccessCheck, AccountActor } from '../request/access.ts';
import activate from './definitions-activate.sql';
import { lockExclusiveDefinitionActivation } from './definition-activation-admission.ts';
import pointer from './definitions-active.sql';
import exists from './definitions-exists.sql';
import publish from './definitions-publish.sql';
import read from './definitions-read.sql';
import {
  DefinitionInputError,
  DefinitionAccessDeniedError,
  DefinitionNotFoundError,
  StaleEditorialHeadError,
} from './contract/definition-values.ts';
export {
  DefinitionInputError,
  DefinitionAccessDeniedError,
  DefinitionNotFoundError,
  StaleEditorialHeadError,
} from './contract/definition-values.ts';
export { freeze } from './core/freeze.ts';
export {
  activeRelease,
  boundedActiveRelease,
  createActiveRelationReleaseObserver,
  readRelease,
} from './definition-release-read.ts';
import { stageReleaseTypeDirectory } from './definition-type-directory-stage.ts';
import { assertSelectedFollowsReleaseHoldFree } from './selected-follows-identity-hold.ts';

import { GLOBAL_CONTEXT, GLOBAL_CONTEXT_RESOURCE as resource } from './contract/global-context.ts';
export { GLOBAL_CONTEXT } from './contract/global-context.ts';
const DIGEST = /^sha256:[0-9a-f]{64}$/;

function validated(value: unknown): Release {
  const violations = validateRelease(value);
  if (violations.length) throw new DefinitionInputError(violations);
  return value as Release;
}

export type WriteOptions = {
  actor: AccountActor;
  idempotencyKey: string;
  digest: Uint8Array;
  authorize: AccessCheck;
  authorization?: CommandAuthorization;
  deadline?: number;
  clock?: () => Date;
};

/** The command options of a definition write on `target`: Global's own partition unless a Context's extension is written. */
export function commandOptions(
  options: WriteOptions,
  kind: string,
  action: string,
  target: { partition: number; resource: { route: number; id: string } } = {
    partition: 0,
    resource,
  },
) {
  return {
    partition: target.partition,
    ...(options.deadline === undefined ? {} : { deadline: options.deadline }),
    receipt: {
      kind,
      key: options.idempotencyKey,
      digest: options.digest,
    },
    ...principalCommandIdentity(options.actor),
    authorization:
      options.authorization ??
      ({
        action,
        resource: target.resource,
        denied: () => new DefinitionAccessDeniedError(),
        async authorize(tx, attempt) {
          if (!(await options.authorize(tx, attempt.time))) throw new DefinitionAccessDeniedError();
          bindDirectSemanticAuthority(tx, attempt, options.actor.accountId);
          return 'execute';
        },
      } satisfies CommandAuthorization),
    clock: options.clock,
  };
}

type PublicationValue = { digest: string; created: boolean };

function publicationOutcome(command: CommandOutcome<PublicationValue>) {
  return {
    ...command.value,
    component: {
      partition: command.partition,
      epoch: command.epoch,
      position: command.position,
    },
    replayed: command.replayed,
  };
}

export async function publishRelease(pool: Pool, options: WriteOptions & { release: unknown }) {
  // Replayed/conflicting intent is decided by the command owner before expensive
  // validation. New over-cap publications still require an exact same-pool pin.
  const admission = releaseAdmission(options.release);
  if (admission.length) throw new DefinitionInputError(admission);

  const preflight = await preflightCommandReceipt<PublicationValue>(
    pool,
    commandOptions(options, 'definitions.publish', 'definitions:publish'),
  );
  if (preflight) {
    const caps = publicationLimits(options.release);
    if (caps.length) {
      const pinned = structuredClone(options.release);
      const digest = releaseDigest(pinned as Release);
      if (!(await exists.run(pool, { route: resource.route, digest }))) throw new DefinitionInputError(caps);
    }
    return publicationOutcome(preflight);
  }

  const caps = publicationLimits(options.release);
  let publishedDigest: string | undefined;
  let submitted = options.release;
  if (caps.length) {
    // The database await must retain owned data, not a mutable caller graph.
    submitted = structuredClone(options.release);
    publishedDigest = releaseDigest(submitted as Release);
    if (
      !(await exists.run(pool, {
        route: resource.route,
        digest: publishedDigest,
      }))
    )
      throw new DefinitionInputError(caps);
  }
  const release = validated(submitted);
  const digest = publishedDigest ?? releaseDigest(release);
  const command = await runCommand(
    pool,
    commandOptions(options, 'definitions.publish', 'definitions:publish'),
    async (tx, { transactionId }) => {
      const rows = await publish.run(tx, {
        route: resource.route,
        digest,
        body: jsonParameter(release),
        transaction_id: transactionId,
      });
      await declareAuthoredHistory(tx, 'definitions.publish', 1);
      return {
        value: { digest, created: rows !== null },
        events: [
          {
            type: 'com.rezics.definitions.published.v1',
            subject: GLOBAL_CONTEXT,
            data: { digest },
          },
        ],
      };
    },
  );
  return publicationOutcome(command);
}

export async function activateRelease(
  pool: Pool,
  options: WriteOptions & {
    releaseDigest: string;
    expectedHead: number | null;
  },
) {
  const command = await runCommand(
    pool,
    commandOptions(options, 'definitions.activate', 'definitions:activate'),
    async (tx, { transactionId }) => {
      const digest = options.releaseDigest;
      // This runs after command authorization and receipt lookup, even for a malformed digest.
      const stored = DIGEST.exec(digest)?.[0] === digest ? await read.run(tx, { route: resource.route, digest }) : null;
      if (!stored) throw new DefinitionNotFoundError();
      const expectedHead = options.expectedHead ?? 0;
      await assertSelectedFollowsReleaseHoldFree(tx, expectedHead, digest);
      await stageReleaseTypeDirectory(tx, digest, stored.body as Release);
      await lockExclusiveDefinitionActivation(tx);
      const activated = await activate.run(tx, {
        route: resource.route,
        digest,
        expected_head: expectedHead,
        transaction_id: transactionId,
      });
      if (!activated) throw new StaleEditorialHeadError();
      const { head } = activated;
      await declareAuthoredHistory(tx, 'definitions.activate', 1);
      return {
        value: { digest, head },
        events: [
          {
            type: 'com.rezics.definitions.activated.v1',
            subject: GLOBAL_CONTEXT,
            data: { digest, head },
          },
        ],
      };
    },
  );
  return {
    ...command.value,
    component: {
      partition: command.partition,
      epoch: command.epoch,
      position: command.position,
    },
    replayed: command.replayed,
  };
}

class AlreadyActive extends Error {
  constructor(readonly digest: string) {
    super('Definitions are already active');
  }
}

/** Trusted setup only: the first activation and its release commit together, without an actor. */
export async function bootstrapRelease(pool: Pool, release: Release, clock: () => Date = systemClock): Promise<string> {
  const existing = await pointer.run(pool, { route: resource.route });
  if (existing) return existing.digest;
  const caps = publicationLimits(release);
  if (caps.length) throw new DefinitionInputError(caps);
  const body = validated(release);
  const digest = releaseDigest(body);
  try {
    const command = await runCommand(
      pool,
      { maintenance: true, partition: 0, clock },
      async (tx, { transactionId }) => {
        const active = await pointer.run(tx, { route: resource.route });
        if (active) throw new AlreadyActive(active.digest);
        await publish.run(tx, {
          route: resource.route,
          digest,
          body: jsonParameter(body),
          transaction_id: transactionId,
        });
        await stageReleaseTypeDirectory(tx, digest, body);
        await lockExclusiveDefinitionActivation(tx);
        const activated = await activate.run(tx, {
          route: resource.route,
          digest,
          expected_head: 0,
          transaction_id: transactionId,
        });
        if (!activated) throw new StaleEditorialHeadError();
        return {
          value: digest,
          events: [
            {
              type: 'com.rezics.definitions.published.v1',
              subject: GLOBAL_CONTEXT,
              data: { digest },
            },
            {
              type: 'com.rezics.definitions.activated.v1',
              subject: GLOBAL_CONTEXT,
              data: { digest, head: 1 },
            },
          ],
        };
      },
    );
    return command.value;
  } catch (error) {
    if (error instanceof AlreadyActive) return error.digest;
    if (error instanceof StaleEditorialHeadError) {
      const active = await pointer.run(pool, { route: resource.route });
      if (active) return active.digest;
    }
    throw error;
  }
}
