import { NativeDisclosureSummary } from '@rezics/ui/native-disclosure';
import { expect, mock, test } from 'bun:test';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  RouterProvider,
} from '@tanstack/react-router';
import { createKernelClient } from '@rezics/client';
import * as start from '../.storybook/react-start';
import {
  RealmHomeActions,
  discussionStartReturn,
  realmDiscussionAccess,
  type RealmFollowSession,
} from '../src/community/realm-home-actions';
import { productLink, type ProductSite } from '../src/product-entry-navigation';
import type { NativeRealmHomeObservation } from '../src/community/realm-home-native';
import { RealmHomeDetails, RealmHomeHeader, RealmImageSources } from '../src/community/realm-home-header';
import type { RealmPresentationImage } from '../src/threads/board-community-source';
import type { RealmAppearanceSnapshot } from '../src/community/realm-presentation';
import {
  appearanceAddress,
  appearancePath,
  appearanceRecording,
  available,
  configured,
  image,
  bannerImage,
} from '../src/kernel/fake/community';
import { m } from '../src/paraglide/messages.js';
import { getLocale, setLocale } from '../src/paraglide/runtime.js';

mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
mock.module('cloudflare:workers', () => ({ env: {} }));
const { loadRealmPage } = await import('../src/community/realm-page-model');
const { Window } = await import('happy-dom');

const title = `A community for careful reading — ${'UnbrokenRealmTitle'.repeat(12)}`;
const description = `${'Read together and compare interpretations with care. '.repeat(20)}\n${'UnbrokenDescription'.repeat(24)}\nThe last supplied description sentence.`;
const otherDescription = `${'Another Realm has a different introduction. '.repeat(16)}\nA different Realm summary.`;
const rulesText = `${'Mark spoilers and respect other readers. '.repeat(28)}\n${'UnbrokenRule'.repeat(24)}\nThe last supplied rule sentence.`;
const avatar: RealmPresentationImage = {
  ...image,
  credit: {
    rightsHolder: `Avatar illustrator — ${'UnbrokenCredit'.repeat(14)}`,
    via: { name: 'Avatar original source', url: 'https://example.org/avatar' },
    license: 'CC0-1.0',
    obligations: [],
  },
};
const banner: RealmPresentationImage = {
  ...bannerImage,
  credit: {
    rightsHolder: `Banner photographer — ${'UnbrokenCredit'.repeat(14)}`,
    via: { name: 'Banner original source', url: 'https://example.org/banner' },
    license: 'CC-BY-SA-4.0',
    obligations: ['cc:Attribution', 'cc:ShareAlike'],
  },
};
type State =
  | 'available'
  | 'known-empty'
  | 'no-images'
  | 'optional-unavailable'
  | 'foreign-media'
  | 'different-description'
  | 'source-unavailable'
  | 'current-denied'
  | 'orphan-readable'
  | 'protected-denied'
  | 'removed';

async function load(state: State = 'available', suppliedDescription = description) {
  const fields: Pick<RealmAppearanceSnapshot, 'avatar' | 'banner' | 'rules'> =
    state === 'optional-unavailable'
      ? {
          avatar: { state: 'none', value: null },
          banner: { state: 'unavailable', value: null },
          rules: { state: 'unavailable', value: null },
        }
      : state === 'no-images'
        ? { avatar: configured.avatar, banner: configured.banner, rules: configured.rules }
        : {
            avatar: {
              state: 'available',
              value:
                state === 'foreign-media' ? { ...avatar, containerId: '01a1a100-0000-7000-8000-000000000003' } : avatar,
            },
            banner: { state: 'available', value: banner },
            rules: {
              state: 'available',
              value: { ...available.presentation.rules!, title: 'Reading room rules', summary: rulesText },
            },
          };
  const snapshot: RealmAppearanceSnapshot = {
    ...(state === 'no-images' ? configured : available),
    title,
    ...fields,
  };
  const calls: string[] = [];

  const client = createKernelClient('https://kernel.test', {
    fetch: Object.assign(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const request = new Request(input, init);
        const path = new URL(request.url).pathname;
        calls.push(`${request.method} ${path}`);
        expect(request.headers.get('authorization')).toBeNull();
        if (path.startsWith('/v1/realmAddresses/') && state === 'protected-denied')
          return Response.json({ code: 'not_found' }, { status: 404 });
        if (path.endsWith('/home') && (state === 'source-unavailable' || state === 'current-denied'))
          return Response.json({ code: 'unavailable' }, { status: state === 'current-denied' ? 403 : 503 });
        const response = await appearanceRecording(request, snapshot);
        if (!response) throw new Error(`Unexpected header enrichment: ${request.method} ${path}`);
        if (response.realm && typeof response.realm === 'object')
          response.realm = {
            ...response.realm,
            summary: suppliedDescription,
            ...(state === 'orphan-readable'
              ? {
                  ownershipState: 'orphaned',
                  orphanedAt: '2026-09-01T00:00:00.000Z',
                  claimEligibleAt: '2026-10-01T00:00:00.000Z',
                  governanceReadOnly: true,
                }
              : {}),
            ...(state === 'removed' ? { state: 'removed' } : {}),
          };
        if (response.presentation && typeof response.presentation === 'object')
          response.presentation = {
            ...response.presentation,
            ...(state === 'known-empty' ? { members: { state: 'current', count: 0, version: 'current' } } : {}),
            description: state === 'different-description' ? otherDescription : suppliedDescription,
          };
        return Response.json(response);
      },
      { preconnect: fetch.preconnect },
    ),
  });
  const page = await loadRealmPage(
    client,
    new Request(`https://site.test/en${appearancePath}`),
    {},
    { address: appearanceAddress },
    'anonymous',
  );
  return { page, calls };
}

