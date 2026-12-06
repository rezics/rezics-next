/** Detached SQL text reserves a bounded sqlcommenter tag when its source metadata is unavailable. */
export const SQL_COMMENT_BYTE_BOUND = 512;

/** Upper bound for SQL sent by Reylo, including the comment omitted from `.sql` in 0.7.0. */
export function statementBytes(statement: string | { sql: string; source?: string | undefined }): number {
  if (typeof statement === 'string') return Buffer.byteLength(statement) + SQL_COMMENT_BYTE_BOUND;
  const source = statement.source;
  const comment = source
    ? Buffer.byteLength(` /*file='${encodeURIComponent(source).replace(/'/g, "\\'")}'*/`)
    : SQL_COMMENT_BYTE_BOUND;
  return Buffer.byteLength(statement.sql) + comment;
}

const escaped = /["\\\u0000-\u001f\ud800-\udfff]/u;
function stringBytes(text: string) {
  return escaped.test(text) ? Buffer.byteLength(JSON.stringify(text)) : 2 + Buffer.byteLength(text);
}

/** Count the stored tagged UTF-8 encoding without allocating its intermediate tree. */
export function taggedDataBytes(
  value: unknown,
  scalarTag: 'scalar' | 'value' = 'scalar',
  strict = scalarTag === 'scalar',
): number {
  if (value === undefined) return '["undefined"]'.length;
  if (typeof value === 'bigint') return '["bigint",""]'.length + value.toString().length;
  if (Array.isArray(value)) {
    let size = '["array",[]]'.length + Math.max(0, value.length - 1);
    for (let i = 0; i < value.length; i++)
      size += i in value ? taggedDataBytes(value[i], scalarTag, strict) : 'null'.length;
    return size;
  }
  if (typeof value === 'object' && value !== null) {
    let size = '["object",[]]'.length;
    const keys = Object.keys(value);
    // Source's value encoder observes any getters in canonical member order.
    if (strict && scalarTag === 'value') keys.sort();
    for (const key of keys) {
      size +=
        '[,]'.length + stringBytes(key) + taggedDataBytes((value as Record<string, unknown>)[key], scalarTag, strict);
    }
    return size + Math.max(0, keys.length - 1);
  }
  const overhead = scalarTag === 'scalar' ? '["scalar",]'.length : '["value",]'.length;
  if (typeof value === 'string') return overhead + stringBytes(value);
  if (typeof value === 'number' && (!strict || Number.isFinite(value)))
    return overhead + (Number.isFinite(value) ? String(value).length : 'null'.length);
  if (typeof value === 'boolean') return overhead + (value ? 'true'.length : 'false'.length);
  if (value === null) return overhead + 'null'.length;
  if (strict) throw new TypeError('Invalid tagged data');
  return Buffer.byteLength(JSON.stringify([scalarTag, value]));
}
