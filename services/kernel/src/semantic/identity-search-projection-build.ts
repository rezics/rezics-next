import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import projectionBuild from './public-filter-projection-build-read.sql';

/** Observe the retained build on the same snapshot as the writer's term cursor. */
export function readIdentitySearchProjectionBuild(
  tx: CommandTransaction,
  input: Parameters<typeof projectionBuild.run>[1],
) {
  return nativeSourceQuery(tx, projectionBuild, input);
}
