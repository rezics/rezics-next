import { syncTopics } from '../account-sync/selection';
import { m } from '../paraglide/messages.js';
import { notificationName } from './notification-target';
import type { PreferencePageKind } from './preferences';
import type { SettingsSection } from './sections-navigation';

type Section = SettingsSection['id'];
export type SectionSearchScope = {
  personal: boolean;
  assistantSetup?: boolean;
  shelf: boolean;
  hostedLabel?: string | undefined;
  gameSaves?: boolean;
  inventory?: boolean;
  presence?: boolean;
  notificationKinds?: readonly PreferencePageKind['kind'][];
};

/** Match only section names and local control labels. Never index a panel's contents or form values. */
function topics(id: Section, scope: SectionSearchScope): string[] {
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
        m.feed_browsing(),
        m.feed_browsing_continuous(),
        m.feed_browsing_pages(),
        m.settings_display_ai_heading(),
        m.settings_display_ai_books(),
        ...(scope.hostedLabel ? [scope.hostedLabel] : []),
        m.editor_preferences_heading(),
      ];
    case 'feeds':
      return [
        m.settings_feed_recommendations(),
        m.feeds_tune_open(),
        m.feeds_tune_learning(),
        m.feeds_tune_more(),
        m.feeds_tune_less(),
      ];
    case 'shelf':
      return scope.shelf
        ? [
            m.settings_shelf_book_action(),
            m.settings_shelf_book_contents(),
            m.settings_shelf_book_details(),
            m.settings_shelf_book_read(),
            m.settings_shelf_layout(),
            m.settings_shelf_size(),
            m.settings_shelf_columns(),
            m.settings_shelf_types_heading(),
          ]
        : [];
    case 'search':
      return [m.search_text_operators()];
    case 'notifications':
      return [m.inbox_notification_preferences(), ...(scope.notificationKinds ?? []).map(notificationName)];
    case 'watches':
      return [m.settings_muted_discussions_heading()];
    case 'profile':
      return [
        m.settings_profile_display_name(),
        m.settings_profile_avatar(),
        m.settings_profile_biography(),
        m.settings_profile_links(),
        m.paths_heading(),
        m.paths_namespaces(),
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
        m.thread_draft_heading(),
        m.thread_draft_autosave(),
        m.studio_tab_recover(),
        ...(scope.presence
          ? [
              m.presence_privacy(),
              m.presence_invisible(),
              m.presence_show_replying(),
              m.presence_show_editing(),
              m.presence_show_typing(),
              m.presence_statistics(),
              m.presence_exceptions(),
            ]
          : []),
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
        ...(scope.inventory || scope.shelf ? [m.settings_privacy_visibility_label()] : []),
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
            ...(scope.assistantSetup
              ? [
                  m.settings_account_assistant_connect(),
                  m.settings_account_assistant_guide(),
                  m.settings_account_assistant_manage(),
                ]
              : []),
            m.settings_account_rename_heading(),
            m.settings_account_first_handle(),
            ...(scope.gameSaves ? [m.settings_game_save_heading()] : []),
            ...syncTopics(),
            m.trash_title(),
            m.trash_restore(),
            m.settings_export_heading(),
            m.settings_export_auth(),
            m.settings_export_library(),
            m.settings_account_delete_heading(),
            m.proposal_recovery_title(),
          ]
        : [];
    case 'publishing':
      return [m.publishing_give(), m.publishing_use(), m.publishing_bot()];
    case 'verification':
      return [];
  }
}

const normalized = (text: string) => text.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');

export function matchingSections(sections: readonly SettingsSection[], query: string, scope: SectionSearchScope) {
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
