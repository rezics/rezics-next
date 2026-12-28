import type { NativeCollectionWork } from './collection-native-work.ts';
import type { WorkDimensions } from './contract/work-dimensions.ts';
import { nativePublicOutputStatement, nativePublicOutputWorkDimensions } from './native-public-output-bounds.ts';

export { NATIVE_PUBLIC_OUTPUT_JOURNEYS, nativePublicOutputWorkDimensions } from './native-public-output-bounds.ts';

/** Charge the exact statement and binds against the declared output plan before dispatch. */
export function nativePublicOutputFootprint(
  sql: string,
  values: readonly unknown[],
  work?: NativeCollectionWork,
): WorkDimensions | undefined {
  const entry = nativePublicOutputStatement(sql, values, work);
  return entry ? nativePublicOutputWorkDimensions(entry.bound) : undefined;
}
