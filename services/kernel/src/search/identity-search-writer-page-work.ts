import type { SearchIdentityPageBounds } from './identity-receiving-page-work.ts';
import { prepareSearchIdentityOriginalSql } from './identity-search-writer-plan-sql.ts';
import { retainTypeCollectionRankActionsSql } from './type-collection-rank-intake.ts';
import {
  readBoundedSearchIdentityActionSql,
  readBoundedSearchIdentityReceiptSql,
  retainSearchIdentityWriterReceiptSql,
  SEARCH_IDENTITY_WRITER_BODY_MAX,
  searchIdentityWriterBodyBytes,
} from './identity-search-writer-dispatch-sql.ts';

export function searchIdentityRankItemCost() {
  const rankItemWork = Object.freeze({
    candidateKeys: 0,
    identityMetadataRows: 0,
    nativeRows: 1,
    nativePoints: 3,
    witnessKeys: 0,
    statements: 1,
    bytes: 10_240,
    emptySeeks: 1,
  });
  return Object.freeze({
    sql: retainTypeCollectionRankActionsSql,
    work: rankItemWork,
    footprint(values: readonly unknown[]) {
      // The identity participant settles one original per command; relay batches have their own budget.
      const payload = values[4];
      if (values.length !== 5 || typeof payload !== 'string') return;
      const bytes = Buffer.byteLength(payload);
      if (bytes > rankItemWork.bytes - 1024) return;
      try {
        const rows: unknown = JSON.parse(payload);
        if (Array.isArray(rows) && rows.length === 1) return { ...rankItemWork, bytes: 1024 + bytes };
      } catch {
        return;
      }
    },
  });
}

export function searchIdentityWriterPreparationCost(bounds: SearchIdentityPageBounds) {
  const { declare, maxHome, maxId, partition, uuid } = bounds;
  return declare(
    prepareSearchIdentityOriginalSql,
    [
      maxHome,
      'target',
      maxId,
      'physical',
      1,
      maxId,
      '1',
      maxId,
      '1',
      maxId,
      'a'.repeat(SEARCH_IDENTITY_WRITER_BODY_MAX),
      null,
    ],
    (values) => {
      const body = values[10];
      const bytes = typeof body === 'string' ? searchIdentityWriterBodyBytes(Buffer.byteLength(body)) : undefined;
      if (
        values.length !== 12 ||
        !partition(values[0]) ||
        !uuid(values[2]) ||
        !uuid(values[9]) ||
        bytes === undefined
      )
        return undefined;
      return Object.freeze({
        candidateKeys: 0,
        identityMetadataRows: 0,
        nativeRows: 1,
        nativePoints: 2,
        witnessKeys: 0,
        statements: 1,
        bytes: bytes + 3072,
        emptySeeks: 1,
      });
    },
  );
}

export function searchIdentityWriterEvidenceCosts(bounds: SearchIdentityPageBounds) {
  const { declare, maxHome, maxId, partition, uuid } = bounds;
  return [
    declare(
      retainSearchIdentityWriterReceiptSql,
      [maxHome, 'target', maxId, maxId, 'a'.repeat(SEARCH_IDENTITY_WRITER_BODY_MAX)],
      (values) => {
        const [home, target, document, locator, body] = values;
        const bytes = typeof body === 'string' ? searchIdentityWriterBodyBytes(Buffer.byteLength(body)) : undefined;
        return values.length === 5 &&
          partition(home) &&
          typeof target === 'string' &&
          target.length > 0 &&
          target.length <= 255 &&
          uuid(document) &&
          uuid(locator) &&
          bytes !== undefined
          ? Object.freeze({
              candidateKeys: 0,
              identityMetadataRows: 0,
              nativeRows: 1,
              nativePoints: 1,
              witnessKeys: 0,
              statements: 1,
              bytes,
              emptySeeks: 1,
            })
          : undefined;
      },
    ),
    ...[readBoundedSearchIdentityActionSql, readBoundedSearchIdentityReceiptSql].map((sql) =>
      declare(sql, [maxHome, 'target', maxId, SEARCH_IDENTITY_WRITER_BODY_MAX], (values) => {
        const [home, target, document, bound] = values;
        const bytes = searchIdentityWriterBodyBytes(bound);
        return values.length === 4 &&
          partition(home) &&
          typeof target === 'string' &&
          target.length > 0 &&
          target.length <= 255 &&
          uuid(document) &&
          bytes !== undefined
          ? Object.freeze({
              candidateKeys: 0,
              identityMetadataRows: 0,
              nativeRows: 1,
              nativePoints: 1,
              witnessKeys: 0,
              statements: 1,
              bytes,
              emptySeeks: 1,
            })
          : undefined;
      }),
    ),
  ];
}
