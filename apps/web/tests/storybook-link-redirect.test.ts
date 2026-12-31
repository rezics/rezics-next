import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const script = readFileSync(new URL('../.storybook/story-link-redirect.js', import.meta.url), 'utf8');

function resolveLink(path: string) {
  const location = new URL(path, 'https://storybook.rezics.dev');
  const history = {
    state: { key: 'existing' },
    replaceState(state: unknown, _title: string, url: URL) {
      expect(state).toBe(history.state);
      location.href = url.href;
    },
  };
  const document = {
    currentScript: {
      dataset: {
        handbook: 'https://handbook.rezics.dev',
        library: encodeURIComponent('./library/'),
        account: encodeURIComponent('./account/'),
      },
    },
  };
  Object.assign(location, {
    replace: (url: string) => {
      location.href = url;
    },
  });
  runInNewContext(script, { URL, document, window: { location, history } });
  return location;
}

test('published journey bookmarks open the corresponding Handbook page without forwarding preview settings', () => {
  const home = 'https://handbook.rezics.dev/journeys/';
  expect(resolveLink('/?path=/docs/journeys--docs&globals=theme:dark').href).toBe(home);
  for (const topic of ['ratings', 'writing', 'catalogue', 'library', 'discovery', 'lists']) {
    expect(resolveLink(`/?path=/docs/journeys-${topic}--docs`).href).toBe(home + topic + '/');
  }
  expect(resolveLink('/iframe.html?id=journeys-capacity--docs&viewMode=docs').href).toBe(home + '#large-collections');
  for (const path of ['/story/journeys--docs', '/docs/journeys-other--docs']) {
    expect(resolveLink('/?path=' + path).searchParams.get('path')).toBe(path);
  }
});

test('installation bookmarks open the composed manager or the standalone REZICS Library canvas', () => {
  const id = 'hosts-launcher-package-install-review--changes-ready';
  expect(resolveLink(`/?path=/story/${id}`).searchParams.get('path')).toBe(`/story/library_${id}`);
  const preview = resolveLink(`/iframe.html?id=${id}&globals=theme:dark`);
  expect(preview.pathname).toBe('/library/iframe.html');
  expect(preview.searchParams.get('id')).toBe(id);
  expect(preview.searchParams.get('globals')).toBe('theme:dark');
});

test('Account Web bookmarks retain the selected canvas and leave Website account stories alone', () => {
  const home = 'account-site-home--signed-in';
  expect(resolveLink(`/?path=/story/${home}`).searchParams.get('path')).toBe(`/story/account_${home}`);
  expect(resolveLink('/?path=/docs/account-site-home--docs').searchParams.get('path')).toBe(
    '/docs/account_account-site-home--docs',
  );
  const preview = resolveLink(
    '/iframe.html?id=pages-account-sign-in--current-account&globals=locale:ja;theme:dark#form',
  );
  expect(preview.pathname).toBe('/account/iframe.html');
  expect(preview.searchParams.get('id')).toBe('pages-account-sign-in--current-account');
  expect(preview.searchParams.get('globals')).toBe('locale:ja;theme:dark');
  expect(preview.hash).toBe('#form');
  for (const id of [`account_${home}`, 'pages-account-inbox-update-triage--mixed']) {
    expect(resolveLink(`/?path=/story/${id}`).searchParams.get('path')).toBe(`/story/${id}`);
  }
});

