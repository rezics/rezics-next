import { useLayoutEffect, useRef } from 'react';
import { Badge } from '@rezics/ui/shadcn/badge';
import { cn } from '@rezics/ui/utils';

type BookCardTag = {
  id: string;
  text: string;
  lang?: string | null | undefined;
  matched?: boolean;
};

/** Keep whole badges in the remaining space beside the other Book facts. */
export function BookCardTags({ tags }: { tags: readonly BookCardTag[] }) {
  const row = useRef<HTMLSpanElement>(null);
  const keys = tags.map(({ id }) => id).join(',');
  useLayoutEffect(() => {
    const group = row.current;
    if (!group) return;
    const badges = Array.from(group.children);
    const fit = () => {
      const gap = parseFloat(getComputedStyle(group).columnGap) || 0;
      let available = group.getBoundingClientRect().width;
      const widths = badges.map((badge) => badge.getBoundingClientRect().width);
      badges.forEach((badge, index) => {
        const width = widths[index]!;
        badge.toggleAttribute('data-collapsed', width > available);
        if (width <= available) available -= width + gap;
      });
      group.toggleAttribute('data-fitted', true);
    };
    fit();
    if (typeof ResizeObserver === 'undefined') return;
    const sizes = new ResizeObserver(fit);
    sizes.observe(group);
    for (const badge of badges) sizes.observe(badge);
    return () => sizes.disconnect();
  }, [keys]);
  return (
    <span
      ref={row}
      data-slot="book-result-tags"
      className={cn(
        'pointer-events-none invisible relative flex h-5 min-w-0 flex-1 flex-wrap justify-end gap-1 overflow-hidden data-fitted:visible',
        tags[0]?.matched && 'min-w-[min(40%,5rem)]',
      )}
    >
      {tags.map(({ id, text, lang, matched }) => (
        <Badge
          key={id}
          lang={lang ?? undefined}
          dir="auto"
          data-book-tag={id}
          data-matched={matched || undefined}
          variant="secondary"
          className={cn(
            'w-max rounded-sm border-0 px-1 font-normal data-collapsed:invisible data-collapsed:absolute',
            matched
              ? 'bg-destination/10 font-medium text-destination forced-colors:underline'
              : 'bg-muted text-muted-foreground',
          )}
        >
          {text}
        </Badge>
      ))}
    </span>
  );
}
