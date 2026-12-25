import { useState, type MouseEventHandler } from 'react';
import { Button, buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { X } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import { reviewFilterNavigation } from './followed-reviews';
import { followReviewLink } from './subject-community-navigation';
import type { CommunityWindow } from './subject-community-window';
import type { CommunityRegion } from './subject-community';

export function reviewThemesForWindow(visit: CommunityWindow) {
  // Following replaces rows, not the public criteria. Omit public counts but keep the active theme removable.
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
  if (
    !review ||
    (following.active && !region.request?.reviewQuery?.reviewTagId) ||
    !reading.available ||
    updatingReading ||
    region.state !== 'ready' ||
    region.context.subjectId !== subject.id ||
    !region.request
  )
    return null;
  return (
    <ReviewThemes
      region={region}
      locale={locale}
      href={links.ordered(region.request.sort ?? 'active')}
      follow={(event) => followReviewLink(router, !paged, event, reviewFilterNavigation(router))}
    />
  );
}

export function ReviewThemes({
  region,
  locale,
  href,
  follow,
}: {
  region: Extract<CommunityRegion, { state: 'ready' }>;
  locale: string;
  href: string;
  follow: MouseEventHandler<HTMLAnchorElement>;
}) {
  const [expanded, setExpanded] = useState(false);
  const selected = region.request?.reviewQuery?.reviewTagId;
  if (!selected && !region.reviewTags?.length) return null;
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
          <span className={region.selectedReviewTagName ? 'sr-only' : ''}>{m.review_theme_clear({}, options)}</span>
          <bdi className="min-w-0 wrap-anywhere">{region.selectedReviewTagName}</bdi>
          <X aria-hidden="true" className="size-4 shrink-0" />
        </a>
      ) : (
        region.reviewTags?.map(({ id, name, count }, index) => (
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
      {!selected && (region.reviewTags?.length ?? 0) > 2 && (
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