const targetId = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
async function render(content: ReactNode, site?: ProductSite) {
  setLocale('en', { reload: false });
  const root = createRootRoute();
  const route = createRoute({ getParentRoute: () => root, path: '/realms/$id', component: () => content });
  const router = createRouter({
    routeTree: root.addChildren([route]),
    history: createMemoryHistory({ initialEntries: [`/realms/${targetId}`] }),
    rewrite: { output: ({ url }) => productLink(url, site) },
  });
  await router.load();
  const html = renderToStaticMarkup(createElement(RouterProvider, { router }));
  const window = new Window({ url: 'https://site.test/en/' });
  window.document.body.innerHTML = html;
  return { html, document: window.document as unknown as Document, close: () => window.happyDOM.abort() };
}

test('the discussion link follows current participation independently of membership and Join', async () => {
  function actions(
    session: RealmFollowSession,
    viewer: NativeRealmHomeObservation['viewer'],
    participate: NativeRealmHomeObservation['actions']['participate'],
    current = true,
  ) {
    const observation: NativeRealmHomeObservation = {
      viewer,
      actions: { participate, join: 'unavailable', leave: 'denied', manage: 'denied', claim: 'unavailable' },
    };
    return (
      <RealmHomeActions
        session={session}
        locale="en"
        returnTo={`/en/realms/${targetId}`}
        targetId={targetId}
        Follow={({ renderAction }) => renderAction?.({ following: false, entry: null }) ?? null}
        moreActions={() => null}
        atlasHome={current ? observation : null}
        discussion={realmDiscussionAccess(observation, () => current, session)}
      />
    );
  }

  const member = { state: 'member', membership: 'member' } as const;
  const visitor = { state: 'member', membership: 'none' } as const;
  const anonymous = { state: 'anonymous' } as const;
  const view = await render(
    <>
      <section>{actions('signed-in', member, 'admitted')}</section>
      <section>{actions('signed-in', visitor, 'admitted')}</section>
      <section>{actions('signed-out', anonymous, 'sign-in')}</section>
      <section>{actions('signed-in', visitor, 'denied')}</section>
      <section>{actions('signed-in', member, 'banned')}</section>
      <section>{actions('signed-in', member, 'unavailable')}</section>
      <section>{actions('signed-in', anonymous, 'sign-in')}</section>
      <section>{actions('signed-out', member, 'admitted')}</section>
      <section>{actions('unknown', anonymous, 'sign-in')}</section>
      <section>{actions('signed-in', member, 'admitted', false)}</section>
    </>,
  );
  try {
    const [joined, eligible, guest, ...withheld] = view.document.querySelectorAll('section');
    for (const section of [joined, eligible]) {
      const link = section!.querySelector('a')!;
      expect(link.textContent).toContain(m.board_start_thread());
      expect(link.getAttribute('href')).toBe(
        `/discussions/new/${targetId}?returnTo=${encodeURIComponent(`/en/realms/${targetId}`)}`,
      );
      expect(link.getAttribute('role')).not.toBe('button');
    }
    const atlasSelector = 'a[href*="/atlases"]';
    const atlas = new URL(joined!.querySelector<HTMLAnchorElement>(atlasSelector)!.href);
    expect(atlas.pathname).toBe('/en/atlases');
    expect(Object.fromEntries(atlas.searchParams)).toEqual({ scope: 'realm', realmId: targetId });
    // A visitor can start a discussion without being able to enter the Realm's Atlas directory.
    expect(eligible!.querySelector(atlasSelector)).toBeNull();
    expect(withheld.at(-1)!.querySelector(atlasSelector)).toBeNull();
    expect(guest!.querySelector('button')!.textContent).toContain(m.board_start_thread());
    expect(guest!.querySelector('a')).toBeNull();
    expect(withheld).toHaveLength(7);
    for (const section of withheld) expect(section.textContent).not.toContain(m.board_start_thread());
  } finally {
    await view.close();
  }
  const dedicated = await render(
    <>
      <section>{actions('signed-in', member, 'admitted')}</section>
      <section>{actions('signed-in', member, 'admitted', false)}</section>
    </>,
    { entry: { origin: 'https://site.test', mode: 'site', product: 'realms' }, website: 'https://www.example.test' },
  );
  try {
    const [joined, retired] = dedicated.document.querySelectorAll('section');
    expect(joined!.querySelector('a[href*="/search/realm-author"], a[href*="/atlases"]')).toBeNull();
    expect(joined!.textContent).toContain(m.library_subject_unavailable());
    expect(joined!.textContent).toContain(m.my_realms_contributions());
    expect(joined!.textContent).toContain(m.atlas_gallery_title());
    expect(retired!.textContent).not.toContain(m.my_realms_contributions());
    expect(retired!.textContent).not.toContain(m.atlas_gallery_title());
  } finally {
    await dedicated.close();
  }
});

