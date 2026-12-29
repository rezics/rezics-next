const definitionKey = /^[a-z][a-z0-9-]{0,47}(?![\s\S])/;
const definitionVersion = /^[1-9][0-9]{0,9}(?![\s\S])/;

export function isDefinitionKey(value: unknown): value is string {
  return typeof value === 'string' && definitionKey.test(value);
}

export function isDefinitionVersion(value: unknown): value is string {
  return typeof value === 'string' && definitionVersion.test(value) && Number(value) <= 2_147_483_647;
}
