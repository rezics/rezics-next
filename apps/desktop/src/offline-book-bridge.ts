import { isBookChapterCheckpoint } from './protocol';

export const offlineBookScheme = 'rezics-desktop-reader';
export const offlineBookOrigin = `${offlineBookScheme}://app`;
export const offlineBookOriginArgument = '--rezics-desktop-book-origin=';
export const offlineBookReadChannel = 'rezics-desktop:book-read';
export const offlineBookPreviewChannel = 'rezics-desktop:book-preview';
export const offlineBookExportInfoChannel = 'rezics-desktop:book-export-info';
export const offlineBookCancelPreviewChannel = 'rezics-desktop:book-cancel-preview';
export const offlineBookListChannel = 'rezics-desktop:book-list';
export const offlineBookRemoveChannel = 'rezics-desktop:book-remove';
export const offlineBookDownloadChannel = 'rezics-desktop:book-download';
export const offlineBookRetryChannel = 'rezics-desktop:book-retry';
export const offlineBookScopeChannel = 'rezics-desktop:book-scope';

/** Only the library and the existing canonical chapter address are offline documents. */
export function offlineBookFrame(url: string): string | undefined {
  if (!url.startsWith(`${offlineBookOrigin}/`)) return;
  const path = url.slice(offlineBookOrigin.length);
  if (path === '/' || isBookChapterCheckpoint(path)) return path;
}
