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
const reloadDocument = () => {
  const bridge = bridgeForNativeHost();
  if (bridge?.retryOnline && isDesktopDownload(bridge)) void bridge.retryOnline().catch(() => {});
  else window.location.reload();
};
const controller = new AbortController();

window.addEventListener('pagehide', () => controller.abort(), { once: true });
window.addEventListener('pageshow', (event) => {
  if (event.persisted) reloadDocument();
});

// Reconnecting does not navigate. Android owns the original return to Contents for this exact pin.
async function retryAndroid(href: string): Promise<'opening' | 'offline' | 'unavailable'> {
  const bridge = bridgeForNativeHost();
  if (
    controller.signal.aborted ||
    !bridge?.retryPackagedChapter ||
    isDesktopDownload(bridge) ||
    href !== location.pathname + location.search
  )
    return 'unavailable';
  try {
    const result = await bridge.retryPackagedChapter({ href });
    if (
      result &&
      typeof result === 'object' &&
      'state' in result &&
      (result.state === 'offline' || result.state === 'opening')
    )
      return result.state;
  } catch {
    // Never replace a refused native retry with a reload of the shortened URL.
  }
  return 'unavailable';
}

function renderVisit(locale: Locale, visit?: Awaited<ReturnType<typeof loadOfflineBookVisit>>, href?: string) {
  const bridge = bridgeForNativeHost();
  const reload = href && bridge && !isDesktopDownload(bridge) ? () => retryAndroid(href) : reloadDocument;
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
  const bridge = bridgeForNativeHost();
  if (pathname === '/' && !search && bridge?.retryOnline && isDesktopDownload(bridge)) {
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

  const href = input.success ? offlineChapterHref(input.output) : undefined;
  const visit =
    input.success && href === pathname + search
      ? await loadOfflineBookVisit(input.output, controller.signal)
      : undefined;
  if (controller.signal.aborted) return;

  renderVisit(locale, visit, href);
}

void openChapter().catch(() => {
  if (controller.signal.aborted) return;
  renderVisit(getLocale());
});
