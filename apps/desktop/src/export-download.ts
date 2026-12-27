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
const jsonExports = new Set([
  'rezics-study-cards.json',
  'rezics-passage-notebook.json',
  'rezics-personal-notes.json',
  'rezics-reading-status.json',
  'playtest.json',
  'unsent-writing.rezics.json',
  'unsent-writing.raw-recovery.json',
]);

// Notes uses UTC timestamps or exact document and revision IDs, never a user-supplied title.
const knowledgeId = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const noteFilenames = [
  /^note-\d{8}-\d{6}Z\.rezics\.json$/u,
  /^memo-\d{8}-\d{6}Z\.json$/u,
  /^memos-\d{8}-\d{6}Z-(?:[2-9]|10)\.json$/u,
  /^research-table-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/u,
  new RegExp(`^knowledge-(?:public|authoring)-${knowledgeId}-${knowledgeId}\\.json$`, 'u'),
];

/** Match only the named Web exports offered through the native Save dialog. */
export function admittedExportFilename(webOrigin: string, download: ExportDownload): string | undefined {
  const origin = URL.parse(webOrigin);
  if (!origin || origin.origin !== webOrigin || !['http:', 'https:'].includes(origin.protocol)) return;
  if (download.initiatorOrigin !== webOrigin || download.urlChain.length !== 1) return;

  const url = download.urlChain[0];
  const blobPrefix = `blob:${webOrigin}/`;
  if (!url?.startsWith(blobPrefix) || !uuid.test(url.slice(blobPrefix.length))) return;

  const { filename, mediaType } = download;
  if (mediaType === 'application/ld+json' && collectionFilename.test(filename)) return filename;
  if (mediaType !== 'application/json') return;
  if (jsonExports.has(filename) || noteFilenames.some((pattern) => pattern.test(filename))) return filename;
  if (
    filename.startsWith(libraryPrefix) &&
    filename.endsWith(libraryExtension) &&
    uuid.test(filename.slice(libraryPrefix.length, -libraryExtension.length))
  ) {
    return filename;
  }
}
