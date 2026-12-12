import { createContext, useContext } from 'react';
import { m } from '../paraglide/messages.js';
import { ShellContextNavigation } from '../shell/contextual-navigation';

type Section = 'offers' | 'sales' | 'statements';

// Only the mounted private reader supplies these decisions. A sale or offer is never a grant.
export const CreatorCommerceAccess = createContext<Readonly<Record<Section, boolean>> | null>(null);

export function useCreatorStatementAccess() {
  return useContext(CreatorCommerceAccess)?.statements === true;
}

export function CreatorCommerceNavigation({
  section,
  locale,
  sectionHref,
  detail = false,
  prepareDeparture,
}: {
  section: Section;
  locale: string;
  sectionHref?: string;
  detail?: boolean;
  prepareDeparture?: (href: string) => boolean;
}) {
  const access = useContext(CreatorCommerceAccess);
  if (!access?.[section]) return null;
  const links = [
    ['offers', m.creator_offers_heading()],
    ['sales', m.creator_sales_heading()],
    ['statements', m.statements_heading()],
  ] as const;
  const linkClass =
    'ui-touch-target flex min-h-10 items-center rounded-md px-2 py-2 text-sm wrap-anywhere hover:bg-sidebar-accent focus-visible:outline-2 focus-visible:outline-ring';
  return (
    <ShellContextNavigation workspace label={m.creator_sales_navigation()}>
      <div className="grid min-w-0 gap-1">
        {links.map(([key, label]) => {
          if (!access[key]) return null;
          const href = key === section && sectionHref ? sectionHref : `/${locale}/creator/${key}`;
          return (
            <a
              key={key}
              href={href}
              aria-current={key === section ? (detail ? 'location' : 'page') : undefined}
              className={key === section ? `${linkClass} bg-sidebar-accent font-semibold` : linkClass}
              onClick={(event) => {
                if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                if (key !== section && prepareDeparture && !prepareDeparture(href)) event.preventDefault();
              }}
            >
              {label}
            </a>
          );
        })}
        <div className="mt-2 border-t border-sidebar-border pt-2">
          <a className={linkClass} href={`/${locale}/studio`}>
            {m.studio_title()}
          </a>
        </div>
      </div>
    </ShellContextNavigation>
  );
}
