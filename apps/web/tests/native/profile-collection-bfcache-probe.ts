import { errors, type Page } from 'playwright';

type Surface = { present: boolean; exposed: boolean };
type CollectionSurfaces = { row: Surface; description: Surface; next: Surface };
type Transition = { path: string; trusted: boolean; persisted: boolean };
type Restore = {
  documentToken: string;
  event: Transition;
  atEvent: CollectionSurfaces;
  firstFrame?: CollectionSurfaces;
  afterFirstPaint?: CollectionSurfaces;
  laterExposure?: CollectionSurfaces;
};
type BackVerdict = 'restore not confirmed' | 'stale presentation' | 'render observation incomplete' | 'clear';
type Observation = {
  token: string;
  initialPath: string;
  event: Transition | null;
  settledOverview: boolean;
  surfaces: CollectionSurfaces;
  notRestoredReasons: unknown;
};
type BrowserProbe = {
  observe(originalPath?: string): Observation;
  restored(token: string): Restore | null;
  departure(token: string): Transition | null;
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
    let lastEvent: Transition | null = null;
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

    const namedPath = new URL(profileHref).pathname + '/collections';
    let frame: number | undefined;
    window.addEventListener('pagehide', (event) => {
      if (!event.isTrusted) return;
      if (frame !== undefined) cancelAnimationFrame(frame);
      if (lastEvent?.persisted) return;
      sessionStorage.setItem(
        keyFor(token) + ':hide',
        JSON.stringify({ path: path(), trusted: event.isTrusted, persisted: event.persisted }),
      );
    });
    window.addEventListener('pageshow', (event) => {
      if (!event.isTrusted) return;
      lastEvent = { path: path(), trusted: event.isTrusted, persisted: event.persisted };
      if (!event.persisted) return;
      const restored: Restore = { documentToken: token, event: lastEvent, atEvent: snapshot() };
      // Keep the original event and frame observations if the app redirects after restoration.
      const retain = () => sessionStorage.setItem(keyFor(token), JSON.stringify(restored));
      retain();
      // A slow reread can flash stale content between the first paint and the settled overview.
      const sample = () => {
        const surfaces = snapshot();
        if (!restored.firstFrame) {
          restored.firstFrame = surfaces;
          retain();
        } else if (!restored.afterFirstPaint) {
          restored.afterFirstPaint = surfaces;
          retain();
        } else if (Object.values(surfaces).some((surface) => surface.exposed)) {
          restored.laterExposure = surfaces;
          retain();
          return;
        }
        frame = requestAnimationFrame(sample);
      };
      frame = requestAnimationFrame(sample);
    });
    window.__profileCollectionRestore = {
      observe(originalPath = initialPath) {
        const expectedOverview = originalPath === namedPath ? profileHref + '?viewUnavailable=1' : profileHref;
        const navigation = performance.getEntriesByType('navigation')[0] as
          | (PerformanceNavigationTiming & { notRestoredReasons?: { toJSON(): unknown } | null })
          | undefined;
        return {
          token,
          initialPath,
          event: lastEvent,
          settledOverview:
            location.href === expectedOverview &&
            document.documentElement.hasAttribute('data-hydrated') &&
            surface(
              Array.from(document.querySelectorAll('h1')).filter((node) => node.textContent?.trim() === profileName),
            ).exposed,
          surfaces: snapshot(),
          notRestoredReasons: navigation?.notRestoredReasons?.toJSON() ?? null,
        };
      },
      departure(id) {
        const retained = sessionStorage.getItem(keyFor(id) + ':hide');
        return retained === null ? null : (JSON.parse(retained) as Transition);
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
        ({ token, initialPath }) => {
          const probe = window.__profileCollectionRestore;
          const current = probe?.observe(initialPath);
          if (!current?.settledOverview || !current.event) return false;
          return current.token !== token || !!probe?.restored(token)?.afterFirstPaint;
        },
        original,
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
  const { current, restore, departure } = await page.evaluate(({ token, initialPath }) => {
    const probe = window.__profileCollectionRestore;
    return {
      current: probe?.observe(initialPath) ?? null,
      restore: probe?.restored(token) ?? null,
      departure: probe?.departure(token) ?? null,
    };
  }, original);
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
    if (
      exposed(restore.firstFrame) ||
      exposed(restore.afterFirstPaint) ||
      restore.laterExposure ||
      exposed(current?.surfaces)
    )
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
  return { original, returnedUrl: page.url(), current, departure, restore, exclusions, rereadPending, verdict };
}
