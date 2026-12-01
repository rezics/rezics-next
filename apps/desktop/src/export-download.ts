type ExportDownload = {
  initiatorOrigin: string;
  urlChain: readonly string[];
  mediaType: string;
  filename: string;
};

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const collectionFilename = /^collection-[a-zA-Z0-9_-]{1,80}\.jsonld$/u;
const libraryPrefix = 'rezics-library-export-';
const libraryExtension = '.json';

/** Match the Collection ItemList and private Library export producers owned by Web. */
export function admittedExportFilename(webOrigin: string, download: ExportDownload): string | undefined {
  const origin = URL.parse(webOrigin);
  if (!origin || origin.origin !== webOrigin || !['http:', 'https:'].includes(origin.protocol)) return;
  if (download.initiatorOrigin !== webOrigin || download.urlChain.length !== 1) return;

  const url = download.urlChain[0];
  const blobPrefix = `blob:${webOrigin}/`;
  if (!url?.startsWith(blobPrefix) || !uuid.test(url.slice(blobPrefix.length))) return;

  const { filename, mediaType } = download;
  if (mediaType === 'application/ld+json' && collectionFilename.test(filename)) return filename;
  if (
    mediaType === 'application/json' &&
    filename.startsWith(libraryPrefix) &&
    filename.endsWith(libraryExtension) &&
    uuid.test(filename.slice(libraryPrefix.length, -libraryExtension.length))
  ) {
    return filename;
  }
}
