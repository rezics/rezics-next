import { afterAll, expect, mock, test } from 'bun:test';
import { fireEvent, getByLabelText, getByRole, queryByRole } from '@testing-library/dom';
import { act } from 'react';
import type { AchievementVersionComparison, AchievementVersionComparisonInput } from '../src/features/achievements';
import { installPostReadingDom } from './post-reading-dom';

const dom = installPostReadingDom();
afterAll(dom.restore);

const original: AchievementVersionComparison['from'] = {
  key: 'approved-posts',
  version: 1,
  title: 'Original definition',
  description: 'Publish an approved post.',
  state: 'retired',
  hidden: false,
  profileEligible: true,
  inboxEligible: true,
  approvedPosts: 1,
  adoptedCorrections: 0,
};

test('an operator sees only the current exact comparison and account preview stays separate', async () => {
  const host = document.createElement('div');
  document.body.append(host);
  let root: import('react-dom/client').Root | undefined;
  const stale = Promise.withResolvers<AchievementVersionComparison>();
  const current = Promise.withResolvers<AchievementVersionComparison>();
  const wrongIdentity = Promise.withResolvers<AchievementVersionComparison>();
  const onCompare = mock((input: AchievementVersionComparisonInput, _signal: AbortSignal) => {
    if (input.toVersion === '2') return stale.promise;
    if (input.toVersion === '3') return current.promise;
    return wrongIdentity.promise;
  });
  const onPreview = mock(async () => []);
  try {
    const [{ createRoot }, { AchievementOperatorPage }] = await Promise.all([
      import('react-dom/client'),
      import('../src/features/achievements/operator-page'),
    ]);
    const mount = createRoot(host);
    root = mount;
    await act(async () => {
      mount.render(
        <AchievementOperatorPage
          definitions={[original]}
          onCompare={onCompare}
          onPreview={onPreview}
          onPublish={async () => {}}
          onRetire={async () => {}}
          onCorrect={async () => {}}
        />,
      );
    });
    const comparison = getByRole(host, 'region', { name: 'Compare definition versions' });
    const button = getByRole<HTMLButtonElement>(comparison, 'button', { name: 'Compare' });
    const enter = (scope: HTMLElement, label: string, value: string) =>
      act(async () => {
        fireEvent.input(getByLabelText(scope, label), { target: { value } });
      });
    const compare = () => act(async () => button.click());

    await enter(host, 'Account ID for preview or correction', '019a0000-0000-7000-8000-000000000301');
    const preview = getByRole<HTMLButtonElement>(host, 'button', { name: 'Preview Original definition version 1' });
    expect(preview.disabled).toBe(false);
    await enter(comparison, 'Definition key', original.key);
    await enter(comparison, 'From version', '1');
    await enter(comparison, 'To version', '2');
    await compare();
    expect(onCompare.mock.calls[0]?.[0]).toEqual({ key: original.key, fromVersion: '1', toVersion: '2' });
    expect(getByRole(comparison, 'status').textContent).toBe('Comparing versions…');
    expect(button.disabled).toBe(true);

    await enter(comparison, 'To version', '3');
    expect(onCompare.mock.calls[0]?.[1].aborted).toBe(true);
    expect(queryByRole(comparison, 'status')).toBeNull();
    expect(button.disabled).toBe(false);
    await compare();
    expect(onCompare.mock.calls[1]?.[0]).toEqual({ key: original.key, fromVersion: '1', toVersion: '3' });
    await act(async () => {
      current.resolve({
        from: original,
        to: {
          ...original,
          version: 3,
          title: 'Current draft',
          state: 'draft',
          activeWindow: { startsOn: '2024-02-29', endsOn: '2024-03-01' },
        },
      });
    });
    expect(getByRole(comparison, 'status').textContent).toContain('Comparing version 1 with version 3');
    expect(comparison.textContent).toContain('Current draft');
    expect(comparison.textContent).toContain('First qualifying date (UTC)');
    expect(comparison.textContent).toContain('Last qualifying date (UTC)');
    expect(comparison.textContent).toContain('Any date');
    expect(comparison.textContent).toContain('2024-02-29');
    expect(comparison.textContent).toContain('2024-03-01');

    await act(async () => {
      stale.resolve({ from: original, to: { ...original, version: 2, title: 'Stale draft', state: 'draft' } });
    });
    expect(getByRole(comparison, 'status').textContent).toContain('Comparing version 1 with version 3');
    expect(comparison.textContent).toContain('Current draft');
    expect(comparison.textContent).not.toContain('Stale draft');

    await enter(comparison, 'To version', '4');
    expect(queryByRole(comparison, 'status')).toBeNull();
    await compare();
    await act(async () => {
      wrongIdentity.resolve({
        from: original,
        to: { ...original, key: 'another-definition', version: 4, title: 'Unrelated draft', state: 'draft' },
      });
    });
    expect(getByRole(comparison, 'alert').textContent).toContain('Couldn’t compare these versions.');
    expect(comparison.textContent).not.toContain('Unrelated draft');
    expect(onCompare).toHaveBeenCalledTimes(3);
    expect(onPreview).not.toHaveBeenCalled();
  } finally {
    if (root) await act(async () => root?.unmount());
    host.remove();
  }
});
