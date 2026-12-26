import { createHash } from 'node:crypto';
import type { StandardQueryV1 } from 'reylo';
import type { CommandTransaction } from '../../command/command.ts';
import { nativeQueryValues } from '../../database/native-source-query.ts';
import { KnowledgeInvalidInputError, KnowledgeNotFoundError } from '../knowledge-model.ts';

export const digest = (value: string) => createHash('sha256').update(value).digest('hex');

export function missing(): never {
  throw new KnowledgeNotFoundError();
}
export function invalid(): never {
  throw new KnowledgeInvalidInputError();
}

// JSON documents, timestamps and row counts use pg's native codecs. Reylo owns the bind order.
export function query<T extends Record<string, unknown>>(db: CommandTransaction) {
  return <I>(sql: StandardQueryV1<I, unknown, 'postgres'> & { sql: string }, input: NoInfer<I>) =>
    db.query<T>(sql.sql, nativeQueryValues(sql, input));
}
