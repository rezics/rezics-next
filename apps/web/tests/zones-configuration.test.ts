import { expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { platformRegistry, UI_LOCALES, walkStructuralContent } from '@rezics/composition';
import { fromComposition, toComposition } from '../src/features/pages/editor-config';
import { editPageText, isSimpleSite } from '../src/features/zones/editor/simple-page';
import { copyStarter } from '../src/features/zones/manage/starters';
import { zoneEditorFixture } from '../src/stories/zones/owner-workspace/zone-editor-fixture';
import {
  configurationErrors,
  readerHref,
  savedReaderHref,
  ZoneEditorSession,
  type ZoneConfigureInput,
} from '../src/features/zones/editor/model';
import { canCheckGuide, retargetLink, reviewGuide } from '../src/features/zones/editor/guide-links';
import { pageLinksForSave, pagePaths, renamePage } from '../src/features/zones/editor/page-paths';
import { previewSources } from '../src/features/zones/editor/preview-sources';
import { EditorFailure, EditorLoading, ZoneConfigurationEditor } from '../src/features/zones/editor/view';
import { m } from '../src/paraglide/messages.js';

const guideConfiguration = () => ({ ...copyStarter('guide')!, primaryLanguage: 'en' as const });

function draft(session: ZoneEditorSession): ZoneConfigureInput {
  const value = session.snapshot().draft;
  if (!value) throw new Error('Expected a loaded draft');
  return structuredClone(value);
}

test('retry resumes only the saved preview that returned a preparation cursor', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  fixture.mode.previewStatus = 202;
  await session.preview('');
  fixture.mode.previewStatus = 200;
  await session.preview('');
  expect(session.snapshot().preview?.kind).toBe('ready');
  await session.preview('');
  const cursors = fixture.calls
    .map(({ url }) => new URL(url))
    .filter((url) => url.pathname.endsWith(':readPage'))
    .map((url) => url.searchParams.get('cursor'));
  expect(cursors).toEqual([null, 'opaque-continuation', null]);
});

test('plain pages defer choices and expanding settings keeps unsaved text before adding other layouts', async () => {
  const fixture = zoneEditorFixture();
  const local = new ZoneEditorSession(fixture.transport, fixture.initial);
  const empty = draft(local);
  empty.configuration.pages[0]!.document.content = [];
  local.edit(empty);
  await local.save();
  const site = new ZoneEditorSession(fixture.transport, await fixture.transport.load());
  expect(site.snapshot().loaded.options.scopes.kind).toBe('deferred');
  expect(fixture.calls.some((call) => new URL(call.url).pathname === '/v1/collections')).toBe(false);

  const written = draft(site);
  written.configuration.pages[0]!.document.content = [{ type: 'Text', props: { id: 'welcome', text: 'At ten.' } }];
  site.edit(written);
  await site.refresh(true);
  expect(site.snapshot().loaded.options.collections.kind).toBe('ready');
  expect(site.snapshot().draft).toEqual(written);
  expect(site.dirty()).toBe(true);
  written.configuration.pages.push({
    id: crypto.randomUUID(),
    route: 'guide',
    document: {
      root: { props: {} },
      content: [{ type: 'Text', props: { id: 'guide', text: { en: 'Guide', ja: '案内' } } }],
    },
  });
  site.edit(written);
  await site.save();
  expect((await fixture.transport.load()).options.scopes.kind).toBe('ready');
});

test('two independent guide drafts retain translations and keep each local continuation on its own site', () => {
  const first = guideConfiguration();
  const second = guideConfiguration();
  const home = first.pages[0]!;
  const saved = zoneEditorFixture().current();
  saved.configuration = second;
  home.document = editPageText(home.document, 'Text', '歩く順番', 'ja');
  home.document = editPageText(home.document, 'Text', 'Walking order', 'en');
  home.document = editPageText(home.document, 'Text', '', 'en');
  expect(home.document.content[0]!.props.text).toEqual({ ja: '歩く順番' });
  expect(isSimpleSite({ configuration: first, mounts: [] })).toBe(true);
  expect(isSimpleSite({ configuration: first, mounts: [crypto.randomUUID()] })).toBe(false);
  expect(configurationErrors({ configuration: first, mounts: [] }, new Set())).toEqual([]);

  const draft = structuredClone({ configuration: saved.configuration, mounts: [] });
  const guide = draft.configuration.pages[1]!;
  draft.configuration.pages[1] = renamePage(guide, second.pages[1], 'games');
  const renamed = pageLinksForSave(saved, draft);
  expect(renamed.configuration.pages[0]!.document.content.map((block) => block.props.moreRoute)).toEqual(['games']);
  expect(isSimpleSite(renamed)).toBe(true);
  expect(home.document.content[1]!.props.moreRoute).toBe('guide');
  expect(first.pages[1]!.route).toBe('guide');
  expect(second.pages[0]!.document.content).toHaveLength(1);
});

