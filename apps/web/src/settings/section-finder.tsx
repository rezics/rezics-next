import { Button } from '@rezics/ui/shadcn/button';
import { Input } from '@rezics/ui/shadcn/input';
import { Search, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import { m } from '../paraglide/messages.js';
import type { SettingsSection } from './sections-navigation';

type Section = SettingsSection['id'];
type Scope = { personal: boolean; shelf: boolean; gameSaves?: boolean; inventory?: boolean };

/** Match only section names and local control labels. Never index a panel's contents or form values. */
function topics(id: Section, scope: Scope): string[] {
  switch (id) {
    case 'reading':
      return [m.settings_spoiler_legend(), m.settings_reading_blur(), m.settings_suitability_title()];
    case 'display':
      return [
        m.shell_theme(),
        m.shell_theme_light(),
        m.shell_theme_dark(),
        m.shell_language(),
        m.shell_contrast(),
        m.editor_preferences_heading(),
        ...(scope.shelf ? [m.settings_shelf_heading()] : []),
      ];
    case 'search':
      return [m.search_text_operators()];
    case 'notifications':
      return [m.inbox_notification_preferences()];
    case 'watches':
      return [m.settings_muted_discussions_heading()];
    case 'profile':
      return [
        m.settings_profile_display_name(),
        m.settings_profile_avatar(),
        m.settings_profile_biography(),
        m.settings_profile_links(),
      ];
    case 'public-activity':
      return [
        m.settings_public_posts(),
        m.settings_public_reviews(),
        m.settings_public_collections(),
        m.settings_public_realms(),
      ];
    case 'privacy':
      return [
        ...(scope.shelf
          ? [
              m.library_record_defaults(),
              m.library_dynamic_liked(),
              m.library_nav_tracked_entries(),
              m.library_record_ratings(),
              m.library_nav_following(),
              m.favorites_heading(),
              m.favorites_save(),
              m.library_collection_new(),
            ]
          : []),
        m.settings_privacy_visibility_label(),
        ...(scope.inventory ? [m.library_collections_heading(), m.settings_privacy_text()] : []),
      ];
    case 'account':
      return scope.personal
        ? [
            m.account_security_settings(),
            m.settings_account_safety_text(),
            m.account_home_rezics(),
            m.account_developer_console(),
            m.account_sign_out(),
            m.settings_account_rename_heading(),
            m.settings_account_first_handle(),
            ...(scope.gameSaves ? [m.settings_game_save_heading()] : []),
            m.settings_export_heading(),
            m.settings_export_auth(),
            m.settings_export_library(),
            m.settings_account_delete_heading(),
            m.proposal_recovery_title(),
          ]
        : [];
    case 'verification':
      return [];
  }
}

const normalized = (text: string) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');

export function matchingSections(sections: readonly SettingsSection[], query: string, scope: Scope) {
  const needle = normalized(query);
  const matches = new Map<Section, string>();
  for (const section of sections) {
    if (!needle || normalized(section.label).includes(needle)) {
      matches.set(section.id, '');
    } else if (!section.status) {
      const topic = topics(section.id, scope).find((value) => normalized(value).includes(needle));
      if (topic) matches.set(section.id, topic);
    }
  }
  return matches;
}

export function useSectionFinder(sections: readonly SettingsSection[], scope: Scope) {
  const [query, change] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const first = useRef<HTMLAnchorElement>(null);
  const announce = useId();
  const matches = matchingSections(sections, query, scope);
  const searching = query.trim() !== '';
  const reset = () => change('');
  function clear() {
    reset();
    input.current?.focus();
  }

  return {
    reset,
    searching,
    matches,
    first,
    control: (
      <div role="search" aria-label={m.rwsettingsearch_label()} className="grid min-w-0 gap-1">
        <div className="relative min-w-0">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            ref={input}
            type="search"
            autoComplete="off"
            value={query}
            maxLength={128}
            placeholder={m.rwsettingsearch_label()}
            aria-label={m.rwsettingsearch_label()}
            aria-describedby={searching ? announce : undefined}
            className="min-w-0 pe-11 ps-9 [&::-webkit-search-cancel-button]:hidden"
            onChange={(event) => change(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (event.key === 'Escape' && query) {
                event.preventDefault();
                event.stopPropagation();
                clear();
              } else if (event.key === 'Enter' && searching) {
                event.preventDefault();
                if (!event.repeat && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey)
                  first.current?.click();
              } else if (event.key === 'ArrowDown' && first.current) {
                event.preventDefault();
                first.current.focus();
              }
            }}
          />
          {query && (
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="ui-touch-target absolute end-0 top-0"
              aria-label={m.rwsettingsearch_clear()}
              onClick={clear}
            >
              <X className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>
        <span id={announce} role="status" className="px-2 text-xs wrap-anywhere text-muted-foreground empty:sr-only">
          {searching
            ? matches.size
              ? m.rwsettingsearch_count({ count: matches.size })
              : m.rwsettingsearch_none()
            : null}
        </span>
      </div>
    ),
  };
}
