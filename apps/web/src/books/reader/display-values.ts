export const bookDisplayStorageKey = 'rezics.book-reader.display.v1';
export const secondBookDisplayKey = 'rezics.book-reader.second-display.v1';
export const bookDisplayTabKey = 'rezics.book-reader.layout.v1';
export const bookTextSizes = [12, 14, 15, 16, 17, 18, 19, 20, 22, 24, 25, 26, 28, 30, 32] as const;
export type BookDisplay = {
  size: number;
  width: 'narrow' | 'standard' | 'wide';
  face: 'sans' | 'serif';
  indent: boolean;
  spacing: 'auto' | 'none';
  lineSpacing: 'standard' | 'relaxed';
  paragraphSpacing: 'standard' | 'relaxed';
  punctuation: 'standard' | 'strict';
};
export const defaultBookDisplay: Readonly<BookDisplay> = {
  size: 18,
  width: 'standard',
  face: 'serif',
  indent: false,
  spacing: 'auto',
  lineSpacing: 'standard',
  paragraphSpacing: 'standard',
  punctuation: 'standard',
};

/** Display choices only: no document, chapter coordinates, identity or private reading state. */
export function parseBookDisplay(value: string | null): BookDisplay {
  if (!value || value.length > 256) return { ...defaultBookDisplay };
  try {
    const data: unknown = JSON.parse(value);
    if (!data || typeof data !== 'object' || Array.isArray(data)) return { ...defaultBookDisplay };
    const row = data as Record<string, unknown>;
    if (row.version !== 1) return { ...defaultBookDisplay };
    return {
      size: bookTextSizes.some((size) => row.size === size) ? (row.size as number) : defaultBookDisplay.size,
      width: row.width === 'narrow' || row.width === 'wide' ? row.width : 'standard',
      face: row.face === 'sans' ? 'sans' : 'serif',
      indent: row.indent === true,
      spacing: row.spacing === 'none' ? 'none' : 'auto',
      lineSpacing: row.lineSpacing === 'relaxed' ? 'relaxed' : 'standard',
      paragraphSpacing: row.paragraphSpacing === 'relaxed' ? 'relaxed' : 'standard',
      punctuation: row.punctuation === 'strict' ? 'strict' : 'standard',
    };
  } catch {
    return { ...defaultBookDisplay };
  }
}
