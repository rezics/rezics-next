/** Installed Collection and subject-collection cursor cap. */
export const SUBJECT_COLLECTION_CURSOR_MAX_LENGTH = 4_096;

export function collectionCursor(input: unknown): string | undefined {
  if (input === undefined || input === null || input === '') return undefined;
  if (typeof input !== 'string' || input.length > SUBJECT_COLLECTION_CURSOR_MAX_LENGTH)
    throw new Error('Invalid subject collection cursor');
  return input;
}
