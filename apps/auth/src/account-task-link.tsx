import { Item, ItemContent, ItemDescription, ItemMedia, ItemTitle } from '@rezics/ui/shadcn/item';
import { cn } from '@rezics/ui/utils';
import { ArrowUpRight, ChevronRight, type LucideIcon } from 'lucide-react';

export function AccountTaskLink({
  href,
  icon: Icon,
  title,
  description,
  destructive = false,
}: {
  href: string;
  icon?: LucideIcon;
  title: string;
  description?: string | undefined;
  destructive?: boolean;
}) {
  const Direction = href.startsWith('http') ? ArrowUpRight : ChevronRight;
  return (
    <Item
      render={<a href={href} />}
      size="sm"
      className="min-h-11 flex-nowrap gap-3 rounded-lg px-2.5 py-2.5 hover:bg-muted"
    >
      {Icon ? (
        <ItemMedia className={destructive ? 'text-destructive' : 'text-muted-foreground'}>
          <Icon aria-hidden="true" size={18} />
        </ItemMedia>
      ) : null}
      <ItemContent className="min-w-0">
        <ItemTitle className={cn('line-clamp-none wrap-anywhere', destructive && 'font-semibold text-destructive')}>
          {title}
        </ItemTitle>
        {description ? (
          <ItemDescription className="line-clamp-none leading-relaxed">{description}</ItemDescription>
        ) : null}
      </ItemContent>
      <Direction className="shrink-0 text-muted-foreground" aria-hidden="true" size={16} />
    </Item>
  );
}
