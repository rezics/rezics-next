import { expect, test } from 'bun:test';
import { atlasPath } from '@rezics/document/atlas';
import { readingHref } from '../src/conversations/addresses';
import { knowledgeExactHref } from '../src/knowledge/public-address';
import { productExit, productLink, type ProductSite } from '../src/product-entry-navigation';
import { productEntryResponse } from '../src/product-entry.server';
import { zoneRouteHref } from '../src/zones/visit';

const website = 'https://www.example.test';
const origin = 'https://notes.example.test';
const site: ProductSite = { entry: { origin, mode: 'site', product: 'notes' }, website };
const id = '0193ca00-0000-7000-8000-000000000001';
const revision = '0193ca00-0000-7000-8000-000000000002';
const publication = '0193ca00-0000-7000-8000-000000000003';
const digest = 'd'.repeat(64);
const chapter = `/fr/books/${id}/read?view=chapter&release=${revision}&occurrence=${publication}&bodyPost=${id}&bodyRevision=${revision}&bodySha256=${digest}`;
const document = knowledgeExactHref('fr', id, revision, {
  sha256: digest,
  blockId: 'paragraph-2',
  publicationId: publication,
});
const subject = '/fr/subjects/' + id + '/title';
const list = '/fr/collections/' + id;
const member = list + '/members/' + revision;
const publicGallery = '/fr/atlases?scope=public&subjectId=' + id;
const atlas = atlasPath('fr', {
  id,
  revision: 12,
  sheet: 'north',
  at: -25,
  branch: 'first visit',
  marker: 'door',
  layers: ['ground'],
});

function blocked(): never {
  throw new Error('Exits must not serve a page, resolve a reader or contact Kernel');
}

function request(path: string, entry = site.entry) {
  return productEntryResponse(
    new Request(entry.origin + path),
    {
      PUBLIC_ORIGIN: website,
      SITE_ORIGINS: [website, entry.origin].join(','),
      PRODUCT_ENTRIES: JSON.stringify([entry]),
      READS_10S: { limit: blocked },
      READS_60S: { limit: blocked },
    },
    { client: blocked, serve: blocked, sessionApi: () => undefined, manifest: () => undefined },
  );
}

test('the Worker and router reconstruct public pins without workspace fields', async () => {
  for (const path of [
    document,
    atlas,
    publicGallery,
    chapter,
    chapter + '&start=chapter',
    '/fr/cite?source=' + id,
    '/fr/catalogue/compare?left=' + id + '&right=' + revision + '&view=different',
    '/fr/catalogue/compare?left=' + id + '&right=' + revision + '&needs=language-translator.' + digest,
    '/fr/knowledge/research?' + new URLSearchParams({ evidence: '1|' + document }),
    subject + '/sources?provider=vndb&digest=' + digest,
  ]) {
    const input = path + '&session=secret&note=private&revealed=mine&return_to=elsewhere';
    const response = await request(input);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(website + path + '#');
    expect(productLink(new URL(origin + input + '#private'), site)).toBe(website + path + '#');
  }
  const create = '/fr/knowledge/new?' + new URLSearchParams({ subjectId: id, citation: document });
  const research: ProductSite = {
    entry: { origin: 'https://research.example.test', mode: 'site', product: 'research' },
    website,
  };
  const input = new URL(create + '&body=private', research.entry.origin);
  expect(productLink(input, research)).toBe(website + create + '#');
  const first = knowledgeExactHref('fr', id, revision, { sha256: digest, publicationId: publication });
  const second = knowledgeExactHref('fr', revision, id, { sha256: digest, publicationId: id });
  const series = '/fr/knowledge/series?' + new URLSearchParams({ notes: ['2', first, second].join('|') });
  for (const location of [
    '/fr/knowledge?view=notebooks',
    '/fr/knowledge?view=table',
    series,
    '/fr/knowledge/series?' + new URLSearchParams({ start: [id, revision, publication].join('|') }),
    '/fr/knowledge/new?destination=notebook',
    '/fr/knowledge/new?' + new URLSearchParams({ chapter }),
  ]) {
    expect(productLink(new URL(location + '&body=private', research.entry.origin), research)).toBe(
      website + location + '#',
    );
  }
  expect(productExit(new URL(series + '&start=' + id, research.entry.origin), website)).toBeUndefined();
  expect(productExit(new URL(series + '&notes=private', research.entry.origin), website)).toBeUndefined();
  const own = new URL(document + '&returnTo=local#local', research.entry.origin);
  expect(productLink(own, research)).toBe(own.href);
  expect(productLink(input, undefined)).toBe(input.href);
});

