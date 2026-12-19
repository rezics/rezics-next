import { directoryAppTarget } from '@rezics/auth-contract';
import { ListRow } from '@rezics/ui/list-row';
import { Button } from '@rezics/ui/shadcn/button';
import { ChevronRightIcon, LayoutGridIcon } from 'lucide-react';
import { useEffect, useId, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { RealmAppPage } from './realm-app-directory-data';
import { useRealmPageLifetime } from './realm-page-lifetime';

export type RealmAppLookup = (appIds: string[], signal: AbortSignal) => Promise<RealmAppPage>;
const lookup: RealmAppLookup = async (appIds, signal) => {
  const { readRealmApps } = await import('./realm-app-directory');
  signal.throwIfAborted();
  return readRealmApps({ data: { appIds }, signal });
};

/** Mounted only with current Realm read admission. A directory omission
 * withdraws the shortcut without disclosing its stored identifier. */
export function RealmApps({ appIds, load = lookup }: { appIds: string[]; load?: RealmAppLookup }) {
  const heading = useId();
  const lifetime = useRealmPageLifetime();
  const [attempt, reload] = useState(0);
  const [result, show] = useState<RealmAppPage | 'unavailable' | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const current = () => !signal.aborted && (!lifetime || lifetime.current());
    const retire = () => {
      controller.abort();
      show(null);
    };
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) reload((value) => value + 1);
    };
    window.addEventListener('pagehide', retire);
    window.addEventListener('pageshow', resume);
    if (current()) {
      show(null);
      void load(appIds, signal).then(
        (page) => {
          if (current()) show(page);
        },
        () => {
          if (current()) show('unavailable');
        },
      );
    }
    return () => {
      controller.abort();
      window.removeEventListener('pagehide', retire);
      window.removeEventListener('pageshow', resume);
    };
  }, [appIds, attempt, lifetime, load]);
  if (result !== null && result !== 'unavailable' && !result.apps.length) return null;
  return (
    <section aria-labelledby={heading} className="grid min-w-0 gap-2 border-t border-border/60 px-4 py-3 text-sm">
      <h3 id={heading} className="flex items-center gap-2 font-semibold">
        <LayoutGridIcon aria-hidden className="size-4" />
        {m.realm_apps_title()}
      </h3>
      {!result ? (
        <p role="status" className="text-muted-foreground">
          {m.realm_apps_loading()}
        </p>
      ) : result === 'unavailable' ? (
        <>
          <p role="status" className="text-muted-foreground">
            {m.realm_apps_unavailable()}
          </p>
          <Button variant="outline" className="w-fit" onClick={() => reload((value) => value + 1)}>
            {m.board_community_retry()}
          </Button>
        </>
      ) : (
        <>
          <p className="text-xs leading-relaxed text-muted-foreground">{m.realm_apps_review()}</p>
          <ul className="grid min-w-0 gap-1">
            {result.apps.map((app) => (
              <ListRow key={app.app_id}>
                <a
                  className="ui-touch-target -mx-2 flex min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-2 py-2 hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring"
                  href={new URL(directoryAppTarget(app.app_id), result.issuer).href}
                  referrerPolicy="no-referrer"
                  rel="noreferrer"
                  onClick={(event) => {
                    if (lifetime && !lifetime.current()) event.preventDefault();
                  }}
                >
                  <span className="grid min-w-0 gap-0.5 wrap-anywhere">
                    <bdi className="font-medium">{app.name}</bdi>
                    {app.organization ? (
                      <bdi className="text-xs text-muted-foreground">@{app.organization.handle}</bdi>
                    ) : null}
                    <span dir="ltr" className="text-xs text-muted-foreground">
                      {new URL(app.homepage).host}
                    </span>
                  </span>
                  <ChevronRightIcon aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                </a>
              </ListRow>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}
