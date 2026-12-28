import type { WorkDimensions } from '../library/contract/work-dimensions.ts';
import { SEARCH_INDEX_STATEMENT_KEYS } from '../semantic/contract/identity-values.ts';
import activeSourceFences from './read-active-source-fence-keys.sql';
import sourceFencesRead from './read-source-fences.sql';

function activeFenceWork(keys: number, bytes: number): WorkDimensions {
  return Object.freeze({
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: 3 * keys,
    nativePoints: 2 * keys,
    witnessKeys: 0,
    statements: 1,
    bytes: 4096 + bytes + 3072 * keys,
    emptySeeks: 2 * keys,
  });
}

/** The active snapshot and single-home reads have different binds and miss costs. */
export function identitySourceFencePageCosts(partition: (value: unknown) => boolean) {
  return [
    // One exact active-home lookup and one fence lookup per selected tuple.
    // Include the input row, absent fence and the escaped external ID in the result bound.
    Object.freeze({
      sql: activeSourceFences.sql,
      work: activeFenceWork(SEARCH_INDEX_STATEMENT_KEYS, SEARCH_INDEX_STATEMENT_KEYS * 2304),
      footprint(values: readonly unknown[]) {
        const data = values[0];
        if (
          values.length !== 1 ||
          typeof data !== 'string' ||
          Buffer.byteLength(data) > SEARCH_INDEX_STATEMENT_KEYS * 2304
        )
          return;
        let tuples: unknown;
        try {
          tuples = JSON.parse(data);
        } catch {
          return;
        }
        if (
          !Array.isArray(tuples) ||
          !tuples.length ||
          tuples.length > SEARCH_INDEX_STATEMENT_KEYS ||
          tuples.some(
            (tuple) =>
              !tuple ||
              typeof tuple !== 'object' ||
              !Number.isInteger(tuple.route) ||
              tuple.route < 0 ||
              tuple.route > 65535 ||
              typeof tuple.source !== 'string' ||
              !/^[a-z][a-z0-9_-]{0,31}$/.test(tuple.source) ||
              typeof tuple.external_id !== 'string' ||
              !tuple.external_id.length ||
              Buffer.byteLength(tuple.external_id) > 1024 ||
              !['facts', 'summary', 'cover'].includes(tuple.field_group),
          )
        )
          return;
        return activeFenceWork(tuples.length, Buffer.byteLength(data));
      },
    }),
    Object.freeze({
      sql: sourceFencesRead.sql,
      work: Object.freeze({
        candidateKeys: 0,
        identityMetadataRows: 0,
        nativeRows: 100,
        nativePoints: 100,
        witnessKeys: 0,
        statements: 1,
        bytes: 4096 + 131072 + 1536 * 100,
        emptySeeks: 100,
      }),
      footprint(values: readonly unknown[]) {
        const home = values[sourceFencesRead.params.indexOf('partition')];
        const data = values[sourceFencesRead.params.indexOf('tuples')];
        if (values.length !== 2 || !partition(home) || typeof data !== 'string' || Buffer.byteLength(data) > 131072)
          return undefined;
        let tuples: unknown;
        try {
          tuples = JSON.parse(data);
        } catch {
          return undefined;
        }
        if (!Array.isArray(tuples) || tuples.length < 1 || tuples.length > 100) return undefined;
        return Object.freeze({
          candidateKeys: 0,
          identityMetadataRows: 0,
          nativeRows: tuples.length,
          nativePoints: tuples.length,
          witnessKeys: 0,
          statements: 1,
          bytes: 4096 + Buffer.byteLength(data) + 1536 * tuples.length,
          emptySeeks: tuples.length,
        });
      },
    }),
  ];
}
