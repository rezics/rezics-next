import type { IdentitySqlWork } from '../library/contract/index.ts';
import { pendingLibraryMappingSQL as mapping } from './identity-pending-library-mapping-statements.ts';
import { pendingLibrarySourceSQL as source } from './identity-pending-library-source-statements.ts';
import pendingSource from './identity-scoped-pending-library-plan.sql';

function observation(sql: string, nativeRows: number, nativePoints: number, resultBytes: number): IdentitySqlWork {
  return { sql, nativeRows, nativePoints, identityMetadataRows: nativeRows, emptySeeks: nativePoints, resultBytes };
}

/** Price the statements issued by the pending Source and mapping readers in Library's existing catalog. */
export function pendingLibraryIdentityWork() {
  return Object.freeze({
    'pendingLibrarySource:source': observation(source.source, 7, 7, 640),
    'pendingLibrarySource:hold': observation(source.hold, 7, 7, 640),
    'pendingLibrarySource:copy': observation(source.copy, 11, 9, 3072),
    'pendingLibrarySource:ticket': observation(source.ticket, 4, 4, 32),
    'pendingLibrarySource:retain': observation(source.retain, 8, 8, 32),
    pendingLibraryMappingMembership: observation(mapping.membership, 6, 6, 32),
    pendingLibraryMappingAffected: observation(mapping.affected, 7, 6, 512),
    pendingLibraryMappingUnaffected: observation(mapping.unaffected, 6, 6, 2048),
    pendingLibraryMappingUnaffectedControl: observation(mapping.unaffectedControl, 5, 5, 2048),
    // The same-home hold has a distinct metadata and miss budget.
    pendingSource: Object.freeze({
      sql: pendingSource.sql,
      nativeRows: 15,
      nativePoints: 15,
      identityMetadataRows: 13,
      emptySeeks: 14,
      resultBytes: 32,
    }),
  } satisfies Record<string, IdentitySqlWork>);
}
