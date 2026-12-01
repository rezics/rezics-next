import type { Pool } from 'pg';
import {
  advanceLibraryIdentityNativePlan,
  advanceLibraryIdentityNativePlanWithWork,
} from './identity-native-planner.ts';
import {
  readLibraryScopeEffectsPage,
  verifyLibraryScopeEffectsSeal,
  type LibraryScopeEffectsPage,
} from './identity-scope-effects.ts';
import type { IdentityReceivingSelection, IdentityJobRef } from '../semantic/identity-adapters/index.ts';
import type { IdentitySourceConsumerMaintenanceContext } from '../semantic/identity-source-consumer-maintenance.ts';
import type { LibraryIdentityPlanInput, LibraryIdentityPlanResult } from './identity-native-planner-types.ts';
import {
  advanceLibraryIdentityNativeScope,
  prepareLibraryIdentityNativeEffect,
  resolveLiveLibrarySource,
  stepLibraryIdentityEpochWithSource,
  type LibraryCommandRunner,
  type LibrarySourceFrame,
} from './identity-epoch-participant.ts';
import type { LibraryScopeEffectsKey, LibraryExpectedEffectAfter } from './identity-scope-effects.ts';
import { readLibraryIdentityOwnerStatePage, type LibraryIdentityOwnerStateCursor } from './identity-owner-readback.ts';

export type { LibrarySourceFrame, LibraryCommandRunner } from './identity-epoch-participant.ts';

/** Named public ports retain the opaque seal through its owning page union during declaration emission. */
export type LibraryIdentityNativePlanner = Readonly<{
  advance(input: LibraryIdentityPlanInput): Promise<LibraryIdentityPlanResult>;
  readPage(input: Parameters<typeof readLibraryScopeEffectsPage>[1]): Promise<LibraryScopeEffectsPage>;
  verifySeal: typeof verifyLibraryScopeEffectsSeal;
  advancePrepaid(
    input: Omit<LibraryIdentityPlanInput, 'allowance'>,
    context: IdentitySourceConsumerMaintenanceContext,
  ): Promise<LibraryIdentityPlanResult>;
}>;

/** Default native producer ports. These never borrow receiving acknowledgments or publish a ready Source.
 * `frame` is Semantic's live Source accessor; Library never imports the frame module itself. `command` is the
 * optional step runner for the prepaid path and defaults to runCommand.
 */
export function createLibraryIdentityNativePlanner({
  pool,
  frame,
  command,
}: {
  pool: Pool;
  frame: LibrarySourceFrame;
  command?: LibraryCommandRunner;
}): LibraryIdentityNativePlanner {
  return Object.freeze({
    advance: (input: LibraryIdentityPlanInput) => advanceLibraryIdentityNativePlan(pool, input),
    readPage: (input: Parameters<typeof readLibraryScopeEffectsPage>[1]) => readLibraryScopeEffectsPage(pool, input),
    verifySeal: verifyLibraryScopeEffectsSeal,
    /** Source owns the frame/parent. Its existing prepaid Library partition is consumed in place. */
    async advancePrepaid(
      input: Omit<LibraryIdentityPlanInput, 'allowance'>,
      context: IdentitySourceConsumerMaintenanceContext,
    ) {
      const source = resolveLiveLibrarySource(frame, pool, context, command);
      if (input.deadline !== context.deadline) throw new TypeError('Missing live prepaid Library partition');
      return advanceLibraryIdentityNativePlanWithWork(pool, input, source.work);
    },
  });
}

/** Default Library binding consumed inside Semantic's existing Source maintenance frame.
 * It deliberately exposes bounded scope advancement, retained native selections and one-effect
 * receiving progress; the fixed IdentityEpochStep receipt remains Semantic's final composition.
 * Every method resolves the caller's context through `frame` first, so a copied or settled context is refused.
 * `command` defaults to runCommand; an injected runner carries every step of this binding.
 */
export function createLibraryIdentityEpochReceiver({
  pool,
  frame,
  command,
}: {
  pool: Pool;
  frame: LibrarySourceFrame;
  command?: LibraryCommandRunner;
}) {
  return Object.freeze({
    async step(job: IdentityJobRef, context: IdentitySourceConsumerMaintenanceContext) {
      return stepLibraryIdentityEpochWithSource(pool, job, resolveLiveLibrarySource(frame, pool, context, command));
    },
    async advanceScope(
      key: LibraryScopeEffectsKey,
      after: LibraryExpectedEffectAfter | null,
      context: IdentitySourceConsumerMaintenanceContext,
    ) {
      return advanceLibraryIdentityNativeScope(
        pool,
        key,
        after,
        resolveLiveLibrarySource(frame, pool, context, command),
      );
    },
    async prepareEffect(selection: IdentityReceivingSelection, context: IdentitySourceConsumerMaintenanceContext) {
      return prepareLibraryIdentityNativeEffect(
        pool,
        selection,
        resolveLiveLibrarySource(frame, pool, context, command),
      );
    },
    async readOwnerStatePage(
      key: LibraryScopeEffectsKey,
      canonical: string,
      after: LibraryIdentityOwnerStateCursor | null,
      context: IdentitySourceConsumerMaintenanceContext,
    ) {
      const source = resolveLiveLibrarySource(frame, pool, context, command);
      return readLibraryIdentityOwnerStatePage(pool, key, canonical, after, source.work);
    },
  });
}
export { libraryIdentityFootprint } from './identity-native-planner-work.ts';
export {
  createHostedReadingCommands,
  createHostedReadingReads,
  readHostedReadingExportPage,
  validateHostedReadingClear,
  validateHostedReadingSave,
} from './hosted-reading.ts';
export { hostedReadingRoutes } from './hosted-reading-routes.ts';
export { bindHostedReadingPort, requireHostedReadingPort } from './hosted-reading-bind.ts';

export { createCollectionBulkOperations } from './collection-bulk-operation.ts';
export { readLibraryScopeEffectsPageWithWork } from './identity-scope-effects.ts';
export { nextLibraryIdentityNativePlanWithWork } from './identity-native-planner.ts';
export {
  declareLibraryIdentityStatement,
  assembleLibraryIdentityOriginalComponents,
  LIBRARY_IDENTITY_CHECKOUT_WORK,
  LIBRARY_IDENTITY_ORIGINAL_MISSING_OPERANDS,
  assembleLibraryIdentitySelectedBodies,
  LIBRARY_IDENTITY_SELECTED_MULTIPLICITIES,
  LIBRARY_IDENTITY_SELECTED_MISSING_OPERANDS,
} from './identity-original-work.ts';
