import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { m } from '../src/paraglide/messages.js';
import {
  AchievementsPage,
  AchievementUnlockNotices,
  ProfileAchievements,
  type AchievementMemberRow,
} from '../src/features/achievements';

const occurredAt = '2026-11-30T01:00:00Z';
const earned: Extract<AchievementMemberRow, { state: 'earned' | 'revoked' }> = {
  key: 'first-approved-post',
  version: 1,
  title: 'First approved post',
  description: 'Contribute an approved post to a discussion.',
  earnedAt: occurredAt,
  state: 'earned',
  requirements: [{ source: 'approved-post', count: 1, required: 1 }],
  profile: false,
  inbox: false,
  hidden: false,
  canShowProfile: true,
  canShowInbox: true,
  evidence: [{ source: 'approved-post', reference: 'owner-evidence-682', occurredAt }],
  corrections: [{ status: 'restored', reason: 'Reconciled the private source record.', occurredAt }],
};

test('the member can inspect evidence and correction history and choose each permitted display', () => {
  const html = renderToStaticMarkup(<AchievementsPage rows={[earned]} onSetVisibility={async () => {}} />);
  expect(html).toContain('Evidence and history');
  expect(html).toContain('owner-evidence-682');
  expect(html).toContain('Reconciled the private source record.');
  expect(html).toContain('Show on my profile');
  expect(html).toContain('Show in my inbox');
  expect(html).toContain(m.rwearned_search());
  expect(html).toContain(m.rwearned_current({ audience: m.settings_privacy_private() }));
  expect(html).toContain(m.rwearned_editable());
  expect(html.indexOf('Reconciled the private source record.')).toBeLessThan(html.indexOf('owner-evidence-682'));
  expect(html).not.toContain(m.rwearned_resume({ title: earned.title }));
});

test('a revoked private award retains its explanation with no display controls', () => {
  const html = renderToStaticMarkup(
    <AchievementsPage rows={[{ ...earned, state: 'revoked', hidden: true }]} onSetVisibility={async () => {}} />,
  );
  expect(html).toContain('Revoked');
  expect(html).toContain('Hidden');
  expect(html).toContain('owner-evidence-682');
  expect(html).not.toContain('Show on my profile');
  expect(html).not.toContain('Show in my inbox');
  expect(html).not.toContain(m.rwearned_editable());
  expect(html).not.toContain('data-award-display');
});

test('profile and notice render only their projection fields and leave empty surfaces absent', () => {
  for (const html of [
    renderToStaticMarkup(<ProfileAchievements badges={[earned]} />),
    renderToStaticMarkup(
      <AchievementUnlockNotices
        notices={[{ ...earned, id: 'notice-1', proofId: 'a'.repeat(64) }]}
        renderProofLink={({ title }) => <a href="/achievements">{title}</a>}
      />,
    ),
  ]) {
    expect(html).toContain('First approved post');
    expect(html).not.toContain('owner-evidence-682');
    expect(html).not.toContain('Reconciled the private source record.');
    expect(html).not.toContain('Show on my profile');
  }
  expect(renderToStaticMarkup(<ProfileAchievements badges={[]} />)).toBe('');
  expect(renderToStaticMarkup(<AchievementUnlockNotices notices={[]} renderProofLink={() => null} />)).toBe('');
});

test('member display choices are independent from historical evidence and follow current permissions', () => {
  const html = renderToStaticMarkup(
    <AchievementsPage
      rows={[{ ...earned, canShowProfile: false, profile: true, inbox: true }]}
      onSetVisibility={async () => {}}
    />,
  );
  expect(html).toContain('Display settings');
  expect(html).not.toContain('Show on my profile');
  expect(html).toContain('Show in my inbox');
  expect(html).toContain(m.rwearned_current({ audience: m.nav_inbox() }));
  expect(html.indexOf('Display settings')).toBeLessThan(html.indexOf('Evidence and history'));
  expect(html).not.toContain('href=');
  const hidden = renderToStaticMarkup(
    <AchievementsPage
      rows={[{ ...earned, hidden: true, profile: true, inbox: true }]}
      onSetVisibility={async () => {}}
    />,
  );
  expect(hidden).toContain('owner-evidence-682');
  expect(hidden).not.toContain('Display settings');
  expect(hidden).toContain(m.rwearned_current({ audience: m.settings_privacy_private() }));
  expect(hidden).not.toContain(m.rwearned_editable());
  expect(hidden).not.toContain('data-award-display');
});
