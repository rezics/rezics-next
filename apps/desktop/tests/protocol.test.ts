import { describe, expect, test } from 'bun:test';
import { desktopPaths } from '../../../packages/operations/src/entries.ts';
import { offlineBookFrame, offlineBookOrigin } from '../src/offline-book-bridge';
import { developmentProfileName } from '../src/development-profile';
import {
  externalWebLink,
  isTrustedNavigation,
  launchLinkFromArguments,
  parseBookChapterLink,
  parseLaunchLink,
  parseSubjectLink,
} from '../src/protocol';
import {
  destinations,
  ordinaryLaunch,
  desktopLaunch,
  workspaceAt,
  workspaceLocale,
  workspaceUrl,
} from '../src/workspace-menu';

const webOrigin = 'https://rezics.com';
const authOrigin = 'https://auth.rezics.com';
const app = 'rezics-desktop://open';
const id = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const overview = `/subjects/${id}`;
const release = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e02';
const occurrence = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e03';
const post = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e04';
const revision = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e05';
const chapterPath = `/fr/books/${id}/read`;
const chapter = `${chapterPath}?view=chapter&release=${release}&occurrence=${occurrence}&bodyPost=${post}&bodyRevision=${revision}&bodySha256=${'a'.repeat(64)}&bodyLanguage=zh-Hans`;

test('keeps each development origin pair in its own persistent profile', () => {
  const web = 'http://127.0.0.1:3000';
  const auth = 'http://127.0.0.1:4200';
  const profile = developmentProfileName(web, auth);
  expect(developmentProfileName(web, auth)).toBe(profile);
  expect(developmentProfileName('http://127.0.0.1:3001', auth)).not.toBe(profile);
  expect(developmentProfileName(web, 'http://127.0.0.1:4201')).not.toBe(profile);
});

test('workspace commands carry only a supported locale from the current Website', () => {
  const web = 'http://127.0.0.1:3000';
  const page = `${web}/zh-Hant${overview}?cursor=private#reply`;
  expect(workspaceUrl(web, '/studio/conversations', workspaceLocale(web, page))).toBe(
    `${web}/zh-Hant/studio/conversations`,
  );
  for (const source of [undefined, web + '/zz/drafts', web + '/subjects/ja', authOrigin + '/fr/login']) {
    expect(workspaceUrl(web, '/knowledge', workspaceLocale(web, source))).toBe(web + '/knowledge');
  }
});

test('Desktop launch arguments select fixed starts independently of pasted and registered links', () => {
  expect(Object.fromEntries(destinations.map(({ key, path }) => [key, path]))).toEqual(desktopPaths);
  expect(ordinaryLaunch(['rezics', '--enable-sandbox', '--source-app-id'])).toBe(true);
  expect(ordinaryLaunch(['rezics', '--', 'workspace=retired'])).toBe(false);
  for (const workspace of destinations) {
    const { key, path } = workspace;
    const href = webOrigin + '/fr' + path;
    expect(
      desktopLaunch(['rezics', '--enable-sandbox', '--source-app-id', '--', 'workspace=' + key + '.fr'], webOrigin),
    ).toEqual({ workspace, href });
    expect(workspaceAt(webOrigin, href)).toBe(workspace);
    for (const link of [webOrigin + path, app + '/fr' + path, 'workspace=' + key]) {
      expect(parseLaunchLink(link, webOrigin)).toBeUndefined();
    }
  }
});

