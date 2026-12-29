/** Identity-native bound arithmetic. SQL texts arrive as catalog values; this module imports none of them. */

import { declareBound, repeatBound, sumBounds, withinCeiling, type Bound } from '@rezics/bounds';
import type { IdentityNativeCatalog, IdentityWorkHandle, QueryText } from '../contract/index.ts';
import {
  IdentityStatementKey,
  normalizeIdentityStatement as normalize,
} from '../contract/identity-admitted-directory-bounds.ts';
import type { WorkDimensions } from '../contract/work-dimensions.ts';

type LibraryWork = Omit<Bound, 'engineRequests'>;

const utf8 = (text: string) => new TextEncoder().encode(text).byteLength;

const equal = (left: string, right: string) => normalize(left) === normalize(right);
const commandControl = (sql: string, query: IdentityNativeCatalog['time']) =>
  equal(sql, query.sql) || sql === query.wireSql;
// Core's compiled JSON codec encodes absent basis and receipts as the JSON null text.
const absentJson = (value: unknown) => value === null || value === 'null';

function part(values: Partial<LibraryWork> = {}): LibraryWork {
  return {
    candidateKeys: values.candidateKeys ?? 0,
    nativeRows: values.nativeRows ?? 0,
    identityMetadataRows: values.identityMetadataRows ?? 0,
    emptySeeks: values.emptySeeks ?? 0,
    nativePoints: values.nativePoints ?? 0,
    witnessKeys: values.witnessKeys ?? 0,
    statements: values.statements ?? 0,
    bytes: values.bytes ?? 0,
  };
}

function bound(values: Partial<LibraryWork> = {}): Bound {
  const work = part(values);
  return declareBound({
    candidateKeys: work.candidateKeys,
    nativeRows: work.nativeRows,
    identityMetadataRows: work.identityMetadataRows,
    emptySeeks: work.emptySeeks,
    nativePoints: work.nativePoints,
    witnessKeys: work.witnessKeys,
    statements: work.statements,
    bytes: work.bytes,
    engineRequests: 0,
  });
}

function workDimensions(value: Bound): WorkDimensions {
  if (value.engineRequests !== 0) throw new TypeError('Library SQL cannot declare engine requests');
  return Object.freeze({
    candidateKeys: value.candidateKeys,
    nativeRows: value.nativeRows,
    identityMetadataRows: value.identityMetadataRows,
    emptySeeks: value.emptySeeks,
    nativePoints: value.nativePoints,
    witnessKeys: value.witnessKeys,
    statements: value.statements,
    bytes: value.bytes,
  });
}

function bindText(values: readonly unknown[]): string | undefined {
  const text = JSON.stringify(values, (_key, value) => (typeof value === 'bigint' ? value.toString() : value));
  return typeof text === 'string' ? text : undefined;
}

function expectedBindCount(sql: string): number {
  const text = normalize(sql);
  let highest = 0;
  for (const match of text.matchAll(/\$(\d+)/g)) highest = Math.max(highest, Number(match[1]));
  if (highest > 0) return highest;
  return new Set([...text.matchAll(/(?<!:):([a-z_][a-z_0-9]*)/g)].map((match) => match[1])).size;
}

function base(sql: string, values: readonly unknown[]): Bound | undefined {
  const serialized = bindText(values);
  if (serialized === undefined || values.length !== expectedBindCount(sql)) return undefined;
  return bound({
    statements: 1,
    bytes: utf8(sql) + utf8(serialized),
  });
}

function one(
  sql: string,
  values: readonly unknown[],
  nativeRows: number,
  nativePoints: number,
  identityMetadataRows: number,
  resultBytes: number,
  candidateKeys = 0,
  emptySeeks = 0,
): Bound | undefined {
  const query = base(sql, values);
  if (!query) return undefined;
  return sumBounds(
    query,
    bound({
      candidateKeys,
      nativeRows,
      identityMetadataRows,
      nativePoints,
      emptySeeks,
      bytes: resultBytes,
    }),
  );
}

function count(value: unknown, max: number): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 1 && value <= max ? value : undefined;
}

function ranged(
  sql: string,
  values: readonly unknown[],
  limit: number | undefined,
  resultBytesPerItem: number,
  candidates: boolean,
  max = 100,
  itemDeclaration?: Bound,
): Bound | undefined {
  const query = base(sql, values);
  if (limit === undefined || !query) return undefined;
  const item = sumBounds(
    itemDeclaration ?? bound({ candidateKeys: candidates ? 1 : 0, nativeRows: 1 }),
    bound({ bytes: resultBytesPerItem }),
  );
  const tail = bound({ nativeRows: 1, nativePoints: 1, emptySeeks: 1 });
  const actual = sumBounds(query, repeatBound(item, limit), tail);
  const ceiling = sumBounds(query, repeatBound(item, max), tail);
  return withinCeiling(actual, ceiling) ? actual : undefined;
}

