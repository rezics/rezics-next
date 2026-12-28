import type { QueryResult } from 'pg';
import type { CommandTransaction } from '../command/command.ts';
import { nativeSourceQuery } from '../database/native-source-query.ts';
import { routeOf } from '../route/route.ts';
import type { WorkHeader } from './credit-search-cut.ts';
import { creditSearchProperties } from './credit-search-selection.ts';
import {
  readCanonicalIndexStatements,
  readCanonicalStatementCount,
  readCanonicalStatementPresenceSql,
} from './identity-search-index-statements.ts';
import readSubjects from './search-source-subjects.sql';

export { creditSearchProperties, readCanonicalIndexStatements, readCanonicalStatementCount };

export async function readCanonicalIndexSubject(tx: CommandTransaction, partition: number, id: string) {
  const [header] = (await nativeSourceQuery(tx, readSubjects, {
    partition_no: partition,
    routes: [routeOf(id)!],
    subject_ids: [id],
  })) as WorkHeader[];
  return header?.visibility === 'visible' &&
    !header.redirect &&
    header.currentRelease &&
    header.current_revision &&
    header.selection_ready
    ? header
    : null;
}

export function readCanonicalStatementPresence(
  tx: CommandTransaction,
  id: string,
): Promise<Pick<QueryResult, 'rowCount'>> {
  return tx.query(readCanonicalStatementPresenceSql, [routeOf(id), id]);
}
