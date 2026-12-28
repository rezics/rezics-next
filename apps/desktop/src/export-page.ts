import { isSubjectId, isTrustedNavigation, parseSubjectLink } from './protocol';
import { workspaceLocale } from './workspace-menu';

const id = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const documentPage = new RegExp('^/knowledge/notebooks/' + id + '/documents/' + id + '$', 'u');
const collection = new RegExp('^/collections/' + id + '$', 'u');
const member = new RegExp('^/collections/' + id + '/members/' + id + '$', 'u');
const session = new RegExp('^/library/progress/' + id + '$', 'u');
const atlas = new RegExp('^/atlases/' + id + '$', 'u');
const profile = new RegExp('^/accounts/' + id + '/profile$', 'u');
const chapter = /^chapter-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/u;
const preparation = /^reading-\d{4}-\d{2}-\d{2}-[a-f0-9]{8}(?:-with-question)?\.json$/u;
// One part holds up to ten memos. A split appends .1 or .2 to the original (unpadded) number.
const memoPart = /^part-(?:0[1-9]|[1-9]\d{1,5}|[1-9]\d{0,5}(?:\.[12]){1,4})-/u;
const memo = /^(?:memo-\d{8}-\d{6}Z|memos-\d{8}-\d{6}Z-(?:[2-9]|10))\.(?:json|txt)$/u;

function readingSession(path: string, query: URLSearchParams) {
  if (path === '/collections') return fields(query, ['presentationKind', 'curator', 'subject', 'order', 'cursor']);
  if (path === '/collections/mine') return fields(query, ['title', 'layout', 'cursor']);
  if (member.test(path)) return fields(query, ['layout', 'view']);
  if (!collection.test(path)) return false;
  // Collection detail can include multiple filter and layout fields for individual sections.
  return [...query.keys()].every((key) => /^(?:cursor$|type$|layout$|[frl]\.)/u.test(key));
}

function fields(query: URLSearchParams, allowed: readonly string[]) {
  const keys = [...query.keys()];
  return keys.length === new Set(keys).size && keys.every((key) => allowed.includes(key));
}

// A cue can be reviewed on a scene or its recording, including a return to an exact credit.
function cueSheet(webOrigin: string, path: string, query: URLSearchParams, hash: string) {
  if (
    !/^\/subjects\/[^/]+\/[^/]+$/u.test(path) ||
    !parseSubjectLink(webOrigin + path, webOrigin) ||
    !fields(query, ['via', 'realm', 'context'])
  )
    return false;
  if (!hash || hash === '#work-parts' || hash === '#recording-scenes') return true;
  if (!hash.startsWith('#work-parts?')) return false;
  const point = new URLSearchParams(hash.slice('#work-parts?'.length));
  const stream = point.get('stream');
  return (
    (stream === 'in:rezics:usesMusic' || stream === 'out:rezics:usesMusic') &&
    fields(point, ['stream', 'cursor', 'reading', 'focus', 'holder', 'control', 'history', 'index'])
  );
}

function chapterEditor(query: URLSearchParams) {
  if (
    !fields(query, ['catalogueId', 'ownerAccount', 'ownerEpoch', 'chapter', 'manuscript', 'outlineRevision', 'cursor'])
  )
    return false;
  const chapterId = query.get('chapter');
  const manuscript = query.get('manuscript');
  const outline = query.get('outlineRevision');
  if (
    !isSubjectId(query.get('catalogueId')) ||
    !isSubjectId(query.get('ownerAccount')) ||
    !/^(0|[1-9]\d{0,15})$/u.test(query.get('ownerEpoch') ?? '')
  )
    return false;
  if (manuscript !== null && !isSubjectId(manuscript)) return false;
  if (chapterId === null) return !!manuscript && !outline;
  if (chapterId === 'new' || chapterId === 'drafts') return !manuscript && !outline;
  return isSubjectId(chapterId) && isSubjectId(outline);
}