/** Standard Query sends this PostgreSQL integer as canonical decimal text. */
function ownerRawLimit(value: unknown): number | undefined {
  return typeof value === 'string' && /^(?:[1-9][0-9]?|100)$/.test(value) ? Number(value) : undefined;
}

function repeatedRows(
  sql: string,
  values: readonly unknown[],
  inputIndex: number,
  rowsPerItem: number,
  pointsPerItem: number,
  metadataPerItem: number,
  bytesPerItem: number,
  max = 100,
): Bound | undefined {
  const source = values[inputIndex];
  const n = Array.isArray(source) ? count(source.length, max) : undefined;
  const query = base(sql, values);
  if (n === undefined || !query) return undefined;
  const item = bound({
    nativeRows: rowsPerItem,
    identityMetadataRows: metadataPerItem,
    emptySeeks: 1,
    nativePoints: pointsPerItem,
    bytes: bytesPerItem,
  });
  const actual = sumBounds(query, repeatBound(item, n));
  const ceiling = sumBounds(query, repeatBound(item, max));
  return withinCeiling(actual, ceiling) ? actual : undefined;
}

function declaredPoint(
  sql: string,
  values: readonly unknown[],
  declaration: Readonly<{ work: Bound; resultBytes: number }>,
): Bound | undefined {
  const statement = base(sql, values);
  return statement ? sumBounds(statement, declaration.work, bound({ bytes: declaration.resultBytes })) : undefined;
}

function sqlOf(query: QueryText): string {
  return query.sql;
}

const boundId = 'f'.repeat(36);
const boundDecimal = '9'.repeat(20);
const boundText = String.fromCharCode(1);

export const IDENTITY_BASIS_BINDINGS: Readonly<Record<string, unknown>> = Object.freeze({
  route: 65535,
  account_route: 65535,
  partition_no: 4095,
  owner_epoch: 2147483647,
  collection_id: boundId,
  account_id: boundId,
  capture_id: boundId,
  output_generation: boundId,
  publication_transaction_id: boundId,
  publication_position: boundDecimal,
  incarnation: boundText.repeat(128),
  generation: boundDecimal,
  retained: false,
  scope: 'active_explicit_output',
  receiving_epoch: boundDecimal,
  effect_key: boundText.repeat(256),
  collection_fence: boundDecimal,
  account_fence: boundDecimal,
});

export function identityBasisBindValues(params: readonly string[]): unknown[] {
  return params.map((name) => IDENTITY_BASIS_BINDINGS[name] ?? boundId);
}

