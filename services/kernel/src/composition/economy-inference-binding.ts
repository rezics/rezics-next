import type { Pool } from 'pg';
import type { InferenceMeter, InferencePolicy } from '../economy/inference.ts';
import type { EconomyInferenceReviewPort } from '../economy/inference-review-routes.ts';
import { createInferenceHistory, createNativeInferenceMeter } from './economy-inference.ts';
import { createNativeEconomyInferenceReview } from './economy-inference-review.ts';

export function bindEconomyInference(
  pool: Pool,
  config: { economyBookId?: string; economyNode?: string; economyInference?: InferencePolicy | 'recovery' },
): {
  inferenceMeter?: InferenceMeter;
  inferenceHistory?: Pick<InferenceMeter, 'history'>;
  economyInferenceReview?: EconomyInferenceReviewPort;
} {
  const { economyBookId: bookId, economyNode: node, economyInference: policy } = config;
  if (!policy || !bookId || !node) return {};
  const owner = { bookId, node };
  const economyInferenceReview = createNativeEconomyInferenceReview(pool, owner);
  return policy === 'recovery'
    ? { economyInferenceReview, inferenceHistory: createInferenceHistory(pool, owner) }
    : { economyInferenceReview, inferenceMeter: createNativeInferenceMeter(pool, { ...policy, ...owner }) };
}