test('the block editor keeps original text untagged until its author assigns a language, even in slots', () => {
  const original = editPageText({ root: { props: {} }, content: [] }, 'Text', '順番');
  original.content.push({
    type: 'Stack',
    props: {
      id: 'stack',
      gap: 'md',
      children: [{ type: 'Heading', props: { id: 'heading', level: 2, text: 'Recipes' } }],
    },
  });
  const heading = (content: unknown) =>
    [...walkStructuralContent(platformRegistry, content)].find(({ type }) => type === 'Heading')!.props;
  const data = fromComposition(original, platformRegistry, 'zone');
  const body = data.content[0]!.props;
  expect(body.text).toBe('順番');
  expect(heading(data.content).text).toBe('Recipes');
  expect(toComposition(data)).toEqual(original);
  body.text = { ja: body.text, en: 'Order' };
  heading(data.content).text = { en: 'Recipes' };
  const translated = toComposition(data);
  expect(translated.content[0]!.props.text).toEqual({ ja: '順番', en: 'Order' });
  expect(heading(translated.content).text).toEqual({ en: 'Recipes' });
  expect(toComposition(fromComposition(translated, platformRegistry, 'zone'))).toEqual(translated);
  body.text = { en: 'Order' };
  expect(toComposition(data).content[0]!.props.text).toEqual({ en: 'Order' });
});

test('guest checks follow the saved page through editing and end at the next revision', async () => {
  const fixture = zoneEditorFixture('public');
  let guest: 'missing' | 'unconfirmed' | 'open' = 'missing';
  const session = new ZoneEditorSession(
    {
      ...fixture.transport,
      preview: async (route) => ({ ...(await fixture.transport.preview(route)), guest }),
    },
    fixture.initial,
  );
  const markup = () => renderToStaticMarkup(createElement(ZoneConfigurationEditor, { session, locale: 'en' }));
  expect(markup()).not.toContain(m.zone_guide_copy_public());
  await session.preview('');
  const changed = draft(session);
  changed.configuration.labels.en = 'A local edit';
  session.edit(changed);
  session.clearPreview();
  expect(markup()).toContain(m.zone_editor_guest_missing());
  expect(markup()).not.toContain(m.zone_guide_copy_public());
  await session.save();
  expect(markup()).not.toContain(m.zone_editor_guest_missing());
  guest = 'unconfirmed';
  await session.preview('');
  expect(markup()).not.toContain(m.zone_guide_copy_public());
  guest = 'open';
  await session.preview('');
  expect(markup()).toContain(m.zone_guide_copy_public());
  await session.changeLifecycle('delete');
  expect(markup()).not.toContain('target="_blank"');
  expect(markup()).not.toContain(m.zone_editor_current_visibility({ visibility: m.zones_owner_public() }));
  expect(markup()).not.toContain(m.zone_guide_copy_public());
  fixture.mode.configure = false;
  await session.changeLifecycle('restore');
  expect(session.snapshot().loaded.permissions.configure).toBe(false);
  expect(markup()).not.toContain(m.zone_guide_copy_public());
});

