import { describe, expect, test } from 'bun:test';
import type { ComponentProps } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { PageAuthor } from '../src/identity/read';
import { m } from '../src/paraglide/messages.js';
import { getLocale } from '../src/paraglide/runtime.js';
import { Byline, fullDateTime, timeText } from '../src/threads/byline';
import { renderedDocument } from './support/rendered-document';

const createdAt = '2026-11-02T11:00:00.000Z';
const revisedAt = '2026-11-02T11:30:00.000Z';
const now = '2026-11-02T12:00:00.000Z';
const carol = {
  id: '01a17a3a-20f5-72aa-9f14-f4cc56678188',
  kind: 'actor',
  state: 'active',
  displayName: 'Carol',
  handle: 'carol',
  automated: false,
  operatorId: null,
} satisfies PageAuthor;
const poison = {
  displayName: 'POISONED PRIVATE NAME',
  handle: 'poisoned-private-handle',
  avatarUrl: 'https://poisoned-private-image.invalid/avatar',
  avatar: {
    media: 'poisoned-private-image',
    width: 48,
    height: 48,
    variants: [{ format: 'webp' as const, width: 48 }],
    placeholder: { color: '#123456', thumbhash: 'poisoned-private-placeholder' },
    focalPoint: null,
    credit: null,
  },
  automated: true,
  operatorId: 'poisoned-private-operator',
};

function render(props: Partial<ComponentProps<typeof Byline>> = {}) {
  const html = renderToStaticMarkup(<Byline author={carol} createdAt={createdAt} now={now} {...props} />);
  return { html, body: renderedDocument(html).body };
}

