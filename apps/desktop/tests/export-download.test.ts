import { expect, test } from 'bun:test';
import { FIC_FILE_BYTES } from '../../../packages/operations/src/fic-file.ts';
import { admittedExportFilename, browserExportHelp } from '../src/export-download';

const webOrigin = 'https://rezics.com';
const blobId = '83577696-99a3-4c37-b7ea-65669a58478c';
const exportId = '0192f3a0-6c1e-7b2a-9d4e-1a2b3c4d5e01';
const blob = `blob:${webOrigin}/${blobId}`;
const collection = {
  initiatorOrigin: webOrigin,
  urlChain: [blob],
  mediaType: 'application/ld+json',
  filename: 'collection-A_19-20.jsonld',
  totalBytes: 200,
};
const library = {
  ...collection,
  mediaType: 'application/json',
  filename: `rezics-library-export-${exportId}.json`,
};

test('admits existing Collection and private Library export names', () => {
  expect(admittedExportFilename(webOrigin, collection)).toBe(collection.filename);
  expect(admittedExportFilename(webOrigin, library)).toBe(library.filename);
  const filename = `collection-${'a'.repeat(80)}.jsonld`;
  expect(admittedExportFilename(webOrigin, { ...collection, filename })).toBe(filename);
});

test('offers reviewed JSON files without accepting arbitrary names or a different media type', () => {
  for (const filename of [
    'rezics-study-cards.json',
    'rezics-passage-notebook.json',
    'rezics-reading-status.json',
    'rezics-reading-plan.json',
    'rezics-ending-guide.json',
    'rezics-personal-notes.json',
    'rezics-folder-1797816800000.json',
    'Studio-selection-0a12f34b.json',
    'rezics-goodreads-progress.json',
    'citations.rezics.json',
    'bibliography.csl.json',
    'conversation.json',
    'conversation-A.json',
    'conversation-B.json',
    'template.rezics-board.json',
    'playtest.json',
    'unsent-writing.rezics.json',
    'unsent-writing.raw-recovery.json',
    'research-table-2026-08-17T01-02-03-004Z.json',
    'note-20260817-010203Z.rezics.json',
    'memo-20260817-010203Z.json',
    'memos-20260817-010203Z-10.json',
    `knowledge-authoring-${exportId}-${blobId}.json`,
    `knowledge-public-${exportId}-${blobId}.json`,
    `knowledge-notebook-${exportId}.json`,
    `manual-${exportId}-${blobId}.json`,
    `ack-${exportId}-${blobId}.json`,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...library, filename })).toBe(filename);
  }
  expect(admittedExportFilename(webOrigin, { ...collection, filename: 'rezics-study-cards.json' })).toBeUndefined();
  for (const filename of [
    'rezics-account-part-0.json',
    'rezics-account-part-01.json',
    'rezics-study-cards-2.json',
    'rezics-study-cards.json.exe',
    '../playtest.json',
    'research-table-private.json',
    'rezics-folder-1234.json',
    'Studio-selection-0a12f34x.json',
    'Studio-selection-0a12f34b.json.exe',
    'My board.rezics-board.json',
    'conversation-C.json',
    `manual-${exportId}.json`,
    `ack-${exportId}-personal.json`,
    'memos-20260817-010203Z-11.json',
    `knowledge-private-${exportId}-${blobId}.json`,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...library, filename })).toBeUndefined();
  }
});

test('admits the fixed Rank challenge and answer labels used by Web', async () => {
  const settings = await Bun.file(new URL('../../web/project.inlang/settings.json', import.meta.url)).json();
  for (const locale of settings.locales) {
    const labels = await Bun.file(new URL(`../../web/messages/${locale}.json`, import.meta.url)).json();
    for (const label of [labels.rank_challenge_action, labels.rank_challenge_answer]) {
      const filename = label + '.rezics-board.json';
      expect(admittedExportFilename(webOrigin, { ...library, filename })).toBe(filename);
    }
  }
});

