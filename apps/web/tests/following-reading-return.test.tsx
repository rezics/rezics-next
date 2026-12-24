import { expect, test } from 'bun:test';
import { deferred, follow, mountFollowing, page, realmId, spaceId } from './helpers/following-reading';
import { m } from '../src/paraglide/messages.js';
import {
  followingListHref,
  followingReturnFrontier,
  followingReturnLocationState,
} from '../src/library/following-reading/return-context';

const zone = { ...follow('zone'), destination: { kind: 'zone' as const, zoneId: spaceId } };

test.each(['subject', 'organization', 'zone', 'collection', 'realm_category'] as const)(
  'Back from a %s follows the same row through replacement of a filtered page',
  async (kind) => {
    const targetType = kind === 'organization' ? 'subject' : kind;
    const selected = kind === 'zone' ? zone : follow(targetType);
    if (kind === 'realm_category') selected.destination = { kind: 'realm_category', realmId, category: 'characters' };
    if (kind === 'organization') {
      selected.target = {
        id: spaceId,
        accountKind: 'organization',
        type: 'organization',
        types: ['organization'],
        label: 'Spring Press',
        cover: null,
      };
    }
    const cursor = 'private/current+';
    const address = followingListHref('en', cursor, kind)!;
    const h = await mountFollowing(page(selected));
    try {
      await h.settle(() => h.router.navigate({ to: '/library/following', search: { kind, cursor } }));
      h.window.history.replaceState({ retained: true }, '', address);
      const inspect = () =>
        h.host.querySelector<HTMLButtonElement>(`[data-follow-target="${spaceId}"] [data-following-inspect]`)!;
      const original = inspect();
      const link = h.host.querySelector<HTMLAnchorElement>(`[data-follow-target="${spaceId}"] a`)!;
      const { subjectHref } = await import('../src/subject/subject-href');
      const expected =
        targetType === 'subject'
          ? subjectHref({ id: spaceId, label: kind === 'organization' ? '' : 'subject title' }, 'en').href
          : kind === 'realm_category'
            ? `/en/realms/${realmId}?node=characters#realm-characters-heading`
            : `/en/${kind === 'zone' ? 'zones' : 'collections'}/${spaceId}`;
      expect(link.getAttribute('href')).toBe(expected);
      link.addEventListener('click', (event) => event.preventDefault(), { once: true });
      await h.settle(() => link.click());
      expect(h.window.history.state.followingReturn).toEqual({
        locale: 'en',
        subject: 'owner',
        kind,
        cursor,
        targetId: spaceId,
      });
      await h.settle(() => h.window.dispatchEvent(new h.window.Event('pagehide')));
      const show = new h.window.Event('pageshow');
      Object.defineProperty(show, 'persisted', { value: true });
      await h.settle(() => h.window.dispatchEvent(show));
      expect(h.window.document.activeElement).toBe(original);
      expect(h.host.querySelector('[data-follow-target] a')).toBeNull();
      expect(h.window.history.state).toEqual({ retained: true });
      await h.replace({ ...page(follow(targetType, realmId), selected), next: 'changed/next+' });
      expect(original.isConnected).toBe(false);
      expect(h.window.document.activeElement).toBe(inspect());
      expect(inspect().getAttribute('aria-expanded')).toBe('false');
      expect(h.window.location.pathname + h.window.location.search).toBe(address);
      expect(h.refreshes).toBe(1);
    } finally {
      await h.dispose();
    }
  },
);

test('moving focus to private counts cancels row focus while the returned page is refreshing', async () => {
  const h = await mountFollowing(page(zone));
  try {
    const frontier = followingReturnFrontier('en', 'owner', null, 'all', spaceId)!;
    h.window.history.replaceState(followingReturnLocationState(frontier), '', '/en/library/following');
    await h.settle(() => h.window.dispatchEvent(new h.window.Event('pagehide')));
    const show = new h.window.Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    await h.settle(() => h.window.dispatchEvent(show));
    expect(h.window.document.activeElement).toBe(h.host.querySelector('[data-following-inspect]'));
    const counts = h.host.querySelector<HTMLAnchorElement>('a[href="/en/library/follow-counts"]')!;
    counts.focus();
    expect(h.window.document.activeElement).toBe(counts);
    await h.replace({ ...page(zone), next: 'changed/next+' });
    expect(h.window.document.activeElement).not.toBe(h.host.querySelector('[data-following-inspect]'));
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await h.dispose();
  }
});

