import type { Pool } from 'pg';
import { requireAccessDeadline } from '../access/unavailable.ts';
import { authoritativeTimeValue, type AuthoritativeTime } from '../command/command.ts';
import type { Actor } from '../request/access.ts';
import { readCurrentWorkBuyout } from './work-buyout-buyer.ts';
import { sameWorkBuyoutRelease, type WorkReleaseBinding } from './work-buyout.ts';

type WorkRelease = Readonly<{
  binding: WorkReleaseBinding;
  bodyLanguage: string;
}>;

type WorkProgrammeObservation = WorkRelease &
  Readonly<{
    /** A native, revision-qualified observation of the exact current owner assignment. Never a timestamp. */
    assignmentVersion: string;
  }>;

/** A private owner port. An assignment must be explicit, currently authorized and publication-eligible.
 * The version covers invalidation and movement and cannot be reused after removal/reinstatement.
 */
export type WorkProgrammeReader = (
  input: WorkRelease & Readonly<{ time: AuthoritativeTime; deadline: number }>,
) => Promise<WorkProgrammeObservation | null>;

type WorkDeliveryGuard = Readonly<{
  /** Commerce prerequisites only. Content retains current Access, source and final serialization. */
  recheck(): Promise<boolean>;
}>;

function matches(
  expected: WorkRelease,
  observed: WorkProgrammeObservation | null,
): observed is WorkProgrammeObservation {
  return (
    observed !== null &&
    typeof observed.assignmentVersion === 'string' &&
    observed.assignmentVersion.length > 0 &&
    expected.bodyLanguage === observed.bodyLanguage &&
    sameWorkBuyoutRelease(expected.binding, expected.binding, observed.binding)
  );
}

/**
 * Prepare a private, exact protected-delivery prerequisite after the caller's
 * platform, actor and Content admission. Accept only the Content-selected
 * publication/body, not unchecked HTTP operands. Each read owns and releases its
 * own connection; this function neither mints an Access fact nor reads bytes.
 */
export function createWorkBuyoutDeliveryGuard(pool: Pool, readProgramme: WorkProgrammeReader) {
  return async (
    actor: Actor,
    selected: WorkRelease,
    context: Readonly<{ time: AuthoritativeTime; deadline: number }>,
  ): Promise<WorkDeliveryGuard | null> => {
    if (actor.kind !== 'account') return null;
    const { time, deadline } = context;
    const { accountId, authnEpoch } = actor;
    const expected = Object.freeze({
      binding: Object.freeze({ ...selected.binding }),
      bodyLanguage: selected.bodyLanguage,
    });
    if (
      typeof expected.bodyLanguage !== 'string' ||
      expected.bodyLanguage.length === 0 ||
      !sameWorkBuyoutRelease(expected.binding, expected.binding, expected.binding)
    )
      return null;
    const checkLifetime = () => {
      authoritativeTimeValue(time);
      requireAccessDeadline(deadline);
    };
    const loadBuyer = () =>
      readCurrentWorkBuyout(pool, { buyerAccountId: accountId, authnEpoch, scope: expected.binding, time, deadline });
    const loadProgramme = () => readProgramme({ ...expected, time, deadline });

    checkLifetime();
    const grant = await loadBuyer();
    if (!grant) return null;
    const programme = await loadProgramme();
    if (!matches(expected, programme)) return null;
    const version = programme.assignmentVersion;
    checkLifetime();
    return Object.freeze({
      async recheck() {
        checkLifetime();
        const currentProgramme = await loadProgramme();
        if (!matches(expected, currentProgramme) || currentProgramme.assignmentVersion !== version) return false;
        const currentGrant = await loadBuyer();
        checkLifetime();
        return (
          currentGrant !== null &&
          currentGrant.entitlementId === grant.entitlementId &&
          currentGrant.revision === grant.revision
        );
      },
    });
  };
}