test('a shortcut cannot supply private context, change hosts or smuggle a second destination', () => {
  const shortcut = 'workspace=compare';
  const subject = app + overview;
  const href = webOrigin + '/catalogue/compare';
  expect(desktopLaunch(['rezics', '--', shortcut], webOrigin)?.href).toBe(href);
  expect(desktopLaunch(['electron', '/app', '--', shortcut], webOrigin, '/app')?.href).toBe(href);
  expect(desktopLaunch(['rezics', '--', subject], webOrigin)?.href).toBe(webOrigin + overview);
  for (const args of [
    [shortcut],
    ['--', shortcut, shortcut],
    ['--', shortcut, subject],
    [subject, '--', shortcut],
    ['--', 'workspace=unknown'],
    ['--', 'workspace=compare.zz'],
    ['--', 'workspace=compare.en?draft=1'],
    ['--', 'workspace=../studio'],
    ['--', 'workspace=' + authOrigin],
  ]) {
    expect(desktopLaunch(['rezics', ...args], webOrigin)).toBeUndefined();
  }
  for (const url of [href + '?draft=1', href + '#edit', href + '/private', authOrigin + '/catalogue/compare']) {
    expect(workspaceAt(webOrigin, url)).toBeUndefined();
  }
});

describe('Desktop Subject links', () => {
  test('maps a custom or existing URL to the requested identity with and without locale', () => {
    for (const origin of [webOrigin, app]) {
      expect(parseSubjectLink(`${origin}${overview}`, webOrigin)).toEqual({ id, href: `${webOrigin}${overview}` });
      expect(parseSubjectLink(`${origin}/zh-Hans${overview}/心/reviews`, webOrigin)).toEqual({
        id,
        locale: 'zh-Hans',
        href: `${webOrigin}/zh-Hans${overview}/%E5%BF%83/reviews`,
      });
      expect(parseSubjectLink(`${origin}/ja${overview}/%E3%81%93%E3%81%93%E3%82%8D`, webOrigin)).toEqual({
        id,
        locale: 'ja',
        href: `${webOrigin}/ja${overview}/%E3%81%93%E3%81%93%E3%82%8D`,
      });
    }
  });

  test('passes bounded Web selectors and fragments through the trusted route', () => {
    const suffix = '?node=subject%2Dreleases&cursor=ZHVtbXk#part-2';
    expect(parseSubjectLink(`${app}/en${overview}/kokoro/contents${suffix}`, webOrigin)?.href).toBe(
      `${webOrigin}/en${overview}/kokoro/contents${suffix}`,
    );
    expect(parseSubjectLink(`${app}${overview}?x=${'a'.repeat(8_192)}`, webOrigin)).toBeUndefined();
    expect(parseSubjectLink(`${app}${overview}?cursor=%ED%A0%80`, webOrigin)).toBeUndefined();
    expect(parseSubjectLink(`${app}${overview}#bad%`, webOrigin)).toBeUndefined();
    expect(parseSubjectLink(`${app}${overview}?x=%0a`, webOrigin)).toBeUndefined();
  });

  test.each([
    `/en/../subjects/${id}`,
    `/en/%2e%2e/subjects/${id}`,
    `/subjects\\${id}`,
    `${overview}/..`,
    `${overview}/hello%2fworld`,
    `${overview}/hello%252fworld`,
    `${overview}/hello%5Cworld`,
    `${overview}/%E2%82`,
    `${overview}/%00`,
    `${overview}/%20`,
    `${overview}/hello/%2e%2e`,
    `${overview}/hello/details/extra`,
    `${overview}/hello//details`,
    `/zz${overview}`,
    '/subjects/not-a-uuid',
    `/subjects/%30${id.slice(1)}`,
    `/settings${overview}`,
    `//${overview}`,
  ])('rejects a malformed or out-of-scope Web path %s', (pathname) => {
    expect(parseSubjectLink(`${webOrigin}${pathname}`, webOrigin)).toBeUndefined();
    expect(parseSubjectLink(`${app}${pathname}`, webOrigin)).toBeUndefined();
  });

  test.each([
    'https://rezics.com.evil.test',
    'https://evıl.rezics.com',
    'https://ⓡezics.com',
    'https://%72ezics.com',
    'https://rezics.com@evil.test',
    'https://evil.test@rezics.com',
    'https://@rezics.com',
    'http://rezics.com',
    'https://rezics.com:444',
    'rezics-desktop://open.evil.test',
    'rezics-desktop://open:80',
    'rezics-desktop://evil@open',
    'rezics-library://open',
    'file://open',
  ])('rejects another authority or scheme %s', (origin) => {
    expect(parseSubjectLink(`${origin}${overview}`, webOrigin)).toBeUndefined();
  });

  test('honors an explicitly configured loopback origin with its exact port', () => {
    const loopback = 'http://127.0.0.1:3000';
    expect(parseSubjectLink(`${app}/en${overview}/kokoro`, loopback)?.href).toBe(`${loopback}/en${overview}/kokoro`);
    expect(parseSubjectLink(`${loopback}${overview}`, loopback)?.id).toBe(id);
    expect(parseSubjectLink(`http://127.1:3000${overview}`, loopback)).toBeUndefined();
    expect(parseSubjectLink(`http://127.0.0.1:3001${overview}`, loopback)).toBeUndefined();
    expect(parseSubjectLink(`${loopback}${overview}`, webOrigin)).toBeUndefined();
  });

  test('accepts one link from argv and rejects ambiguous launches', () => {
    const custom = `${app}${overview}`;
    const web = `${webOrigin}${overview}`;
    expect(launchLinkFromArguments(['rezics', '--test-launch', custom], webOrigin)?.href).toBe(web);
    expect(launchLinkFromArguments(['rezics', web], webOrigin)).toEqual({ id, href: web });
    expect(launchLinkFromArguments(['rezics', custom, web], webOrigin)).toBeUndefined();
    expect(
      launchLinkFromArguments(['rezics', custom, 'rezics-desktop://open/subjects/bad'], webOrigin),
    ).toBeUndefined();
    expect(launchLinkFromArguments(['rezics', custom, custom], webOrigin)).toBeUndefined();
    expect(launchLinkFromArguments(['rezics'], webOrigin)).toBeUndefined();
  });
});