test('Zone continuation and return keep the kind and suspend opening until a fresh native page', async () => {
  const h = await mountFollowing({ ...page(zone), next: 'native/next+' });
  try {
    await h.settle(() =>
      h.router.navigate({ to: '/library/following', search: { kind: 'zone', cursor: 'native/current+' } }),
    );
    const kinds = h.host.querySelector(`nav[aria-label="${m.following_kind_label()}"]`)!;
    expect([...kinds.querySelectorAll('a[aria-current="page"]')].map((link) => link.textContent)).toEqual([
      m.following_kind_zone(),
    ]);
    expect(h.host.querySelector('a[href*="native%2Fnext"]')?.getAttribute('href')).toContain('kind=zone');
    expect(h.host.querySelector('h1')?.textContent).toBe(m.library_following_heading());
    expect(h.host.querySelector('footer a[href="/en/zones"]')?.textContent).toBe(m.library_browse());
    expect(h.host.querySelector('footer a[href="/en/my/zones/new"]')?.textContent).toBe(m.zones_owner_create());
    const trigger = await h.inspect(spaceId);
    const link = h.host.querySelector<HTMLAnchorElement>('[role="dialog"] a')!;
    expect(link.getAttribute('href')).toBe(`/en/zones/${spaceId}`);
    await h.settle(() => link.dispatchEvent(new h.window.MouseEvent('click', { bubbles: true, cancelable: true })));
    expect(h.window.history.state.followingReturn).toEqual({
      locale: 'en',
      subject: 'owner',
      cursor: 'native/current+',
      kind: 'zone',
      targetId: spaceId,
    });
    await h.settle(() => h.window.dispatchEvent(new h.window.Event('pagehide')));
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    expect(h.host.querySelector('[data-follow-target-type="zone"] a')).toBeNull();
    const show = new h.window.Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    await h.settle(() => h.window.dispatchEvent(show));
    expect(h.refreshes).toBe(1);
    expect(h.window.document.activeElement).toBe(trigger);
    expect(h.window.history.state.followingReturn).toBeUndefined();
    expect(h.host.querySelector('[data-follow-target-type="zone"] a')).toBeNull();
    await h.replace({ ...page(zone), next: 'native/next+' });
    expect(h.host.querySelector('[data-follow-target-type="zone"] a')?.getAttribute('href')).toBe(
      `/en/zones/${spaceId}`,
    );
  } finally {
    await h.dispose();
  }
});

test.each(['native replacement', 'locale', 'exposure', 'account'] as const)(
  'Zone inspection retires on %s',
  async (change) => {
    const h = await mountFollowing(page(zone));
    try {
      await h.inspect(spaceId);
      if (change === 'native replacement') await h.replace(page({ ...zone, destination: { kind: 'unavailable' } }));
      else if (change === 'exposure') await h.admit([]);
      else if (change === 'account') await h.account('other');
      else {
        h.setLocale('ja');
        await h.replace(page(zone));
      }
      expect(h.host.querySelector('[role="dialog"]')).toBeNull();
      if (change === 'native replacement')
        expect(h.host.querySelector('[data-follow-target-type="zone"] a')).toBeNull();
      if (change === 'locale')
        expect(h.host.querySelector('[data-follow-target-type="zone"] a')?.getAttribute('href')).toBe(
          `/ja/zones/${spaceId}`,
        );
    } finally {
      await h.dispose();
    }
  },
);

test('a fresh translated page restores the returned target by identity rather than English control text', async () => {
  const h = await mountFollowing(page(follow('subject')));
  try {
    const frontier = followingReturnFrontier('ja', 'owner', null, 'all', spaceId)!;
    await h.settle(() => {
      h.host.id = 'main-content';
      h.host.tabIndex = -1;
      h.host.focus();
      expect(h.window.document.activeElement).toBe(h.host);
      h.setLocale('ja');
      h.window.history.replaceState(followingReturnLocationState(frontier), '', '/ja/library/following');
    });
    await h.replace({ ...page(follow('subject')), next: 'translated/page+' });
    const trigger = h.host.querySelector<HTMLButtonElement>('button[data-following-inspect]')!;
    expect(trigger.getAttribute('aria-label')).toBe('subject title の詳細');
    expect(h.window.document.activeElement).toBe(trigger);
    expect(h.window.history.state.followingReturn).toBeUndefined();
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await h.dispose();
  }
});

