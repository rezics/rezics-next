import type { PoolClient, QueryConfig } from 'pg';
import type { StandardQueryV1 } from 'reylo';

/** Keep pg's row parsers or command rowCount while Reylo binds the complete query, including .extend() values. */
export function nativeQueryValues<Input>(query: StandardQueryV1<Input, unknown, 'postgres'>, input: NoInfer<Input>) {
  return [...query['~standard'].query.encode(input)];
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
  const result = await db.query<(string | null)[]>({
    ...(name ? { name } : typeof transport === 'object' ? { name: transport.name } : {}),
    text: transport === 'compiled' ? statement.text : query.sql,
    values: nativeQueryValues(query, input),
    rowMode: 'array',
    types: { getTypeParser: () => (value: string) => value },
  });
  return statement.decode(result.rows);
}

/** Reuse only the declared statement's native plan. Schema checks and every parameter still go through the caller's client. */
export function preparedStatementClient<T extends Pick<PoolClient, 'query'>>(client: T, text: string, name: string): T {
  const transport = Object.create(client) as T;
  // Preserve the driver config and its query-specific type parsers.
  transport.query = ((input: QueryConfig | string, ...args: unknown[]) => {
    const statement = typeof input === 'string' ? input : input.text;
    if (statement !== text) return Reflect.apply(client.query, client, [input, ...args]);
    // Deadline and accounting ports can forward a config as the sole
    // argument. Carry positional binds inside it before entering that port.
    const query: QueryConfig = typeof input === 'string' ? { text, name } : { ...input, name };
    if (Array.isArray(args[0])) {
      query.values = args[0];
      args.shift();
    }
    return Reflect.apply(client.query, client, [query, ...args]);
  }) as T['query'];
  return transport;
}
