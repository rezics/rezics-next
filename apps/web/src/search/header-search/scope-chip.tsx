import { Avatar, AvatarFallback, AvatarImage } from '@rezics/ui/shadcn/avatar';
import { Button } from '@rezics/ui/shadcn/button';
import { X } from 'lucide-react';
import type { ReactNode } from 'react';
import { m } from '../../paraglide/messages.js';
import { shortenIdentifier } from '@rezics/ui/short-identifier';
import type { SearchResourceScope } from '../advanced-scope';
import type { SearchScope } from './types';

export function searchResourceScopeName(scope: SearchResourceScope): string {
  const kind = scope.kind === 'realm' ? m.realm_resource_label() : m.library_following_kind_collection();
  return `${kind} ${shortenIdentifier(scope.id)}`;
}

export function SearchChip({
  label,
  removeLabel,
  disabled,
  onRemove,
  children,
}: {
  label: string;
  removeLabel: string;
  disabled?: boolean | undefined;
  onRemove(): void;
  children?: ReactNode;
}) {
  return (
    <span className="inline-flex h-7 min-w-0 max-w-40 has-[[data-slot=avatar]]:max-w-56 shrink items-center gap-1 rounded-full bg-secondary ps-2 pe-0.5 text-xs text-secondary-foreground">
      {children}
      <span title={label} className="truncate">
        {label}
      </span>
      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="size-6 shrink-0"
        aria-label={removeLabel}
        disabled={disabled}
        onClick={onRemove}
      >
        <X aria-hidden="true" />
      </Button>
    </span>
  );
}

export function ScopeChip({ scope, locale, onRemove }: { scope: SearchScope; locale?: string; onRemove: () => void }) {
  const removeLabel =
    locale === undefined
      ? m.header_search_remove_scope({ scope: scope.name })
      : m.header_search_remove_scope({ scope: scope.name }, { locale: locale as never });

  return (
    <SearchChip label={scope.name} removeLabel={removeLabel} onRemove={onRemove}>
      <ScopeAvatar scope={scope} />
    </SearchChip>
  );
}

export function ScopeAvatar({ scope }: { scope: SearchScope }) {
  return (
    <Avatar aria-hidden="true" size="sm" className="size-5 data-[size=sm]:size-5">
      {scope.image && <AvatarImage src={scope.image} alt="" />}
      <AvatarFallback>{Array.from(scope.name)[0] ?? '?'}</AvatarFallback>
    </Avatar>
  );
}
