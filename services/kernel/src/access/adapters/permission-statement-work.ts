import { types } from 'pg';
import { normalizeNativeStatement } from '../../database/normalize-native-statement.ts';
import { memoizedValue } from '../../memoized.ts';
import type { AccessWorkDimensions } from '../contract/bounds.ts';
import permissionTime from '../permission-time.sql';
import permissionTimeEmptyInverse from '../permission-time-empty-inverse.sql';
import inverse from '../permission-inverse.sql';
import anonymousPermissions from '../permission-check-anonymous.sql';
import candidates from '../permission-candidates.sql';
import emptyCandidates from '../permission-candidates-empty.sql';
import permissions from '../permission-check.sql';
import assignment from '../permission-assignment.sql';
import membership from '../permission-membership.sql';

type Projection = Pick<AccessWorkDimensions, 'nativeRows' | 'nativePoints' | 'bytes'>;
type Estimate = (values: readonly unknown[]) => Projection;

function costs() {
  return memoizedValue(costs, () => {
    const costs = new Map<string, Estimate>();
    const register = (sql: string, estimate: Estimate) => costs.set(normalizeNativeStatement(sql), estimate);
    const fixed = (rows: number, points: number, bytes: number) => () => ({
      nativeRows: rows,
      nativePoints: points,
      bytes,
    });
    register(permissionTime.sql, fixed(1, 0, 256));
    register(permissionTimeEmptyInverse.sql, fixed(8, 2, 256));
    // The inverse owner admits <=1000 groups; the anchored view reads one account plus that native inverse range.
    register(inverse.sql, fixed(4004, 1, 128128));
    register(assignment.sql, fixed(8, 2, 512));
    register(membership.sql, fixed(32, 5, 1024));
    // PostgreSQL folds the dependency-bound empty inverse to one Result and visits no ACL rows.
    register(emptyCandidates.sql, fixed(1, 0, 0));
    // Anonymous decisions scan only the supplied UUIDs and return one fixed-width decision per distinct target.
    register(anonymousPermissions.sql, (values) => {
      const ids = values[anonymousPermissions.params.indexOf('resource_ids')];
      const targets = Array.isArray(ids)
        ? ids.length
        : (types.getTypeParser(1009 as Parameters<typeof types.getTypeParser>[0])(String(ids)) as unknown[]).length;
      return { nativeRows: 8 * targets + 4, nativePoints: 0, bytes: 2048 * targets };
    });
    for (const query of [candidates, permissions])
      register(query.sql, (values) => {
        const params = Object.fromEntries(query.params.map((name, i) => [name, values[i]]));
        const roles =
          typeof params.roles === 'string'
            ? (JSON.parse(params.roles) as unknown[])
            : Array.isArray(params.roles)
              ? params.roles
              : [];
        const arrayLength = (value: unknown) =>
          Array.isArray(value)
            ? value.length
            : typeof value === 'string'
              ? (types.getTypeParser(1009 as Parameters<typeof types.getTypeParser>[0])(value) as unknown[]).length
              : 0;
        const grantRoles = arrayLength(params.grant_roles);
        const targets = arrayLength(params.resource_ids) + (params.include_global === true ? 1 : 0);
        const branches = params.include_explicit === true ? 2 : 1;
        // Two actor/principal identities and their active-account keys supplement the admitted group-role records.
        // Each target/key probes one exclusion-constrained grant, <=3 denial reasons and each installed role.
        const keys = roles.length + 4,
          points = targets * branches * keys * (grantRoles + 4) + 1;
        return {
          nativeRows: 32 * points + 64,
          nativePoints: points,
          bytes: 256 * keys,
        };
      });
    return costs;
  });
}

/** Match a normalized native statement. The caller charges the original SQL and ordered operand bytes. */
export function permissionStatementWork(statementKey: string, values: readonly unknown[]): Projection | undefined {
  return costs().get(statementKey)?.(values);
}
