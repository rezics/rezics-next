import type { NativeCollectionWork } from './collection-source-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { resolveNativeIdentityBounds } from './identity-native-bounds.ts';

export function libraryIdentityNativeOperationFootprint(
  sql: string,
  values: readonly unknown[],
  work?: NativeCollectionWork,
): WorkDimensions | undefined {
  return resolveNativeIdentityBounds().footprint(sql, values, work);
}
