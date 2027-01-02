import { pageButton } from './support/visited-page';
import { openResourceDetails, closeResourceDetails } from './support/resource-details';
import { installLayoutGlobals } from './support/dom-globals.ts';
import { expect, mock, test } from 'bun:test';
import { act, createElement } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as start from '../.storybook/react-start';
import {
  albumTrackExample,
  exampleAddress,
  exampleArtist,
  exampleRecording,
} from '../src/stories/subjects/music/album-track-examples';
import type { AlbumTrackTransport } from '../src/features/catalogue/album-track-reader/model';
mock.module('cloudflare:workers', () => ({ env: {} }));
mock.module('@tanstack/react-start', () => start);
mock.module('@tanstack/react-start/server', () => start);
const { AlbumTrackReader } = await import('../src/features/catalogue/album-track-reader/view');
const { m } = await import('../src/paraglide/messages.js');

async function ui() {
  const { Window } = await import('happy-dom');
  const window = new Window({ url: 'https://site.example/en/subjects/album/title' });
  const restoreDomGlobals = installLayoutGlobals(window, {
    HTMLButtonElement: window.HTMLButtonElement,
    NodeFilter: window.NodeFilter,
    ShadowRoot: window.ShadowRoot,
    KeyboardEvent: window.KeyboardEvent,
    PointerEvent: window.PointerEvent,
    CSS: window.CSS,
    Event: window.Event,
    MouseEvent: window.MouseEvent,
  });
  const { createRoot } = await import('react-dom/client');
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(['session'], { state: 'signed-out' });
  const render = async (props: Parameters<typeof AlbumTrackReader>[0]) => {
    await act(async () => {
      root.render(createElement(QueryClientProvider, { client }, createElement(AlbumTrackReader, props)));
    });
  };
  const click = async (label: string | HTMLButtonElement) => {
    const button =
      typeof label === 'string'
        ? Array.from(host.querySelectorAll('button')).find((node) => node.textContent === label)
        : label;
    if (!button) throw new Error(`Missing button: ${label}`);
    button.focus();
    await act(async () => {
      button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 }));
    });
  };
  const close = async () => {
    await act(async () => root.unmount());
    client.clear();
    host.remove();
    restoreDomGlobals();
    await window.happyDOM.close();
  };
  return { host, client, render, click, close };
}

