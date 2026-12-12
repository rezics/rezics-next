import { authorizeExposureGroup } from '../access/gates/admission.ts';
import { authoritativeTimeValue } from '../command/command.ts';
import { createProtectedWorkReader } from '../content/protected-work-reading.ts';
import { isProtectedWorkPost } from '../content/protected-work-release-source.ts';
import type { ContentReadDependencies } from '../content/reads.ts';
import { createWorkBuyoutDeliveryGuard } from './work-buyout-delivery.ts';
import { createNativeWorkProgrammeReader } from './work-programme-assignment.ts';

/** Explicit private composition. Only Content-selected placement can reach the Commerce guard. */
export function createPrivateWorkReader(deps: ContentReadDependencies) {
  const { pool, access } = deps;
  const prepare = createWorkBuyoutDeliveryGuard(pool, createNativeWorkProgrammeReader(pool));
  return createProtectedWorkReader(deps, async (actor, selection, context) => {
    const { target, bodyLanguage, ...binding } = selection;
    if (!isProtectedWorkPost(target)) return null;
    const admitted = () =>
      authorizeExposureGroup({
        access,
        actor,
        group: 'purchases',
        clientAction: 'post:read',
        context: { pool, ...context },
        at: authoritativeTimeValue(context.time),
      });
    if (!(await admitted())) return null;
    const bought = await prepare(
      actor,
      {
        binding: {
          ...binding,
          targetPostId: target.postId,
          targetRevisionId: target.revisionId,
          targetSha256: target.sha256,
        },
        bodyLanguage,
      },
      context,
    );
    if (!bought) return null;
    return {
      async recheck() {
        return (await admitted()) && (await bought.recheck());
      },
    };
  });
}
