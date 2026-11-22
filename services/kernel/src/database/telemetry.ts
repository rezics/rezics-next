import type { PoolClient } from 'pg';
import { endKernelDependency, startKernelDependency } from '../telemetry.ts';

const operations = new Set([
  'BEGIN',
  'COMMIT',
  'DELETE',
  'INSERT',
  'RELEASE',
  'ROLLBACK',
  'SAVEPOINT',
  'SELECT',
  'SET',
  'UPDATE',
  'WITH',
]);

export function observePostgresClient(client: PoolClient) {
  const query = client.query;
  client.query = ((...args: unknown[]) => {
    const request = args[0];
    const statement =
      typeof request === 'string'
        ? request
        : request && typeof request === 'object' && 'text' in request && !('submit' in request)
          ? request.text
          : undefined;
    if (typeof statement !== 'string') return Reflect.apply(query, client, args);
    const token = /^\s*(?:(?:\/\*[\s\S]*?\*\/|--[^\r\n]*)\s*)*([a-z]+)/i
      .exec(statement.slice(0, 1024))?.[1]
      ?.toUpperCase();
    const operation = token && operations.has(token) ? token : 'query';
    const span = startKernelDependency(`postgresql ${operation}`, {
      'db.system.name': 'postgresql',
      'db.operation.name': operation,
    });
    if (!span) return Reflect.apply(query, client, args);

    try {
      const callback = args.at(-1);
      if (typeof callback === 'function') {
        args[args.length - 1] = function (this: unknown, ...result: unknown[]) {
          endKernelDependency(span, result[0] != null);
          return Reflect.apply(callback, this, result);
        };
        return Reflect.apply(query, client, args);
      }
      const result: Promise<unknown> = Reflect.apply(query, client, args);
      return result.then(
        (value) => {
          endKernelDependency(span, false);
          return value;
        },
        (error: unknown) => {
          endKernelDependency(span, true);
          throw error;
        },
      );
    } catch (error) {
      endKernelDependency(span, true);
      throw error;
    }
  }) as PoolClient['query'];
}
