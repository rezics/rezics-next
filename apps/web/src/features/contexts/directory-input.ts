export const contextId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type DirectoryInput = { query?: string; cursor?: string; deleted: boolean; limit: number };

export function directoryInput(input: Record<string, unknown>): DirectoryInput {
  return {
    deleted: input.deleted === true || input.deleted === 'true',
    limit: 20,
    ...(typeof input.query === 'string' && input.query.trim() ? { query: input.query.trim() } : {}),
    ...(typeof input.cursor === 'string' && input.cursor ? { cursor: input.cursor } : {}),
  };
}
