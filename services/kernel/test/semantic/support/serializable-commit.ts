import type { Pool, PoolClient } from 'pg';

export function failOneSerializableCommit(target: Pool) {
  let armed = false;
  let failures = 0;
  const wrapped = new Proxy(target, {
    get(poolTarget, property) {
      if (property === 'connect')
        return async () => {
          const client = await poolTarget.connect();
          let serializable = false;
          return new Proxy(client, {
            get(clientTarget, clientProperty) {
              if (clientProperty === 'query') {
                const query = clientTarget.query.bind(clientTarget);
                return (...args: unknown[]) => {
                  const statement =
                    typeof args[0] === 'string'
                      ? args[0]
                      : typeof args[0] === 'object' && args[0] !== null && 'text' in args[0]
                        ? String(args[0].text)
                        : '';
                  if (/^BEGIN ISOLATION LEVEL SERIALIZABLE$/i.test(statement.trim())) serializable = true;
                  if (armed && serializable && statement.trim().toUpperCase() === 'COMMIT') {
                    armed = false;
                    failures++;
                    return query('ROLLBACK').then(() => {
                      throw Object.assign(new Error('Injected serialization failure'), { code: '40001' });
                    });
                  }
                  return query(...(args as Parameters<PoolClient['query']>));
                };
              }
              const value = Reflect.get(clientTarget, clientProperty, clientTarget);
              return typeof value === 'function' ? value.bind(clientTarget) : value;
            },
          });
        };
      const value = Reflect.get(poolTarget, property, poolTarget);
      return typeof value === 'function' ? value.bind(poolTarget) : value;
    },
  }) as Pool;
  return {
    pool: wrapped,
    arm() {
      armed = true;
    },
    failures() {
      return failures;
    },
  };
}