test('a stopped guide check cannot authorize copying or finish a later pass over the same page', async () => {
  const fixture = zoneEditorFixture('unlisted');
  const author = new ZoneEditorSession(fixture.transport, fixture.initial);
  author.edit({ configuration: guideConfiguration(), mounts: [] });
  await author.save();
  const first = Promise.withResolvers<void>();
  const second = Promise.withResolvers<void>();
  const visits: string[] = [];
  const session = new ZoneEditorSession(
    {
      ...fixture.transport,
      preview: async (route) => {
        const visit = visits.push(route);
        if (visit === 1) await first.promise;
        if (visit === 2) await second.promise;
        if (route === 'guide') fixture.externalChange();
        const response = await fixture.transport.preview(route);
        return { ...response, guest: 'open' as const };
      },
    },
    await fixture.transport.load(),
  );
  const stopped = session.checkGuide();
  session.stopGuideCheck();
  const retry = session.checkGuide();
  first.resolve();
  await stopped;
  expect(visits).toEqual(['', '']);
  expect(session.snapshot().busy).toBe(true);
  expect(session.snapshot().guestChecks.size).toBe(0);
  second.resolve();
  await retry;
  expect(visits).toEqual(['', '', 'guide']);
  expect(session.snapshot().preview).toEqual({ kind: 'changed' });
  expect(session.snapshot().guestChecks.size).toBe(0);
  expect(session.snapshot().busy).toBe(false);
});

test('renaming preserves only saved paths and updates exact local references when an old path is removed', () => {
  const saved = zoneEditorFixture().current();
  const guide = {
    id: crypto.randomUUID(),
    route: 'guide',
    aliases: ['tips', 'read'],
    document: { root: { props: {} }, content: [] },
  };
  saved.configuration.pages.push(guide);
  const draft = structuredClone({ configuration: saved.configuration, mounts: [] });
  const renamed = renamePage(renamePage(guide, guide, 'gu'), guide, 'guide/start');
  expect(renamed.aliases).toEqual(['tips', 'read', 'guide']);
  expect(renamePage(renamed, guide, 'guide')).toEqual(guide);
  const prefix = '/zones/' + saved.zone.id + '/';
  draft.configuration.pages[0]!.document.content = [
    { type: 'Section', props: { id: 'guide', title: 'Guide', moreRoute: 'guide', children: [] } },
    {
      type: 'LinkGrid',
      props: {
        id: 'links',
        links: [
          { label: 'First', href: prefix + 'tips?lang=en#start' },
          { label: 'Child', href: prefix + 'tips/extra' },
          { label: 'Another site', href: '/zones/other/tips' },
        ],
      },
    },
  ];
  draft.configuration.pages[1] = pagePaths(renamed, renamed.route, ['read', 'guide']);
  const pages = pageLinksForSave(saved, draft).configuration.pages;
  expect(pages[1]).toMatchObject({ id: guide.id, route: 'guide/start', aliases: ['read', 'guide'] });
  expect(pages[0]!.document.content[0]!.props.moreRoute).toBe('guide/start');
  expect(pages[0]!.document.content[1]!.props.links).toEqual([
    { label: 'First', href: prefix + 'guide/start?lang=en#start' },
    { label: 'Child', href: prefix + 'tips/extra' },
    { label: 'Another site', href: '/zones/other/tips' },
  ]);
  expect(draft.configuration.pages[0]!.document.content[0]!.props.moreRoute).toBe('guide');
});

test('a primary page opening cannot certify a heading, another occurrence or an undisclosed destination', () => {
  const saved = zoneEditorFixture('unlisted').current();
  saved.configuration = guideConfiguration();
  const [home, destination] = saved.configuration.pages;
  destination!.aliases = ['walk'];
  destination!.document.content = [{ type: 'Heading', props: { id: 'new', level: 2, text: 'Meeting point' } }];
  saved.zone.navigation = [{ route: '' }, { route: 'guide' }];
  const prefix = '/zones/' + saved.zone.id + '/';
  const links = ['walk?focus=old', 'guide#zone-heading-new', 'subjects/sample'].map((path) => ({
    href: prefix + path,
    label: 'Walk',
  }));
  links.push({ href: 'https://example.org/guide', label: 'Walk' });
  home!.document.content.push({ type: 'LinkGrid', props: { id: 'grid', links } });
  expect(canCheckGuide(saved)).toBe(true);
  const review = reviewGuide(saved, saved.configuration.pages, 'en');
  expect(review.links).toHaveLength(3);
  expect(review.issues).toMatchObject([{ block: 'grid', index: 0, alias: true, issue: 'heading' }]);
  const corrected = retargetLink(saved.zone.id, review.issues[0]!, 'guide', '?focus=new')!;
  expect(reviewGuide(saved, [corrected, destination!], 'en').issues).toEqual([]);
  expect(links[0]!.href).toBe(prefix + 'walk?focus=old');
  expect(reviewGuide(saved, [corrected], 'en').issues).toHaveLength(3);
  saved.zone.navigation = [{ route: '' }];
  const withheld = reviewGuide(saved, [corrected, destination!], 'en');
  expect(withheld.choices.map(({ page }) => page.route)).toEqual(['']);
  expect(withheld.issues.map((link) => link.issue)).toEqual(['hidden', 'hidden', 'hidden']);
});