test('only explains known browser exports on the matching product page', () => {
  const file = { ...library, mediaType: 'text/csv', filename: 'research-records-2026-08-17T01-02-03-004Z.csv' };
  const table = webOrigin + '/zh-Hant/knowledge?view=table';
  expect(admittedExportFilename(webOrigin, file)).toBeUndefined();
  expect(admittedExportFilename(webOrigin, file, table)).toBeUndefined();
  expect(admittedExportFilename(webOrigin, file, webOrigin + '/library')).toBeUndefined();
  expect(browserExportHelp(webOrigin, table, file)).toBeDefined();
  expect(browserExportHelp(webOrigin, webOrigin + '/knowledge', file)).toBeUndefined();
  expect(browserExportHelp(webOrigin, table, { ...file, filename: 'private.csv' })).toBeUndefined();
  expect(browserExportHelp(webOrigin, table, { ...file, urlChain: [blob, blob] })).toBeUndefined();

  const bib = { ...library, mediaType: 'text/plain', filename: 'bibliography.bib' };
  expect(browserExportHelp(webOrigin, webOrigin + '/cite', bib)).toBeDefined();
  expect(admittedExportFilename(webOrigin, bib, webOrigin + '/cite')).toBeUndefined();

  const archive = { ...library, mediaType: 'application/zip', filename: 'rezics-notebook-pages.zip' };
  const notebook = webOrigin + '/zh-Hant/knowledge/notebooks/' + exportId;
  expect(admittedExportFilename(webOrigin, archive, notebook)).toBeUndefined();
  expect(browserExportHelp(webOrigin, notebook, archive)).toBeDefined();
  expect(browserExportHelp(webOrigin, notebook + '/documents/' + blobId, archive)).toBeUndefined();
  expect(browserExportHelp(webOrigin, notebook, { ...archive, filename: '00-Notes.zip' })).toBeUndefined();
});

test('offers each plain text file only from a foreground request on its own page', () => {
  const save = (filename: string, path?: string) =>
    admittedExportFilename(webOrigin, { ...library, mediaType: 'text/plain', filename }, path && webOrigin + path);
  const report = 'rezics-reading-report.txt';
  const ratings = 'ratings-and-reviews.txt';
  const template = 'memo-template.txt';
  const bibliography = 'bibliography.txt';
  expect(save(report, '/en/library/continue?section=bookmarks&cursor=next')).toBe(report);
  expect(save(report, '/library/continue#account-bookmarks')).toBe(report);
  expect(save(ratings, '/library/ratings?cursor=next&audience=private')).toBe(ratings);
  expect(save(bibliography, '/cite?source=' + exportId)).toBe(bibliography);
  for (const view of ['', '?view=templates', '?view=journal', '?view=tasks']) {
    expect(save(template, '/zh-Hant/knowledge' + view)).toBe(template);
  }
  expect(save(report)).toBeUndefined();
  expect(save(report, '/library/ratings')).toBeUndefined();
  expect(save(ratings, '/library/ratings/questions')).toBeUndefined();
  expect(save(ratings, '/library/ratings?audience=private&audience=public')).toBeUndefined();
  expect(save(template, '/knowledge?view=table')).toBeUndefined();
  expect(save(bibliography, '/cite?source=other')).toBeUndefined();
  expect(save('other.txt', '/cite')).toBeUndefined();
  expect(
    admittedExportFilename(webOrigin, { ...library, filename: bibliography }, webOrigin + '/cite'),
  ).toBeUndefined();
});

