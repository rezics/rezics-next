import { expect, test } from 'bun:test';
import { m } from '../src/paraglide/messages.js';
import { matchingSections } from '../src/settings/section-finder';
import { settingsSections } from '../src/settings/sections-navigation';

const personal = { personal: true, shelf: true };
const full = settingsSections({ notifications: true, collections: true, verification: true });

test('localized labels find the owning settings panel, retaining its ordinary order', () => {
  expect([...matchingSections(full, '   ', personal).keys()]).toEqual(full.map(({ id }) => id));
  const avatar = m.settings_profile_avatar();
  expect(matchingSections(full, '  ' + avatar.toUpperCase() + '  ', personal).get('profile')).toBe(avatar);
  expect(matchingSections(full, m.settings_shelf_book_contents(), personal).has('shelf')).toBe(true);
  expect(matchingSections(full, m.settings_shelf_size(), personal).has('shelf')).toBe(true);
  expect(matchingSections(full, m.settings_feed_recommendations(), personal).has('feeds')).toBe(true);
  expect(matchingSections(full, m.feeds_tune_open(), personal).has('feeds')).toBe(true);
  expect(matchingSections(full, m.shell_contrast(), personal).has('display')).toBe(true);
  const hostedLabel = m.settings_display_ai_hosted({ option: m.ai_hosted_title() });
  expect(matchingSections(full, m.ai_hosted_title(), personal).has('display')).toBe(false);
  expect(matchingSections(full, m.ai_hosted_title(), { ...personal, hostedLabel }).get('display')).toBe(hostedLabel);
  expect(matchingSections(full, m.settings_display_ai_books(), personal).has('display')).toBe(true);
  expect(matchingSections(full, m.editor_preferences_heading(), personal).has('display')).toBe(true);
  expect(matchingSections(full, m.settings_muted_discussions_heading(), personal).has('watches')).toBe(true);
  const answer = m.settings_notification_answer_change();
  expect(matchingSections(full, answer, personal).has('notifications')).toBe(false);
  expect(
    matchingSections(full, answer, { ...personal, notificationKinds: ['answer_change'] }).get('notifications'),
  ).toBe(answer);
  expect(matchingSections(full, m.account_security_settings(), personal).has('account')).toBe(true);
  expect(matchingSections(full, 'passkey', personal).has('account')).toBe(true);
  expect(matchingSections(full, 'passkey', { ...personal, personal: false }).has('account')).toBe(false);
});

test('assistant setup is a personal Account destination only with a usable Auth handoff', () => {
  const available = { ...personal, assistantSetup: true };
  for (const [term, control] of [
    ['assistant', m.settings_account_assistant_connect()],
    ['agent', m.settings_account_assistant_guide()],
    ['connections', m.settings_account_assistant_manage()],
  ] as const) {
    expect(matchingSections(full, term, available).get('account')).toBe(control);
    expect(matchingSections(full, term, { ...available, personal: false }).has('account')).toBe(false);
    expect(matchingSections(full, term, personal).has('account')).toBe(false);
  }
});

test('unavailable sections and personal-only actions supply no additional search targets', () => {
  const limited = settingsSections({
    notifications: false,
    collections: false,
    verification: false,
    readingState: 'closed',
  });
  for (const [section, label] of [
    ['privacy', m.settings_privacy_heading()],
    ['verification', m.settings_verification_heading()],
    ['notifications', m.settings_notifications_heading()],
    ['reading', m.settings_spoiler_legend()],
  ] as const)
    expect(matchingSections(limited, label, personal).has(section)).toBe(false);
  const managed = { personal: false, shelf: false };
  expect(matchingSections(limited, m.account_sign_out(), managed).has('account')).toBe(false);
  expect(matchingSections(limited, m.settings_shelf_book_contents(), managed).has('shelf')).toBe(false);
  expect(matchingSections(limited, m.settings_account_heading(), managed).has('account')).toBe(true);
});

test('presence privacy stays discoverable without reading preferences or a Collection inventory', () => {
  const sections = settingsSections({ notifications: false, collections: false, verification: false, presence: true });
  const scope = { personal: true, shelf: false, presence: true };
  expect(matchingSections(sections, m.presence_invisible(), scope).get('privacy')).toBe(m.presence_invisible());
  expect(matchingSections(sections, m.settings_privacy_text(), scope).has('privacy')).toBe(false);
  expect(matchingSections(full, m.presence_invisible(), personal).has('privacy')).toBe(false);
});

test('browser game saves lead only to an admitted personal Account panel', () => {
  const label = m.settings_game_save_heading();
  expect(matchingSections(full, label, personal).has('account')).toBe(false);
  expect(matchingSections(full, label, { ...personal, gameSaves: true }).get('account')).toBe(label);
  expect(matchingSections(full, label, { personal: false, shelf: false, gameSaves: true }).has('account')).toBe(false);
});