test('manager and preview links restore the original outcome and language', () => {
  const conflict = 'pages-community-edit-conflict-inspection';
  const zone = 'pages-community-zone';
  const realms = 'pages-community-my-realms-continuation-interface';
  const drafts = 'threads-own-drafts';
  const files = 'pages-subjects-catalogue-file-details';
  const correction = 'pages-subjects-file-public-correction-origin';
  const cast = 'pages-catalogue-work-cast-visit';
  const watch = 'pages-community-thread-watch';
  const selection = 'pages-library-selection-review';
  const game = 'pages-catalogue-game-fields-family';
  const manga = 'pages-catalogue-manga-creation-family';
  const presentation = 'patterns-curation-presentation-resolution';
  const inventory = 'patterns-account-managed-accounts';
  const settings = 'pages-account-settings-managed-accounts';
  for (const [previous, id, locale] of [
    [`${conflict}--english-inspection`, `${conflict}--inspect-sections`, 'en'],
    [`${zone}--home-locales`, 'pages-zones-home-with-mounted-collections', 'zh-Hant'],
    [`${zone}--home-zh-hans`, 'pages-zones-home-with-mounted-collections', 'zh-Hans'],
    [`${realms}--populated-traditional-chinese`, `${realms}--populated-with-next`, 'zh-Hant'],
    [`${realms}--populated-without-next-traditional-chinese`, `${realms}--populated-without-next`, 'zh-Hant'],
    [`${drafts}--long-german`, `${drafts}--ready`, 'de'],
    [`${drafts}--long-german-localized`, `${drafts}--long-title`, 'de'],
    [`${drafts}--structured-french`, `${drafts}--structured-comparison`, 'fr'],
    [`${drafts}--selected-japanese-subject-keyboard`, `${drafts}--selected-subject-keyboard`, 'ja'],
    [`${files}--japanese`, `${files}--admitted-file`, 'ja'],
    [`${correction}--german-return`, `${correction}--current-scalar-return`, 'de'],
    [`${correction}--spanish-unsupported`, `${correction}--unsupported-and-global`, 'es'],
    [`${cast}--french`, `${cast}--qualified-pair`, 'fr'],
    [`${selection}--traditional-chinese-selection-review`, `${selection}--selected-review`, 'zh-Hant'],
    [`${selection}--japanese-selection-review`, `${selection}--selected-review`, 'ja'],
    [`${game}--initial-facts-japanese`, `${game}--initial-facts`, 'ja'],
    [`${game}--proposed-facts-japanese`, `${game}--proposed`, 'ja'],
    [`${manga}--series`, `${manga}--complete-series`, 'ja'],
    [`${presentation}--independent-forms-traditional-chinese`, `${presentation}--independent-forms`, 'zh-Hant'],
    [`${inventory}--long-locale-bounded-recovery-french`, `${inventory}--long-locale-bounded-recovery`, 'fr'],
    [`${settings}--long-locale-bounded-recovery-french`, `${settings}--long-locale-bounded-recovery`, 'fr'],
    [`${watch}--korean`, `${watch}--watching`, 'ko'],
    [`${watch}--spanish`, `${watch}--not-watching`, 'es'],
  ] as const) {
    const manager = resolveLink(`/?path=/story/${previous}&globals=theme:dark;viewport.value:phone390`);
    expect(manager.searchParams.get('path')).toBe(`/story/${id}`);
    expect(manager.searchParams.get('globals')).toBe(`theme:dark;viewport.value:phone390;locale:${locale}`);
    const preview = resolveLink(`/iframe.html?id=${previous}&viewMode=story&args=blocks:100#canvas`);
    expect(preview.searchParams.get('id')).toBe(id);
    expect(preview.searchParams.get('globals')).toBe(`locale:${locale}`);
    expect(preview.searchParams.get('viewMode')).toBe('story');
    expect(preview.searchParams.get('args')).toBe('blocks:100');
    expect(preview.hash).toBe('#canvas');
  }
});

test('explicit toolbar selections survive both language and viewport aliases', () => {
  const globals = 'locale:ja;theme:dark;viewport.value:desktop1280';
  const docs = resolveLink(`/?path=/docs/pages-community-zone--home-de&globals=${globals}`);
  expect(docs.searchParams.get('path')).toBe('/docs/pages-zones-home-with-mounted-collections');
  expect(docs.searchParams.get('globals')).toBe(globals);
  const phone = '/iframe.html?id=pages-account-messaging--inbox-phone';
  const preview = resolveLink(`${phone}&globals=${globals}`);
  expect(preview.searchParams.get('id')).toBe('pages-account-messaging--inbox');
  expect(preview.searchParams.get('globals')).toBe(globals);
  expect(resolveLink(`${phone}&globals=locale:fr`).searchParams.get('globals')).toBe(
    'locale:fr;viewport.value:phone390;viewport.isRotated:!false',
  );
  expect(resolveLink('/?path=/story/pages-community-thread-watch--watching').searchParams.has('globals')).toBe(false);
});
