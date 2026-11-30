import { createHash } from 'node:crypto';
import type { PoolClient, QueryConfig } from 'pg';
import type { StandardQueryV1 } from 'reylo';

const preparedNames = new WeakMap<object, Readonly<{ text: string; name: string }>>();

function declaredStatementName(definition: object, text: string): string {
  const cached = preparedNames.get(definition);
  if (cached?.text === text) return cached.name;
  // pg associates a name with exactly one SQL text on each physical connection.
  const name = 'rezics_' + createHash('sha256').update(text).digest('base64url');
  preparedNames.set(definition, { text, name });
  return name;
}

/** Execute the declared statement inside an already admitted native work plan.
 * Schema analysis belongs to the compiler, rather than an undeclared runtime
 * catalog probe. Reylo still owns parameter binding, wire decoding and result
 * cardinality; pg supplies each selected value in PostgreSQL's text format.
 */
export async function nativeSourceQuery<Input, Output>(
  db: Pick<PoolClient, 'query'>,
  query: StandardQueryV1<Input, Output, 'postgres'> & { readonly sql: string },
  input: Input,
  transport?: 'compiled' | Readonly<{ name: string }>,
  name?: string,
): Promise<Output> {
  const statement = query['~standard'].query;
  const compiled = transport === 'compiled';
  const text = compiled ? statement.text : query.sql;
  const explicitName = name || (typeof transport === 'object' ? transport.name : undefined);
  const result = await db.query<(string | null)[]>({
    name: explicitName ?? declaredStatementName(compiled ? statement : query, text),
    text,
    values: [...statement.encode(input)],
    rowMode: 'array',
    types: { getTypeParser: () => (value: string) => value },
  });
  return statement.decode(result.rows);
}

/** Reuse only the declared statement's native plan. Schema checks and every parameter still go through the caller's client. */
export function preparedStatementClient<T extends Pick<PoolClient, 'query'>>(client: T, text: string, name: string): T {
  const transport = Object.create(client) as T;
  transport.query = ((query: QueryConfig | string, values?: unknown[]) =>
    client.query(typeof query === 'object' && query.text === text ? { ...query, name } : query, values)) as T['query'];
  return transport;
}