test('limits reviewed files to their issuing page, format and known byte budget', () => {
  const model = '/benchmarks?view=reports&sheet=1';
  const episode = '/library/progress/' + exportId;
  const subject = '/subjects/' + exportId + '/the-crossing';
  const pair = `/catalogue/compare?left=${exportId}&right=${blobId}`;
  const holding = '/library/copies/' + exportId;
  const guide = '/collections/' + exportId;
  const chapter = guide + '/members/' + blobId;
  const types: Record<string, string> = {
    txt: 'text/plain',
    csv: 'text/csv',
    md: 'text/markdown',
    ics: 'text/calendar',
  };
  const book = '/studio?catalogueId=' + exportId;
  const drafts = book + '&ownerAccount=' + exportId + '&ownerEpoch=2&chapter=drafts';
  const dialogue = '/studio/conversations';
  const publication = '/conversations/' + blobId;
  const message = publication + '?revisionId=' + exportId + '#message-m1';
  for (const [filename, page, limit, other] of [
    ['loan-due.ics', '/library/loans?direction=lent&dueThrough=2028-02-29', 128, '/library/loans?filter=history'],
    ['loan-due.ics', holding, 128, '/library'],
    ['reading-2028-02-29.ics', chapter + '#collection-member-' + blobId, 256, chapter + '?view=context'],
    ['reading-agenda.ics', '/realms/by-address/readers-realm?view=about', 256, '/realms/' + exportId + '/manage'],
    ['rezics-citations.md', '/knowledge/research', 128, '/cite'],
    ['rezics-account.json', '/settings#account', 4096, '/settings#profile'],
    ['rezics-account-part-2.json', '/settings#contribution-progress', 4096, '/accounts'],
    ['rezics-unfinished-page.json', '/knowledge/new?destination=notebook', 2048, '/knowledge/new'],
    ['rezics-fic.json', '/collections?view=fic&task=transfer', FIC_FILE_BYTES / 1024, '/collections?view=fic'],
    [`collection-${exportId}.md`, guide + '?layout=grid', 2048, '/collections/' + blobId],
    ['Studio-manuscript-selection-00000072.txt', drafts, 32768, '/studio?books=1'],
    ['Studio-manuscript-2-4-00000072.txt', book, 32768, book + '&ownerEpoch=2'],
    ['transcript.txt', dialogue, 4096, publication],
    ['conversation.txt', dialogue + '?draftId=' + exportId, 8192, dialogue],
    ['conversation.txt', message, 8192, publication + '?draftId=' + exportId],
    ['rezics-shelf.json', '/library/copies?location=North+bookcase', 256, '/library/copies/' + exportId],
    ['rezics-shelf.csv', '/library?layout=table&page=20', 1024, '/library?assets=1'],
    [`copy-${exportId}.txt`, holding + '?loanFilter=history&loanDirection=lent', 8, '/library/copies/' + blobId],
    [`copy-${exportId}.txt`, '/library/copies?location=North', 8, '/library'],
    [`rezics-${exportId}.csl.json`, subject + '#literary-reader', 128, subject.replace(exportId, blobId)],
    ['rezics-comparison.txt', pair + '&view=different&needs=pages', 256, pair + '&story=routes'],
    ['citation-review.txt', '/cite?source=' + exportId, 128, subject],
    ['rezics-bangumi-progress.json', episode + '?units=next', 32, '/library/progress'],
    ['rezics-cue-sheet.txt', subject + '#work-parts?stream=in%3Arezics%3AusesMusic', 64, subject + '/recipe'],
    ['rezics-decision-sheet.json', model, 16, '/benchmarks?view=reports'],
    ['rezics-decision.txt', model, 128, model + '&sheet=1'],
    ['shopping.json', subject + '/recipe', 1024, subject],
  ] as const) {
    const mediaType = types[filename.slice(filename.lastIndexOf('.') + 1)] ?? 'application/json';
    const file = { ...library, filename, mediaType, totalBytes: limit * 1024 };
    const url = webOrigin + '/en' + page;
    expect(admittedExportFilename(webOrigin, file, url)).toBe(filename);
    const mismatch = mediaType === 'text/plain' ? 'application/json' : 'text/plain';
    expect(admittedExportFilename(webOrigin, { ...file, mediaType: mismatch }, url)).toBeUndefined();
    expect(admittedExportFilename(webOrigin, file, webOrigin + '/en' + other)).toBeUndefined();
    expect(admittedExportFilename(webOrigin, file)).toBeUndefined();
    for (const totalBytes of [0, file.totalBytes + 1])
      expect(admittedExportFilename(webOrigin, { ...file, totalBytes }, url)).toBeUndefined();
  }
});

