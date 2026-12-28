import { expect, test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { validateFavoriteWrite, type FavoriteEntry } from '../src/favorites/contract';
import { FavoritesList } from '../src/favorites/list';
import { m } from '../src/paraglide/messages.js';

const entry: FavoriteEntry = {
  id: 'saved-1',
  audience: 'private',
  note: 'Compare editions at the next reading group.',
  addedAt: '2026-12-02T00:00:00Z',
  updatedAt: '2026-12-10T00:00:00Z',
  target: null,
};

function render(entries: FavoriteEntry[], { manual = false, edit = false, remove = false, loading = false } = {}) {
  return renderToStaticMarkup(
    <FavoritesList
      entries={entries}
      sort={manual ? 'manual' : 'newest'}
      canRemove={remove}
      canUpdate={edit}
      loading={loading}
      updating={false}
      failed={false}
      onSort={() => {}}
      onCommand={() => {}}
    />,
  );
}

test('removing a favorite requires a deliberate note observation and preserves its exact text', () => {
  const removal = {
    kind: 'remove',
    id: entry.id,
    subject: 'owner',
    csrfFingerprint: 'current',
    idempotencyKey: 'command',
  };
  expect(() => validateFavoriteWrite(removal)).toThrow();
  expect(() => validateFavoriteWrite({ ...removal, removeNote: true })).toThrow();
  for (const expectedNote of [null, '', '  Second edition\nChapter four  ']) {
    const request = { ...removal, expectedNote };
    expect(validateFavoriteWrite(request)).toEqual(request);
  }
});

test('a withheld favorite keeps the private note and groups only admitted management actions at rest', () => {
  const html = render([entry], { remove: true });
  expect(html).toContain(entry.note!);
  expect(html).toContain(m.favorites_content_unavailable());
  expect(html).toContain(m.saved_manage_audience());
  expect(html.match(/<li\b[\s\S]*?<\/li>/)?.[0]).not.toContain('href=');
  expect(html).not.toContain(m.favorites_edit_note());
  expect(html).toContain(m.library_copy_more_actions());
  expect(html).not.toContain(m.favorites_remove());
  expect(html).not.toContain(m.rw_personal_confirm());
  const editable = render([entry], { edit: true });
  expect(editable).toContain(entry.note!);
  expect(editable).not.toContain('<textarea');
  expect(editable).toContain(m.library_copy_more_actions());
  expect(editable).not.toContain(m.favorites_edit_note());
  expect(render([entry])).not.toContain(m.library_copy_more_actions());
  expect(editable).not.toContain(m.favorites_remove());
});

test('an unavailable save is identified by its own minute and a reference only when that minute ties', () => {
  const html = render(
    [
      { ...entry, id: 'save-a', note: null },
      { ...entry, id: 'save-b', note: null, addedAt: '2026-12-02T00:00:58Z' },
      { ...entry, id: 'save-c', note: null, addedAt: '2026-12-02T00:01:00Z' },
    ],
    { manual: true, remove: true },
  );
  const rows = html.match(/<li\b[\s\S]*?<\/li>/g)!;
  for (const [index, id] of ['save-a', 'save-b'].entries()) {
    const row = rows[index]!;
    expect(row.replace(/<[^>]*>/g, '')).toContain(id);
    expect(row.match(/aria-label="[^"]+"/g)?.some((label) => label.includes('UTC · ' + id))).toBe(true);
    expect(row).not.toContain('href=');
  }
  expect(rows[2]).toContain('UTC');
  expect(rows[2]).not.toContain('UTC · save-c');
});

test('date order groups by save day and a same-reader refresh retains the exact post link', () => {
  const entries = [
    {
      ...entry,
      id: 'saved-2',
      target: { title: 'Field notes', threadId: 'club', family: 'post' as const, id: 'reply' },
    },
    entry,
    { ...entry, id: 'saved-3', addedAt: '2026-12-01T23:59:59Z' },
  ];
  const html = render(entries, { loading: true });
  expect(html.match(/<h2\b/g)).toHaveLength(2);
  expect(html).toContain('?post=reply#post-reply');
  expect(html).not.toContain(m.favorites_empty());
  expect(render(entries, { manual: true })).not.toContain('<h2');
});

test('saved pages reopen through the correct resource owner without a thread address', () => {
  for (const [resourceKind, path] of [
    ['subject', '/subjects/work/'],
    ['zone', '/zones/work'],
    ['realm', '/realms/work'],
    ['collection', '/collections/work'],
    ['conversation', '/conversations/work'],
  ] as const) {
    const html = render([{ ...entry, target: { family: resourceKind, id: 'work', title: 'Field Notes' } }]);
    expect(html).toContain(path);
    expect(html).toContain('Field Notes');
    expect(html).not.toContain('/threads/');
  }
});