test('a confirmed zero member count remains visible and About supplies both image sources once', async () => {
  const { page } = await load('known-empty');
  const view = await render(
    <>
      <RealmHomeHeader
        realm={page.realm}
        showDetails={false}
        renderName={(name) => <a href={appearancePath}>{name}</a>}
        about={<a href={`${appearancePath}?view=about`}>{m.realm_view_about()}</a>}
        participation={<button>{m.realm_join()}</button>}
      />
      <RealmHomeDetails realm={page.realm} about />
      <RealmImageSources realm={page.realm} />
    </>,
  );
  try {
    const header = view.document.querySelector('[data-slot="realm-home-presentation"]')!;
    expect(header.querySelector('h1 a')?.getAttribute('href')).toBe(appearancePath);
    const target = view.document.getElementById('realm-rules')!;
    expect(target.textContent).toBe(m.board_community_rules());
    expect(target.getAttribute('tabindex')).toBe('-1');
    expect(target.closest('section')?.querySelector('a')?.getAttribute('href')).toBe(
      `/${getLocale()}/posts/${available.presentation.rules!.postId}/revisions/${available.presentation.rules!.revisionId}`,
    );
    expect(header.querySelector('h1')?.textContent).toBe(title);
    expect(header.querySelector('[data-slot="avatar"]')).not.toBeNull();
    expect(
      header.querySelector('[data-slot="community-banner-image"], [data-slot="board-banner-fallback"]'),
    ).toBeNull();
    expect(header.querySelector('[data-slot="realm-home-participation"]')?.textContent).toBe(m.realm_join());
    expect(header.textContent).not.toContain(description);
    expect(header.textContent).toContain(m.board_community_members({ count: 0 }));
    expect(view.document.querySelectorAll('[data-slot="community-banner-image"]')).toHaveLength(1);
    for (const [image, label] of [
      [avatar, m.realm_appearance_icon()],
      [banner, m.realm_appearance_banner()],
    ] as const) {
      const credit = image.credit!;
      expect(header.textContent).not.toContain(credit.rightsHolder);
      const sources = view.document.querySelectorAll(`a[href="${credit.via.url}"]`);
      expect(sources).toHaveLength(1);
      const link = sources[0]!;
      expect(link.textContent).toBe(credit.via.name);
      expect(link.getAttribute('rel')).toBe('noopener noreferrer nofollow');
      const line = link.closest('[data-cover-credit]')!;
      expect(line.textContent).toContain(label);
      expect(line.textContent).toContain(credit.rightsHolder);
      expect(line.textContent).toContain(credit.license);
      expect(target.compareDocumentPosition(link) & 4).toBe(4);
    }
    expect(view.document.body.textContent).toContain(description);
  } finally {
    await view.close();
  }
});

