import { LayoutGridIcon, ListIcon } from 'lucide-react';
import type { ReactNode, Ref } from 'react';
import { ListToolbar } from '@rezics/ui/toolbar';
import { cn } from '@rezics/ui/utils';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { PageOrderSelect } from '../../../features/page-order-select';
import type { CollectionPageOrder } from './collection-page-order';
import { ViewPair } from '@rezics/ui/view-menu';
import { useRouter } from '@tanstack/react-router';
import { useAdvancedSearch } from '../../../search/advanced-admission';
import { searchResourceScopeAction } from '../../../search/advanced-scope';
import { UnavailableProductLink, useLocalProductPath } from '../../../shell/path-link';
import { getLocale } from '../../../paraglide/runtime.js';
import { m } from '../../../paraglide/messages.js';
import type { CollectionLayout } from '../collection-presentation';

export function CollectionReadingToolbar({
  value,
  href,
  onValueChange,
  order,
  toolbarRef,
  searchId,
  children,
}: {
  toolbarRef?: Ref<HTMLDivElement>;
  searchId?: string | undefined;
  children?: ReactNode;
  order?: { value: CollectionPageOrder; change: (next: CollectionPageOrder) => void } | undefined;
  value: CollectionLayout;
  href: (layout: CollectionLayout) => string;
  onValueChange?: ((layout: CollectionLayout) => void) | undefined;
}) {
  const searchAdmitted = useAdvancedSearch();
  const localSearch = useLocalProductPath('/search');
  const router = useRouter({ warn: false });
  const options = [
    { value: 'list', label: m.library_layout_list(), icon: <ListIcon /> },
    { value: 'grid', label: m.library_layout_grid(), icon: <LayoutGridIcon /> },
  ] as const;
  return (
    <div ref={toolbarRef} data-slot="collection-toolbar" className="min-w-0 border-y border-border py-1 sm:py-2">
      <ListToolbar
        label={m.library_collection_members()}
        className="gap-y-1 sm:gap-x-2"
        filters={
          <>
            {searchAdmitted &&
              searchId &&
              (localSearch ? (
                <a
                  className={buttonVariants({
                    variant: 'outline',
                    className: 'ui-control max-w-full h-auto whitespace-normal',
                  })}
                  href={searchResourceScopeAction(getLocale(), { kind: 'collection', id: searchId })}
                >
                  {m.search_collection_all()}
                </a>
              ) : (
                <UnavailableProductLink>{m.search_collection_all()}</UnavailableProductLink>
              ))}
            {children}
          </>
        }
        sort={order ? <PageOrderSelect value={order.value} onChange={order.change} /> : null}
        view={
          <div className={cn('min-w-0 max-w-full', !order && 'ms-auto')}>
            <ViewPair
              label={m.library_layout()}
              value={value}
              options={options}
              onValueChange={(layout) => {
                if (onValueChange) return onValueChange(layout);
                const target = href(layout);
                if (!router) return window.location.assign(target);
                const source = document.activeElement;
                // The new layout can renew the reader's admission and remount its buttons.
                void router.navigate({ href: target, resetScroll: false }).then(() => {
                  if (!source?.closest('[data-slot="view-pair"]')) return;
                  requestAnimationFrame(() => {
                    if (
                      source.isConnected ||
                      document.activeElement !== document.body ||
                      router.state.location.publicHref !== target
                    )
                      return;
                    const button = document.querySelector<HTMLButtonElement>(
                      '[data-slot="collection-toolbar"] [data-slot="view-pair"] button[aria-pressed="true"]',
                    );
                    if (button?.ariaLabel === source.ariaLabel) button?.focus({ preventScroll: true });
                  });
                });
              }}
            />
            <noscript>
              <nav
                aria-label={m.library_layout()}
                data-slot="collection-layout"
                className="flex min-w-0 flex-wrap gap-3"
              >
                {options.map((option) => (
                  <a
                    key={option.value}
                    href={href(option.value)}
                    aria-current={value === option.value ? 'page' : undefined}
                    className={cn(buttonVariants({ variant: 'link' }), 'ui-control')}
                  >
                    {option.label}
                  </a>
                ))}
              </nav>
            </noscript>
          </div>
        }
      />
    </div>
  );
}
