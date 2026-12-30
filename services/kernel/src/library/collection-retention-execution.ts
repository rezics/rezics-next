import { runLibraryBoundedStep } from './collection-command-work.ts';
import {
  collectionRetentionQueryBound,
  type StatementId,
} from './collection-retention-bounds.ts';

/** Bind the actual occurrence's SQL, ordered serialized operands, schema projection and result cap. */
export function executeCollectionRetentionQuery<Client, Input extends object, Result>(
  id: StatementId,
  query: Readonly<{ sql: string; params: readonly string[]; run(client: Client, input: Input): Promise<Result> }>,
  client: Client,
  input: Input,
): Promise<Result> {
  const bound = collectionRetentionQueryBound(id, query.sql, input as Readonly<Record<string, unknown>>);
  if (bound.engineRequests !== 0) throw new TypeError('Collection retention SQL cannot consume engine requests');
  return runLibraryBoundedStep(`library.collection-retention.${id}`, bound, () => query.run(client, input));
}