test('same-Realm headers have independent associations and supplied children', async () => {
  const { page, calls } = await load();
  if (!page.realm) throw new Error('The recorded Realm is missing');
  const before = [...calls];
  const view = await render(
    <>
      <RealmHomeHeader
        realm={page.realm}
        participation={
          <details>
            <NativeDisclosureSummary>First supplied participation</NativeDisclosureSummary>
            <p>First local note</p>
          </details>
        }
      />
      <div dir="rtl">
        <RealmHomeHeader
          realm={page.realm}
          participation={
            <details>
              <NativeDisclosureSummary>Second supplied participation</NativeDisclosureSummary>
              <p>Second local note</p>
            </details>
          }
        />
      </div>
      <RealmHomeHeader realm={page.realm} />
    </>,
  );
  try {
    const headers = Array.from(view.document.querySelectorAll<HTMLElement>('[data-slot="realm-home-presentation"]'));
    expect(headers).toHaveLength(3);
    const ids: string[] = [];
    for (const header of headers) {
      const heading = header.querySelector('h1[id], h2[id]')!;
      const rules = header.querySelector('section')!;
      const rulesHeading = rules.querySelector('h2')!;
      expect(header.getAttribute('aria-labelledby')).toBe(heading.id);
      expect(rules.getAttribute('aria-labelledby')).toBe(rulesHeading.id);
      for (const element of [heading, rulesHeading]) {
        expect(element.id.length).toBeGreaterThan(0);
        expect(view.document.getElementById(element.id)).toBe(element);
        ids.push(element.id);
      }
      expect(heading.textContent).toBe(title);
      expect(heading.tagName).toBe('H1');
      const participation = header.querySelector('[data-slot="realm-home-participation"]');
      if (participation) expect(heading.compareDocumentPosition(participation) & 4).toBe(4);
      expect(header.querySelectorAll('h1')).toHaveLength(1);
      expect(header.querySelector('h1')?.textContent).toBe(title);
      expect(rulesHeading.textContent).toBe(m.board_community_rules());
      expect(Array.from(header.querySelectorAll('p')).some((p) => p.textContent === description)).toBe(true);
      for (const paragraph of rulesText.split('\n')) expect(rules.textContent).toContain(paragraph);
      expect(rules.textContent).toContain('Reading room rules');
      expect(rules.textContent).toContain('CC-BY-4.0');
      expect(header.textContent).not.toContain(m.board_community_members({ count: 0 }));
      const links = Array.from(header.querySelectorAll('a'));
      expect(links.find((link) => link.textContent === m.board_community_rules_revision())?.getAttribute('href')).toBe(
        `/${getLocale()}/posts/${available.presentation.rules!.postId}/revisions/${available.presentation.rules!.revisionId}`,
      );
      expect(header.textContent).not.toContain(avatar.credit!.rightsHolder);
      expect(header.textContent).not.toContain(banner.credit!.rightsHolder);
    }
    expect(new Set(ids).size).toBe(6);
    expect(headers[0]!.textContent).not.toContain(otherDescription);
    expect(headers[0]!.querySelector('h1 a')).toBeNull();
    expect(headers[1]!.querySelector('h1 a')).toBeNull();
    expect(headers[2]!.querySelector('h1 a')).toBeNull();
    expect(headers[0]!.textContent).toContain('First supplied participation');
    expect(headers[0]!.textContent).not.toContain('Second supplied participation');
    expect(headers[1]!.textContent).toContain('Second supplied participation');
    expect(headers[1]!.textContent).not.toContain('First supplied participation');
    expect(headers[2]!.querySelector('details')).toBeNull();
    expect(
      view.document.querySelector('[data-member-state], button, a[href*="/auth/"], a[href*="/access/"]'),
    ).toBeNull();
    expect(view.document.querySelector('a[href*="/manage"], a[href*="/realms/new"]')).toBeNull();
    expect(calls).toEqual(before);
    expect(calls).toEqual([`GET /v1/realmAddresses/${appearanceAddress}`, `GET /v1/realms/${available.realmId}/home`]);
    expect(calls.every((call) => call.startsWith('GET '))).toBe(true);
  } finally {
    await view.close();
  }
});

test('hidden presentation emits no identity, images, rules, credit or supplied child', async () => {
  const { page } = await load();
  const hidden = { ...page.realm, presentation: { state: 'hidden', value: null } as const };
  function MustNotMount() {
    throw new Error('A hidden participation child mounted');
  }
  expect(renderToStaticMarkup(<RealmHomeHeader realm={hidden} participation={<MustNotMount />} />)).toBe('');
  expect(renderToStaticMarkup(<RealmImageSources realm={hidden} />)).toBe('');
});

