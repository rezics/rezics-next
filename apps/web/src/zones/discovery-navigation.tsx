import { Menu, type MenuEntry } from '@rezics/ui/menu';
import { ChevronDown, Menu as MenuIcon, type LucideIcon } from 'lucide-react';
import './discovery-navigation.css';

type DiscoveryLink = { label: string; href: string; current?: boolean };

/** A browsing Zone keeps its grouped navigation below the measured site header. */
export function ZoneDiscoveryNavigation({
  home,
  icon: Icon,
  groups,
  label,
  triggerLabel,
  note,
}: {
  home: DiscoveryLink;
  icon: LucideIcon;
  groups: readonly { label: string; links: readonly DiscoveryLink[] }[];
  label: string;
  triggerLabel: string;
  note?: string;
}) {
  return (
    <header className="zone-discovery-navigation" data-zone-discovery-navigation>
      <div className="zone-discovery-navigation-row">
        <a className="zone-discovery-home-link" href={home.href} aria-current={home.current ? 'page' : undefined}>
          <Icon aria-hidden="true" />
          {home.label}
        </a>
        <nav className="zone-discovery-navigation-wide" aria-label={label}>
          {groups.map(({ label, links }) => (
            <Menu
              key={label}
              title={label}
              entries={links.map((link): MenuEntry => ({ ...link, type: 'link' }))}
              closeOnNavigation
              trigger={
                <button type="button" className="zone-discovery-navigation-control">
                  {label}
                  <ChevronDown aria-hidden="true" />
                </button>
              }
            />
          ))}
        </nav>
        <nav className="zone-discovery-navigation-compact" aria-label={label}>
          <Menu
            title={label}
            entries={[]}
            content={
              <div className="zone-discovery-navigation-groups">
                {groups.map(({ label, links }) => (
                  <details key={label}>
                    <summary>
                      {label}
                      <ChevronDown aria-hidden="true" />
                    </summary>
                    <ul>
                      {links.map(({ href, label, current }) => (
                        <li key={href}>
                          <a href={href} aria-current={current ? 'page' : undefined}>
                            {label}
                          </a>
                        </li>
                      ))}
                    </ul>
                  </details>
                ))}
              </div>
            }
            closeOnNavigation
            trigger={
              <button type="button" className="zone-discovery-navigation-control">
                <MenuIcon aria-hidden="true" />
                {triggerLabel}
              </button>
            }
          />
        </nav>
        {note && <span className="zone-discovery-navigation-note">{note}</span>}
      </div>
    </header>
  );
}
