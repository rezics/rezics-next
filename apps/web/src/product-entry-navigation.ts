import { parseChapterPoint } from './books/reader/chapter-point';
import { isView } from '@rezics/composition';
import { atlasPath, atlasView } from '@rezics/document/atlas';
import type { AnyRouter } from '@tanstack/react-router';
import { is, safeParse } from 'valibot';
import { gallerySearch } from './atlas/address';
import { normalizeBookIsbn } from './books/catalogue/isbn-intake';
import { exactChapter, hostedBookHref, hostedBookVisitSchema } from './books/reader/address';
import { messageFragment } from './conversations/citation';
import { roleFilter, uuid } from './conversations/addresses';
import { encyclopediaFieldForFragment } from './features/catalogue/encyclopedia-sections';
import { characterReturn } from './features/catalogue/game-content-visit';
import { sourceObservationSelection } from './features/catalogue/source-observation/contract';
import { comparisonSearch } from './features/catalogue/subject-comparison/address';
import { valueCitations, valueEvidenceFragment, valueField, valueRequest } from './features/catalogue/value-address';
import { validatePageNode, validatePageRealm } from './features/pages/view-cursor';
import { isKnowledgeStart, knowledgeDocumentRequest, knowledgeExactHref } from './knowledge/public-address';
import { publicNoteStart, sharedPublicationSources } from './knowledge/public-reference';
import { seriesEntries, seriesSearch } from './knowledge/series/address';
import { ficAddress } from './library/fic/address';
import { isWithinGlobalSearchQueryLimit } from './search/query-text-limit';
import { videoIntake } from './studio/video/address';
import { collectionFindTarget, sharedCollectionMemberReturn } from './subject/collection-return';
import { referenceId } from './subject/pasted-reference';
import { replyReference, replySelector } from './threads/exact-revision-href';
import { postFromLink } from './threads/post-link';
import { zoneSubjectVisitReturn, zoneVisitReturn } from './zones/visit';
import { baseLocale, locales } from './paraglide/runtime.js';
import { isApplicationDocument, routedIdPattern } from './paths/address';
import { exactHttpsOrigin, productOwnsPath, type ProductEntry } from './product-entry-config';

export type ProductSite = { entry: ProductEntry; website: string };

// Keep each SSR router bound only to the public destination admitted for this request.
const sites = new WeakMap<Request, ProductSite>();

export function recordProductSite(request: Request, site: ProductSite) {
  sites.set(request, site);
}

export function requestProductSite(request: Request) {
  return sites.get(request);
}

export function productRoute(pathname: string) {
  const first = pathname.split('/', 2)[1];
  const locale = locales.find((value) => value === first);
  return { locale, path: locale ? pathname.slice(locale.length + 1) || '/' : pathname };
}

const routedId = new RegExp('^' + routedIdPattern + '$');
const localOrigin = 'https://rezics.invalid';
const addressLimit = 32_768;

// Only select fields the destination consumes. Never let a repeated pin become a different visit.
function select(url: URL, ...names: string[]) {
  const result: Record<string, string> = {};
  for (const name of names) {
    const values = url.searchParams.getAll(name);
    const value = values[0];
    if (value === undefined) continue;
    if (values.length > 1 || /[\u0000-\u001f\u007f]/u.test(value)) throw new Error('Invalid public selector');
    result[name] = value;
  }
  return result;
}

function listResult(url: URL, path: string, locale: string) {
  const { layout, view } = select(url, 'layout', 'view');
  const target = new URL('/' + locale + path, localOrigin);
  if (layout === 'list' || layout === 'grid') target.searchParams.set('layout', layout);
  const shared = sharedCollectionMemberReturn(target, locale);
  if (shared) {
    const member = new URL(shared, localOrigin);
    if (view === 'context') member.searchParams.set('view', view);
    return member;
  }
  const match = /^\/collections\/([^/]+)$/.exec(path);
  if (!match || !referenceId.test(match[1]!)) return;
  const occurrence = /^#collection-member-(.+)$/.exec(url.hash)?.[1];
  if (occurrence && referenceId.test(occurrence)) target.hash = url.hash;
  else target.hash = collectionFindTarget(url.hash)?.hash ?? '';
  return target;
}