test('native rows open one exact membership inspection and accepted navigation clears it', async () => {
  const mounted = await ui();
  try {
    const fixture = albumTrackExample('continuation-unavailable');
    const initial = await fixture.read();
    if (!initial.ok || !initial.stream) throw new Error('Expected admitted album contents');
    const addresses: unknown[] = [];
    const transport: AlbumTrackTransport = (address) => {
      addresses.push(address);
      return fixture.read(address);
    };
    await mounted.render({ ...exampleAddress, locale: 'en', source: {}, reader: null, transport, initial });
    expect(mounted.host.querySelector('h2')?.textContent).toBe(m.album_tracks_title());
    expect(mounted.host.textContent).toContain(initial.stream.label.text);
    expect(mounted.host.textContent).not.toContain(initial.stream.property);
    expect(mounted.host.querySelector('[data-slot="resource-details"]')?.getAttribute('data-details-label')).toBe(
      m.catalogue_technical_details(),
    );
    expect(mounted.host.textContent).toContain(initial.caughtUp ? m.album_tracks_current() : m.work_parts_pending());
    if (initial.count) {
      expect(mounted.host.querySelector('[data-slot="count"]')?.textContent).toBe(
        `${initial.count.value}${initial.count.exact ? '' : '+'}`,
      );
    }
    expect(Array.from(mounted.host.querySelectorAll('nav button')).map((button) => button.textContent)).toEqual(
      initial.streams.length > 1 ? initial.streams.map((stream) => stream.label.text || stream.property) : [],
    );
    const rowButtons = Array.from(
      mounted.host.querySelectorAll<HTMLButtonElement>('[data-slot="album-track-inspect"]'),
    );
    expect(rowButtons).toHaveLength(3);
    expect(
      Array.from(mounted.host.querySelectorAll('[data-slot="music-listing-position"]'), (node) =>
        node.textContent?.trim().slice(-1),
      ),
    ).toEqual(['2', '1', '1']);
    for (const [index, button] of rowButtons.entries()) {
      const row = initial.rows[index]!;
      expect(button.getAttribute('aria-label')).toContain(m.album_tracks_inspect());
      expect(button.getAttribute('aria-label')).toContain(row.summary!.label!.value);
      expect(button.closest('li')?.textContent).not.toContain(row.statementId);
    }
    expect(new Set(rowButtons.map((button) => button.getAttribute('aria-label'))).size).toBe(3);
    const firstTitle = rowButtons[0]?.closest('li')?.querySelector('a');
    expect(firstTitle?.target).toBe('');
    expect(firstTitle?.href).toContain(initial.rows[0]!.summary!.id);
    const repeated = initial.rows.filter((row) => row.summary?.id === exampleRecording);
    expect(repeated.length).toBe(2);
    const firstIndex = initial.rows.indexOf(repeated[0]!);
    const secondIndex = initial.rows.indexOf(repeated[1]!);
    const inspect = async (index: number) => {
      const button = rowButtons[index]!;
      button.focus();
      await act(async () => button.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 0 })));
      return button;
    };
    const firstOpener = await inspect(firstIndex);
    let inspection = mounted.host.querySelector<HTMLElement>('[data-slot="album-track-inspection"]')!;
    expect(inspection.closest('li')).toBe(firstOpener.closest('li'));
    expect(inspection.textContent).toContain('Disc 1');
    expect(inspection.querySelector(`a[href*="${exampleArtist}"]`)).toBeNull();
    expect(inspection.querySelector('[data-slot="resource-details"]')?.getAttribute('data-details-label')).toBe(
      m.catalogue_technical_details(),
    );
    expect(inspection.textContent).not.toContain(repeated[0]!.statementId);
    const details = await openResourceDetails(inspection, m.catalogue_technical_details());
    const address = (name: string) =>
      [...details.querySelectorAll('dt')]
        .find((node) => node.textContent === name)
        ?.nextElementSibling?.querySelector('button code')?.textContent;
    expect(address(m.work_parts_holder())).toBe(exampleRecording);
    expect(address(m.album_tracks_target())).toBe(exampleAddress.id);
    expect(address(m.album_tracks_membership())).toBe(repeated[0]!.statementId);
    await closeResourceDetails(details);
    expect(inspection.textContent).toContain('source:unknownPosition');
    expect(inspection.textContent).toContain('A-02?');
    const sourceGroup = Array.from(inspection.querySelectorAll('details')).find(
      (details) => details.querySelector('summary')?.textContent === m.sources_citations(),
    );
    expect(sourceGroup).not.toBeNull();
    expect(sourceGroup?.textContent).toContain('Unsupported calendar:');
    expect(sourceGroup?.textContent).not.toContain('source:unknownPosition');
    const target = inspection.querySelector<HTMLAnchorElement>(`a[href*="${exampleRecording}"]`)!;
    const destination = new URL(target.href);
    expect(destination.pathname).toBe(`/en/subjects/${exampleRecording}/harbour`);
    expect(destination.searchParams.get('context')).toBe(exampleAddress.context);
    expect(destination.searchParams.get('via')).toContain(repeated[0]!.statementId);
    expect(target.target).toBe('');
    const correction = inspection.querySelector<HTMLAnchorElement>('a[href*="/relation-edit"]')!;
    expect(new URL(correction.href).searchParams.get('via')).toContain(repeated[0]!.statementId);
    expect(correction.target).toBe('');
    await inspect(firstIndex);
    expect(mounted.host.querySelector('[data-slot="album-track-inspection"]')).toBeNull();
    expect(document.activeElement).toBe(firstOpener);
    const secondOpener = await inspect(secondIndex);
    inspection = mounted.host.querySelector<HTMLElement>('[data-slot="album-track-inspection"]')!;
    expect(inspection.closest('li')).toBe(secondOpener.closest('li'));
    expect(inspection.textContent).toContain('Disc 2');
    const artist = inspection.querySelector<HTMLAnchorElement>(`a[href*="${exampleArtist}"]`)!;
    expect(new URL(artist.href).pathname).toBe(`/en/subjects/${exampleArtist}/mara-lin`);
    expect(new URL(artist.href).searchParams.get('via')).toContain(repeated[1]!.statementId);
    expect(artist.target).toBe('');
    expect(addresses).toEqual([]);
    expect(inspection.querySelector('[data-slot="resource-details"]')?.getAttribute('data-details-label')).toBe(
      m.catalogue_technical_details(),
    );
    expect(inspection.textContent).not.toContain(repeated[1]!.statementId);
    expect(repeated[0]!.statementId).not.toBe(repeated[1]!.statementId);
    const selectedTarget = inspection.querySelector<HTMLAnchorElement>(`a[href*="${exampleRecording}"]`)!;
    expect(new URL(selectedTarget.href).searchParams.get('via')).toContain(repeated[1]!.statementId);
    await inspect(secondIndex);
    expect(document.activeElement).toBe(secondOpener);
    await mounted.click(pageButton(mounted.host, 'next')!);
    expect(mounted.host.textContent).toContain(m.album_tracks_next_unavailable());
    expect(mounted.host.querySelectorAll('[data-slot="album-track-row"]').length).toBe(3);
    fixture.recover();
    await mounted.click(m.album_tracks_retry());
    expect(addresses[1]).toEqual(addresses[0]);
    expect(mounted.host.querySelectorAll('[data-slot="album-track-row"]').length).toBe(1);
    expect(mounted.host.querySelector('[data-slot="album-track-inspection"]')).toBeNull();
    expect(mounted.host.textContent).toContain(m.album_tracks_complete());
    expect(document.activeElement?.textContent).toBe(m.album_tracks_title());
    expect(mounted.host.querySelectorAll('a')).toHaveLength(0);
    expect(addresses.length).toBe(2);
  } finally {
    await mounted.close();
  }
});

