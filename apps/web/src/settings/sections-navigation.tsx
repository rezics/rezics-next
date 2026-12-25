import {
  BadgeCheck,
  Bell,
  BookOpen,
  CircleUserRound,
  Eye,
  LockKeyhole,
  Monitor,
  Radio,
  Search,
  ShieldCheck,
} from 'lucide-react';
import { useId, useSyncExternalStore, type MouseEvent, type ReactNode } from 'react';
import { ListRow } from '@rezics/ui/list-row';
import { cn } from '@rezics/ui/utils';
import { m } from '../paraglide/messages.js';
import type { SettingsOperationAdmission } from './ports/shell';
import { useSectionFinder } from './section-finder';
import type { DraftKind, SettingsNavigationDrafts } from './reading-navigation';

const destinations = {
  reading: { group: 'preferences', icon: BookOpen },
  display: { group: 'preferences', icon: Monitor },
  search: { group: 'preferences', icon: Search },
  notifications: { group: 'updates', icon: Bell },
  watches: { group: 'updates', icon: Radio },
  profile: { group: 'visibility', icon: CircleUserRound },
  'public-activity': { group: 'visibility', icon: Eye },
  privacy: { group: 'visibility', icon: LockKeyhole },
  account: { group: 'account', icon: ShieldCheck },
  verification: { group: 'account', icon: BadgeCheck },
} as const;

type SectionId = keyof typeof destinations;
type Group = (typeof destinations)[SectionId]['group'];

export type SettingsSection = {
  id: SectionId;
  label: string;
  status?: string | undefined;
};

export function settingsSections({
  notifications,
  collections,
  recordDefaults,
  verification,
  readingState,
}: {
  notifications: boolean;
  collections: boolean;
  recordDefaults?: boolean;
  verification: boolean;
  readingState?: 'closed' | 'preparing' | 'unavailable' | undefined;
}): SettingsSection[] {
  return [
    {
      id: 'reading',
      label: m.settings_reading_heading(),
      status:
        readingState === 'closed'
          ? m.settings_closed_title()
          : readingState === 'preparing'
            ? m.settings_preparing_title()
            : readingState === 'unavailable'
              ? m.settings_unavailable_title()
              : undefined,
    },
    { id: 'display', label: m.settings_display_heading() },
    { id: 'search', label: m.settings_search_heading() },
    ...(notifications ? [{ id: 'notifications' as const, label: m.settings_notifications_heading() }] : []),
    { id: 'watches', label: m.settings_watches_heading() },
    { id: 'profile', label: m.settings_profile_heading() },
    { id: 'public-activity', label: m.settings_public_activity_heading() },
    ...(collections || recordDefaults ? [{ id: 'privacy' as const, label: m.settings_privacy_heading() }] : []),
    { id: 'account', label: m.settings_account_heading() },
    ...(verification ? [{ id: 'verification' as const, label: m.settings_verification_heading() }] : []),
  ];
}

export type SettingsWorkspaceProps = { current: string; children: ReactNode };

export function selectedSettingsSection(sections: readonly SettingsSection[], hash: string, managed: boolean) {
  const requested = (!hash && managed) || hash === 'contribution-progress' ? 'account' : hash;
  return sections.find(({ id }) => id === requested) ?? sections[0]!;
}

function draftSection(kind: DraftKind): SectionId {
  if (kind === 'shelf') return 'display';
  return kind === 'collection-privacy' || kind === 'record-defaults' ? 'privacy' : kind;
}

export function settingsSectionsForReview(
  sections: readonly SettingsSection[],
  selected: SectionId,
  kinds: ReadonlySet<DraftKind>,
) {
  const pending = new Set(Array.from(kinds, draftSection));
  return sections.filter(({ id, status }) => id !== selected && !status && pending.has(id));
}