test('reader links require the exact saved path and preview cannot bind a newer head to the open draft', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const saved = fixture.current();
  const local = draft(session);
  local.configuration.pages.push({
    id: '5c3a2880-f8ad-4165-80af-068f1ac54176',
    route: 'notes/tides',
    document: { root: { props: {} }, content: [] },
  });
  session.edit(local);
  expect(savedReaderHref(saved, 'notes/tides', 'ja')).toBeUndefined();
  expect(savedReaderHref(saved, '', 'ja')).toBe(`/ja/zones/${fixture.id}`);
  await session.preview('notes/tides');
  expect(fixture.calls).toHaveLength(0);
  await session.save();
  expect(savedReaderHref(fixture.current(), 'notes/tides', 'ja')).toBe(`/ja/zones/${fixture.id}/notes/tides`);
  fixture.externalChange();
  await session.preview('notes/tides');
  expect(session.snapshot().preview).toEqual({ kind: 'changed' });
  expect(session.snapshot().draft).toEqual(local);
  session.clearPreview();
  expect(session.snapshot().preview?.kind).toBe('changed');
  session.edit({ ...local, configuration: { ...local.configuration, labels: { en: 'A later draft' } } });
  expect(session.snapshot().preview?.kind).toBe('changed');
  expect(session.snapshot().busy).toBe(false);
  expect(fixture.calls.filter((call) => call.method === 'PUT')).toHaveLength(1);
});

test('preview maps shared list reads to their own blocks without exposing response bodies', () => {
  const props = { title: 'Books', types: ['schema:Book'], sort: 'name', limit: 12 };
  const sources = previewSources(
    {
      root: { props: {} },
      content: [
        { type: 'TypeList', props: { ...props, id: 'first' } },
        { type: 'TypeList', props: { ...props, id: 'second' } },
        {
          type: 'Members',
          props: { id: 'shelf', title: 'Shelf', source: { kind: 'everything' }, limit: 8 },
        },
      ],
    },
    { r0: { status: 200, body: { next: 'private-cursor' } }, r1: { status: 404 } },
  );
  expect(sources.map(({ id, key, available }) => [id, key, available])).toEqual([
    ['first', 'r0', true],
    ['second', 'r0', true],
    ['shelf', 'r1', false],
  ]);
  expect(sources[1]?.filter).toEqual({ type: { in: ['schema:Book'] } });
  expect(JSON.stringify(sources)).not.toContain('private-cursor');
});

