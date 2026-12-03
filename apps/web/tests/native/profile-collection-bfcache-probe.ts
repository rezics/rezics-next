import type { Page } from 'playwright';

type Surface = { present: boolean; exposed: boolean };
type CollectionSurfaces = { row: Surface; description: Surface; next: Surface };
type PageShow = { path: string; trusted: boolean; persisted: boolean };
type Restore = {
  documentToken: string;
  event: PageShow;
  atEvent: CollectionSurfaces;
  firstFrame?: CollectionSurfaces;
  afterFirstPaint?: CollectionSurfaces;
};
type BackVerdict = 'restore not confirmed' | 'stale presentation' | 'render observation incomplete' | 'clear';
type Observation = {
  token: string;
  initialPath: string;
  event: PageShow | null;
  surfaces: CollectionSurfaces;
  notRestoredReasons: unknown;
};
type BrowserProbe = {
  observe(): Observation;
  restored(token: string): Restore | null;
};

declare global {
  interface Window {
    __profileCollectionRestore?: BrowserProbe;
  }
}

export function installProfileCollectionProbe(
  page: Page,
  fixture: { origin: string; collectionPath: string; title: string; description: string },
) {
  return page.addInitScript(({ origin, collectionPath, title, description }) => {
    if (window !== window.top || location.origin !== origin) return;
    const token = crypto.randomUUID();
    const path = () => location.pathname + location.search + location.hash;
    const initialPath = path();
    const keyFor = (id: string) => 'rezics-18c-restore:' + id;
    let lastEvent: PageShow | null = null;
    const surface = (nodes: Element[]): Surface => ({
      present: nodes.length > 0,
      exposed: nodes.some((node) => {
        if (!node.getClientRects().length || getComputedStyle(node).visibility !== 'visible') return false;
        const actionable =
          node instanceof HTMLAnchorElement &&
          node.hasAttribute('href') &&
          !node.closest('[inert], [aria-disabled="true"]');
        return node.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || actionable;
      }),
    });
    const snapshot = (): CollectionSurfaces => {
      const section = document.querySelector('[data-slot="account-collections"]');
      if (!section) {
        const absent = { present: false, exposed: false };
        return { row: absent, description: absent, next: absent };
      }
      return {
        row: surface(
          Array.from(section.querySelectorAll('h3, a[href]')).filter(
            (node) => node.textContent?.trim() === title || node.getAttribute('href') === collectionPath,
          ),
        ),
        description: surface(
          Array.from(section.querySelectorAll('p')).filter((node) => node.textContent?.trim() === description),
        ),
        next: surface(Array.from(section.querySelectorAll('[data-slot="continuation"]'))),
      };
    };

    window.addEventListener('pageshow', (event) => {
      if (!event.isTrusted) return;
      lastEvent = { path: path(), trusted: event.isTrusted, persisted: event.persisted };
      if (!event.persisted) return;
      const restored: Restore = { documentToken: token, event: lastEvent, atEvent: snapshot() };
      // Keep the original event and frame observations if the app redirects after restoration.
      const retain = () => sessionStorage.setItem(keyFor(token), JSON.stringify(restored));
      retain();
      requestAnimationFrame(() => {
        restored.firstFrame = snapshot();
        retain();
        requestAnimationFrame(() => {
          restored.afterFirstPaint = snapshot();
          retain();
        });
      });
    });
    window.__profileCollectionRestore = {
      observe() {
        const navigation = performance.getEntriesByType('navigation')[0] as
          | (PerformanceNavigationTiming & { notRestoredReasons?: { toJSON(): unknown } | null })
          | undefined;
        return {
          token,
          initialPath,
          event: lastEvent,
          surfaces: snapshot(),
          notRestoredReasons: navigation?.notRestoredReasons?.toJSON() ?? null,
        };
      },
      restored(id) {
        const retained = sessionStorage.getItem(keyFor(id));
        return retained === null ? null : (JSON.parse(retained) as Restore);
      },
    };
  }, fixture);
}

export async function observeProfileCollectionDocument(page: Page) {
  return page.evaluate(() => window.__profileCollectionRestore?.observe() ?? null);
}

export async function observeProfileCollectionBack(page: Page, original: Observation, readPending: () => boolean) {
  await page.goBack({ waitUntil: 'commit' });
  // Allow frame callbacks and any automatic publication recheck to start. Give an active read time to finish.
  const deadline = performance.now() + 5_000;
  await Bun.sleep(750);
  while (readPending() && performance.now() < deadline) await Bun.sleep(100);
  const { current, restore } = await page.evaluate((token) => {
    const probe = window.__profileCollectionRestore;
    return { current: probe?.observe() ?? null, restore: probe?.restored(token) ?? null };
  }, original.token);
  const confirmed =
    restore?.documentToken === original.token &&
    restore.event.trusted &&
    restore.event.persisted &&
    restore.event.path === original.initialPath;
  const exposed = (surfaces?: CollectionSurfaces) =>
    surfaces ? Object.values(surfaces).some((surface) => surface.exposed) : false;
  const rereadPending = readPending();
  let verdict: BackVerdict = 'restore not confirmed';
  if (confirmed) {
    if (exposed(restore.firstFrame) || exposed(restore.afterFirstPaint) || exposed(current?.surfaces))
      verdict = 'stale presentation';
    else verdict = restore.afterFirstPaint && current && !rereadPending ? 'clear' : 'render observation incomplete';
  }
  return { original, returnedUrl: page.url(), current, restore, rereadPending, verdict };
}