test('a missing or mismatched artist summary cannot supply a destination for the selected occurrence', async () => {
  for (const missing of [true, false]) {
    const mounted = await ui();
    try {
      const fixture = albumTrackExample();
      const related = fixture.first.members[2]!.related!;
      if (missing) delete related[exampleArtist];
      else related[exampleArtist]!.id = exampleRecording;
      const initial = await fixture.read();
      if (!initial.ok) throw new Error('Expected admitted album contents');
      await mounted.render({
        ...exampleAddress,
        locale: 'en',
        source: {},
        reader: null,
        transport: fixture.read,
        initial,
      });
      const button = mounted.host.querySelectorAll<HTMLButtonElement>('[data-slot="album-track-inspect"]')[2]!;
      await act(async () => button.click());
      const inspection = mounted.host.querySelector<HTMLElement>('[data-slot="album-track-inspection"]')!;
      expect(inspection.innerHTML).not.toContain(exampleArtist);
      expect(inspection.textContent).not.toContain('Mara Lin');
      expect(inspection.textContent).toContain(m.subject_value_unlabelled());
      expect(inspection.querySelector(`a[href*="${exampleRecording}"]`)).not.toBeNull();
    } finally {
      await mounted.close();
    }
  }
});

test('unsupported, empty and withheld album windows remain different states', async () => {
  for (const [scenario, expected] of [
    ['unconfigured', m.album_tracks_unconfigured()],
    ['empty', m.work_parts_empty()],
    ['withheld', m.album_tracks_withheld()],
  ] as const) {
    const mounted = await ui();
    try {
      const fixture = albumTrackExample(scenario);
      const initial = await fixture.read();
      await mounted.render({
        ...exampleAddress,
        locale: 'en',
        source: {},
        reader: null,
        transport: fixture.read,
        initial,
      });
      expect(mounted.host.textContent).toContain(expected);
      expect(mounted.host.querySelectorAll('[data-slot="album-track-row"]')).toHaveLength(0);
      expect(mounted.host.querySelectorAll('[data-slot="album-track-inspection"]')).toHaveLength(0);
      if (scenario === 'withheld') {
        expect(mounted.host.querySelector('a')?.textContent).toBe(m.album_tracks_subject_recovery());
        expect(
          Array.from(mounted.host.querySelectorAll('button')).some(
            (button) => button.textContent === m.work_parts_restart(),
          ),
        ).toBe(true);
      }
    } finally {
      await mounted.close();
    }
  }
});

test('a withheld album member has no inferred position, inspection, correction or destination', async () => {
  const mounted = await ui();
  try {
    const fixture = albumTrackExample();
    const withheld = fixture.first.members[0]!;
    withheld.summary = null;
    await mounted.render({
      ...exampleAddress,
      locale: 'en',
      source: {},
      reader: null,
      initial: await fixture.read(),
      transport: fixture.read,
    });
    const row = mounted.host.querySelector('[data-slot="album-track-row"]')!;
    expect(row.textContent).toContain(m.work_parts_unresolved());
    expect(row.querySelector('button, a, [data-slot="music-listing-position"]')).toBeNull();
    expect(row.outerHTML).not.toContain(withheld.id);
    expect(row.outerHTML).not.toContain(withheld.holder);
  } finally {
    await mounted.close();
  }
});