test('A Zone owner configures saves previews publishes and resolves conflicts through the actual persisted resource', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, await fixture.transport.load());
  const changed = draft(session);
  changed.configuration.labels.en = 'My edited Zone';
  changed.configuration.scope = ['books/fiction'];
  changed.mounts = [
    fixture.initial.options.collections.kind === 'ready' ? fixture.initial.options.collections.value.items[0]!.id : '',
  ];
  changed.configuration.pages.push({
    id: 'd68d2858-de1b-46b6-8fc7-106b8044c5ae',
    route: 'guide',
    document: { root: { props: { appearance: { density: 'compact' } } }, content: [] },
  });
  session.edit(changed);
  await session.preview('');
  session.selectVisibility('public');
  await session.publish();
  expect(fixture.calls.filter((call) => /:readPage|:publish/.test(call.url))).toHaveLength(0);
  const revision = fixture.current().zone.revision;
  await session.save();
  const put = fixture.calls.find((call) => call.method === 'PUT')!;
  expect(new URL(put.url).pathname).toBe(`/v1/zones/${fixture.id}/configuration`);
  expect(await put.json()).toEqual(changed);
  expect(put.headers.get('if-match')).toBe(`"${revision}"`);
  expect(put.headers.get('idempotency-key')).toMatch(/^"[0-9a-f-]{36}"$/);
  expect(fixture.current().configuration).toEqual(changed.configuration);
  expect(session.snapshot().saved?.zone.visibility).toBe('private');
  expect(session.dirty()).toBe(false);
  await session.preview('guide');
  const preview = fixture.calls.find((call) => call.url.endsWith(':readPage'))!;
  expect(await preview.json()).toEqual({ target: { route: 'guide' }, languages: ['en'] });
  expect(preview.headers.get('authorization')).toBe('Bearer current-zone-reader');
  expect(session.snapshot().preview).toMatchObject({
    kind: 'ready',
    value: { document: changed.configuration.pages[1]!.document },
  });
  session.selectVisibility('unlisted');
  await session.publish();
  const publication = fixture.calls.find((call) => call.url.endsWith(':publish'))!;
  expect(await publication.json()).toEqual({ visibility: 'unlisted' });
  expect(publication.headers.get('if-match')).toBe('"900719925474099312346"');
  expect(publication.headers.get('idempotency-key')).not.toBe(put.headers.get('idempotency-key'));
  expect(fixture.current().configuration).toEqual(changed.configuration);
  expect(readerHref(fixture.id, 'guide', 'ja')).toBe(`/ja/zones/${fixture.id}/guide`);

  const local = draft(session);
  local.configuration.labels.en = 'Retain me';
  session.edit(local);
  fixture.externalChange();
  await session.save();
  expect(session.snapshot().failure?.status).toBe(412);
  expect(session.snapshot().draft).toEqual(local);
  expect(session.snapshot().conflict?.resource.kind).toBe('ready');
  const writes = fixture.calls.filter((call) => call.method === 'PUT').length;
  await session.save();
  await session.preview('');
  expect(fixture.calls.filter((call) => call.method === 'PUT')).toHaveLength(writes);
  session.resolve('reapply');
  expect(session.snapshot().draft?.configuration.scope).toEqual(['books/fiction']);
  expect(session.snapshot().draft?.mounts).toEqual(changed.mounts);
  expect(session.snapshot().draft?.configuration.labels.en).toBe('Retain me');
  await session.save();
  const reapplied = fixture.calls.filter((call) => call.method === 'PUT').at(-1)!;
  expect(reapplied.headers.get('if-match')).toBe('"900719925474099312348"');
  expect(fixture.current().configuration.labels.en).toBe('Retain me');
  expect(fixture.current().configuration.scope).toEqual(['books/fiction']);
  expect(fixture.current().mounts).toEqual(changed.mounts);
  fixture.externalChange();
  const localAgain = draft(session);
  localAgain.configuration.labels.en = 'Discard me';
  session.edit(localAgain);
  await session.save();
  session.resolve('reload');
  expect(session.snapshot().draft?.configuration.labels.en).toBe('Changed elsewhere');
  expect(session.dirty()).toBe(false);
});

function editHome(session: ZoneEditorSession) {
  const local = draft(session);
  local.configuration.pages[0]!.document.content = [
    { type: 'Text', props: { id: 'notes', text: 'Notes for a smaller audience' } },
  ];
  session.edit(local);
  return local;
}

for (const [from, to] of [
  ['public', 'unlisted'],
  ['unlisted', 'private'],
] as const) {
  test(`narrowing a dirty Zone from ${from} to ${to} changes only visibility until a separate save`, async () => {
    const fixture = zoneEditorFixture(from);
    const session = new ZoneEditorSession(fixture.transport, fixture.initial);
    const original = fixture.current();
    const local = editHome(session);
    session.selectVisibility(to);
    await session.save();
    expect(fixture.calls).toHaveLength(0);

    await session.publish();
    const publication = fixture.calls.find((call) => call.url.endsWith(':publish'))!;
    expect(await publication.json()).toEqual({ visibility: to });
    const published = fixture.current();
    expect(published.zone.visibility).toBe(to);
    expect(published.configuration).toEqual(original.configuration);
    expect(session.snapshot().saved).toEqual(published);
    expect(session.dirty()).toBe(true);

    await session.save();
    const puts = fixture.calls.filter((call) => call.method === 'PUT');
    expect(puts).toHaveLength(1);
    expect(puts[0]!.headers.get('if-match')).toBe(`"${published.zone.revision}"`);
    expect(await puts[0]!.json()).toEqual(local);
    expect(fixture.current().configuration).toEqual(local.configuration);
  });
}

