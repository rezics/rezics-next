import { useNavigate } from '@tanstack/react-router';
import { buttonVariants } from '@rezics/ui/shadcn/button';
import { cn } from '@rezics/ui/utils';
import { m } from '../../paraglide/messages.js';
import { realmViewHref, realmViews, type RealmView } from './views';

const viewLabels = {
  home: () => m.nav_home(),
  categories: () => m.realm_view_categories(),
  tags: () => m.realm_view_tags(),
  polls: () => m.realm_view_polls(),
  catalogue: () => m.realm_view_catalogue(),
  publications: () => m.realm_view_publications(),
  about: () => m.realm_view_about(),
  settings: () => m.realm_view_settings(),
} satisfies Record<RealmView, () => string>;

export function RealmViewNavigation({
  view,
  path,
  settings,
  polls,
  current,
}: {
  view: RealmView;
  path: string;
  settings: boolean;
  polls: boolean;
  current: () => boolean;
}) {
  const navigate = useNavigate();
  return (
    <nav
      aria-label={m.realm_view_navigation()}
      className="flex min-w-0 flex-wrap items-center gap-x-1 gap-y-1 border-b border-border pb-2 sm:gap-x-2"
    >
      {realmViews
        .filter((item) => (item !== 'settings' || settings) && (item !== 'polls' || polls))
        .map((item) => {
          const href = realmViewHref(path, item);
          return (
            <a
              key={item}
              className={cn(
                buttonVariants({ variant: view === item ? 'secondary' : 'ghost' }),
                'min-h-10 px-3 text-sm pointer-coarse:min-h-11',
              )}
              href={href}
              aria-current={view === item ? 'page' : undefined}
              onClick={(event) => {
                if (!current()) {
                  event.preventDefault();
                  return;
                }
                if (
                  event.defaultPrevented ||
                  event.button ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.altKey ||
                  event.shiftKey
                )
                  return;
                event.preventDefault();
                void navigate({ href, resetScroll: false });
              }}
            >
              {viewLabels[item]()}
            </a>
          );
        })}
    </nav>
  );
}
