import { expect, mock, test } from 'bun:test';
import { act } from 'react';
import type { CloudProps } from './cloud-props';
import type { CloudApi, ActivityItem } from '../shared/activity-cloud';
import { withDesktop } from './desktop-test';

test('global vote review keeps zero distinct from clearing, and queues only until a separate send', () =>
  withDesktop(async ({ root, button, click, input, text }) => {
    const { CloudPanel } = await import('./activity-cloud');
    const instance = { id: 'copy', kind: 'local' as const, name: 'Game', subjectId: 'subject' };
    const item: ActivityItem = {
      key: 'change',
      status: 'queued',
      subjectId: 'subject',
      instanceId: instance.id,
      reference: 'change',
      summary: 'Global rating · 7.5/10',
    };
    const api = {
      pendingActivity: mock<CloudApi['pendingActivity']>(async () => []),
      reviewActivity: mock<CloudApi['reviewActivity']>(async () => ({
        kind: 'rating',
        review: 'review',
        more: false,
        vote: { units: 0, revision: 2 },
      })),
      queueActivity: mock<CloudApi['queueActivity']>(async () => [item]),
      resolveActivity: mock<CloudApi['resolveActivity']>(async () => ({
        items: [{ ...item, status: 'conflict' }],
        changed: { review: 'review', refresh: true },
      })),
    };
    const props: CloudProps = {
      api: api as unknown as CloudProps['api'],
      instance,
      instances: [instance],
      accountId: 'owner',
      openGame() {},
      refresh() {},
    };
    await act(async () => root.render(<CloudPanel {...props} />));
    expect(api.reviewActivity).not.toHaveBeenCalled();
    await click('Global rating');
    expect(text()).toContain('Your rating is 0/10');
    expect(button('Queue vote removal')).toBeDefined();
    await input('global-rating', '7.5');
    await click('Queue rating');
    expect(api.queueActivity).toHaveBeenCalledWith('owner', 'review', { kind: 'rating', units: 15 });
    expect(api.resolveActivity).not.toHaveBeenCalled();
    api.reviewActivity.mockResolvedValueOnce({
      kind: 'rating',
      review: 'current',
      more: false,
      vote: { units: 16, revision: 3 },
    });
    await click('Send now');
    expect(api.resolveActivity).toHaveBeenCalledWith('owner', 'change', 'send');
    expect(api.reviewActivity).toHaveBeenCalledTimes(2);
    expect(api.reviewActivity).toHaveBeenLastCalledWith('owner', 'copy', 'subject', 'rating', {
      kind: 'refresh',
      review: 'review',
    });
    expect(text()).toContain('Your rating is 8/10');
    expect(text()).toContain('Review the current value');
    expect(button('Retry')).toBeUndefined();
    await act(async () => root.render(<CloudPanel {...props} accountId="another" />));
    expect(text()).not.toContain(item.summary);
    expect(api.pendingActivity).toHaveBeenLastCalledWith('another');
  }));
