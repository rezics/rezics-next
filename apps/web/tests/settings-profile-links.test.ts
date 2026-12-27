import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { seriesHref, startSeriesHref } from '../src/knowledge/series/address';
import { newProfileLinks, profileLinkInput, showcaseTarget } from '../src/settings/profile-showcase';
import { linkFile, readLinkFile } from '../src/settings/profile-showcase-file';
import { ProfileLinks } from '../src/settings/profile-links';
import { ProfileEditor, profileFieldErrors, type ProfileAttempt } from '../src/settings/profile-write';
import type { ProfileValues } from '../src/settings/profile-model';
import { m } from '../src/paraglide/messages.js';
import { createBrowserSettingsAmbient } from '../src/settings/adapters/ambient';
import { performanceAmbientTree } from './performance-ambient';

const settingsAmbient = createBrowserSettingsAmbient();

const duplicate = { label: 'Notes', url: 'https://example.test/notes' };
const initial: ProfileValues = {
  accountId: '019a0000-0000-7000-8000-000000000001',
  kind: 'actor',
  displayName: 'Avery',
  biography: 'Keep this biography',
  avatar: null,
  links: Array.from({ length: 5 }, () => ({ ...duplicate })),
  publicViews: { posts: true, reviews: true, collections: true, realms: false },
};

test('five duplicate links remain separate named rows with visible labels and addressable validation fields', () => {
  const links = initial.links.map((link, index) => (index === 2 ? { ...link, url: 'http://example.test' } : link));
  const errors = profileFieldErrors({ ...initial, links });
  const html = renderToStaticMarkup(
    performanceAmbientTree(
      createElement(ProfileLinks, {
        links,
        disabled: false,
        onChange: () => {
          throw new Error('Rendering must not edit the draft');
        },
        ids: 'profile',
        errors,
        fieldError: (field) =>
          errors[field] ? createElement('p', { id: `profile-${field}-error` }, 'Use HTTPS') : null,
      }),
    ),
  );
  expect(html.match(/<fieldset\b/g)).toHaveLength(5);
  for (let index = 0; index < 5; index++) {
    expect(html).toContain(m.settings_profile_link_named_row({ number: index + 1, label: 'Notes' }));
    for (const field of ['label', 'url']) {
      expect(html).toContain(`id="profile-${field}-${index}"`);
      expect(html).toContain(`for="profile-${field}-${index}"`);
    }
    expect(html).toContain(`aria-labelledby="profile-link-row-${index}-remove profile-link-row-${index}"`);
  }
  expect(html).toContain('aria-invalid="true" aria-describedby="profile-url-2-error"');
  expect(html).toContain('id="profile-url-2-error"');
  expect(html).toContain('role="status" aria-live="polite" aria-atomic="true"');
});

test('editing and removing a middle duplicate preserves all other rows and the draft through late readback', async () => {
  let confirm: ((value: { ok: true; profile: ProfileValues }) => void) | undefined;
  const attempts: ProfileAttempt[] = [];
  let current = structuredClone(initial);
  const editor = new ProfileEditor(
    {
      ambient: settingsAmbient,
      read: async () => structuredClone(current),
      save: (attempt) => {
        attempts.push(attempt);
        return new Promise((resolve) => {
          confirm = resolve;
        });
      },
    },
    initial,
  );
  editor.edit({ displayName: 'Pending name' });
  const saving = editor.submit('profile');
  const links = editor
    .snapshot()
    .draft!.links.map((link, index) =>
      index === 2 ? { label: 'Edited middle', url: 'https://example.test/edited' } : link,
    );
  editor.edit({ links, biography: 'Unsaved biography' });
  editor.edit({ links: editor.snapshot().draft!.links.filter((_, index) => index !== 1) });
  const expected = [duplicate, links[2]!, duplicate, duplicate];
  expect(editor.snapshot().draft?.links).toEqual(expected);
  current = structuredClone(attempts[0]!.after);
  confirm!({ ok: true, profile: current });
  await saving;
  await editor.reload();
  expect(editor.snapshot().draft).toMatchObject({
    displayName: 'Pending name',
    biography: 'Unsaved biography',
    links: expected,
  });
  expect(editor.snapshot().phase).toBe('review');
  expect(attempts).toHaveLength(1);
  expect(attempts[0]?.patch).toEqual({ displayName: 'Pending name' });
  expect(editor.snapshot().draft?.links.every((link) => Object.keys(link).sort().join() === 'label,url')).toBe(true);
});

test('an unfinished link file stays with its account and cannot pass publication validation', async () => {
  const links = [{ label: 'Embargoed announcement', url: '' }];
  const file = new File([linkFile(initial.accountId, initial.links, links)], 'links.json');
  await expect(readLinkFile(file, 'another-reader')).rejects.toThrow();
  const restored = await readLinkFile(file, initial.accountId);
  expect(restored.links).toEqual(links);
  expect(restored.saved).toEqual(initial.links);
  expect(profileFieldErrors({ ...initial, links: restored.links })).toHaveProperty('url-0');
});

test('a profile keeps the reviewed notebook verbatim and cannot turn a start or reading position into a listing', () => {
  const origin = 'https://rezics.com';
  const id = (n: number) => '019a0000-0000-7000-8000-00000000000' + n;
  const requests = [1, 2].map((n) => ({
    locale: 'en',
    documentId: id(n),
    revisionId: id(n + 2),
    citation: { publicationId: id(n + 4), sha256: String(n).repeat(64) },
  }));
  const path = seriesHref('en', requests)!;
  const url = origin + path;
  expect(showcaseTarget(url, origin)).toEqual({ kind: 'series', id: path });
  expect(profileLinkInput(url, origin, 'fr')).toBe(url);
  for (const invalid of [
    origin + startSeriesHref('en', id(1), id(3), id(5)),
    url + '#note-2',
    url + '&notes=',
    url.replace('%2F', '%2f'),
    url.replace('/en/', '/fr/'),
    url.replace(id(2), id(1)),
    url.replace('%26publicationId', '%26blockId%3Dselected%26publicationId'),
  ])
    expect(showcaseTarget(invalid, origin)).toBe('invalid');

  // Moving a saved pair survives a withdrawal. Reusing it twice still requires a fresh check.
  const listed = { label: 'Course', url };
  const added = { ...listed };
  expect(newProfileLinks([duplicate, listed, added], [listed, duplicate])).toEqual([added]);
});
