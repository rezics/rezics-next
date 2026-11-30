import { readAdoptedContributionEvidence } from '../semantic/adopted-contribution-evidence.ts';
import type { WorkModule } from '../work/registry.ts';
import { defaultAchievementNode } from './account-admission.ts';
import { createAchievementEffect } from './effect.ts';

export function createAchievementCatalogueEffect(node = defaultAchievementNode) {
  return createAchievementEffect({
    catalogue: readAdoptedContributionEvidence,
    includePosts: false,
    node,
  });
}

/** Use Semantic's exact current Global adoption on the native relay transaction. */
export function achievementCatalogueWorkModule(node = defaultAchievementNode): WorkModule {
  return {
    name: 'achievement-catalogue-observation',
    register(context) {
      if (!context.addNativeEffects) throw new Error('Achievement requires native effect admission');
      context.addNativeEffects([createAchievementCatalogueEffect(node)]);
    },
  };
}
