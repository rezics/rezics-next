import { expect, test } from 'bun:test';
import { within } from '@testing-library/dom';
import { Window } from 'happy-dom';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  ProgressionEarnedSummary,
  type ProgressionEarnedSummaryData,
} from '../src/features/engagement/progression-earned-summary';

const progressed = {
  admission: 'admitted',
  progress: { level: 2, totalXp: 110, levelStartXp: 100, nextLevelXp: 250 },
  explanation: {
    kind: 'approved_opening_post',
    deltaXp: 100,
    source: { title: 'First reading thread', href: '/en/threads/first-reading-thread' },
  },
  achievement: { name: 'First contribution', status: 'complete' },
  testCredit: { status: 'pending' },
} as const satisfies ProgressionEarnedSummaryData;

function render(data: ProgressionEarnedSummaryData) {
  const window = new Window();
  window.document.body.innerHTML = renderToStaticMarkup(<ProgressionEarnedSummary data={data} />);
  return within(window.document.body as unknown as HTMLElement);
}

test('shows exact level progress and the source while only the unfinished reward is pending', () => {
  const view = render(progressed);
  expect(
    view.getByRole('region', { name: 'Contribution progress', description: 'Only you can see this summary.' }),
  ).toBeTruthy();
  const bar = view.getByRole('progressbar', { name: 'Progress to next level' });
  expect(bar.getAttribute('aria-valuemin')).toBe('100');
  expect(bar.getAttribute('aria-valuemax')).toBe('250');
  expect(bar.getAttribute('aria-valuenow')).toBe('110');
  expect(bar.getAttribute('aria-valuetext')).toBe('140 XP to level 3 at 250 XP');
  expect(view.getByText('Level 2')).toBeTruthy();
  expect(view.getByText('Opening post approved')).toBeTruthy();
  expect(view.getByText('+100 XP')).toBeTruthy();
  expect(view.getByRole('link', { name: 'First reading thread' }).getAttribute('href')).toBe(
    '/en/threads/first-reading-thread',
  );
  const rewards = within(view.getByRole('region', { name: 'Rewards' }));
  const [achievement, credit] = rewards.getAllByRole('listitem');
  const pendingReason =
    'Your original post is recorded. Refresh contribution progress to check for a confirmed reward result.';
  expect(within(achievement!).getByText('Unlocked')).toBeTruthy();
  expect(within(achievement!).queryByText(pendingReason)).toBeNull();
  expect(within(credit!).getByText('Pending')).toBeTruthy();
  expect(within(credit!).getByText(pendingReason)).toBeTruthy();
  expect(rewards.queryByText('Available to spend')).toBeNull();
});

test('shows exact issue and spendable amounts at maximum level when Economy supplies them', () => {
  const view = render({
    ...progressed,
    progress: { ...progressed.progress, nextLevelXp: null },
    testCredit: { status: 'complete', issued: '9007199254740993.05', available: '0.00' },
  });
  expect(view.getByText('Maximum level reached')).toBeTruthy();
  expect(view.queryByRole('progressbar')).toBeNull();
  expect(view.getByText('Issued')).toBeTruthy();
  expect(view.getByText('9007199254740993.05')).toBeTruthy();
  expect(view.getByText('0.00')).toBeTruthy();

  const issuedOnly = render({ ...progressed, testCredit: { status: 'complete', issued: '7.50' } });
  expect(issuedOnly.getByText('7.50')).toBeTruthy();
  expect(issuedOnly.queryByText('Available to spend')).toBeNull();
});

test('reads a correction without a hidden source and preserves independent final statuses', () => {
  const view = render({
    ...progressed,
    progress: { level: 1, totalXp: 10, levelStartXp: 0, nextLevelXp: 100 },
    explanation: { kind: 'source_correction', deltaXp: -100 },
    testCredit: { status: 'refused' },
  });
  expect(view.getByText('Level 1')).toBeTruthy();
  expect(view.getByText('Contribution corrected')).toBeTruthy();
  expect(view.getByText('-100 XP')).toBeTruthy();
  expect(view.queryByRole('link')).toBeNull();
  const [achievement, credit] = within(view.getByRole('region', { name: 'Rewards' })).getAllByRole('listitem');
  const refusedReason = 'This request was ineligible under the rules for this reward.';
  expect(within(achievement!).getByText('Unlocked')).toBeTruthy();
  expect(within(achievement!).queryByText(refusedReason)).toBeNull();
  expect(within(credit!).getByText('Not awarded')).toBeTruthy();
  expect(within(credit!).getByText(refusedReason)).toBeTruthy();
  expect(view.queryByText('Available to spend')).toBeNull();
});

test('closed admission renders none of the stale self data', () => {
  const closed = { ...progressed, admission: 'closed' } as const;
  expect(renderToStaticMarkup(<ProgressionEarnedSummary data={closed} />)).toBe('');
});