test('missing artwork and counts preserve the public Realm and its rules state', async () => {
  for (const state of ['no-images', 'optional-unavailable', 'foreign-media'] as const) {
    const { page, calls } = await load(state);
    if (!page.realm) throw new Error('An optional source failure hid the public Realm');
    expect(page.realm.presentation?.state).toBe(state === 'foreign-media' ? 'unavailable' : 'available');
    expect(renderToStaticMarkup(<RealmImageSources realm={page.realm} />)).toBe('');
    const before = [...calls];
    const view = await render(<RealmHomeHeader realm={page.realm} />);
    try {
      expect(view.document.querySelector('h1')?.textContent).toBe(title);
      expect(view.document.body.textContent).toContain(description);
      expect(view.document.body.textContent).not.toContain(otherDescription);
      expect(view.document.querySelector('[data-slot="community-members"]')).toBeNull();
      expect(view.html).not.toContain(m.board_community_members({ count: 0 }));
      expect(view.html).toContain(
        state === 'no-images' ? m.board_community_rules_none() : m.board_community_rules_unavailable(),
      );
      expect(view.document.querySelector('a[href*="/revisions/"], [data-slot="document-body"], button')).toBeNull();
      for (const absent of [
        image.id,
        bannerImage.id,
        'https://example.org/avatar',
        'https://example.org/banner',
        rulesText,
      ])
        expect(view.html).not.toContain(absent);
      expect(calls).toEqual(before);
    } finally {
      await view.close();
    }
  }
});

test('named visits reject lost access, removed Realms and unavailable Home without exposing a fallback', async () => {
  for (const state of ['current-denied', 'protected-denied'] as const)
    await expect(load(state)).rejects.toMatchObject({ isNotFound: true });
  await expect(load('different-description')).rejects.toThrow('Realm home source changed');
  await expect(load('removed')).rejects.toThrow('Realm home source changed');
  await expect(load('source-unavailable')).rejects.toThrow('Kernel community read failed');
});

test('a readable orphan retains public content and no inferred join, management or appearance authority', async () => {
  const { page, calls } = await load('orphan-readable');
  if (!page.realm) throw new Error('The readable orphan is missing');
  expect(page.realm.continuity?.governanceReadOnly).toBe(true);
  expect(page.realm.presentation?.state).toBe('available');
  const before = [...calls];
  const view = await render(<RealmHomeHeader realm={page.realm} />);
  try {
    expect(view.document.body.textContent).toContain(description);
    expect(view.document.body.textContent).toContain(rulesText.split('\n').at(-1)!);
    expect(
      view.document.querySelector('button, [data-member-state], a[href*="/auth/"], a[href*="/access/"]'),
    ).toBeNull();
    expect(view.document.querySelector('a[href*="/manage"], a[href*="/realms/new"]')).toBeNull();
    expect(calls).toEqual(before);
  } finally {
    await view.close();
  }
});

test('an authored empty description never falls back to a different Realm summary', async () => {
  const { page } = await load('available', '');
  if (!page.realm) throw new Error('The public Realm is missing');
  const view = await render(<RealmHomeHeader realm={{ ...page.realm, summary: 'A different fallback summary' }} />);
  try {
    expect(view.html).not.toContain('A different fallback summary');
  } finally {
    await view.close();
  }
});

test('a filtered Realm start keeps the localized ID and carries private cursors only for the signed-in visit', () => {
  const realm = '0192f3a0-6c1e-7b2a-9d4e-000000000001';
  const id = '0192f3a0-6c1e-7b2a-9d4e-000000000002';
  const origin = '/fr/realms/by-address/reading';
  const home = '/fr/realms/' + realm;
  const query = '?view=classification&source=managed&query=42%25_fix+%E7%94%B2&filters=' + id + '&sort=oldest';
  const at = origin + query + '&cursor=more';
  expect(discussionStartReturn(at, realm, 'fr', true)).toBe(home + query + '&cursor=more');
  expect(discussionStartReturn(at, realm, 'fr', false)).toBe(home + query);
  expect(discussionStartReturn(at + '&filters=' + id, realm, 'fr', true)).toBe(home);
  expect(discussionStartReturn(at + '&query=other', realm, 'fr', true)).toBe(home);
  const linked = '?view=classification&type=schema%3ABook&subject=' + id;
  expect(discussionStartReturn(origin + linked + '&threadCursor=next', realm, 'fr', false)).toBe(home + linked);
});
