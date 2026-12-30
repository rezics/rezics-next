import { COLLECTION_CAPABILITIES, type CollectionCapability } from '@rezics/definitions/contract';
/** Pure plans over producer-measured statement sizes. No SQL loader or runtime adapter is evaluated here. */
import { declareBound, sumBounds, withinCeiling, type Bound } from '@rezics/bounds';
import {
  COLLECTION_METADATA_FIELDS,
  type CollectionMetadataField,
  type CollectionMetadataHistorySqlPlan,
  type CollectionMetadataHistoryCapturePlan,
} from '../contract/index.ts';
import { collectionMetadataChangedFields } from './collection-mutation.ts';

export const COLLECTION_METADATA_HISTORY_LIMIT = 128;
export const COLLECTION_METADATA_HISTORY_PAGE_SIZE = 25;
export const COLLECTION_METADATA_HISTORY_MAX_PAGE_SIZE = 50;

export type CollectionMetadataSnapshotInput = Readonly<{
  title: string;
  description: string | null;
  visibility: 'private' | 'unlisted' | 'public';
  capabilities?: readonly CollectionCapability[];
  presentationKind: string | null;
  coverMediaId: string | null;
}>;
export type CollectionMetadataFieldInput = CollectionMetadataField;

function ZERO() {
  return declareBound({
    candidateKeys: 0,
    nativeRows: 0,
    identityMetadataRows: 0,
    emptySeeks: 0,
    nativePoints: 0,
    witnessKeys: 0,
    statements: 0,
    bytes: 0,
    engineRequests: 0,
  });
}
const byteLength = (value: string) => new TextEncoder().encode(value).byteLength;
export type CollectionHistoryStatementSizes = Readonly<
  Record<'append' | 'init' | 'owner' | 'page' | 'prune' | 'pruned' | 'read' | 'state', Readonly<{ bytes: number }>>
>;