test('a lost publish response requires reapplying the draft against the confirmed private revision', async () => {
  const fixture = zoneEditorFixture('public');
  const mutate = fixture.transport.mutate;
  fixture.transport.mutate = async (input) => {
    const result = await mutate(input);
    if (input.operation === 'publish' && result.kind === 'ready') throw new Error('Lost response');
    return result;
  };
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const local = editHome(session);
  session.selectVisibility('private');
  await session.publish();
  const confirmed = fixture.current();
  expect(confirmed.zone.visibility).toBe('private');
  expect(session.snapshot().conflict?.resource).toMatchObject({ kind: 'ready', value: confirmed });
  await session.save();
  await session.publish();
  session.resolve('reapply');
  expect(fixture.calls.filter((call) => call.url.endsWith(':publish'))).toHaveLength(1);
  expect(fixture.calls.some((call) => call.method === 'PUT')).toBe(false);
  expect(session.snapshot().saved).toEqual(confirmed);
  expect(session.snapshot().draft).toEqual(local);
  await session.save();
  expect(fixture.current().configuration).toEqual(local.configuration);
});

test('a failed visibility change keeps its retry key until the choice changes and survives reapply', async () => {
  const fixture = zoneEditorFixture('public');
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const local = editHome(session);
  fixture.mode.mutationStatus = 503;
  fixture.mode.readStatus = 503;
  session.selectVisibility('private');
  await session.publish();
  // The response and the check of the saved audience are both missing.
  session.selectVisibility('public');
  await session.save();
  await session.publish();
  expect(fixture.calls.filter((call) => call.url.endsWith(':publish'))).toHaveLength(1);
  fixture.mode.readStatus = 200;
  await session.refresh();
  await session.publish();
  session.selectVisibility('unlisted');
  await session.publish();
  const publications = fixture.calls.filter((call) => call.url.endsWith(':publish'));
  expect(await Promise.all(publications.map((call) => call.json()))).toEqual([
    { visibility: 'private' },
    { visibility: 'private' },
    { visibility: 'unlisted' },
  ]);
  const keys = publications.map((call) => call.headers.get('idempotency-key'));
  expect(keys[1]).toBe(keys[0]);
  expect(keys[2]).not.toBe(keys[0]);

  fixture.mode.mutationStatus = 0;
  fixture.mode.publish = false;
  fixture.externalChange();
  await session.refresh();
  session.resolve('reapply');
  await session.publish();
  await session.save();
  expect(fixture.calls.filter((call) => call.url.endsWith(':publish'))).toHaveLength(3);
  expect(fixture.calls.some((call) => call.method === 'PUT')).toBe(false);

  session.selectVisibility('public');
  await session.save();
  expect(fixture.current()).toMatchObject({ zone: { visibility: 'public' }, configuration: local.configuration });
});

test('errors retain drafts; identical retries retain a key while changed bodies get a new key and current grants control writes', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const local = draft(session);
  local.configuration.labels.en = 'Unsaved';
  session.edit(local);
  fixture.mode.mutationStatus = 503;
  await session.save();
  await session.save();
  expect(session.snapshot().draft).toEqual(local);
  let puts = fixture.calls.filter((call) => call.method === 'PUT');
  expect(puts[0]!.headers.get('idempotency-key')).toBe(puts[1]!.headers.get('idempotency-key'));
  const revised = draft(session);
  revised.configuration.labels.en = 'Different body';
  session.edit(revised);
  await session.save();
  puts = fixture.calls.filter((call) => call.method === 'PUT');
  expect(puts[2]!.headers.get('idempotency-key')).not.toBe(puts[0]!.headers.get('idempotency-key'));
  fixture.mode.configure = false;
  await session.refresh();
  const before = fixture.calls.length;
  await session.save();
  expect(fixture.calls).toHaveLength(before);
  expect(session.snapshot().draft).toEqual(revised);
});

