export const mangaReaderTypes = ['schema:ComicSeries', 'schema:PublicationVolume'] as const;
export type MangaReaderType = (typeof mangaReaderTypes)[number];

export function isMangaReaderType(type: string): type is MangaReaderType {
  return (mangaReaderTypes as readonly string[]).includes(type);
}
