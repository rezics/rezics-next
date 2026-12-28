import { useEffect, useId, useRef, useState, type MouseEventHandler } from 'react';
import type { ReviewTheme } from '@rezics/composition';
import { EntityPicker } from '@rezics/ui/entity-picker';
import { NativeDisclosureSummary as DisclosureSummary } from '@rezics/ui/native-disclosure';
import { identityPeers, shortenIdentifier } from '@rezics/ui/short-identifier';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { ChevronDown, X } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { contentSubjectSearch } from '../../threads/content-subject-search';
import { reviewFilterNavigation } from './followed-reviews';
import { followReviewLink } from './subject-community-navigation';
import type { CommunityWindow } from './subject-community-window';
import type { CommunityRegion } from './subject-community';

export function reviewThemesForWindow(visit: CommunityWindow) {
  // Following replaces the rows. Omit public counts but keep the active theme removable.
  const {
    review,
    publicRegion: region,
    reading,
    following,
    updatingReading,
    subject,
    locale,
    links,
    router,
    paged,
  } = visit;
  const request = region.request;
  if (!review || !reading.available || updatingReading || request?.threadKind !== 'review' || request.id !== subject.id)
    return null;
  const selected = request.reviewQuery?.reviewTagId;
  if (following.active && !selected) return null;
  const ready = region.state === 'ready' && region.context.subjectId === subject.id;
  const canClear = region.state === 'unavailable' && selected;
  if (!ready && !canClear) return null;
  return (
    <ReviewThemes
      region={region}
      locale={locale}
      href={links.ordered(request.sort ?? 'active')}
      follow={(event) => followReviewLink(router, !paged, event, reviewFilterNavigation(router))}
    />
  );
}

export function reviewThemeChoices(tags: readonly ReviewTheme[] = []) {
  const peers = identityPeers(
    tags,
    (tag) => tag.id,
    (tag) => [tag.name],
  );
  return tags.map((tag) => {
    const matches = peers.get(tag.id);
    return matches ? { ...tag, name: tag.name + ' · ' + shortenIdentifier(tag.id, matches) } : tag;
  });
}

/** The leading counts and the searchable Concept catalogue have independent coverage. */
export function ReviewThemeSearch({
  group,
  locale,
  apply,
}: {
  group: string;
  locale: string;
  apply: (id: string) => void;
}) {
  const root = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);
  const help = useId();
  const options = { locale: locale as never };
  const label = m.review_theme_find({}, options);
  useEffect(() => {
    if (!open) return;
    const input = root.current?.querySelector<HTMLInputElement>('input[role="combobox"]');
    const reveal = () => {
      if (input && document.activeElement === input) input.scrollIntoView?.({ block: 'nearest' });
    };
    input?.focus({ preventScroll: true });
    reveal();
    const viewport = window.visualViewport;
    viewport?.addEventListener('resize', reveal);
    return () => viewport?.removeEventListener('resize', reveal);
  }, [open]);
  function close() {
    const details = root.current;
    if (!details) return;
    details.open = false;
    setOpen(false);
    details.querySelector('summary')?.focus({ preventScroll: true });
  }
  return (
    <details
      ref={root}
      name={group}
      data-slot="review-theme-search"
      className="group/theme min-w-0 max-w-full scroll-mt-24 open:order-last open:basis-full"
      onToggle={(event) => setOpen(event.currentTarget.open)}
      onKeyDown={(event) => {
        if (
          event.key !== 'Escape' ||
          event.defaultPrevented ||
          event.nativeEvent.isComposing ||
          !event.currentTarget.open
        )
          return;
        event.preventDefault();
        event.stopPropagation();
        close();
      }}
    >
      <DisclosureSummary
        className={cn(
          buttonVariants({ variant: 'ghost' }),
          'ui-control cursor-pointer font-normal text-muted-foreground',
        )}
      >
        {label}
        <ChevronDown aria-hidden="true" className="size-4 group-open/theme:rotate-180" />
      </DisclosureSummary>
      {open && (
        <div
          role="group"
          aria-describedby={help}
          className="max-w-2xl space-y-2 py-2 text-sm [&_[role=combobox]]:scroll-mt-24 [&_[role=combobox]]:scroll-mb-[calc(var(--bottom-nav-height,0px)+15rem)]"
        >
          <p id={help} className="text-muted-foreground">
            {m.review_theme_search_help({}, options)}
          </p>
          <EntityPicker
            label={label}
            placeholder={m.search_placeholder({}, options)}
            inlineResults
            value={[]}
            src={null}
            search={contentSubjectSearch('skos:Concept')}
            onValueChange={([choice]) => {
              if (!choice || !root.current?.open) return;
              close();
              apply(choice.id);
            }}
          />
        </div>
      )}
    </details>
  );
}

export function ReviewThemes({
  region,
  locale,
  href,
  follow,
}: {
  region: CommunityRegion;
  locale: string;
  href: string;
  follow: MouseEventHandler<HTMLAnchorElement>;
}) {
  const [expanded, setExpanded] = useState(false);
  const selected = region.request?.reviewQuery?.reviewTagId;
  const tags = region.state === 'ready' ? region.reviewTags : undefined;
  const selectedName = region.state === 'ready' ? region.selectedReviewTagName : undefined;
  if (!selected && !tags?.length) return null;
  const options = { locale: locale as never };
  const title = m.review_themes({}, options);
  const destination = (id?: string) => {
    const next = new URL(href, 'https://rezics.invalid');
    if (id) next.searchParams.set('reviewTagId', id);
    else next.searchParams.delete('reviewTagId');
    return next.pathname + next.search;
  };
  const style = cn(
    buttonVariants({ variant: selected ? 'default' : 'secondary' }),
    'h-auto min-h-9 max-w-full py-1.5 whitespace-normal pointer-coarse:min-h-11',
  );
  const number = new Intl.NumberFormat(locale);
  return (
    <div
      data-slot="review-themes"
      role="group"
      aria-label={title}
      className="flex flex-wrap items-center gap-2 text-sm"
    >
      <span className="mr-1 font-semibold">{title}</span>
      {selected ? (
        <a data-review-theme={selected} href={destination()} onClick={follow} className={style}>
          <span className={selectedName ? 'sr-only' : ''}>{m.review_theme_clear({}, options)}</span>
          <bdi className="min-w-0 wrap-anywhere">{selectedName}</bdi>
          {selectedName && (
            <code dir="ltr" className="text-xs" title={selected}>
              {shortenIdentifier(selected)}
            </code>
          )}
          <X aria-hidden="true" className="size-4 shrink-0" />
        </a>
      ) : (
        reviewThemeChoices(tags).map(({ id, name, count }, index) => (
          <a
            key={id}
            data-review-theme={id}
            href={destination(id)}
            onClick={follow}
            className={cn(style, !expanded && index >= 2 && 'hidden sm:inline-flex')}
          >
            <bdi className="min-w-0 wrap-anywhere">{name}</bdi>
            <span className="text-muted-foreground tabular-nums">{number.format(count)}</span>
          </a>
        ))
      )}
      {!selected && (tags?.length ?? 0) > 2 && (
        <Button
          variant="link"
          className="sm:hidden min-h-11 px-1"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {expanded ? m.disclosure_show_less({}, options) : m.disclosure_show_more({}, options)}
        </Button>
      )}
    </div>
  );
}
