import type { WorkContext } from '../work/registry.ts';
import { coordinateContentEffect } from './effect-source.ts';
import { createReviewDiscoveryDispatchEffect, createReviewDiscoveryEffect } from './review-discovery-lifecycle.ts';

/** The committed opening and each subsequent progress event own one native page. */
export function registerReviewDiscoveryWork(context: Pick<WorkContext, 'pool' | 'addEffects'>): void {
  const { pool } = context;
  context.addEffects([
    coordinateContentEffect(pool, createReviewDiscoveryEffect(pool)),
    coordinateContentEffect(pool, createReviewDiscoveryDispatchEffect(pool)),
  ]);
}