test('keyboard close restores only the current trigger; ordinary links keep the localized destination and native continuation', async () => {
  const h = await mountFollowing({ ...page(follow('subject')), next: 'opaque/page+' });
  try {
    const { within } = await import('@testing-library/dom');
    const subject = h.host.querySelector<HTMLElement>('[data-follow-target-type="subject"]')!;
    const destination = within(subject).getByRole('link', { name: 'subject title' });
    expect(destination.getAttribute('href')).toContain(`/en/subjects/${spaceId}/`);
    destination.addEventListener('click', (event) => event.preventDefault(), { once: true });
    await h.settle(() =>
      destination.dispatchEvent(new h.window.MouseEvent('click', { button: 0, bubbles: true, cancelable: true })),
    );
    expect(h.window.history.state.followingReturn.kind).toBe('all');
    const trigger = await h.inspect(spaceId);
    expect(h.window.document.activeElement?.id).toBe('following-inspection-title');
    expect(h.host.querySelectorAll('[role="dialog"]')).toHaveLength(1);
    expect(h.host.querySelector('aside')?.nextElementSibling?.contains(trigger)).toBe(true);
    expect(h.host.querySelector('a[href="/en/library/follow-counts"]')).not.toBeNull();
    const link = h.host.querySelector<HTMLAnchorElement>('[role="dialog"] a')!;
    expect(link.getAttribute('href')).toContain('/en/subjects/');
    expect(link.target).toBe('');
    await h.settle(() =>
      h.host
        .querySelector('[role="dialog"]')!
        .dispatchEvent(new h.window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true })),
    );
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    expect(h.window.document.activeElement).toBe(trigger);
    const pagination = h.host.querySelector(`nav[aria-label="${m.library_following_heading()}"]`)!;
    expect(new URL(pagination.querySelector<HTMLAnchorElement>('a')!.href).searchParams.get('cursor')).toBe(
      'opaque/page+',
    );
    await h.inspect(spaceId);
    await h.settle(() => h.window.dispatchEvent(new h.window.Event('pagehide')));
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    const show = new h.window.Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    await h.settle(() => h.window.dispatchEvent(show));
    expect(h.refreshes).toBe(1);
    expect(h.window.document.activeElement).toBe(trigger);
    expect(h.host.textContent).toContain(m.following_reading_return_preparing());
    expect(h.host.querySelector('[data-follow-target-type="subject"] a')).toBeNull();
    await h.inspect(spaceId);
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    await h.replace({ ...page(follow('subject')), next: 'opaque/page+' });
    await h.inspect(spaceId);
    expect(h.host.querySelector('[role="dialog"] a')).not.toBeNull();
    await h.router.navigate({ to: '/library/following', search: { cursor: 'new-page' } });
    await h.settle();
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
  } finally {
    await h.dispose();
  }
});

test('clipboard refusal is honest and delayed success cannot restore feedback or focus after source replacement', async () => {
  const h = await mountFollowing(page(follow('subject')));
  try {
    const oldTrigger = await h.inspect(spaceId);
    const discloseReferences = () =>
      h.settle(() => h.host.querySelector<HTMLElement>('[role="dialog"] summary')!.click());
    await discloseReferences();
    const { within } = await import('@testing-library/dom');
    const copy = () =>
      within(within(h.host).getByRole('dialog')).getByRole('button', {
        name: m.following_reading_copy_reference({ label: m.following_reading_subject_id() }),
      });
    h.window.navigator.clipboard.writeText = async () => {
      throw new Error('clipboard denied');
    };
    await h.settle(() => copy().click());
    expect(h.host.textContent).toContain(m.following_reading_copy_failed());
    const pending = deferred<void>();
    h.window.navigator.clipboard.writeText = () => pending.promise;
    await h.settle(() => copy().click());
    await h.replace(page(follow('subject')));
    await h.settle(() => pending.resolve());
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    expect(h.host.textContent).not.toContain(m.following_reading_copied());
    expect(h.window.document.activeElement).not.toBe(oldTrigger);
    await h.inspect(spaceId);
    await discloseReferences();
    const accountCopy = deferred<void>();
    h.window.navigator.clipboard.writeText = () => accountCopy.promise;
    await h.settle(() => copy().click());
    await h.account('other');
    await h.settle(() => accountCopy.resolve());
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    expect(h.host.textContent).not.toContain(m.following_reading_copied());
  } finally {
    await h.dispose();
  }
});

test('supplied Realm membership navigation suspends the private journey until a fresh Following page returns', async () => {
  const supplied = {
    ...follow('realm', realmId),
    destination: { kind: 'realm' as const, realmId, address: 'quiet / reading' },
    actions: {
      status: 'available' as const,
      resourceType: 'community.realm' as const,
      resourceId: realmId,
      viewerActions: [{ action: 'realm:join', operations: ['realm.join', 'realm.leave'] }],
    },
  };
  const h = await mountFollowing(page(supplied), async (input) => ({
    ...input,
    result: {
      state: 'ready',
      realm: { title: 'Current', summary: '', address: 'quiet / reading', realmId },
    },
  }));
  try {
    await h.inspect(realmId);
    const { within } = await import('@testing-library/dom');
    const dialog = within(h.host).getByRole('dialog');
    const action = within(dialog).getByRole('link', { name: m.realm_membership_label() });
    expect(action.getAttribute('href')).toBe(`/en/realms/${realmId}`);
    expect(action.hasAttribute('target')).toBe(false);
    expect(action.dispatchEvent(new h.window.MouseEvent('click', { bubbles: true, cancelable: true }))).toBe(true);
    await h.settle(() => h.window.dispatchEvent(new h.window.Event('pagehide')));
    expect(h.host.querySelector('[role="dialog"]')).toBeNull();
    expect(h.host.querySelector('[data-follow-target-type="realm"] a')).toBeNull();
    const show = new h.window.Event('pageshow');
    Object.defineProperty(show, 'persisted', { value: true });
    await h.settle(() => h.window.dispatchEvent(show));
    expect(h.refreshes).toBe(1);
    expect(h.host.textContent).toContain(m.following_reading_return_preparing());
    await h.replace(page(supplied));
    await h.inspect(realmId);
    expect(h.host.querySelector('[role="dialog"] a')).not.toBeNull();
  } finally {
    await h.dispose();
  }
});