// Subject visits may retain one native List occurrence or a same-language Zone locator.
// Private shelf cursors, saved queries and arbitrary nested return URLs do not cross sites.
function subjectOrigin(href: string, locale: string, id: string, entry?: ProductEntry) {
  if (!href.startsWith('/' + locale + '/') || /[\\\u0000-\u001f\u007f]/u.test(href)) return;
  const source = new URL(href, localOrigin);
  if (source.pathname !== href.split(/[?#]/, 1)[0]) return;
  const { path } = productRoute(source.pathname);
  if (path.startsWith('/collections/')) {
    const list = listResult(source, path, locale);
    if (list?.hash.startsWith('#collection-member-')) return list.pathname + list.search + list.hash;
  }
  const parts = path.split('/');
  if (parts[1] !== 'zones' || (entry && 'zoneId' in entry && parts[2] !== entry.zoneId)) return;
  return parts[3] === 'subjects' ? zoneSubjectVisitReturn(href, id, locale) : zoneVisitReturn(href, locale);
}

function subjectResult(
  url: URL,
  target: URL,
  id: string,
  view: string | undefined,
  locale: string,
  entry?: ProductEntry,
) {
  if (!referenceId.test(id)) return;
  if (view === 'edit' && url.searchParams.has('reply')) {
    const reply = replyReference(select(url, 'reply').reply);
    if (!reply) return;
    target.searchParams.set('reply', replySelector(reply));
    return target;
  }
  if (view === 'value') {
    const fields = select(url, 'property', 'statement', 'context', 'realm', 'relationCursor');
    const value = valueRequest({ ...fields, id, locale });
    if (!valueField.test(value.property)) return;
    if (url.hash === valueCitations) target.hash = valueCitations;
    target.search = new URLSearchParams(fields).toString();
    return target;
  }
  if (view && view !== 'sources' && !isView(view)) return target;
  if (view === 'contents' && url.searchParams.has('focus')) {
    const { focus, context } = select(url, 'focus', 'context');
    if (focus?.startsWith('chapter:')) {
      // Only a complete public placement crosses sites. Reader return tokens stay in their originating tab.
      if (
        !context ||
        !referenceId.test(context) ||
        focus.length > 256 ||
        focus.split(':').length !== 4 ||
        !parseChapterPoint(focus.slice(8))
      )
        return;
      target.search = new URLSearchParams({ context, focus }).toString();
      target.hash = '#literary-reader';
      return target;
    }
  }
  const { realm, node, via } = select(url, 'realm', 'node', 'via');
  const selectedRealm = validatePageRealm(realm);
  const selectedNode = isView(view) ? validatePageNode(node) : undefined;
  if (selectedRealm) target.searchParams.set('realm', selectedRealm);
  if (selectedNode) target.searchParams.set('node', selectedNode);
  if (via) {
    const source = subjectOrigin(via, locale, id, entry);
    if (source) target.searchParams.set('via', source);
  }
  if (view === 'sources') {
    const selection = select(url, 'provider', 'digest');
    if (Object.keys(selection).length && !sourceObservationSelection(selection)) return;
    for (const [key, value] of Object.entries(selection)) target.searchParams.set(key, value);
  }
  const { hash } = url;
  if (
    (view === 'details' && (encyclopediaFieldForFragment(hash) || (!realm && hash === '#candidate-review'))) ||
    (view === 'sources' && (hash === '#subject-sources-heading' || valueEvidenceFragment(hash))) ||
    (view === 'characters' && characterReturn(hash)) ||
    (!view && (hash === '#subject-heading' || hash === '#connections' || hash === '#after-the-anime')) ||
    (view === 'contents' && hash === '#literary-reader') ||
    (selectedNode && hash === '#' + selectedNode)
  )
    target.hash = hash;
  return target;
}

function publicResult(url: URL, path: string, locale: string, entry?: ProductEntry) {
  const target = new URL('/' + locale + path, localOrigin);
  const parts = path.split('/');
  const id = parts[2];
  if (path === '/search') {
    const { q } = select(url, 'q');
    if (q !== undefined) {
      if (!isWithinGlobalSearchQueryLimit(q)) return;
      target.searchParams.set('q', q);
    }
  } else if (path === '/books') {
    const { isbn } = select(url, 'isbn');
    if (isbn !== undefined) {
      const normalized = normalizeBookIsbn(isbn);
      if (!normalized) return;
      target.searchParams.set('isbn', normalized);
    }
  } else if (path === '/studio/video') {
    // A catalogue work may start intake on Main. Private submissions and queue positions stay on their site.
    const intake = select(url, 'subjectId', 'galleryId', 'statementId');
    const fields = Object.keys(intake).length;
    if (fields) {
      if (url.searchParams.size !== fields || !is(videoIntake, intake)) return;
      target.search = new URLSearchParams(intake).toString();
    }
  } else if (
    path === '/catalogue/new' &&
    url.searchParams.size === 1 &&
    url.searchParams.get('type') === 'rezics:VideoWork'
  ) {
    target.searchParams.set('type', 'rezics:VideoWork');
  } else if (path === '/studio') {
    const start = select(url, 'books', 'section');
    if (start.books === 'new' || start.section === 'create') {
      // Studio accepts each blank form only when no other fields are present.
      if (url.searchParams.size !== 1) return;
      target.search = new URLSearchParams(start).toString();
    }
  } else if (path === '/collections' && select(url, 'view').view === 'fic') {
    const start = ficAddress(select(url, 'view', 'subject', 'character', 'post', 'realm', 'task'));
    if (!start) return;
    target.search = new URLSearchParams(start).toString();
  } else if (path === '/collections' && select(url, 'view').view === 'plan') {
    target.searchParams.set('view', 'plan');
  } else if (path === '/atlases' && url.searchParams.get('scope') === 'public' && url.searchParams.has('subjectId')) {
    const gallery = gallerySearch(select(url, 'scope', 'subjectId', 'realmId', 'invalid'));
    if ('invalid' in gallery) return;
    const { subjectId, scope } = gallery;
    if (!subjectId || !routedId.test(subjectId) || scope !== 'public') return;
    target.search = new URLSearchParams({ scope, subjectId }).toString();
  } else if (path === '/catalogue/compare') {
    const comparison = comparisonSearch(select(url, 'left', 'right', 'view', 'needs', 'story'));
    if (!comparison) return;
    target.search = new URLSearchParams(comparison).toString();
  } else if (path === '/cite') {
    const { source } = select(url, 'source');
    if (source !== undefined) {
      if (!referenceId.test(source)) return;
      target.searchParams.set('source', source.toLowerCase());
    }
  } else if (parts[1] === 'threads' && (url.searchParams.has('post') || url.hash.startsWith('#post-'))) {
    // The Worker receives only the query. Rebuild both selectors so the same reply opens from either exit.
    if (!id || !routedId.test(id)) return;
    const post = postFromLink(url.href, url.origin);
    if (!post) return;
    target.searchParams.set('post', post);
    target.hash = '#post-' + post;
  } else if (path === '/conversations') {
    const filters = select(url, 'subjectId', 'role');
    if (
      !filters.subjectId ||
      !routedId.test(filters.subjectId) ||
      (filters.role !== undefined && !is(roleFilter, filters.role))
    )
      return;
    target.search = new URLSearchParams(filters).toString();
  } else if (parts[1] === 'conversations' && id && parts.length === 3) {
    const { revisionId } = select(url, 'revisionId');
    if (!is(uuid, id) || (revisionId !== undefined && !is(uuid, revisionId))) return;
    if (revisionId) {
      target.searchParams.set('revisionId', revisionId);
      target.hash = messageFragment(url.hash) ?? '';
    }
  } else if (parts[1] === 'books' && parts.length === 4 && parts[3] === 'read') {
    const search = select(
      url,
      'view',
      'openingRevision',
      'release',
      'occurrence',
      'bodyDocument',
      'bodyPost',
      'bodyRevision',
      'bodySha256',
      'bodyLanguage',
      'start',
    );
    const visit = safeParse(hostedBookVisitSchema, { catalogueId: id, locale, search });
    if (!visit.success) return;
    const book = visit.output;
    const selection = exactChapter(book.search)?.search ?? book.search;
    const reading = book.search.start ? { ...selection, start: book.search.start } : selection;
    return new URL(hostedBookHref(book.catalogueId, book.locale, reading), localOrigin);
  } else if (path === '/knowledge') {
    const { view } = select(url, 'view');
    if (isKnowledgeStart(view)) target.searchParams.set('view', view);
  } else if (path === '/knowledge/new') {
    const start = publicNoteStart(select(url, 'subjectId', 'citation', 'chapter', 'destination'));
    if (!start) return;
    target.search = new URLSearchParams(start).toString();
  } else if (path === '/knowledge/series') {
    const series = seriesSearch(select(url, 'start', 'notes'));
    if (!seriesEntries(series, locale)) return;
    target.search = new URLSearchParams(series).toString();
  } else if (path === '/knowledge/research') {
    const { evidence } = select(url, 'evidence');
    if (evidence !== undefined) {
      if (!sharedPublicationSources(evidence, locale)) return;
      target.searchParams.set('evidence', evidence);
    }
  } else if (parts[1] === 'knowledge' && id === 'documents' && parts.length === 4) {
    const pins = select(url, 'revisionId', 'sha256', 'blockId', 'publicationId');
    const request = knowledgeDocumentRequest(parts[3]!, pins.revisionId, locale, pins);
    if (!request) return;
    if (request.revisionId)
      return new URL(knowledgeExactHref(locale, request.documentId, request.revisionId, request.citation), localOrigin);
  } else if (
    parts[1] === 'atlases' &&
    id &&
    id !== 'new' &&
    (parts.length === 3 || (parts.length === 4 && (parts[3] === 'copy' || parts[3] === 'edit')))
  ) {
    if (url.searchParams.has('invalid')) return;
    const atlas = atlasView(id, select(url, 'revision', 'sheet', 'at', 'branch', 'marker', 'layers'));
    if (!atlas) return;
    return new URL(atlasPath(locale, atlas), localOrigin);
  } else if (parts[1] === 'collections' && id && id !== 'new' && (parts.length === 3 || parts[3] === 'members')) {
    return listResult(url, path, locale);
  } else if (parts[1] === 'subjects' && id && parts.length <= 5) {
    return subjectResult(url, target, id, parts[4], locale, entry);
  } else if (parts[1] === 'zones' && id && routedId.test(id)) {
    const subject = parts[3] === 'subjects' && parts[4];
    const query = subject ? select(url, 'via') : select(url, 'selection', 'cursor', 'focus');
    target.search = new URLSearchParams(query).toString();
    const route = target.pathname + target.search;
    const visit = subject ? zoneSubjectVisitReturn(route, subject, locale) : zoneVisitReturn(route, locale);
    if (!visit) return;
    return new URL(visit, localOrigin);
  }
  return target;
}

/** Keep the destination pinned to Main. Invalid explicit pins must never reopen the latest publication. */
export function productExit(url: URL, website: string, entry?: ProductEntry): string | undefined {
  if (url.href.length > addressLimit || !exactHttpsOrigin(website)) return;
  const { path, locale } = productRoute(url.pathname);
  if (path.includes('//') || /\\|%(?:2f|5c|25|00)/i.test(path)) return;
  if (path !== '/' && !isApplicationDocument(path)) return;
  const documentPath = path.replace(/\/$/, '');
  if (documentPath === '/library/entry' || /^\/orders\/[^/]+\/status$/.test(documentPath)) return;
  try {
    const result = publicResult(url, documentPath, locale ?? baseLocale, entry);
    if (!result) return;
    // An explicit empty fragment prevents browsers inheriting a private hash across an HTTP redirect.
    const exit = website + url.pathname + result.search + (result.hash || '#');
    return exit.length <= addressLimit ? exit : undefined;
  } catch {
    return;
  }
}

/** The Home link deliberately exits. Typing the site's root into the browser still opens the product. */
export function productLink(url: URL, site: ProductSite | undefined): string {
  if (!site || site.entry.mode !== 'site') return url.href;
  const { path } = productRoute(url.pathname);
  if (path !== '/' && productOwnsPath(site.entry, path)) return url.href;
  return productExit(url, site.website, site.entry) ?? url.href;
}

/** Native anchors must cross the site boundary before HTTP discards the link's fragment. */
export function productAnchor(router: AnyRouter | undefined, href: string): string {
  if (!router?.rewrite?.output || !href.startsWith('/') || href.startsWith('//')) return href;
  const url = new URL(href, router.origin);
  if (url.origin !== router.origin) return href;
  const rewritten = router.rewrite.output({ url });
  if (!rewritten) return href;
  const target = new URL(rewritten);
  return target.origin !== router.origin && target.protocol === 'https:' ? target.href : href;
}
