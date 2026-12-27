import { HistoryIcon, LayersIcon, LibraryBigIcon } from 'lucide-react';
import { cn } from '@rezics/ui/utils';
import { useOperation } from '../../kernel/exposure';
import { m } from '../../paraglide/messages.js';
import { getLocale } from '../../paraglide/runtime.js';
import { useSession } from '../../session';

export function useLibraryProgressNavigation() {
  const session = useSession();
  const listable = useOperation('progress_session.list');
  return session.state === 'signed-in' && !!session.subject && listable;
}

type Section = 'shelf' | 'collections' | 'activity';

/** Independent links keep ordinary navigation, including opening a second Library tab. */
export function LibrarySections({
  active,
  currentHref,
  locale = getLocale(),
  progressAvailable,
}: {
  active: Section;
  currentHref?: string | undefined;
  locale?: string;
  progressAvailable?: boolean;
}) {
  const progress = useLibraryProgressNavigation();
  const root = `/${locale}/library`;
  const tabs = [
    { id: 'shelf', title: m.library_workspace_shelf(), Icon: LibraryBigIcon, href: root },
    { id: 'collections', title: m.library_nav_collections(), Icon: LayersIcon, href: `${root}/collections` },
    {
      id: 'activity',
      title: m.library_workspace_activity(),
      Icon: HistoryIcon,
      href: `${root}/${(progressAvailable ?? progress) ? 'progress' : 'logs'}`,
    },
  ] as const;
  // Short labels fit a touch target. Use the section icons when longer names would wrap alone.
  const compact = tabs.some(({ title }) => title.length > 3);
  return (
    <nav
      data-library-sections
      aria-label={m.library_workspace_sections()}
      className="@container/sections min-w-0 max-w-full flex-1 basis-36"
    >
      <div className="flex flex-wrap gap-x-1.5 @min-[11rem]/sections:gap-x-3 @sm/sections:gap-x-6">
        {tabs.map(({ id, Icon, title, href }) => (
          <a
            key={id}
            title={title}
            href={active === id && currentHref ? currentHref : href}
            aria-current={active === id ? 'page' : undefined}
            className={cn(
              'ui-touch-target inline-flex min-h-11 min-w-0 items-center gap-2 border-b-2 justify-center px-0.5 text-sm font-medium wrap-anywhere',
              active === id
                ? 'border-destination font-semibold text-destination'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            <Icon
              className={cn('hidden size-4 shrink-0 @sm/sections:block', compact && '@max-[16rem]/sections:block')}
              aria-hidden
            />
            <span className={compact ? '@max-[16rem]/sections:sr-only' : undefined}>{title}</span>
          </a>
        ))}
      </div>
    </nav>
  );
}