test('Main preserves public book and video entry choices while leaving private drafts on their site', async () => {
  const search: ProductSite = {
    entry: { origin: 'https://search.example.test', mode: 'site', product: 'search' },
    website,
  };
  const lookup = '/fr/books?isbn=9780306406157';
  const book = '/fr/studio?books=new';
  const draft = '/fr/studio?section=create';
  const intake = '/fr/studio/video?subjectId=' + id;
  const placement = intake + '&galleryId=' + revision + '&statementId=' + publication;
  const work = '/fr/catalogue/new?type=rezics%3AVideoWork';
  for (const [path, expected] of [
    [lookup, lookup],
    ['/fr/books?isbn=0-306-40615-2&q=private&cursor=previous', lookup],
    [book, book],
    [draft, draft],
    [intake, intake],
    [placement, placement],
    [work, work],
    ['/fr/studio/video?submissionId=' + revision + '&queue=managed', '/fr/studio/video'],
    ['/fr/studio', '/fr/studio'],
    ['/fr/studio?postId=' + id + '&draftCursor=previous', '/fr/studio'],
  ] as const) {
    const destination = website + expected + '#';
    expect(productLink(new URL(path + '#private', search.entry.origin), search)).toBe(destination);
    const response = await request(path, search.entry);
    expect(response.status).toBe(302);
    expect(response.headers.get('location')).toBe(destination);
  }
});

test('List and Zone returns keep the selected occurrence without admitting an arbitrary backlink', async () => {
  const occurrence = member + '?layout=grid#collection-member-' + revision;
  const direct = await request(member + '?layout=grid&view=context&cursor=private');
  expect(direct.headers.get('location')).toBe(
    website + member + '?layout=grid&view=context#collection-member-' + revision,
  );
  const visit = (via: string) => subject + '?' + new URLSearchParams({ via });
  const listVisit = visit(member + '?layout=grid&returnTo=private#wrong-row');
  expect(productLink(new URL(listVisit, origin), site)).toBe(website + visit(occurrence) + '#');
  const club: ProductSite = {
    entry: { origin: 'https://club.example.test', mode: 'site', zoneId: publication },
    website,
  };
  const route = zoneRouteHref('fr', publication, 'shelf', 'next_2', undefined, 'items.' + id);
  const selected = '/fr/zones/' + publication + '/subjects/' + id + '?' + new URLSearchParams({ via: route });
  expect(productLink(new URL(selected, origin), site)).toBe(website + selected + '#');
  expect(productLink(new URL(visit(route), club.entry.origin), club)).toBe(website + visit(route) + '#');
  for (const invalid of [
    route.replace(publication, revision),
    route.replace('/fr/', '/en/'),
    route + '&code=secret',
    '//outside.example.test/',
  ]) {
    expect(productLink(new URL(visit(invalid), club.entry.origin), club)).toBe(website + subject + '#');
  }
});

test('a reading club keeps its exact reply when leaving Lists without carrying the private visit', async () => {
  const thread = '/fr/threads/' + id;
  const reply = '?post=' + revision;
  const anchor = '#post-' + revision;
  const destination = website + thread + reply + anchor;
  const lists: ProductSite = {
    website,
    entry: { origin: 'https://lists.example.test', mode: 'site', product: 'lists' },
  };
  const query = reply + '&historyReturn=private&cursor=previous&placeReturn=private';
  expect(productLink(new URL(thread + query + anchor, lists.entry.origin), lists)).toBe(destination);
  expect(productLink(new URL(thread + anchor, lists.entry.origin), lists)).toBe(destination);
  expect(productLink(new URL(thread + '/meeting' + query, lists.entry.origin), lists)).toBe(
    website + thread + '/meeting' + reply + anchor,
  );
  const response = await request(thread + query);
  expect(response.headers.get('location')).toBe(destination);
  expect(productExit(new URL(thread + reply + '#post-' + publication, origin), website)).toBeUndefined();
});

