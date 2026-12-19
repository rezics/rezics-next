import { expect, test } from 'bun:test';
import { destination, proposal } from '@rezics/browser-sdk';
import { authorize } from '../src/authorization';
import { editCatalogue, unusedSites, withoutLostSites, type Catalogue } from '../src/catalogue';
import { latest, readRelease, starter } from '../src/release';

const site = 'https://example.org/*';
const second = 'https://news.example.org/*';
const source = starter.replace(site, site + '\n// @match ' + second);
const release = readRelease(source);
const initial: Catalogue = { releases: [release], installed: [], revision: 'base' };
const installed = editCatalogue(initial, { type: 'apply', enabled: true, release, sites: [site] });
const first = installed.installed[0]!;
const sender = {
  documentId: 'page',
  frameId: 0,
  tab: { id: 1 },
  origin: 'https://example.org',
  url: 'https://example.org/a',
} as chrome.runtime.MessageSender;

test('a visible new version cannot acquire sites or an earlier installation’s saved data by being imported', () => {
  const next = source.replace('1.0.0', '1.10.0');
  const saved = editCatalogue(installed, { type: 'save', source: next });
  const book = editCatalogue(saved, { type: 'save', source: source.replace('1.0.0', '1.2.0') });
  const choice = latest(book.releases, release.packageId)!;
  expect(choice.version).toBe('1.10.0');
  expect(book.installed).toEqual([first]);
  expect(() => editCatalogue(book, { type: 'save', source: next + '\nvoid 0;' })).toThrow();
  const replaced = editCatalogue(book, { type: 'apply', release: choice, enabled: true, sites: [second] });
  expect(replaced.installed[0]?.storageId).not.toBe(first.storageId);
  expect(replaced.installed[0]?.sites).toEqual([second]);
  expect(authorize(replaced, { bootstrap: first.bootstrap }, sender)).toBeUndefined();
});

test('only the approved world on a selected top-level site can call a granted helper', () => {
  const message = { channel: first.channel, action: 'RZ.subjects.search' } as const;
  expect(authorize(installed, message, sender)?.target).toEqual({ tabId: 1, documentIds: ['page'] });
  expect(authorize(installed, message, { ...sender, frameId: 1 })).toBeUndefined();
  expect(authorize(installed, message, { ...sender, url: second, origin: 'https://news.example.org' })).toBeUndefined();
  expect(authorize(installed, { ...message, action: 'GM.getValue' }, sender)).toBeUndefined();
  expect(authorize(installed, { ...message, channel: 'unknown' }, sender)).toBeUndefined();
  const disabled = editCatalogue(installed, { type: 'apply', enabled: false, release, sites: [site] });
  const resumed = editCatalogue(disabled, { type: 'apply', enabled: true, release, sites: [site] });
  expect(authorize(disabled, message, sender)).toBeUndefined();
  expect(authorize(resumed, message, sender)).toBeUndefined();
  expect(authorize(resumed, { bootstrap: resumed.installed[0]!.bootstrap }, sender)?.launch).toBe(true);
  const lost = withoutLostSites(installed, []);
  expect(lost.installed[0]?.enabled).toBe(false);
  expect(authorize(withoutLostSites(lost, [site]), message, sender)).toBeUndefined();
});

test('revoking one shared site keeps the other installation and releases only unused browser permissions', () => {
  const other = readRelease(source.replace('@namespace local', '@namespace other'));
  const both = editCatalogue(
    { ...installed, releases: [release, other] },
    { type: 'apply', release: other, enabled: true, sites: [site, second] },
  );
  const revoked = editCatalogue(both, { type: 'apply', release: other, enabled: false, sites: [] });
  expect(unusedSites(both, revoked)).toEqual([second]);
  expect(authorize(revoked, { bootstrap: first.bootstrap }, sender)?.launch).toBe(true);
  expect(authorize(revoked, { bootstrap: both.installed[1]!.bootstrap }, sender)).toBeUndefined();
});

test('unsafe metadata and undeclared hosts fail before permission requests', () => {
  expect(readRelease(starter.replace('GM.notification', 'GM_notification')).grants).toContain('GM.notification');
  for (const value of [
    'https://*/*',
    'https://*.example.org/*',
    'https://login.rezics.com/*',
    'https://rezics.com/*',
    'file:///*',
  ]) {
    expect(() => readRelease(starter.replace(site, value))).toThrow();
  }
  expect(() => readRelease(starter.replace('@grant RZ.ui', '@require https://example.org/run.js'))).toThrow();
  expect(() => readRelease(starter.replace('GM.notification', 'GM_xmlhttpRequest'))).toThrow();
  expect(() =>
    editCatalogue(initial, { type: 'apply', release, enabled: true, sites: ['https://example.net/*'] }),
  ).toThrow();
});

test('handoffs send a search as text and keep note contents and export data out of destinations', () => {
  const text = 'first &q=https://example.org/#private';
  const url = new URL(destination(proposal('RZ.library', text))!);
  expect(url.origin).toBe('https://rezics.com');
  expect([...url.searchParams]).toEqual([['q', text]]);
  expect(destination(proposal('RZ.notes', text))).toBe('https://rezics.com/en/knowledge');
  expect(destination(proposal('RZ.export', text))).toBeNull();
  expect(() => proposal('RZ.subjects.search', { url: text })).toThrow();
});

test('a matching version and length cannot substitute different bytes for a community release', async () => {
  const { matchFile } = await import('../src/release');
  const file = new File([starter], 'reader.user.js');
  const sha256 = new Bun.CryptoHasher('sha256').update(starter).digest('hex');
  const expected = { size: file.size, sha256 };
  expect(await matchFile(file, expected, '1.0.0')).toBe(starter);
  const other = new File([starter.replace('1.0.0', '1.0.1')], file.name);
  await expect(matchFile(other, expected, '1.0.1')).rejects.toThrow('differs');
  await expect(matchFile(file, expected, '1.0.1')).rejects.toThrow('Version');
});
