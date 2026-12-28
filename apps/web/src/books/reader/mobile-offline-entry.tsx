import { createRoot } from 'react-dom/client';
import * as v from 'valibot';
import { getLocale, type Locale } from '../../paraglide/runtime.js';
import { m } from '../../paraglide/messages.js';
import { parseSearch } from '../../router-search';
import '../../styles.css';
import { hostedBookVisitSchema } from './address';
import { offlineBookHref } from './offline-source';
import { DownloadedBookChapters } from './downloaded-chapters';
import { bridgeForNativeHost, isDesktopDownload } from './download-host';
import { loadOfflineBookVisit, offlineChapterHref, OfflineBookVisitView } from './native-offline';

const root = createRoot(document.getElementById('reader')!);
const reload = () => {
  const bridge = bridgeForNativeHost();
  if (bridge?.retryOnline) void bridge.retryOnline().catch(() => {});
  else window.location.reload();
};
const controller = new AbortController();

window.addEventListener('online', () => {
  // Desktop Retry leaves the local library or chapter. A network signal is not that choice.
  const bridge = bridgeForNativeHost();
  if (!bridge || !isDesktopDownload(bridge)) reload();
});
window.addEventListener('pagehide', () => controller.abort(), { once: true });
window.addEventListener('pageshow', (event) => {
  if (event.persisted) reload();
});

function renderVisit(locale: Locale, visit?: Awaited<ReturnType<typeof loadOfflineBookVisit>>) {
  root.render(
    <>
      <DownloadedBookChapters
        locale={locale}
        currentHref={
          visit?.state === 'offline-ready' ? offlineBookHref(visit.book.address, visit.book.locale) : undefined
        }
      />
      <OfflineBookVisitView visit={visit ?? { state: 'offline-unavailable' }} locale={locale} reload={reload} />
    </>,
  );
}

async function openChapter() {
  const { pathname, search } = window.location;
  if (pathname === '/' && !search && bridgeForNativeHost()?.retryOnline) {
    const locale = getLocale();
    document.documentElement.lang = locale;
    root.render(<DownloadedBookChapters locale={locale} standalone />);
    return;
  }
  const path = /^\/([^/]+)\/books\/([^/]+)\/read$/.exec(pathname);
  const input = v.safeParse(hostedBookVisitSchema, {
    locale: path?.[1],
    catalogueId: path?.[2],
    search: parseSearch(search),
  });
  const locale = input.success ? input.output.locale : getLocale();
  document.documentElement.lang = locale;
  root.render(
    <p role="status" className="mx-auto max-w-3xl p-4">
      {m.book_reader_loading({}, { locale })}
    </p>,
  );

  const visit =
    input.success && offlineChapterHref(input.output) === pathname + search
      ? await loadOfflineBookVisit(input.output, controller.signal)
      : undefined;
  if (controller.signal.aborted) return;

  renderVisit(locale, visit);
}

void openChapter().catch(() => {
  if (controller.signal.aborted) return;
  renderVisit(getLocale());
});