test('a proposal leaves Discussions with only the edition and its exact reply evidence', async () => {
  const discussions: ProductSite = {
    website,
    entry: { origin: 'https://discussions.example.test', mode: 'site', product: 'discussions' },
  };
  const proposal = subject + '/edit?reply=' + publication + '.' + revision;
  const visit = proposal + '&placeReturn=private&draft=private&cursor=previous';
  const destination = website + proposal + '#';
  expect(productLink(new URL(visit + '#private', discussions.entry.origin), discussions)).toBe(destination);
  const response = await request(visit, discussions.entry);
  expect(response.headers.get('location')).toBe(destination);
  expect(productExit(new URL(subject + '?reply=' + publication + '.' + revision, origin), website)).toBe(
    website + subject + '#',
  );
});

test('only native fragments for the selected reading surface survive browser navigation', () => {
  const turn = readingHref(
    'fr',
    { id: '0193ca00-0000-4000-8000-000000000004', revisionId: '0193ca00-0000-4000-8000-000000000005' },
    'm-1',
  );
  const passage = '?block=answer&offset=4&length=19&sha256=' + digest;
  const fact = subject + '/value?property=rezics%3Aauthor&statement=' + revision;
  const link = (href: string) => productLink(new URL(href, origin), site);
  for (const href of [
    turn,
    turn + passage,
    subject + '/details#detail-history',
    subject + '/details#candidate-review',
    fact + '#value-citations',
  ]) {
    expect(link(href)).toBe(website + href);
  }
  expect(link(turn + passage + '&text=private')).toBe(website + turn.split('#')[0] + '#');
  expect(link(subject + '/details#detail-history?draft=secret')).toBe(website + subject + '/details#');
  expect(link(subject + '/gallery#detail-history')).toBe(website + subject + '/gallery#');
});

test('malformed exact selectors never turn into latest or partially selected results', async () => {
  for (const invalid of [
    document + '&revisionId=' + id,
    chapter + '&release=' + id,
    chapter + '&start=chapter&start=chapter',
    '/fr/books/' + id + '/read?view=chapter&start=chapter',
    '/fr/books?isbn=9780306406158',
    '/fr/books?isbn=9780306406157&%69sbn=9780306406157',
    '/fr/studio/video?subjectId=' + id + '&submissionId=' + revision,
    '/fr/studio/video?subjectId=' + id + '&subjectId=' + revision,
    '/fr/studio/video?subjectId=' + id + '&galleryId=' + revision,
    '/fr/studio/video?galleryId=' + revision + '&statementId=' + publication,
    '/fr/studio/video?subjectId=' + id + '&galleryId=' + revision + '&statementId=unknown',
    '/fr/studio?books=new&books=new',
    '/fr/studio?books=new&section=create',
    '/fr/studio?section=create&postId=' + id,
    '/fr/studio?books=new&ownerAccount=' + id,
    '/fr/catalogue/compare?left=' + id + '&right=' + revision + '&needs=language-language',
    chapter.slice(0, -1),
    '/fr/knowledge/new?' + new URLSearchParams({ subjectId: id, chapter, citation: document }),
    '/fr/knowledge/new?' + new URLSearchParams({ chapter: chapter + '#private' }),
    '/fr/knowledge/documents/' + id + '?blockId=private',
    atlas + '&revision=14',
    publicGallery + '&realmId=' + revision,
    publicGallery + '&invalid=1',
    '/fr/atlases/' + id + '?marker=door',
    '/fr/knowledge/research?' + new URLSearchParams({ evidence: '2|' + document }),
    '/fr/cite?source=private',
    '/fr/threads/' + id + '?post=' + revision + '&post=' + revision,
    '/fr/threads/' + id + '?post=private',
    subject + '/edit?reply=' + publication,
    subject + '/edit?reply=' + publication + '.' + revision + '&reply=' + publication + '.' + id,
    '/fr/search?q=' + 'x'.repeat(513),
  ]) {
    expect(productExit(new URL(invalid, origin), website)).toBeUndefined();
    const response = await request(invalid);
    expect(response.status).toBe(404);
    expect(response.headers.has('location')).toBe(false);
  }
});