test('passes exact shared chapter links to Web and retains only their frozen coordinates', () => {
  const link = chapter + '&start=chapter&language=de&preferred=de%2Cen&returnCursor=c29tZQ%3D%3D&catalogueReturn=1';
  for (const origin of [webOrigin, app]) {
    expect(launchLinkFromArguments(['rezics', origin + link], webOrigin)).toEqual({
      href: webOrigin + link,
      chapter,
    });
  }
  const start = chapter + '&start=chapter';
  const exit = webOrigin + start + '#';
  expect(parseLaunchLink(exit, webOrigin)).toEqual({ href: webOrigin + start, chapter });
  expect(parseBookChapterLink(exit, webOrigin)).toBeUndefined();
  for (const invalid of [
    exit + 'block',
    exit + '#',
    app + start + '#',
    authOrigin + start + '#',
    webOrigin + chapterPath + '?view=chapter&start=chapter#',
  ]) {
    expect(parseLaunchLink(invalid, webOrigin)).toBeUndefined();
  }
  const implicit = chapter.replace('view=chapter&', '').replace('&bodyLanguage=zh-Hans', '');
  expect(parseBookChapterLink(app + implicit, webOrigin)).toEqual({
    href: webOrigin + implicit,
    chapter: chapter.replace('&bodyLanguage=zh-Hans', ''),
  });
  expect(launchLinkFromArguments(['rezics', app + link, webOrigin + overview], webOrigin)).toBeUndefined();
});

const manuscript = chapter.replace('bodyPost=', 'bodyDocument=');

test('keeps only the exact manuscript pin when returning from playback to the packaged reader', () => {
  const context = new URLSearchParams({
    subject: id,
    workReturn: '/fr/subjects/' + id + '/kokoro',
    returnParent: occurrence,
    returnCursor: 'chapter-page',
    language: 'automatic',
    preferred: 'zh-Hans,en',
  });
  const link = manuscript + '&' + context;
  expect(launchLinkFromArguments(['rezics', app + link], webOrigin)).toEqual({
    href: webOrigin + link,
    chapter: manuscript,
  });
  expect(offlineBookFrame(offlineBookOrigin + manuscript)).toBe(manuscript);
  expect(offlineBookFrame(offlineBookOrigin + link)).toBeUndefined();
  expect(offlineBookFrame(offlineBookOrigin + manuscript.replace('/read', '/play'))).toBeUndefined();
  const defaultLanguage = manuscript.replace('&bodyLanguage=zh-Hans', '');
  expect(parseBookChapterLink(webOrigin + defaultLanguage, webOrigin)?.chapter).toBe(defaultLanguage);
});

