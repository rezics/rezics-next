import { useRouter } from '@tanstack/react-router';
import { ChevronRight } from 'lucide-react';
import { useContext, useLayoutEffect, useRef } from 'react';
import { Button } from '@rezics/ui/shadcn/button';
import { m } from '../paraglide/messages.js';
import { getLocale } from '../paraglide/runtime.js';
import { rememberHistoryReturnTarget, restoreHistoryReturnFocus } from '../shell/history-return-focus';
import { SidebarContext } from '../shell/sidebar-controls';
import { homeTabNames } from './home-tab-names';
import { isPreset } from './model';
import { openRecommendationVisit, sessionFor } from './tuning-session';
import { Retry } from './update-read';

export function RecommendationPreferences({ owner, isCurrent }: { owner: string; isCurrent: () => boolean }) {
  const router = useRouter();
  const locale = getLocale();
  const { settings, feedSession, pending, failed, enabled, busy, retry } = useContext(SidebarContext);
  const list = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const page = list.current;
    if (!page || !feedSession || !isCurrent()) return;
    restoreHistoryReturnFocus(router, 'settings-feeds', page, owner, (key) =>
      Array.from(page.querySelectorAll<HTMLButtonElement>('button[data-feed]')).find((row) => row.dataset.feed === key),
    );
  }, [router, owner, isCurrent, feedSession, pending, failed]);

  if (pending) return <p role="status">{m.settings_sections_loading()}</p>;
  if (failed) return <Retry retry={retry} />;
  if (!feedSession || !enabled) return <p role="status">{m.feeds_unavailable()}</p>;

  const session = sessionFor(feedSession);
  const tabs = homeTabNames(settings, locale);
  // Saved searches, topics and Zones have their own criteria and never use feed ranking rules.
  const groups = [
    { title: m.feeds_tune_mixes(), feeds: tabs.filter((tab) => tab.stream) },
    {
      title: m.feeds_activity(),
      feeds: tabs
        .filter((tab) => tab.sources)
        .sort((left, right) => Number(isPreset(left.id)) - Number(isPreset(right.id))),
    },
  ];
  return (
    <div ref={list} className="min-w-0 space-y-5">
      <p className="text-sm text-muted-foreground">{m.settings_feed_choose()}</p>
      {groups.map(({ title, feeds }) => (
        <div key={title} className="space-y-1">
          <h3 className="text-sm font-semibold">{title}</h3>
          <ul className="divide-y">
            {feeds.map((feed) => {
              const { id, title } = feed;
              const status = session.temporary.has(id)
                ? m.feeds_tune_temporary()
                : settings.feedTuning?.some((rule) => rule.id === id)
                  ? m.feeds_tune_active()
                  : undefined;
              return (
                <li key={id}>
                  <Button
                    type="button"
                    variant="ghost"
                    data-feed={id}
                    disabled={busy}
                    className="ui-control-lg w-full justify-start gap-2 px-2 text-start font-normal"
                    onClick={() => {
                      if (!isCurrent()) return;
                      rememberHistoryReturnTarget(router, 'settings-feeds', id, owner);
                      openRecommendationVisit(router, session, locale, feed);
                    }}
                  >
                    <bdi className="min-w-0 grow wrap-anywhere">{title}</bdi>
                    {status && <span className="shrink-0 text-xs text-muted-foreground">{status}</span>}
                    <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground rtl:rotate-180" />
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
