import type { Json } from 'reylo';

/** Materialize the JSON wire value for SQL parameters, including readonly domain records. */
export function jsonParameter(value: unknown): Json {
  return JSON.parse(JSON.stringify(value));
}

/** Check the serialized value, since toJSON can change the input's shape. */
export function jsonObjectParameter(value: unknown): Record<string, Json> {
  return requireJsonObject(jsonParameter(value));
}

export function requireJsonObject(value: Json): Record<string, Json> {
  if (!isJsonObject(value)) throw new TypeError('Expected a JSON object parameter');
  return value;
}

function isJsonObject(value: Json): value is Record<string, Json> {
  return (
    value !== null && typeof value === 'object' && !Array.isArray(value) && !Object.values(value).includes(undefined)
  );
}

export function jsonArrayParameter(value: unknown): Json[] {
  const json = jsonParameter(value);
  if (!Array.isArray(json)) throw new TypeError('Expected a JSON array parameter');
  return json;
}