/** Only called for a user gesture in the active Web main frame. Web owns content and record access. */
export function exportOnPage(webOrigin: string, page: string, filename: string, mediaType: string, totalBytes: number) {
  if (!isTrustedNavigation(page, { webOrigin, authOrigin: webOrigin })) return false;
  const json = mediaType === 'application/json';
  if (json ? !filename.endsWith('.json') : mediaType !== 'text/plain' || !filename.endsWith('.txt')) return false;
  const url = new URL(page);
  const locale = workspaceLocale(webOrigin, page);
  const path = url.pathname.slice(locale ? locale.length + 1 : 0).replace(/\/$/u, '');
  const query = url.searchParams;
  // Chromium reports zero when the size is unknown. Check bounded transfers before offering Save.
  const fits = (kib: number) => Number.isSafeInteger(totalBytes) && totalBytes > 0 && totalBytes <= kib * 1024;
  if (filename === 'rezics-cue-sheet.txt') return fits(64) && cueSheet(webOrigin, path, query, url.hash);
  if (path === '/library/continue' || path === '/library/ratings') {
    const cursor = query.get('cursor');
    if (cursor && cursor.length <= 4096 && query.getAll('cursor').length === 1) query.delete('cursor');
  }

  if (path === '/studio') {
    return (
      (chapter.test(filename) || /^chapter-[\da-f]{12}\.txt$/u.test(filename)) &&
      chapterEditor(query) &&
      (!url.hash || url.hash === '#studio-book-' + query.get('catalogueId'))
    );
  }
  if (filename === 'rezics-links.json') {
    if (profile.test(path)) return !url.search && !url.hash;
    return (
      path === '/settings' &&
      (!url.hash || url.hash === '#profile') &&
      (!url.search || url.search === '?profile=normal')
    );
  }
  if (path === '/library/continue') {
    return (
      [
        'rezics-reading-report.txt',
        'rezics-reading-pairs.json',
        'rezics-passage-notes.json',
        'rezics-study-set.json',
      ].includes(filename) &&
      (!url.hash || url.hash === '#account-bookmarks') &&
      (!query.size || (query.size === 1 && query.get('section') === 'bookmarks'))
    );
  }

  if (url.hash) return false;
  if (filename === 'rezics-shelf.json') {
    return (
      fits(256) &&
      path === '/library/copies' &&
      fields(query, [
        'subjectId',
        'work',
        'platformId',
        'kind',
        'status',
        'location',
        'locationState',
        'cursor',
        'copyFailure',
      ])
    );
  }
  if (filename === 'rezics-decision-sheet.json' || filename === 'rezics-decision.txt') {
    return (
      fits(json ? 16 : 128) &&
      path === '/benchmarks' &&
      query.size === 2 &&
      query.get('view') === 'reports' &&
      query.get('sheet') === '1'
    );
  }
  if (path === '/knowledge' || path === '/knowledge/new') {
    if (url.search && (path !== '/knowledge' || !['?view=journal', '?view=templates'].includes(url.search)))
      return false;
    if (filename === 'memo-template.txt') return path === '/knowledge';
    if (/^memo-progress-[1-9]\d{12}\.json$/u.test(filename)) return true;
    return memo.test(filename.replace(memoPart, ''));
  }
  if (path === '/knowledge/research')
    return fields(query, ['evidence']) && /^research-[1-9]\d{12}\.json$/u.test(filename);
  if (documentPage.test(path))
    return fields(query, ['referenceRepair']) && /^note-writing-[1-9]\d{12}\.json$/u.test(filename);
  if (path === '/cite')
    return filename === 'bibliography.txt' && (!query.size || (query.size === 1 && isSubjectId(query.get('source'))));

  if (path === '/library/ratings') {
    const audience = query.get('audience');
    return (
      filename === 'ratings-and-reviews.txt' &&
      (!query.size || (query.size === 1 && (audience === 'public' || audience === 'private')))
    );
  }
  if (filename === 'rezics-film-progress.json') {
    return (
      path === '/library/history' &&
      fields(query, ['cursor', 'startAt', 'year', 'month', 'snapshot', 'review', 'focus', 'returnTo'])
    );
  }
  if (filename === 'rezics-episodes.json' || filename === 'rezics-bangumi-progress.json') {
    if (filename === 'rezics-bangumi-progress.json' && !fits(32)) return false;
    return session.test(path) && fields(query, ['changes', 'units', 'logs', 'history']);
  }
  if (preparation.test(filename)) return readingSession(path, query);
  if (filename === 'rezics-exploration-device.json' || filename === 'rezics-exploration-cloud.json') {
    return (
      (path === '/library/exploration' && !query.size) ||
      (atlas.test(path) && fields(query, ['sheet', 'marker', 'branch', 'at', 'revision', 'layers']))
    );
  }
  if (['recipe-versions.json', 'shopping.json', 'recipe.txt', 'shopping.txt'].includes(filename)) {
    return (
      (filename !== 'shopping.json' || fits(1024)) &&
      /^\/subjects\/[^/]+\/[^/]+\/recipe$/u.test(path) &&
      fields(query, ['via', 'realm', 'recipeReturn']) &&
      !!parseSubjectLink(webOrigin + path, webOrigin)
    );
  }
  return false;
}
