import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { X } from 'lucide-react';
import { m } from '../../paraglide/messages.js';
import type { SearchScope } from './types';

export function ScopeChip({ scope, locale, onRemove }: { scope: SearchScope; locale?: string; onRemove: () => void }) {
  const removeLabel =
    locale === undefined
      ? m.header_search_remove_scope({ scope: scope.name })
      : m.header_search_remove_scope({ scope: scope.name }, { locale: locale as never });

  return (
    <span className="inline-flex h-7 min-w-0 max-w-40 shrink items-center gap-1 rounded-full bg-secondary ps-1 pe-0.5 text-xs text-secondary-foreground">
      <Avatar aria-hidden="true" size="sm" className="size-5 data-[size=sm]:size-5">
        {scope.image && <AvatarImage src={scope.image} alt="" />}
        <AvatarFallback>{Array.from(scope.name)[0] ?? '?'}</AvatarFallback>
      </Avatar>
      <span className="truncate">{scope.name}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="ui-touch-target"
        aria-label={removeLabel}
        onClick={onRemove}
      >
        <X aria-hidden="true" />
      </Button>
    </span>
  );
}
