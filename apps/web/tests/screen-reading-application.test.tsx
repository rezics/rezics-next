import { expect, mock, test } from 'bun:test';
import { act, createElement as h } from 'react';
import { SpoilerBlur as SharedSpoilerBlur } from '@rezics/ui/spoiler-blur';
import type { ScreenPageValueProps, ScreenSpoilerBlurProps } from '../src/features/catalogue/screen-reading-port';
import { ScreenReadingApplicationProvider } from '../src/features/catalogue/screen-reading-application';
import {
  screenEpisodeContinuationHref,
  screenEpisodeReturn,
  screenEpisodeSubjectHref,
  screenEpisodeWindowAddress,
} from '../src/features/catalogue/screen-episode-reader/navigation';
import { ScreenEpisodeList } from '../src/features/catalogue/screen-episode-reader/view';
import type { ScreenEpisodeEntry, ScreenEpisodeRead } from '../src/features/catalogue/screen-episode-reader/read';
import { m } from '../src/paraglide/messages.js';

mock.module('cloudflare:workers', () => ({ env: {} }));

const seriesId = '00000000-0000-4000-8000-000000000901';
const membershipId = '00000000-0000-4000-8000-000000000912';
const concealedMembershipId = '00000000-0000-4000-8000-000000000914';
const origin = {
  pathname: `/en/subjects/${seriesId}/the-observatory`,
  searchStr: '?screenCursor=page-two&realm=00000000-0000-4000-8000-000000000904',
};

function PageValue({ snak }: ScreenPageValueProps) {
  return <span data-page-value="">{String(snak.value.content ?? '')}</span>;
}

function SpoilerBlur({ label, hideLabel, ...props }: ScreenSpoilerBlurProps) {
  return <SharedSpoilerBlur label={label} hideLabel={hideLabel ?? label} {...props} />;
}

const port = {
  PageValue,
  SpoilerBlur,
  visitReturn: (value: unknown) => (typeof value === 'string' && value.startsWith('/') ? value : undefined),
  subjectHref: (subject: { id: string; label: string }, locale: string) => ({
    href: `/${locale}/subjects/${subject.id}/${subject.label.toLowerCase().replaceAll(' ', '-')}`,
  }),
};

function entry(id: string, label: string, reference: string, spoiled = false): ScreenEpisodeEntry {
  return {
    membershipId: id,
    holderId: id,
    parentId: seriesId,
    context: '00000000-0000-4000-8000-000000000906',
    id,
    type: 'schema:Episode',
    label,
    typeLabel: { text: 'Episode', lang: 'en' },
    statement: {
      id,
      rank: 'normal',
      property: { id: 'schema:isPartOf', data_type: 'wikibase-item' },
      value: { type: 'value', content: seriesId },
      qualifiers: spoiled
        ? [
            {
              property: { id: 'rezics:spoilerLevel', data_type: 'quantity' },
              value: { type: 'value', content: { amount: '+2', unit: '1' } },
            },
          ]
        : [],
      references: [
        {
          parts: [
            {
              property: { id: 'schema:url', data_type: 'url' },
              value: { type: 'value', content: reference },
            },
          ],
          hash: id,
        },
      ],
    },
  };
}

test('screen reading preserves bounded navigation and closes only the concealed episode’s sources', async () => {
  const windowAddress = screenEpisodeWindowAddress(origin);
  expect(windowAddress).toContain('screenCursor=page-two');
  expect(windowAddress).not.toContain('screenSelection=');
  expect(screenEpisodeContinuationHref(origin, 'next-window')).toContain('screenCursor=next-window');

  const listed = `${origin.pathname}${origin.searchStr}#screen-episode-list`;
  const via = `${listed.replace('#screen-episode-list', '')}&screenSelection=${membershipId}#screen-episode-entry-${membershipId}`;
  expect(screenEpisodeReturn(`?via=${encodeURIComponent(via)}`, 'en', port.visitReturn)).toEqual({
    href: via,
    membershipId,
  });
  expect(
    screenEpisodeSubjectHref(
      entry(membershipId, 'The Special', 'https://example.invalid/source'),
      'The Special',
      'en',
      origin,
      {
        subjectHref: port.subjectHref,
        visitReturn: port.visitReturn,
      },
    ),
  ).toContain('via=');

  const read: ScreenEpisodeRead = {
    ok: true,
    state: 'ready',
    entries: [
      entry(membershipId, 'The Special', 'https://example.invalid/source'),
      entry(concealedMembershipId, 'Concealed special', 'https://example.invalid/concealed', true),
    ],
    next: 'next-window',
  };
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.invalid' });
  const globals = {
    window,
    document: window.document,
    navigator: window.navigator,
    HTMLElement: window.HTMLElement,
    HTMLButtonElement: window.HTMLButtonElement,
    Element: window.Element,
    Node: window.Node,
    Document: window.Document,
    DocumentFragment: window.DocumentFragment,
    MutationObserver: window.MutationObserver,
    IS_REACT_ACT_ENVIRONMENT: true,
  };
  const previous = new Map<string, PropertyDescriptor | undefined>();
  for (const [key, value] of Object.entries(globals)) {
    previous.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value });
  }
  const { createRoot } = await import('react-dom/client');
  const host = document.body.appendChild(document.createElement('main'));
  const root = createRoot(host);
  try {
    await act(async () =>
      root.render(h(ScreenReadingApplicationProvider, { port }, h(ScreenEpisodeList, { locale: 'en', origin, read }))),
    );
    expect(host.querySelector('[data-page-value]')).toBeNull();
    expect(host.textContent).not.toContain('Concealed special');
    expect(host.innerHTML).not.toContain('https://example.invalid/concealed');
    expect([...host.querySelectorAll('a')].some((anchor) => anchor.href.includes('screenCursor=next-window'))).toBe(
      true,
    );

    const { within } = await import('@testing-library/dom');
    const screen = within(host);
    const button = (name: string) => screen.getByRole('button', { name });
    const click = (control: HTMLElement) => act(async () => control.click());
    const o = { locale: 'en' } as const;
    const sources = button(m.subject_sources({}, o));
    await click(sources);
    const inspect = button(m.screen_episode_reader_inspect({}, o));
    expect(inspect.getAttribute('aria-expanded')).toBe('false');
    await click(inspect);
    expect(inspect.getAttribute('aria-expanded')).toBe('true');
    expect([...host.querySelectorAll('[data-page-value]')].map((node) => node.textContent)).toEqual([
      'https://example.invalid/source',
    ]);
    expect(host.textContent).not.toContain('Concealed special');
    expect(host.innerHTML).not.toContain('https://example.invalid/concealed');
    await click(button(m.subject_spoiler_show({}, o)));
    await click(button(m.screen_episode_reader_inspect({}, o)));
    expect(host.textContent).toContain('https://example.invalid/concealed');
    await click(button(m.subject_spoiler_hide({}, o)));
    expect(host.innerHTML).not.toContain('https://example.invalid/concealed');
    expect(inspect.getAttribute('aria-expanded')).toBe('true');
    await click(button(m.subject_spoiler_show({}, o)));
    expect(host.innerHTML).not.toContain('https://example.invalid/concealed');
    await click(sources);
    await click(sources);
    expect(host.querySelector('[data-page-value]')).toBeNull();
  } finally {
    await act(async () => root.unmount());
    window.happyDOM.abort();
    for (const [key, descriptor] of previous) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