export function createCollectionHistoryPlans(statements: CollectionHistoryStatementSizes, ceiling: Bound) {
  const { append, init, owner, page, prune, pruned, read, state } = statements;
  type SqlShape = Readonly<{
    candidateKeys: number;
    examinedRows: number;
    resultRows: number;
    rowBytes: number;
    emptySeeks: number;
  }>;

  const jsonStringBytes = (codePoints: number) => 2 + 6 * codePoints;

  type StringWidths = Readonly<Record<string, number>>;

  /** Preserve the plan's original operands while reserving their schema-valid escaped maximum. */
  function escapedBindBytes(input: object, widths: StringWidths = {}): number {
    let bytes = byteLength(JSON.stringify(input));
    const values = input as Record<string, unknown>;
    for (const [key, codePoints] of Object.entries(widths)) {
      const value = values[key];
      const actual = typeof value === 'string' ? byteLength(JSON.stringify(value)) : byteLength('null');
      bytes += Math.max(actual, jsonStringBytes(codePoints)) - actual;
    }
    return bytes;
  }

  /** The fixed JSON framing plus each schema-bounded string's worst valid escaped projection. */
  function projectionBytes(row: Record<string, unknown>, strings: Readonly<Record<string, number>> = {}): number {
    let bytes = byteLength(JSON.stringify(row));
    for (const [key, codePoints] of Object.entries(strings)) {
      const value = row[key];
      const current = typeof value === 'string' ? byteLength(JSON.stringify(value)) : byteLength('null');
      bytes += Math.max(current, jsonStringBytes(codePoints)) - current;
    }
    return bytes;
  }

  function resultArrayBytes(rowBytes: number, rows: number): number {
    return rows === 0 ? byteLength('[]') : 2 + rowBytes * rows + rows - 1;
  }

  function sqlPoint<Input>(
    query: Readonly<{ bytes: number }>,
    input: Input,
    shape: SqlShape,
    stringWidths?: StringWidths,
  ): Bound {
    const statement = declareBound({
      candidateKeys: shape.candidateKeys,
      nativeRows: shape.examinedRows,
      identityMetadataRows: 0,
      emptySeeks: shape.emptySeeks,
      nativePoints: 1,
      witnessKeys: 0,
      statements: 1,
      bytes:
        query.bytes +
        escapedBindBytes(input as object, stringWidths) +
        resultArrayBytes(shape.rowBytes, shape.resultRows),
      engineRequests: 0,
    });
    return sumBounds(statement);
  }

  const stateRowBytes = projectionBytes({
    coverage: 'partial',
    knownFromRevision: 2_147_483_647,
    prunedBeforeRevision: 2_147_483_647,
  });
  const pageRowBytes = projectionBytes(
    {
      revision: 2_147_483_647,
      transactionId: 'f'.repeat(36),
      recordedAt: 'x'.repeat(64),
      changedFields: COLLECTION_METADATA_FIELDS,
    },
    { recordedAt: 64 },
  );
  const detailRowBytes = projectionBytes(
    {
      revision: 2_147_483_647,
      transactionId: 'f'.repeat(36),
      recordedAt: 'x'.repeat(64),
      changedFields: COLLECTION_METADATA_FIELDS,
      beforeTitle: 'x',
      afterTitle: 'x',
      beforeDescription: 'x',
      afterDescription: 'x',
      beforeVisibility: 'unlisted',
      afterVisibility: 'unlisted',
      beforeCapabilities: COLLECTION_CAPABILITIES,
      afterCapabilities: COLLECTION_CAPABILITIES,
      beforePresentationKind: 'x',
      afterPresentationKind: 'x',
      beforeCoverMediaId: 'f'.repeat(36),
      afterCoverMediaId: 'f'.repeat(36),
    },
    {
      recordedAt: 64,
      beforeTitle: 200,
      afterTitle: 200,
      beforeDescription: 2_000,
      afterDescription: 2_000,
      beforeVisibility: 8,
      afterVisibility: 8,
      beforePresentationKind: 128,
      afterPresentationKind: 128,
      beforeCoverMediaId: 36,
      afterCoverMediaId: 36,
    },
  );

  function sqlPlan<Input>(
    kind: string,
    query: Readonly<{ bytes: number }>,
    input: Input,
    shape: SqlShape,
    stringWidths?: StringWidths,
  ): CollectionMetadataHistorySqlPlan<Input> {
    const frozenInput = Object.freeze({ ...input }) as Readonly<Input>;
    const total = sqlPoint(query, frozenInput as Input, shape, stringWidths);
    return Object.freeze({
      kind,
      input: frozenInput,
      total,
      withinExistingCeiling: withinCeiling(total, ceiling),
    });
  }

  function collectionMetadataHistoryInitializePlan(input: {
    route: number;
    collection: Readonly<{ id: string; curatorAccountId: string }>;
    transactionId: string;
    time: string;
  }) {
    const sqlInput = {
      route: input.route,
      collection_id: input.collection.id,
      curator_account_id: input.collection.curatorAccountId,
      transaction_id: input.transactionId,
      updated_at: input.time,
    };
    return sqlPlan(
      'collection.metadata-history.initialize',
      init,
      sqlInput,
      {
        candidateKeys: 1,
        examinedRows: 1,
        resultRows: 1,
        rowBytes: projectionBytes({ collectionId: 'f'.repeat(36) }),
        emptySeeks: 1,
      },
      {
        collection_id: 36,
        curator_account_id: 36,
        transaction_id: 36,
        updated_at: 64,
      },
    );
  }

  function collectionMetadataHistoryCapturePlan(input: {
    route: number;
    introductionChanged?: boolean;
    before: CollectionMetadataSnapshotInput & Readonly<{ id: string }>;
    after: CollectionMetadataSnapshotInput &
      Readonly<{ id: string; curatorAccountId: string | null; revision: number }>;
    transactionId: string;
    time: string;
  }): CollectionMetadataHistoryCapturePlan {
    // Record the change without retaining an unavailable Post or another copy of the document.
    const changedFields = Object.freeze(
      collectionMetadataChangedFields(input.before, input.after, input.introductionChanged),
    );
    const curatorAccountId = input.after.curatorAccountId;
    const frozenInput = Object.freeze({
      route: input.route,
      before: Object.freeze({
        title: input.before.title,
        description: input.before.description,
        visibility: input.before.visibility,
        capabilities: Object.freeze([...(input.before.capabilities ?? [])]),
        presentationKind: input.before.presentationKind,
        coverMediaId: input.before.coverMediaId,
      }),
      after: Object.freeze({
        title: input.after.title,
        description: input.after.description,
        visibility: input.after.visibility,
        capabilities: Object.freeze([...(input.after.capabilities ?? [])]),
        presentationKind: input.after.presentationKind,
        coverMediaId: input.after.coverMediaId,
      }),
      collectionId: input.after.id,
      curatorAccountId: curatorAccountId ?? '',
      revision: input.after.revision,
      transactionId: input.transactionId,
      time: input.time,
    });
    if (changedFields.length === 0)
      return Object.freeze({
        kind: 'collection.metadata-history.no-change',
        input: frozenInput,
        changedFields,
        leaves: Object.freeze({}),
        total: ZERO(),
        withinExistingCeiling: true,
      });

    const ownerPlan = sqlPlan(
      'collection.metadata-history.owner-currentness',
      owner,
      {
        route: input.route,
        collection_id: input.after.id,
        curator_account_id: curatorAccountId ?? '',
        revision: input.after.revision,
        transaction_id: input.transactionId,
        updated_at: input.time,
      },
      {
        candidateKeys: COLLECTION_METADATA_HISTORY_LIMIT + 1,
        examinedRows: COLLECTION_METADATA_HISTORY_LIMIT + 1,
        resultRows: 1,
        rowBytes: projectionBytes({ collectionId: 'f'.repeat(36) }),
        emptySeeks: 1,
      },
      {
        collection_id: 36,
        curator_account_id: 36,
        transaction_id: 36,
        updated_at: 64,
      },
    );
    const appendPlan = sqlPlan(
      'collection.metadata-history.append-transition',
      append,
      {
        route: input.route,
        collection_id: input.after.id,
        curator_account_id: curatorAccountId ?? '',
        revision: input.after.revision,
        transaction_id: input.transactionId,
        recorded_at: input.time,
        changed_fields: changedFields,
        before_title: input.before.title,
        after_title: input.after.title,
        before_description: input.before.description,
        after_description: input.after.description,
        before_visibility: input.before.visibility,
        after_visibility: input.after.visibility,
        before_capabilities: [...(input.before.capabilities ?? [])],
        before_presentation_kind: input.before.presentationKind,
        after_capabilities: [...(input.after.capabilities ?? [])],
        after_presentation_kind: input.after.presentationKind,
        before_cover_media_id: input.before.coverMediaId,
        after_cover_media_id: input.after.coverMediaId,
      },
      {
        candidateKeys: 2,
        examinedRows: 2,
        resultRows: 1,
        rowBytes: projectionBytes({ revision: 2_147_483_647 }),
        emptySeeks: 0,
      },
      {
        collection_id: 36,
        curator_account_id: 36,
        transaction_id: 36,
        recorded_at: 64,
        before_title: 200,
        after_title: 200,
        before_description: 2_000,
        after_description: 2_000,
        before_visibility: 8,
        after_visibility: 8,
        before_presentation_kind: 128,
        after_presentation_kind: 128,
        before_cover_media_id: 36,
        after_cover_media_id: 36,
      },
    );
    const prunePlan = sqlPlan(
      'collection.metadata-history.prune-one-retained-entry',
      prune,
      { route: input.route, collection_id: input.after.id },
      {
        candidateKeys: COLLECTION_METADATA_HISTORY_LIMIT + 1,
        examinedRows: COLLECTION_METADATA_HISTORY_LIMIT + 1,
        resultRows: 1,
        rowBytes: projectionBytes({ revision: 2_147_483_647 }),
        emptySeeks: 1,
      },
    );
    const prunedPlan = sqlPlan(
      'collection.metadata-history.mark-partial-after-prune',
      pruned,
      {
        route: input.route,
        collection_id: input.after.id,
        curator_account_id: curatorAccountId ?? '',
        transaction_id: input.transactionId,
        updated_at: input.time,
      },
      {
        candidateKeys: 2,
        examinedRows: COLLECTION_METADATA_HISTORY_LIMIT + 1,
        resultRows: 1,
        rowBytes: projectionBytes({ collectionId: 'f'.repeat(36) }),
        emptySeeks: 1,
      },
      {
        collection_id: 36,
        curator_account_id: 36,
        transaction_id: 36,
        updated_at: 64,
      },
    );
    const total = sumBounds(ownerPlan.total, appendPlan.total, prunePlan.total, prunedPlan.total);
    return Object.freeze({
      kind: 'collection.metadata-history.capture',
      input: frozenInput,
      changedFields,
      leaves: Object.freeze({ owner: ownerPlan, append: appendPlan, prune: prunePlan, pruned: prunedPlan }),
      total,
      withinExistingCeiling: withinCeiling(total, ceiling),
    });
  }

  function collectionMetadataHistoryStatePlan(input: {
    route: number;
    collectionId: string;
    curatorAccountId: string;
  }) {
    const sqlInput = {
      route: input.route,
      collection_id: input.collectionId,
      curator_account_id: input.curatorAccountId,
    };
    return sqlPlan(
      'collection.metadata-history.state',
      state,
      sqlInput,
      {
        candidateKeys: 1,
        examinedRows: 1,
        resultRows: 1,
        rowBytes: stateRowBytes,
        emptySeeks: 1,
      },
      { collection_id: 36, curator_account_id: 36 },
    );
  }

  function collectionMetadataHistoryPagePlan(input: {
    route: number;
    collectionId: string;
    curatorAccountId: string;
    afterRevision: number | null;
    limit: number;
  }) {
    const sqlInput = {
      route: input.route,
      collection_id: input.collectionId,
      curator_account_id: input.curatorAccountId,
      after_revision: input.afterRevision,
      page_limit: input.limit,
    };
    const resultRows = input.limit;
    return sqlPlan(
      input.afterRevision === null ? 'collection.metadata-history.page-first' : 'collection.metadata-history.page-next',
      page,
      sqlInput,
      {
        candidateKeys: COLLECTION_METADATA_HISTORY_LIMIT,
        examinedRows: COLLECTION_METADATA_HISTORY_LIMIT,
        resultRows,
        rowBytes: pageRowBytes,
        emptySeeks: 1,
      },
      { collection_id: 36, curator_account_id: 36 },
    );
  }

  function collectionMetadataHistoryEntryPlan(input: {
    route: number;
    collectionId: string;
    curatorAccountId: string;
    revision: number;
  }) {
    const sqlInput = {
      route: input.route,
      collection_id: input.collectionId,
      curator_account_id: input.curatorAccountId,
      revision: input.revision,
    };
    return sqlPlan(
      'collection.metadata-history.detail-exact-revision',
      read,
      sqlInput,
      {
        candidateKeys: 1,
        examinedRows: 1,
        resultRows: 1,
        rowBytes: detailRowBytes,
        emptySeeks: 1,
      },
      { collection_id: 36, curator_account_id: 36 },
    );
  }

  return {
    collectionMetadataHistoryInitializePlan,
    collectionMetadataHistoryCapturePlan,
    collectionMetadataHistoryStatePlan,
    collectionMetadataHistoryPagePlan,
    collectionMetadataHistoryEntryPlan,
  };
}
