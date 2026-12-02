import { createKernel, type KernelDependencies } from '../../src/http/kernel.ts';

/** Enable the retained kinds for native worker and fixture history coverage. All
 * mounted validation and Access still run; ordinary product fixtures use the default policy. */
export const retainedReactionSetEnabled = () => true;

export function createKernelWithRetainedReactionSets(deps: KernelDependencies) {
  return createKernel({
    ...deps,
    content: { ...deps.content, reactionSetEnabled: retainedReactionSetEnabled },
  });
}
