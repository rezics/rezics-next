import { isSubjectId, isTrustedNavigation } from './protocol';
import { workspaceAt, workspaceLocale } from './workspace-menu';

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
  'rezics-reading-plan.json',
  'rezics-ending-guide.json',
  'rezics-goodreads-progress.json',
  'bibliography.csl.json',
  'citations.rezics.json',
  'conversation.json',
  'conversation-A.json',
  'conversation-B.json',
  'playtest.json',
  'unsent-writing.rezics.json',
  'unsent-writing.raw-recovery.json',
  // Rank uses fixed names for editable copies and templates, localized labels for challenges and answers.
  'editable.rezics-board.json',
  'template.rezics-board.json',
  'Challenge.rezics-board.json',
  'Your answer.rezics-board.json',
  'Duell.rezics-board.json',
  'Deine Antwort.rezics-board.json',
  'Reto.rezics-board.json',
  'Tu respuesta.rezics-board.json',
  'Défi.rezics-board.json',
  'Votre réponse.rezics-board.json',
  'チャレンジ.rezics-board.json',
  'あなたの回答.rezics-board.json',
  '챌린지.rezics-board.json',
  '내 답변.rezics-board.json',
  '挑战.rezics-board.json',
  '挑戰.rezics-board.json',
  '你的答案.rezics-board.json',
]);

const knowledgeId = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const notebookOutline = new RegExp(`^/knowledge/notebooks/${knowledgeId}/?$`, 'u');
const jsonFilenames = [
  /^rezics-folder-[1-9]\d{12}\.json$/u,
  /^Studio-selection-[0-9a-f]{8}\.json$/u,
  /^note-\d{8}-\d{6}Z\.rezics\.json$/u,
  /^memo-\d{8}-\d{6}Z\.json$/u,
  /^memos-\d{8}-\d{6}Z-(?:[2-9]|10)\.json$/u,
  /^research-table-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/u,
  new RegExp(`^knowledge-notebook-${knowledgeId}\\.json$`, 'u'),
  new RegExp(`^(?:knowledge-public|knowledge-authoring|manual|ack)-${knowledgeId}-${knowledgeId}\\.json$`, 'u'),
];

function isWebBlob(webOrigin: string, download: ExportDownload) {
  const origin = URL.parse(webOrigin);
  if (!origin || origin.origin !== webOrigin || !['http:', 'https:'].includes(origin.protocol)) return false;
  if (download.initiatorOrigin !== webOrigin || download.urlChain.length !== 1) return false;

  const url = download.urlChain[0];
  const blobPrefix = `blob:${webOrigin}/`;
  return !!url?.startsWith(blobPrefix) && uuid.test(url.slice(blobPrefix.length));
}

/** Pass the page only for a user gesture in the active, visible Web main frame. */
export function admittedExportFilename(webOrigin: string, download: ExportDownload, requestedPage?: string) {
  if (!isWebBlob(webOrigin, download)) return;
  const { filename, mediaType } = download;
  if (mediaType === 'text/plain' && requestedPage && textExportOnPage(webOrigin, requestedPage, filename)) {
    return filename;
  }
  if (mediaType === 'application/ld+json' && collectionFilename.test(filename)) return filename;
  if (mediaType !== 'application/json') return;
  if (jsonExports.has(filename) || jsonFilenames.some((pattern) => pattern.test(filename))) return filename;
  if (
    filename.startsWith(libraryPrefix) &&
    filename.endsWith(libraryExtension) &&
    uuid.test(filename.slice(libraryPrefix.length, -libraryExtension.length))
  ) {
    return filename;
  }
}

function textExportOnPage(webOrigin: string, page: string, filename: string) {
  if (!isTrustedNavigation(page, { webOrigin, authOrigin: webOrigin })) return false;
  const url = new URL(page);
  const path = url.pathname.replace(/\/$/u, '');
  const query = url.searchParams;
  if (filename === 'bibliography.txt' || filename === 'memo-template.txt') {
    if (url.hash) return false;
    const workspace = workspaceAt(webOrigin, webOrigin + path)?.key;
    if (filename === 'bibliography.txt') {
      return workspace === 'cite' && (!query.size || (query.size === 1 && isSubjectId(query.get('source'))));
    }
    return (
      workspace === 'knowledge' && (!url.search || url.search === '?view=templates' || url.search === '?view=journal')
    );
  }

  // Both Library pages preserve the active section or audience through pagination.
  const locale = workspaceLocale(webOrigin, page);
  const library = (locale ? '/' + locale : '') + '/library';
  const cursor = query.get('cursor');
  if (cursor && cursor.length <= 4096 && query.getAll('cursor').length === 1) query.delete('cursor');
  if (filename === 'rezics-reading-report.txt' && path === library + '/continue') {
    return (
      (!url.hash || url.hash === '#account-bookmarks') &&
      (!query.size || (query.size === 1 && query.get('section') === 'bookmarks'))
    );
  }
  if (filename === 'ratings-and-reviews.txt' && path === library + '/ratings' && !url.hash) {
    const audience = query.get('audience');
    return !query.size || (query.size === 1 && (audience === 'public' || audience === 'private'));
  }
  return false;
}

/** Only offer recovery for a known Web action on its own product page. */
export function browserExportHelp(webOrigin: string, page: string, download: ExportDownload) {
  if (!isWebBlob(webOrigin, download)) return;
  const url = URL.parse(page);
  if (!url || url.origin !== webOrigin) return;
  const { filename, mediaType } = download;
  if (mediaType === 'application/zip') {
    if (filename !== 'rezics-notebook-pages.zip' || page !== webOrigin + url.pathname) return;
    const locale = workspaceLocale(webOrigin, page);
    const path = locale ? url.pathname.slice(locale.length + 1) : url.pathname;
    if (!notebookOutline.test(path)) return;
    return {
      message: 'Desktop can’t download this notebook ZIP.',
      detail: 'Choose View Markdown. For each page, choose Select all text and copy it to a private file.',
    };
  }
  const workspace = workspaceAt(webOrigin, url.origin + url.pathname.replace(/\/$/u, ''))?.key;
  if (workspace === 'cite' && mediaType === 'text/plain' && filename === 'bibliography.bib') {
    return {
      message: 'Desktop can’t download this bibliography format.',
      detail: 'Copy the bibliography here, or choose Save project and open it in Cite in your browser to download it.',
    };
  }
  if (
    workspace === 'knowledge' &&
    url.search === '?view=table' &&
    mediaType === 'text/csv' &&
    /^research-(?:records|template)-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.csv$/u.test(filename)
  ) {
    return {
      message: 'Desktop can’t download the CSV.',
      detail:
        'Choose Keep a copy to save the entire table privately. Open that copy in Research table in your browser and choose Export CSV.',
    };
  }
}
