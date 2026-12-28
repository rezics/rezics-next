import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import accepted from './identity-receiving-native-accepted.sql';
import {
  sizedSearchIdentityPlanSql,
  searchIdentityPlanBodyWorkBytes,
  searchNativeAcceptedBytes,
  searchNativeReceivingSqlCost,
} from './identity-receiving-native-work.ts';

export type SearchIdentityPageCost = Readonly<{
  sql: string;
  work: WorkDimensions;
  footprint(values: readonly unknown[]): WorkDimensions | undefined;
}>;

export type SearchIdentityPageBounds = Readonly<{
  maxHome: number;
  maxId: string;
  partition(value: unknown): boolean;
  uuid(value: unknown): boolean;
  declare(
    sql: string,
    values: readonly unknown[],
    footprint: SearchIdentityPageCost['footprint'],
  ): SearchIdentityPageCost;
}>;

/** The sized plan and common acceptance use the same byte bounds as the native store. */
export function searchIdentityReceivingPageCosts(bounds: SearchIdentityPageBounds) {
  const { declare, maxHome, maxId, partition, uuid } = bounds;
  return [
    declare(sizedSearchIdentityPlanSql(), [maxHome, maxId, 16384], (values) => {
      const [home, plan, size] = values;
      const bytes = searchIdentityPlanBodyWorkBytes(size);
      return values.length === 3 && partition(home) && uuid(plan) && bytes !== undefined
        ? Object.freeze({
            candidateKeys: 0,
            identityMetadataRows: 0,
            nativeRows: 3,
            nativePoints: 3,
            witnessKeys: 0,
            statements: 1,
            bytes,
            emptySeeks: 1,
          })
        : undefined;
    }),
    Object.freeze({
      sql: accepted.sql,
      work: Object.freeze({
        candidateKeys: 0,
        identityMetadataRows: 0,
        nativeRows: 4,
        nativePoints: 4,
        witnessKeys: 0,
        statements: 1,
        bytes: searchNativeReceivingSqlCost.accepted[2],
        emptySeeks: 0,
      }),
      footprint(values: readonly unknown[]) {
        const bytes = searchNativeAcceptedBytes(values[8]);
        return values.length === 11 && bytes !== undefined
          ? Object.freeze({
              candidateKeys: 0,
              identityMetadataRows: 0,
              nativeRows: 4,
              nativePoints: 4,
              witnessKeys: 0,
              statements: 1,
              bytes,
              emptySeeks: 0,
            })
          : undefined;
      },
    }),
  ];
}