export function VisibilityNavigation({
  sections,
  selected,
  onSelect,
}: {
  sections: readonly SettingsSection[];
  selected: SectionId;
  onSelect: (id: SectionId, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  if (destinations[selected].group !== 'visibility') return null;
  return (
    <nav aria-label={m.rw_settings_visibility()} className="flex flex-wrap items-center gap-x-5 text-sm md:hidden">
      {sections
        .filter(({ id }) => destinations[id].group === 'visibility')
        .map(({ id, label }) => (
          <a
            key={id}
            href={`#${id}`}
            aria-current={selected === id ? 'location' : undefined}
            className="inline-flex min-h-11 max-w-full items-center border-b-2 border-transparent text-muted-foreground wrap-anywhere aria-[current=location]:border-foreground aria-[current=location]:font-semibold aria-[current=location]:text-foreground"
            onClick={(event) => onSelect(id, event)}
          >
            {label}
          </a>
        ))}
    </nav>
  );
}

/** Recovery stays visible even when the phone Menu is closed. No editor values leave their panel. */
export function SettingsReviewLinks({
  drafts,
  sections,
  selected,
  onSelect,
}: {
  drafts: SettingsNavigationDrafts;
  sections: readonly SettingsSection[];
  selected: SectionId;
  onSelect: (id: SectionId, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const labelId = useId();
  useSyncExternalStore(drafts.subscribe, drafts.snapshot, drafts.snapshot);
  const pending = settingsSectionsForReview(sections, selected, drafts.kinds());
  if (!pending.length) return null;
  return (
    <div
      data-settings-review
      role="group"
      aria-labelledby={labelId}
      className="flex min-w-0 flex-wrap items-center gap-x-4 border-t border-border pt-1 text-sm wrap-anywhere"
    >
      <span id={labelId} className="py-1 text-muted-foreground">
        {m.rwunsavedprefs_review()}
      </span>
      {pending.map(({ id, label }) => (
        <a
          key={id}
          href={`#${id}`}
          aria-describedby={labelId}
          onClick={(event) => onSelect(id, event)}
          className="inline-flex ui-control min-w-0 items-center rounded-sm font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-ring"
        >
          {id === 'display' ? m.settings_shelf_heading() : label}
        </a>
      ))}
    </div>
  );
}

/** The shell places one copy of these links in the current rail or phone Menu. */
export function SectionsNavigation({
  sections,
  admission = 'unknown',
  selected = 'reading',
  personal = false,
  shelf = false,
  gameSaves = false,
  onSelect,
}: {
  sections: readonly SettingsSection[];
  admission?: SettingsOperationAdmission;
  selected?: SectionId;
  personal?: boolean;
  shelf?: boolean;
  gameSaves?: boolean;
  onSelect?: (id: SectionId, event: MouseEvent<HTMLAnchorElement>) => void;
}) {
  const finder = useSectionFinder(sections, { personal, shelf, gameSaves, inventory: admission === 'available' });
  const first = finder.matches.keys().next().value;
  const groups: Record<Group, string> = {
    preferences: m.rw_settings_preferences(),
    updates: m.rw_settings_updates(),
    visibility: m.rw_settings_visibility(),
    account: m.managed_your_account(),
  };
  return (
    <div data-settings-sections className="min-w-0 space-y-4">
      {finder.control}
      {Object.entries(groups).map(([group, label]) => {
        const rows = sections.filter(({ id }) => destinations[id].group === group && finder.matches.has(id));
        if (!rows.length) return null;
        return (
          <div key={group}>
            <p className="mb-1 px-2 text-xs font-medium wrap-anywhere text-muted-foreground">{label}</p>
            <ul aria-label={label}>
              {rows.map(({ id, label, status }) => {
                const Icon = destinations[id].icon;
                const hint = finder.matches.get(id);
                return (
                  <ListRow key={id}>
                    <a
                      ref={id === first ? finder.first : undefined}
                      href={`#${id}`}
                      aria-current={selected === id ? 'location' : undefined}
                      onClick={(event) => {
                        onSelect?.(id, event);
                        if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey)
                          finder.reset();
                      }}
                      className={cn(
                        'ui-touch-target flex min-h-10 min-w-0 items-center gap-2.5 rounded-md px-2 py-2 text-start text-sm wrap-anywhere focus-visible:outline-2 focus-visible:outline-ring',
                        'aria-[current=location]:bg-primary/10 aria-[current=location]:font-semibold aria-[current=location]:text-primary',
                      )}
                    >
                      <Icon className="size-4 shrink-0" aria-hidden="true" />
                      <span className="min-w-0">
                        {label}
                        {hint ? <span className="block text-xs font-normal text-muted-foreground">{hint}</span> : null}
                        {status && selected !== id ? <span className="block text-xs font-normal">{status}</span> : null}
                      </span>
                    </a>
                  </ListRow>
                );
              })}
            </ul>
            {!finder.searching && group === 'visibility' && admission !== 'available' ? (
              <p role="status" className="px-2 pt-1 text-xs wrap-anywhere text-muted-foreground">
                {m.library_collections_heading()} ·{' '}
                {admission === 'unknown'
                  ? m.settings_sections_loading()
                  : admission === 'denied'
                    ? m.settings_closed_title()
                    : m.settings_unavailable_title()}
              </p>
            ) : null}
          </div>
        );
      })}
    </div>
  );
}