export function createIdentityNativeBounds(catalog: IdentityNativeCatalog) {
  const basisBindCeiling = new Map(
    catalog.basisQueries.map((query) => {
      const values = identityBasisBindValues(query.params ?? []);
      return [normalize(query.sql), utf8(JSON.stringify(values))];
    }),
  );

  function sourceBasisBound(sql: string, values: readonly unknown[]): Bound | undefined {
    const query = catalog.basisQueries.find((item) => equal(item.sql, sql));
    if (!query || values.length !== (query.params ?? []).length) return undefined;
    const serialized = bindText(values);
    const ceiling = basisBindCeiling.get(normalize(sql));
    if (serialized === undefined || ceiling === undefined || utf8(serialized) > ceiling) return undefined;
    const queryBound = base(sql, values);
    const work = catalog.basisWork.find((item) => equal(item.sql, sql));
    if (!queryBound || !work) return undefined;
    return sumBounds(
      queryBound,
      bound({
        nativeRows: work.nativeRows,
        nativePoints: work.nativePoints,
        identityMetadataRows: work.identityMetadataRows,
        emptySeeks: work.emptySeeks,
      }),
      bound({ bytes: work.resultBytes }),
    );
  }

  function eventFenceBound(sql: string, values: readonly unknown[], eventType: string): Bound | undefined {
    if (values.length !== expectedBindCount(sql) || !absentJson(values[3]) || !absentJson(values[4])) return undefined;
    const events = typeof values[1] === 'string' ? JSON.parse(values[1]) : values[1];
    if (!Array.isArray(events) || events.length !== 1 || events[0]?.type !== eventType) return undefined;
    return one(sql, values, 2, 2, 1, 64);
  }

  function sourceWithdrawalFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
    if (!Array.isArray(values) || !catalog.selectedBindCeiling(sql, values)) return undefined;
    let value: Bound | undefined;
    if (commandControl(sql, catalog.fence)) {
      value = eventFenceBound(sql, values, 'com.rezics.semantic.identity-scope.retirement.v1');
    } else if (equal(sql, sqlOf(catalog.commit)) && values[2] === 'identity-scope-cancellation') {
      value = one(sql, values, 2, 2, 1, 64);
    }
    return value ? workDimensions(value) : undefined;
  }

  function nativeOperationBound(sql: string, values: readonly unknown[], work?: IdentityWorkHandle): Bound | undefined {
    if (!Array.isArray(values)) return undefined;
    if (catalog.basisQueries.some((item) => equal(item.sql, sql))) return sourceBasisBound(sql, values);
    if (!catalog.selectedBindCeiling(sql, values)) return undefined;
    const text = normalize(sql);
    const selected = catalog.selected;
    const point = (rows: number, points: number, metadata: number, output: number, candidates = 0, seeks = 0) =>
      one(sql, values, rows, points, metadata, output, candidates, seeks);
    if (
      [
        'BEGIN ISOLATION LEVEL SERIALIZABLE',
        'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY',
        'BEGIN ISOLATION LEVEL READ COMMITTED READ ONLY',
        'COMMIT',
        'ROLLBACK',
        "SET LOCAL lock_timeout = '200ms'",
      ].includes(text) ||
      /^SET LOCAL statement_timeout = '[1-9][0-9]*ms'$/.test(text)
    )
      return point(0, 0, 0, 0);
    if (commandControl(sql, catalog.time)) return point(0, 0, 0, 128);
    if (equal(sql, sqlOf(catalog.partition))) return point(1, 1, 1, 256, 0, 1);
    if (equal(sql, sqlOf(catalog.account))) return point(1, 1, 0, 64, 0, 1);
    if (commandControl(sql, catalog.noEffectFence) && absentJson(values[2])) return point(1, 1, 1, 64, 0, 1);
    if (commandControl(sql, catalog.fence))
      return eventFenceBound(sql, values, 'com.rezics.semantic.identity-epoch.admitted.v1');
    if (
      equal(sql, sqlOf(catalog.commit)) &&
      (values[2] === 'library-private-follow-counts' || values[2] === 'identity-scope-registration')
    )
      return point(2, 2, 1, 64);
    const plan = selected.plan;
    if (plan && (equal(sql, plan.sql) || equal(sql, catalog.libraryIdentityBoundedPlanSQL)))
      return declaredPoint(sql, values, {
        work: bound({
          nativeRows: plan.rows,
          nativePoints: plan.points,
          identityMetadataRows: plan.metadata,
          emptySeeks: plan.seeks ?? 1,
          candidateKeys: plan.candidates ?? 0,
        }),
        resultBytes: plan.output,
      });
    if (equal(sql, sqlOf(catalog.plan)) || equal(sql, sqlOf(catalog.plan).replace(/;\s*$/, ' FOR UPDATE')))
      return point(1, 1, 0, catalog.planResultBytes, 0, 1);
    for (const name of ['current', 'job', 'seal'] as const) {
      const statement = selected[name];
      if (statement && equal(sql, statement.sql))
        return declaredPoint(sql, values, {
          work: bound({
            nativeRows: statement.rows,
            nativePoints: statement.points,
            identityMetadataRows: statement.metadata,
            emptySeeks: statement.seeks ?? 1,
            candidateKeys: statement.candidates ?? 0,
          }),
          resultBytes: statement.output,
        });
    }
    if (equal(sql, sqlOf(catalog.job))) return point(16, 13, 16, 2048, 0, 4);
    const page = selected.page;
    if (page && equal(sql, page.sql))
      return ranged(
        sql,
        values,
        count(values[5], 100),
        page.output,
        true,
        100,
        bound({
          nativeRows: page.rows,
          nativePoints: page.points,
          identityMetadataRows: page.metadata,
          emptySeeks: page.seeks ?? 0,
          candidateKeys: page.candidates ?? 1,
        }),
      );
    if (equal(sql, catalog.libraryIdentityJobSizeSQL)) return point(1, 1, 1, 32, 0, 1);
    if (equal(sql, sqlOf(catalog.libraryTransform))) return point(3, 3, 2, 256, 0, 3);
    if (equal(sql, catalog.identityEpochLibraryInputsSQL)) return point(3, 1, 3, 512, 0, 1);
    if (equal(sql, sqlOf(catalog.savedJob))) {
      if (values.length !== expectedBindCount(sql) || bindText(values) === undefined) return undefined;
      const resultBound = work?.resultByteBound(`library-job:${values[1]}:${values[2]}`);
      if (
        resultBound === undefined ||
        !Number.isSafeInteger(resultBound) ||
        resultBound < 0 ||
        resultBound > Number.MAX_SAFE_INTEGER - 256
      )
        return undefined;
      return point(1, 1, 1, resultBound + 256, 0, 1);
    }
    if (equal(sql, sqlOf(catalog.inputs))) return point(3, 1, 3, 512, 0, 1);
    if (equal(sql, sqlOf(catalog.originals))) {
      const n = count(values[2], 100);
      if (n === undefined) return undefined;
      return point(n + 1, 1, n + 1, n * 256, 0, 1);
    }
    for (const [statement, rows, points, metadata, output] of [
      [sqlOf(catalog.owners), 1, 1, 1, 256],
      [sqlOf(catalog.sources), 4, 4, 4, 1024],
      [sqlOf(catalog.pending), 1, 1, 1, 256],
      [sqlOf(catalog.mapping), 2, 2, 2, 256],
    ] as const) {
      if (!equal(sql, statement)) continue;
      return repeatedRows(sql, values, 0, rows, points, metadata, output);
    }
    if (equal(sql, sqlOf(catalog.facts))) {
      const page = ranged(
        sql,
        values,
        ownerRawLimit(values[4]),
        256,
        true,
        100,
        bound({ candidateKeys: 1, nativeRows: 32, nativePoints: 2 }),
      );
      return page && sumBounds(page, bound({ nativeRows: 48, nativePoints: 8, emptySeeks: 8 }));
    }
    if (equal(sql, sqlOf(catalog.labels))) return ranged(sql, values, ownerRawLimit(values[4]), 256, true);
    const labelOriginals = catalog.sqlWork.labelOriginals;
    if (labelOriginals && IdentityStatementKey.matches(text, labelOriginals.sql))
      return ranged(sql, values, ownerRawLimit(values[4]), labelOriginals.resultBytes, true);
    for (const declaration of Object.values(catalog.sqlWork)) {
      if (!IdentityStatementKey.matches(text, declaration.sql)) continue;
      if (declaration.rangeLimitParameter !== undefined)
        return ranged(
          sql,
          values,
          count(values[declaration.rangeLimitParameter - 1], 100),
          declaration.resultBytes,
          true,
        );
      const statement = base(sql, values);
      if (!statement) return undefined;
      return sumBounds(
        statement,
        bound({
          candidateKeys: declaration.candidateKeys ?? 0,
          nativeRows: declaration.nativeRows,
          nativePoints: declaration.nativePoints,
          identityMetadataRows: declaration.identityMetadataRows,
          emptySeeks: declaration.emptySeeks,
        }),
        bound({ bytes: declaration.resultBytes }),
      );
    }
    return undefined;
  }

  function selectedBound(sql: string, values: readonly unknown[]): Bound | undefined {
    if (!catalog.selectedBindCeiling(sql, values)) return undefined;
    const selected = Object.values(catalog.selected).some(
      (item) =>
        equal(item.sql, sql) || (item === catalog.selected.plan && equal(catalog.libraryIdentityBoundedPlanSQL, sql)),
    );
    if (!selected) return undefined;
    return nativeOperationBound(sql, values);
  }

  function sourceBasisFootprint(sql: string, values: readonly unknown[]): WorkDimensions | undefined {
    const value = sourceBasisBound(sql, values);
    return value ? workDimensions(value) : undefined;
  }

  return {
    bound: nativeOperationBound,
    footprint(sql: string, values: readonly unknown[], work?: IdentityWorkHandle) {
      const value = nativeOperationBound(sql, values, work);
      return value ? workDimensions(value) : undefined;
    },
    sourceWithdrawalFootprint,
    selectedFootprint(sql: string, values: readonly unknown[]) {
      const value = selectedBound(sql, values);
      return value ? workDimensions(value) : undefined;
    },
    isFullPartitionSQL(sql: string) {
      return equal(sql, sqlOf(catalog.partition));
    },
    isSourceBasisSQL(sql: string) {
      return catalog.basisQueries.some((item) => equal(item.sql, sql));
    },
    sourceBasisFootprint,
    sourceBasisBound,
    selectedBound,
    jobSizeSQL: catalog.libraryIdentityJobSizeSQL,
    workDimensions,
    basisStatements() {
      return Object.freeze(
        catalog.basisQueries.map((query) => {
          const values = Object.freeze(identityBasisBindValues(query.params ?? []));
          const work = sourceBasisFootprint(query.sql, values);
          if (!work) throw new TypeError('Identity source-basis declaration is incomplete');
          return Object.freeze({ sql: query.sql, values, work, engineRequests: 0 as const });
        }),
      );
    },
  };
}
