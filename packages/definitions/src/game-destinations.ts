export const gameDestinationProperties = ['rezics:gamePlayUrl', 'schema:downloadUrl', 'rezics:gameStoreUrl'] as const;
export type GameDestinationProperty = (typeof gameDestinationProperties)[number];

export function isGameDestinationProperty(id: string): id is GameDestinationProperty {
  return gameDestinationProperties.some((property) => property === id);
}

/** Use the same parsed authority for the displayed host and the external navigation. */
export function catalogueWebUrl(value: unknown): URL | undefined {
  if (
    typeof value !== 'string' ||
    !/^https?:\/\/[^/?#@]+(?:[/?#]|$)/iu.test(value) ||
    /[\\\s\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value)
  )
    return;
  try {
    const url = new URL(value);
    if (url.hostname && !url.username && !url.password) return url;
  } catch {
    return;
  }
}

export function catalogueDestinationUrl(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > 1500 || !value.startsWith('https://')) return;
  return catalogueWebUrl(value);
}
