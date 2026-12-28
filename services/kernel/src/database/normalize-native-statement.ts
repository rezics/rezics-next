/** Match known native statements after removing line comments and Reylo provenance. Keep original SQL for byte counts. */
export const normalizeNativeStatement = (sql: string) =>
  sql
    .replace(/--[^\n]*/g, '')
    // SQL-module execution appends this provenance marker; it is not part of the SQL contract.
    .replace(/\/\*file='[^']*'\*\//g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/\s*;$/, '');
