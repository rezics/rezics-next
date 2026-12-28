import { contextBridge, ipcRenderer } from 'electron';
import {
  offlineBookCancelPreviewChannel,
  offlineBookDownloadChannel,
  offlineBookExportInfoChannel,
  offlineBookFrame,
  offlineBookListChannel,
  offlineBookOriginArgument,
  offlineBookPreviewChannel,
  offlineBookReadChannel,
  offlineBookRemoveChannel,
  offlineBookRetryChannel,
  offlineBookScopeChannel,
} from './offline-book-bridge';
import { rememberChapterScroll } from './offline-book-place';

function isHostedReader(): boolean {
  const args = process.argv.filter((arg) => arg.startsWith(offlineBookOriginArgument));
  const origin = args.length === 1 ? args[0]?.slice(offlineBookOriginArgument.length) : undefined;
  if (!origin) return false;
  try {
    const configured = new URL(origin);
    const current = new URL(location.href);
    return (
      (configured.protocol === 'https:' || configured.protocol === 'http:') &&
      configured.origin === origin &&
      current.origin === origin &&
      !current.username &&
      !current.password
    );
  } catch {
    return false;
  }
}

if (process.isMainFrame) {
  const localPath = offlineBookFrame(location.href);
  const packaged = localPath !== undefined;
  if (packaged && localPath !== '/') rememberChapterScroll();
  const hosted = isHostedReader();
  if (packaged || hosted) {
    contextBridge.exposeInMainWorld('RezicsDesktopOfflineBook', {
      readExactChapter: ({ href }: { href: string }) => ipcRenderer.invoke(offlineBookReadChannel, { href }),
      previewExactChapter: ({ href }: { href: string }) => ipcRenderer.invoke(offlineBookPreviewChannel, { href }),
      exportExactChapterInfo: ({ previewId }: { previewId: string }) =>
        ipcRenderer.invoke(offlineBookExportInfoChannel, previewId),
      cancelExactChapterPreview: ({ previewId }: { previewId: string }) =>
        ipcRenderer.invoke(offlineBookCancelPreviewChannel, previewId),
      listExactChapters: () => ipcRenderer.invoke(offlineBookListChannel),
      removeExactChapter: ({ href }: { href: string }) => ipcRenderer.invoke(offlineBookRemoveChannel, { href }),
      onScopeChanged: (listener: () => void) => {
        const notify = () => listener();
        ipcRenderer.on(offlineBookScopeChannel, notify);
        return () => {
          ipcRenderer.off(offlineBookScopeChannel, notify);
        };
      },
      ...(hosted
        ? {
            downloadExactChapter: ({ href }: { href: string }) =>
              ipcRenderer.invoke(offlineBookDownloadChannel, { href }),
          }
        : { retryOnline: () => ipcRenderer.invoke(offlineBookRetryChannel) }),
    });
  }
}