describe('Complete readable author bylines', () => {
  test('byline initials respect the visible name and script', () => {
    for (const [displayName, expected] of [
      ['Alice Brown', 'AB'],
      ['alice', 'A'],
      ['élodie', 'É'],
      ['陈丹尼', '陈'],
      ['김민지', '김'],
      ['Daniel Chen 陈丹尼', 'DC'],
      ['Daniel 陈丹尼', 'D'],
      ['Lin·Mei', 'LM'],
      ['  ', 'C'],
      ['@@', '?'],
      ['42', '4'],
    ] as const) {
      const { body } = render({ author: { ...carol, displayName } });
      expect(body.querySelector('a [data-slot="avatar-fallback"]')?.textContent).toBe(expected);
    }
  });

  test('long admitted names and handles link to the correct localized profile', () => {
    const displayName = `Readers 共讀 العربية ${'UnbrokenSuppliedName'.repeat(6)} <ordinary text>`;
    const handle = `carol_${'x'.repeat(58)}`;
    for (const locale of ['en', 'ja', 'fr'] as const) {
      for (const name of [displayName, null]) {
        const { body } = render({ locale, author: { ...carol, displayName: name, handle } });
        const links = [...body.querySelectorAll('a')];
        expect(links).toHaveLength(1);
        expect(links[0]!.getAttribute('href')).toBe(`/${locale}/@${encodeURIComponent(handle)}`);
        expect(links[0]!.textContent).toContain(name ?? `@${handle}`);
        if (name) expect(links[0]!.textContent).not.toContain(`@${handle}`);
        expect(links[0]!.querySelector('[data-slot="avatar"][aria-hidden="true"]')).not.toBeNull();
        expect(body.querySelector('ordinary, a a, button, [tabindex]')).toBeNull();
      }
    }
  });

  test('only another public author with the same name brings the handle into the byline', () => {
    const other = { ...carol, id: '01a17a3a-20f5-72aa-9f14-f4cc56678189', handle: 'carol_west' };
    const peers = { [carol.id]: carol, [other.id]: other };
    for (const author of [carol, other]) {
      const link = render({ author, peers }).body.querySelector('a')!;
      expect(link.textContent).toContain(`@${author.handle}`);
      expect(link.getAttribute('href')).toBe(`/${getLocale()}/@${author.handle}`);
    }
    const deleted = { ...other, state: 'deleted' } as unknown as PageAuthor;
    expect(render({ peers: { ...peers, [other.id]: deleted } }).body.textContent).not.toContain('@carol');
  });

  test('a missing or malformed handle cannot manufacture a profile link', () => {
    const displayName = 'A supplied name without a handle 共讀 العربية';
    for (const handle of [null, 'carol/+雪?=', 'x'.repeat(65)]) {
      const { body } = render({ author: { ...carol, displayName, handle } });
      expect(body.textContent).toContain(displayName);
      expect(body.querySelector('a')).toBeNull();
    }
  });

  test('deleted people, deleted organizations and unknown automated identities reveal no poisoned fields or titles', () => {
    const cases = [
      { author: undefined, label: m.thread_author_unknown() },
      {
        author: { ...carol, ...poison, displayName: null, handle: null },
        label: m.thread_author_unknown(),
      },
      ...(['actor', 'organization'] as const).map((kind) => ({
        author: { ...carol, ...poison, state: 'deleted', kind } as unknown as PageAuthor,
        label: kind === 'organization' ? m.thread_author_deleted_organization() : m.thread_author_deleted(),
      })),
    ];
    for (const { author, label } of cases) {
      const { body, html } = render({ author });
      expect(body.textContent).toContain(label);
      expect(body.querySelector('a, img, [title]:not(time)')).toBeNull();
      expect(body.querySelector('[data-slot="avatar-fallback"] svg')).not.toBeNull();
      for (const fragment of [
        poison.displayName,
        poison.handle,
        poison.avatarUrl,
        poison.avatar.media,
        poison.avatar.placeholder.thumbhash,
        poison.operatorId,
      ])
        expect(html).not.toContain(fragment);
      expect(body.querySelector('time')?.getAttribute('datetime')).toBe(createdAt);
    }
  });

  test('public automation retains admitted identity while operator data remains absent', () => {
    const { body, html } = render({ author: { ...carol, automated: true, operatorId: poison.operatorId } });
    expect(body.querySelector('a')?.textContent).toContain('Carol');
    expect(body.textContent).toContain(m.home_card_automated());
    expect(body.querySelector('a')?.getAttribute('href')).toBe(`/${getLocale()}/@carol`);
    expect(html).not.toContain(poison.operatorId);
  });

  test('the caller can suppress all author presentation while retaining exact metadata and children', () => {
    const { body, html } = render({
      author: { ...carol, ...poison },
      showAuthor: false,
      children: (
        <time dateTime={revisedAt} title="Supplied full edit time">
          Supplied edit label
        </time>
      ),
    });
    expect(body.querySelector('a, img, [data-slot="avatar"], [title]:not(time)')).toBeNull();
    for (const fragment of [poison.displayName, poison.handle, poison.avatar.media, poison.operatorId])
      expect(html).not.toContain(fragment);
    expect([...body.querySelectorAll('time')].map((time) => time.getAttribute('datetime'))).toEqual([
      createdAt,
      revisedAt,
    ]);
    expect(body.querySelectorAll('time')[1]!.getAttribute('title')).toBe('Supplied full edit time');
    expect(body.textContent).toContain('Supplied edit label');
  });

  test('avatar fallbacks are decorative and edit times only appear for later revisions', () => {
    for (const revision of [null, '2026-11-02T10:00:00.000Z', createdAt, revisedAt]) {
      const { body } = render({ revisedAt: revision });
      expect(body.querySelector('[data-slot="avatar"]')?.getAttribute('aria-hidden')).toBe('true');
      const times = Array.from(body.querySelectorAll('time'), (node) => node.dateTime);
      expect(times).toEqual(revision === revisedAt ? [createdAt, revisedAt] : [createdAt]);
    }
  });

  test('relative, full and older dates keep the native rounding, seven-day boundary and UTC formatting', () => {
    for (const locale of ['en', 'ja', 'fr'] as const) {
      for (const [date, unit, value] of [
        ['2026-11-02T11:59:45.000Z', 'second', -15],
        ['2026-11-02T11:30:00.000Z', 'minute', -30],
        [createdAt, 'hour', -1],
        ['2026-10-26T12:00:00.000Z', 'day', -7],
        ['2026-11-03T12:00:00.000Z', 'day', 1],
      ] as const) {
        expect(timeText(date, now, locale)).toBe(
          new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(value, unit),
        );
      }
      const older = '2026-10-26T11:59:59.999Z';
      const { body } = render({ locale, createdAt: older });
      const date = body.querySelector('time')!;
      expect(date.textContent).toBe(
        new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(older)),
      );
      const full = new Intl.DateTimeFormat(locale, {
        dateStyle: 'full',
        timeStyle: 'long',
        timeZone: 'UTC',
      }).format(new Date(older));
      expect(date.getAttribute('datetime')).toBe(older);
      expect(date.getAttribute('title')).toBe(full);
      expect(fullDateTime(older, locale)).toBe(full);
    }
  });
});
