import type { Pool } from 'pg';
import { lockNativeEconomyAdmission } from '../access/index.ts';
import { ConfigError } from '../commerce/config.ts';
import { isEconomyBookId } from '../economy/contract.ts';
import type { PredictionReadPort } from '../economy/prediction/contract.ts';
import { createPredictionStore } from '../economy/prediction/store.ts';
import { createNativeEconomyDatabase } from './economy.ts';

export type EconomyPredictionBinding = Readonly<{
  mode: 'test';
  bookId: string;
  node: string;
  assetId: string;
  sourceId: string;
}>;

export function readEconomyPredictionConfig(env: NodeJS.ProcessEnv) {
  if (env.NODE_ENV !== 'development') return;
  const mode = env.KERNEL_ECONOMY_PREDICTION_MODE;
  const assetId = env.KERNEL_ECONOMY_PREDICTION_ASSET_ID;
  const sourceId = env.KERNEL_ECONOMY_PREDICTION_SOURCE_ID;
  if (mode === undefined && assetId === undefined && sourceId === undefined) return;
  if (mode !== 'test') throw new ConfigError('KERNEL_ECONOMY_PREDICTION_MODE');
  if (assetId === undefined || !isEconomyBookId(assetId)) throw new ConfigError('KERNEL_ECONOMY_PREDICTION_ASSET_ID');
  if (sourceId === undefined || !isEconomyBookId(sourceId))
    throw new ConfigError('KERNEL_ECONOMY_PREDICTION_SOURCE_ID');
  return { mode, assetId, sourceId } as const;
}

export function createNativeEconomyPrediction(pool: Pool, config: EconomyPredictionBinding): PredictionReadPort {
  const { mode, bookId, node, assetId, sourceId } = config;
  const environment = process.env.NODE_ENV;
  if (
    (environment !== 'development' && environment !== 'test') ||
    mode !== 'test' ||
    !bookId.startsWith('test:') ||
    ![bookId, assetId, sourceId].every(isEconomyBookId) ||
    node.trim() === '' ||
    node.length > 255
  )
    throw new TypeError('Invalid Economy prediction test bindings');

  return {
    readFor: (input) =>
      createPredictionStore(createNativeEconomyDatabase(pool, input.deadline), {
        mode,
        bookId,
        assetId,
        sourceId,
        admit: (tx, parties) => lockNativeEconomyAdmission(tx, { node, ...parties }),
      }).readFor(input),
  };
}