test('keeps private progress, split memos and review copies on their issuing pages', () => {
  const admit = (filename: string, page?: string, mediaType = 'application/json') =>
    admittedExportFilename(webOrigin, { ...library, mediaType, filename }, page && webOrigin + page);
  const diary = '/zh-Hans/collections?view=fic&task=transfer';
  expect(admit('rezics-fic-12.json', diary)).toBe('rezics-fic-12.json');
  expect(admit('rezics-fic-1.json', diary)).toBeUndefined();
  expect(admit('rezics-fic-link.json', diary)).toBeUndefined();
  expect(admit('rezics-fic-2.json', diary + '&view=fic')).toBeUndefined();
  const film = 'rezics-film-progress.json';
  const history = '/zh-Hant/library/history?year=2026&month=11';
  expect(admit(film, history)).toBe(film);
  expect(admit(film)).toBeUndefined();
  expect(admit(film, '/library/continue')).toBeUndefined();
  expect(admit(film, history + '&year=2025')).toBeUndefined();
  expect(admit(film, history, 'text/plain')).toBeUndefined();

  const part = 'part-1.2-memos-20261228-005952Z-4';
  expect(admit(part + '.json', '/knowledge?view=templates')).toBe(part + '.json');
  expect(admit(part + '.txt', '/ko/knowledge', 'text/plain')).toBe(part + '.txt');
  expect(admit(part + '.json', '/knowledge?view=table')).toBeUndefined();
  expect(admit(part.replace('1.2', '1.3') + '.json', '/knowledge')).toBeUndefined();
  const studio = '/studio?catalogueId=' + exportId + '&ownerAccount=' + blobId + '&ownerEpoch=2&chapter=new';
  const chapter = 'chapter-2026-12-28T03-15-45-323Z.json';
  expect(admit(chapter, studio)).toBe(chapter);
  expect(admit(chapter, '/studio?books=1')).toBeUndefined();
  const book = '/studio?catalogueId=' + exportId;
  expect(admit('Studio-The Last Ferry-selection-00000072.txt', book, 'text/plain')).toBeUndefined();
  expect(admit('Studio-manuscript-4-2-00000072.txt', book, 'text/plain')).toBeUndefined();
  expect(admit('conversation-A.txt', '/studio/conversations?create=1', 'text/plain')).toBeUndefined();
  expect(admit('shopping.txt', '/subjects/' + exportId + '/noodles/recipe', 'text/plain')).toBe('shopping.txt');
  expect(admit('shopping.txt', '/subjects/' + exportId + '/recipe', 'text/plain')).toBeUndefined();
});

test('keeps the baked loopback origin and port exact', () => {
  const origin = 'http://127.0.0.1:20010';
  const download = { ...collection, initiatorOrigin: origin, urlChain: [`blob:${origin}/${blobId}`] };
  expect(admittedExportFilename(origin, download)).toBe(collection.filename);
  expect(admittedExportFilename(origin, { ...download, initiatorOrigin: 'http://127.0.0.1:20011' })).toBeUndefined();
  expect(
    admittedExportFilename(origin, { ...download, urlChain: [`blob:http://127.0.0.1:20011/${blobId}`] }),
  ).toBeUndefined();
});

test('rejects a missing, opaque, or out-of-origin initiator', () => {
  for (const initiatorOrigin of ['', 'null', 'https://auth.rezics.com', 'https://rezics.com.example.test']) {
    expect(admittedExportFilename(webOrigin, { ...collection, initiatorOrigin })).toBeUndefined();
  }
  expect(admittedExportFilename('file://', collection)).toBeUndefined();
  expect(admittedExportFilename(`${webOrigin}/`, collection)).toBeUndefined();
});

test('requires exactly one canonical Web object URL and no redirects', () => {
  for (const urlChain of [
    [],
    [blob, blob],
    [`${webOrigin}/export`, blob],
    [`${webOrigin}/${blobId}`],
    [`blob:https://other.example/${blobId}`],
    [`blob:https://rezics.com:443/${blobId}`],
    [`blob:https://user@rezics.com/${blobId}`],
    [`blob:${webOrigin}/unknown`],
    [`${blob}?download`],
    [`${blob}#download`],
  ]) {
    expect(admittedExportFilename(webOrigin, { ...collection, urlChain })).toBeUndefined();
  }
});

test('rejects mismatched MIME types and filenames outside the owned export patterns', () => {
  for (const filename of [
    'collection-.jsonld',
    `collection-${'a'.repeat(81)}.jsonld`,
    '../collection-example.jsonld',
    'collection-nested/example.jsonld',
    'collection-nested\\example.jsonld',
    'collection-example.jsonld.exe',
    'collection-example.JSONLD',
    'collection-example.jsonld\n',
    'collection-K.jsonld',
    library.filename,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...collection, filename })).toBeUndefined();
  }
  for (const filename of [
    collection.filename,
    'library-export.json',
    'rezics-library-export-00000000-0000-0000-0000-000000000000.json',
    `${library.filename}.exe`,
  ]) {
    expect(admittedExportFilename(webOrigin, { ...library, filename })).toBeUndefined();
  }
  for (const mediaType of ['application/octet-stream', 'application/json', 'application/ld+json; charset=utf-8']) {
    expect(admittedExportFilename(webOrigin, { ...collection, mediaType })).toBeUndefined();
  }
});
