import { Menu } from '@rezics/ui/menu';
import { ChevronDown } from 'lucide-react';
import type { ReactNode, Ref } from 'react';

/** Hosts own their destinations. Only Search can remove its Type constraint. */
export function CatalogueScope({
  title,
  label,
  children,
  triggerRef,
  navigationAddress,
}: {
  title: string;
  label: ReactNode;
  children: ReactNode;
  triggerRef?: Ref<HTMLButtonElement>;
  navigationAddress?: string | undefined;
}) {
  return (
    <Menu
      title={title}
      closeOnNavigation
      navigationAddress={navigationAddress}
      trigger={
        <button
          type="button"
          ref={triggerRef}
          data-search-scope=""
          className="ui-touch-target inline-flex min-h-9 min-w-0 max-w-full items-center gap-1 rounded-md text-start text-[1.0625rem] font-semibold hover:bg-muted focus-visible:outline-2 focus-visible:outline-destination sm:text-lg"
        >
          <bdi className="min-w-0 wrap-anywhere">{label}</bdi>
          <ChevronDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
        </button>
      }
      content={children}
    />
  );
}
