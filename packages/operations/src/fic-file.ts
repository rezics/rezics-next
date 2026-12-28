// Keep the file envelope available to Desktop and Products without loading the record schemas.
export const FIC_DRAFT_BYTES = 32_768;
export const FIC_FILE_LIMIT = 200;
export const FIC_FILE_BYTES = FIC_FILE_LIMIT * (FIC_DRAFT_BYTES + 1) + 1024;

export function ficDiaryFilename(part = 1) {
  if (!Number.isSafeInteger(part) || part < 1) throw new RangeError('Invalid Fic diary part');
  return part === 1 ? 'rezics-fic.json' : 'rezics-fic-' + part + '.json';
}

export function isFicDiaryFilename(filename: string) {
  if (filename === ficDiaryFilename()) return true;
  const part = Number(/^rezics-fic-([1-9]\d{0,15})\.json$/u.exec(filename)?.[1]);
  return Number.isSafeInteger(part) && filename === ficDiaryFilename(part);
}
