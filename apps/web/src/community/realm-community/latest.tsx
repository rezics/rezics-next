import { ContentItem } from '@rezics/ui/content-item';
import { ContentSection } from '@rezics/ui/content-section';
import { Badge } from '@rezics/ui/shadcn/badge';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { ArrowRight } from 'lucide-react';
import { useId } from 'react';
import { FeedRows } from '../../features/feed/feed-results';
import { m } from '../../paraglide/messages.js';
import { threadLocation } from '../../threads/thread-href';
import type { RealmHome } from '../realm-page-model';
import { realmDiscussionsHref } from './discussion-address';
import { useDiscoveryNavigation } from './discovery-navigation';

/** The Home snapshot is Realm-wide. Changing the category window never changes these rows. */
export function RealmLatest({
  realm,
  locale,
  viewer,
  current,
}: {
  realm: RealmHome;
  locale: string;
  viewer: string | null | undefined;
  current: () => boolean;
}) {
  const heading = useId();
  const page = realm.discussions?.state === 'current' ? realm.discussions : null;
  const navigation = useDiscoveryNavigation(JSON.stringify([realm.id, viewer]), current);
  const dates = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const numbers = new Intl.NumberFormat(locale);
  const title = m.rw_discover_latest();
  return (
    <div ref={navigation.root} className="min-w-0">
      <ContentSection
        data-slot="realm-latest"
        aria-labelledby={heading}
        className="min-w-0 space-y-3 pt-6 sm:pt-8"
        onClick={navigation.visit}
        onAuxClick={navigation.guard}
        onContextMenu={navigation.guard}
      >
        <h2 id={heading} tabIndex={-1} data-history-return-heading className="text-2xl font-semibold">
          {title}
        </h2>
        {page?.threads.length ? (
          <FeedRows aria-label={title}>
            {page.threads.map((thread) => {
              const count = thread.comments;
              const time = Date.parse(thread.createdAt ?? '');
              return (
                <ContentItem
                  key={thread.id}
                  title={thread.title ?? m.threads_untitled()}
                  href={threadLocation(locale, thread)}
                  primaryLinkDataSlot={thread.id}
                  headingLevel={3}
                  density="compact"
                  state={thread.pinned ? <Badge variant="secondary">{m.board_pin_badge()}</Badge> : undefined}
                  metadata={
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {Number.isFinite(time) ? <time dateTime={thread.createdAt}>{dates.format(time)}</time> : null}
                      {count.state === 'current' ? (
                        <span className="tabular-nums">
                          {count.kind === 'lower-bound'
                            ? m.board_thread_replies_lower_bound({ count: numbers.format(count.value) })
                            : m.board_thread_replies({ count: numbers.format(count.value) })}
                        </span>
                      ) : null}
                    </div>
                  }
                  preview={
                    thread.preview ? (
                      <p className="line-clamp-2 text-sm text-muted-foreground">{thread.preview}</p>
                    ) : undefined
                  }
                />
              );
            })}
          </FeedRows>
        ) : (
          <p role="status" className="text-sm text-muted-foreground">
            {!page
              ? m.realm_board_recent_unavailable()
              : page.complete
                ? m.realm_board_recent_empty()
                : m.board_threads_page_empty()}
          </p>
        )}
        {page && !page.complete ? (
          <a
            className={buttonVariants({ variant: 'outline', className: 'pointer-coarse:min-h-11' })}
            data-history-return-key="all-discussions"
            href={realmDiscussionsHref(locale, realm.id)}
          >
            {m.rw_discover_all()}
            <ArrowRight aria-hidden="true" />
          </a>
        ) : null}
      </ContentSection>
    </div>
  );
}
