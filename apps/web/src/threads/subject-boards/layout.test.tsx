import { afterAll, expect, test } from 'bun:test';
import { act, useState } from 'react';
import type { SubjectBoard } from '@rezics/document';
import { installPostReadingDom } from '../../../tests/post-reading-dom';

const dom = installPostReadingDom();
const { getByRole, fireEvent } = await import('@testing-library/dom');
const { mountAuthoringFixture, setAuthoringFixtureLocale } = await import('../../../tests/helpers/authoring-mount');
const { BoardLayout, createBoard } = await import('./layout');
const { readyToExport } = await import('./layout-png');
const { m } = await import('../../paraglide/messages.js');
afterAll(() => dom.restore());

test('a reader can see a tier arrangement made using only selection and keyboard commands', async () => {
  setAuthoringFixtureLocale('en');
  const initial: SubjectBoard = {
    ...createBoard('tier'),
    items: [
      { key: 'a', label: 'First', cell: -1 },
      { key: 'b', label: 'Second', cell: -1 },
    ],
  };
  let draft = initial;
  function Edit() {
    const [board, update] = useState(initial);
    return (
      <BoardLayout
        board={board}
        renderItem={(item) => item.label}
        onChange={(next) => {
          draft = next;
          update(next);
        }}
      />
    );
  }
  const fixture = await mountAuthoringFixture(<Edit />);
  try {
    const button = (name: string) => getByRole(fixture.host, 'button', { name });
    await act(async () => button(m.board_layout_all()).click());
    await act(async () => button(m.board_layout_place({ name: 'SS' })).click());
    const selected = button(m.board_layout_select({ cell: 'SS', number: 2, name: 'Second' }));
    await act(async () => {
      fireEvent.keyDown(selected, { key: 'ArrowUp', altKey: true });
    });
    await fixture.render(<BoardLayout board={draft} renderItem={(item) => item.label} />);
    const tier = getByRole(fixture.host, 'group', { name: 'SS' });
    expect(tier.textContent).toBe('SecondFirst');
    expect(fixture.host.querySelector('input,button')).toBeNull();
  } finally {
    await fixture.close();
  }
});

test('PNG export wakes only admitted lazy images and cancels pending reads when the visit ends', async () => {
  const root = document.body.appendChild(document.createElement('div'));
  const cover = root.appendChild(document.createElement('span'));
  cover.dataset.slot = 'cover';
  cover.dataset.state = 'loading';
  const image = cover.appendChild(document.createElement('picture')).appendChild(document.createElement('img'));
  image.loading = 'lazy';
  const withheld = cover.cloneNode(true) as HTMLElement;
  withheld.dataset.state = 'withheld';
  const unrevealed = withheld.querySelector('img')!;
  unrevealed.loading = 'lazy';
  root.appendChild(withheld);
  try {
    const controller = new AbortController();
    const ready = readyToExport(root, controller.signal);
    expect(image).toHaveProperty('loading', 'eager');
    expect(unrevealed.loading).toBe('lazy');
    cover.dataset.state = 'loaded';
    expect(await ready).toBe(true);
    cover.dataset.state = 'loading';
    const pending = readyToExport(root, controller.signal);
    controller.abort();
    expect(await pending).toBe(false);
  } finally {
    root.remove();
  }
});