test.each([
  manuscript + '&bodyPost=' + post,
  manuscript + '&bodyPost=',
  manuscript + '&%62odyDocument=' + post,
  manuscript.replace('&bodyDocument=' + post, ''),
  manuscript.replace(post, id),
  manuscript.replace(post, post.replace('1a2b', 'ffff')),
  manuscript.replace(occurrence, occurrence.replace('1a2b', 'ffff')),
  manuscript.replace(revision, revision.replace('1a2b', 'ffff')),
  manuscript + '&workReturn=https%3A%2F%2Fforeign.test',
  manuscript.replace('/read', '/play'),
  chapterPath,
  chapter.replace(/&bodySha256=[^&]+/u, ''),
  chapter.replace('view=chapter', 'view=contents'),
  chapter.replace('view=chapter', 'start=chapter'),
  chapter + '&start=contents',
  chapter + '&start=chapter&%73tart=chapter',
  chapter.replace('/fr/', '/zz/'),
  chapter.replace('/fr/', '/fr/%2e/'),
  chapter.replace('/read', '/read/'),
  chapter.replace('zh-Hans', 'zh-hans'),
  chapter + '#block',
  chapter + '&view=chapter',
  chapter + '&%76iew=chapter',
  chapter + '&returnCursor=%FF',
  chapter + '&returnCursor=%0A',
  chapter + '&preferred=en',
  chapter + '&language=en&preferred=en%2Cen',
  chapter + '&unsupported=1',
])('refuses unsupported exact chapter launch %s', (relative) => {
  expect(parseBookChapterLink(app + relative, webOrigin)).toBeUndefined();
  expect(parseBookChapterLink(webOrigin + relative, webOrigin)).toBeUndefined();
});

test.each(['https://rezics.com.foreign.test', 'https://evil.test@rezics.com', 'file://open', 'rezics-desktop://x'])(
  'refuses exact chapter launch authority %s',
  (origin) => {
    expect(parseBookChapterLink(origin + chapter, webOrigin)).toBeUndefined();
  },
);

test('only exact Web and issuer origins may navigate the product view', () => {
  const origins = { webOrigin, authOrigin };
  expect(isTrustedNavigation(`${webOrigin}${overview}`, origins)).toBe(true);
  expect(isTrustedNavigation(`${webOrigin}/auth/callback?code=abc&state=def`, origins)).toBe(true);
  expect(isTrustedNavigation(`${authOrigin}/authorize?state=abc`, origins)).toBe(true);
  expect(isTrustedNavigation(`${authOrigin}/login`, origins)).toBe(true);
  expect(isTrustedNavigation(`${authOrigin}.evil.test/authorize`, origins)).toBe(false);
  expect(isTrustedNavigation(`https://evil.test@${new URL(authOrigin).host}/authorize`, origins)).toBe(false);
  expect(isTrustedNavigation(`${app}${overview}`, origins)).toBe(false);
});

test('only complete HTTP(S) addresses qualify for explicit system-browser handoff', () => {
  expect(externalWebLink('https://example.test/read?q=1')).toBe('https://example.test/read?q=1');
  expect(externalWebLink('http://example.test')).toBe('http://example.test/');
  expect(externalWebLink('https://user:pass@example.test/read')).toBeUndefined();
  expect(externalWebLink('javascript:alert(1)')).toBeUndefined();
  expect(externalWebLink('file:///tmp/test')).toBeUndefined();
  expect(externalWebLink('//example.test/read')).toBeUndefined();
  expect(externalWebLink('https:example.test')).toBeUndefined();
});
