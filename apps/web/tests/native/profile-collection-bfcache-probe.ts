import { errors, type Page } from 'playwright';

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
  settledOverview: boolean;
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
  fixture: { profileHref: string; profileName: string; collectionPath: string; title: string; description: string },
) {
  return page.addInitScript(({ profileHref, profileName, collectionPath, title, description }) => {
    if (window !== window.top || location.origin !== new URL(profileHref).origin) return;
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
      const listed = (selector: string) =>
        Array.from(document.querySelectorAll(`[data-slot="account-collections"] :is(${selector})`));
      return {
        row: surface(
          listed('h3, a[href]').filter(
            (node) =>
              node.textContent?.trim() === title ||
              (node instanceof HTMLAnchorElement && node.pathname === collectionPath),
          ),
        ),
        description: surface(listed('p').filter((node) => node.textContent?.trim() === description)),
        next: surface(listed('[data-slot="continuation"], a[href*="cursor="]')),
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
          settledOverview:
            location.href === profileHref &&
            document.documentElement.hasAttribute('data-hydrated') &&
            surface(
              Array.from(document.querySelectorAll('h1')).filter((node) => node.textContent?.trim() === profileName),
            ).exposed,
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
  // A redirect can replace the navigation timing entry that explained a cold Back.
  const exclusions: string[] = [];
  const session = await page.context().newCDPSession(page);
  try {
    await session.send('Page.enable');
    session.on('Page.backForwardCacheNotUsed', ({ notRestoredExplanations }) => {
      for (const { reason } of notRestoredExplanations) exclusions.push(reason);
    });
    await page.goBack({ waitUntil: 'commit' });
    // A loading or error page with no links cannot establish a settled withdrawal.
    const deadline = performance.now() + 15_000;
    await page
      .waitForFunction(
        (token) => {
          const probe = window.__profileCollectionRestore;
          const current = probe?.observe();
          if (!current?.settledOverview || !current.event) return false;
          return current.token !== token || !!probe?.restored(token)?.afterFirstPaint;
        },
        original.token,
        { polling: 100, timeout: 15_000 },
      )
      .catch((error: unknown) => {
        // Still retain the frame observations and the actual reader state on timeout.
        if (!(error instanceof errors.TimeoutError)) throw error;
      });
    while (readPending() && performance.now() < deadline) await Bun.sleep(100);
    return await assessBack(page, original, readPending, exclusions);
  } finally {
    await session.detach();
  }
}

async function assessBack(page: Page, original: Observation, readPending: () => boolean, exclusions: string[]) {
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
    else if (
      restore.firstFrame &&
      restore.afterFirstPaint &&
      current?.token === original.token &&
      current.settledOverview &&
      !rereadPending
    )
      verdict = 'clear';
    else verdict = 'render observation incomplete';
  }
  return { original, returnedUrl: page.url(), current, restore, exclusions, rereadPending, verdict };
}