test('the existing validator rejects unsafe pages, reserved routes, missing filters, duplicates and limits before a write', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const local = draft(session);
  local.configuration.pages.push({
    id: '2a0a89af-fa62-4234-8ebf-a91daedff319',
    route: 'subjects',
    document: { root: { props: {} }, content: [] },
  });
  local.configuration.labels.en = '<script>bad</script>';
  local.configuration.scope = ['invented/filter'];
  session.edit(local);
  await session.save();
  expect(session.snapshot().violations.map((error) => error.pointer)).toEqual(
    expect.arrayContaining(['/labels/en', '/pages/1/route', '/scope/0']),
  );
  expect(fixture.calls).toHaveLength(0);
  for (const route of ['Subjects', '/guide', 'guide/', 'a//b', '../guide', 'a%2fb', 'subjects/guide', 'a?b', 'a#b']) {
    const invalid = draft(session);
    invalid.configuration.pages[1]!.route = route;
    expect(configurationErrors(invalid, new Set()).some((error) => error.pointer === '/pages/1/route')).toBe(true);
  }
  const tooMany = draft(session);
  tooMany.configuration.pages = Array.from({ length: 17 }, (_, i) => ({
    id: crypto.randomUUID(),
    route: i ? `page-${String(i).padStart(2, '0')}` : '',
    document: { root: { props: {} }, content: [] },
  }));
  expect(configurationErrors(tooMany, new Set())).toContainEqual({ pointer: '/pages', code: 'limit' });
});

test('accessible loading, denied, missing, validation, conflict and real preview failures remain honest in every locale', async () => {
  const fixture = zoneEditorFixture();
  const session = new ZoneEditorSession(fixture.transport, fixture.initial);
  const markup = () => renderToStaticMarkup(createElement(ZoneConfigurationEditor, { session, locale: 'en' }));
  expect(renderToStaticMarkup(createElement(EditorLoading))).toContain('aria-busy="true"');
  for (const locale of UI_LOCALES) {
    const html = renderToStaticMarkup(createElement(ZoneConfigurationEditor, { session, locale }));
    expect(html).toContain('zone-label-' + locale);
    expect(html).toContain('aria-labelledby="zone-preview-heading"');
    expect(html).toContain('target="_blank"');
  }
  const local = draft(session);
  local.configuration.labels.en = '';
  session.edit(local);
  await session.save();
  expect(markup()).toContain(m.zone_editor_validation());
  local.configuration.labels.en = 'Local';
  session.edit(local);
  fixture.externalChange();
  await session.save();
  expect(markup()).toContain(m.zone_editor_reapply());
  expect(markup()).toContain(m.zone_editor_reload());
  session.resolve('reload');
  for (const status of [403, 404, 503, 202]) {
    fixture.mode.previewStatus = status;
    await session.preview('');
    expect(session.snapshot().preview?.kind).toBe(status === 202 ? 'preparing' : 'failure');
    if (status === 503) expect(markup()).toContain('semantic_not_ready');
    expect(markup()).not.toContain('data-zone-shell');
  }
  for (const status of [401, 403, 404]) {
    const html = renderToStaticMarkup(
      createElement(EditorFailure, {
        failure: { kind: 'failure', status, code: status === 404 ? 'not_found' : 'forbidden' },
      }),
    );
    expect(html).toContain('role="alert"');
    expect(html).toContain(String(status));
  }
});

test('an unsupported current-action resource shows the actual API failure and cannot authorize edits', async () => {
  const fixture = zoneEditorFixture();
  fixture.mode.actionsStatus = 400;
  const session = new ZoneEditorSession(fixture.transport, await fixture.transport.load());
  expect(session.snapshot().loaded.permissions).toEqual({
    configure: false,
    publish: false,
    available: false,
    failure: { kind: 'failure', status: 400, code: 'invalid_request', retryAfter: '1' },
  });
  const html = renderToStaticMarkup(createElement(ZoneConfigurationEditor, { session, locale: 'en' }));
  expect(html).toContain(m.zone_editor_actions_unavailable());
  expect(html).toContain('invalid_request');
  const writes = fixture.calls.filter((call) => call.method === 'PUT' || call.url.endsWith(':publish')).length;
  await session.save();
  session.selectVisibility('public');
  await session.publish();
  expect(fixture.calls.filter((call) => call.method === 'PUT' || call.url.endsWith(':publish'))).toHaveLength(writes);
});
