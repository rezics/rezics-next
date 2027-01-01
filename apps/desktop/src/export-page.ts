import { FIC_FILE_BYTES, isFicDiaryFilename } from '../../../packages/operations/src/fic-file.ts';
import { hostedId, isSubjectId, isTrustedNavigation, parseSubjectLink } from './protocol';
import { workspaceLocale } from './workspace-menu';

const id = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
const documentPage = new RegExp('^/knowledge/notebooks/' + id + '/documents/' + id + '$', 'u');
const collection = new RegExp('^/collections/' + id + '$', 'u');
const member = new RegExp('^/collections/' + id + '/members/' + id + '$', 'u');
const holding = new RegExp('^/library/copies/' + id + '$', 'u');
const loan = new RegExp('^/library/loans/' + id + '$', 'u');
const realm = new RegExp('^/realms/(?:' + id + '|by-address/[A-Za-z0-9][A-Za-z0-9_-]{0,63})$', 'u');
const meeting = new RegExp('^#realm-reading-schedule(?:-' + id + ')?$', 'u');
const placement = new RegExp('^#(?:collection-member|find-member|find-subject)-' + id + '$', 'u');
const session = new RegExp('^/library/progress/' + id + '$', 'u');
const atlas = new RegExp('^/atlases/' + id + '$', 'u');
const profile = new RegExp('^/accounts/' + id + '/profile$', 'u');
const copyLabel = /^copy-([0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\.txt$/u;
const chapter = /^chapter-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/u;
const manuscriptText = /^Studio-manuscript(?:-selection|-([1-9]\d{0,15})(?:-([1-9]\d{0,15}))?)?-[a-f0-9]{8}\.txt$/u;
const publication = new RegExp('^/conversations/' + id + '$', 'u');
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

function copiesList(path: string, query: URLSearchParams) {
  return (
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

function calendarDay(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function loanCalendar(path: string, query: URLSearchParams) {
  if (copiesList(path, query)) return true;
  if (holding.test(path)) return fields(query, ['loanFilter', 'loanDirection', 'loanDueThrough', 'loanCursor']);
  const exact = loan.test(path);
  if (!exact && path !== '/library/loans') return false;
  const filter = query.get('filter');
  const direction = query.get('direction');
  const day = query.get('dueThrough');
  return (
    fields(query, ['filter', 'direction', 'dueThrough', 'cursor']) &&
    (filter === null || filter === 'open' || (exact && filter === 'history')) &&
    (direction === null || direction === 'borrowed' || direction === 'lent') &&
    (day === null || (filter !== 'history' && calendarDay(day))) &&
    (query.get('cursor')?.length ?? 0) <= 4096
  );
}

// Calendar selections can span pages. A checklist requires the whole public first page.
function guidePage(path: string, query: URLSearchParams, hash: string, checklist: boolean) {
  const layout = query.get('layout');
  if (layout !== null && layout !== 'list' && layout !== 'grid') return false;
  if (!checklist && member.test(path)) {
    return fields(query, ['layout']) && (!hash || hash === '#collection-member-' + path.split('/').at(-1));
  }
  const back = query.get('returnTo');
  return (
    collection.test(path) &&
    (!hash || placement.test(hash)) &&
    fields(query, checklist ? ['layout', 'returnTo'] : ['layout', 'returnTo', 'cursor']) &&
    (query.get('cursor')?.length ?? 0) <= 4096 &&
    (back === null || /^\/[^/?#]+\/(?:collections\/mine|library\/collections)(?:\?[^#]*)?$/u.test(back))
  );
}

// Only the ordinary two-entry comparison shows Export. Story routes have their own controls.
function comparison(query: URLSearchParams) {
  const left = query.get('left');
  const right = query.get('right');
  const view = query.get('view');
  return (
    fields(query, ['left', 'right', 'view', 'needs']) &&
    isSubjectId(left) &&
    isSubjectId(right) &&
    left.toLowerCase() !== right.toLowerCase() &&
    (view === null || ['all', 'shared', 'different', 'single'].includes(view))
  );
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

function manuscriptPage(query: URLSearchParams, filename: string) {
  const name = manuscriptText.exec(filename);
  if (!name || !hostedId.test(query.get('catalogueId') ?? '')) return false;
  if (name[1] && !Number.isSafeInteger(Number(name[1]))) return false;
  if (name[2] && (!Number.isSafeInteger(Number(name[2])) || Number(name[2]) <= Number(name[1]))) return false;
  // Insights opens just the Book. The inventory and writing destinations carry the observed author.
  if (query.size === 1) return true;
  const epoch = query.get('ownerEpoch');
  const cursor = query.get('cursor');
  if (
    !fields(query, ['catalogueId', 'ownerAccount', 'ownerEpoch', 'cursor', 'chapter', 'manuscript']) ||
    (cursor !== null && (!cursor || cursor.length > 4096)) ||
    !hostedId.test(query.get('ownerAccount') ?? '') ||
    !epoch ||
    !/^(0|[1-9]\d{0,15})$/u.test(epoch) ||
    !Number.isSafeInteger(Number(epoch))
  )
    return false;
  const chapterId = query.get('chapter');
  const documentId = query.get('manuscript');
  if (chapterId !== null) return (chapterId === 'drafts' || chapterId === 'new') && documentId === null;
  return documentId === null || hostedId.test(documentId);
}

function dialogueText(path: string, query: URLSearchParams, hash: string, excerpt: boolean) {
  if (path === '/studio/conversations') {
    if (hash) return false;
    // Visitors can review a selection. Only an opened editor can offer the complete record.
    if (!query.size) return excerpt;
    if (query.size === 1) {
      const create = query.get('create');
      return create === '1' || create === 'blank' || hostedId.test(query.get('draftId') ?? '');
    }
    return (
      query.size === 3 &&
      isSubjectId(query.get('fork')) &&
      isSubjectId(query.get('revisionId')) &&
      /^[\w-]{1,80}$/u.test(query.get('messageId') ?? '')
    );
  }
  if (excerpt || !publication.test(path)) return false;
  if (query.size && (query.size !== 1 || !isSubjectId(query.get('revisionId')))) return false;
  if (!hash) return true;
  if (hash.length > 4096 || !/^#message-[\w-]{1,80}(?:\?|$)/u.test(hash)) return false;
  if (!hash.includes('?')) return true;
  // A link to a specific passage can still open the public conversation's Download control.
  const quote = new URLSearchParams(hash.slice(hash.indexOf('?') + 1));
  const block = quote.get('block');
  const offset = quote.get('offset');
  const length = quote.get('length');
  return (
    quote.size === 4 &&
    !!block &&
    block.length <= 256 &&
    !/[\u0000-\u001f\u007f]/u.test(block) &&
    /^\d+$/u.test(offset ?? '') &&
    Number.isSafeInteger(Number(offset)) &&
    /^\d+$/u.test(length ?? '') &&
    Number(length) >= 1 &&
    Number(length) <= 240 &&
    /^[0-9a-f]{64}$/u.test(quote.get('sha256') ?? '')
  );
}

/** Only called for a user gesture in the active Web main frame. Web owns content and record access. */
export function exportOnPage(webOrigin: string, page: string, filename: string, mediaType: string, totalBytes: number) {
  if (!isTrustedNavigation(page, { webOrigin, authOrigin: webOrigin })) return false;
  const url = new URL(page);
  const locale = workspaceLocale(webOrigin, page);
  const path = url.pathname.slice(locale ? locale.length + 1 : 0).replace(/\/$/u, '');
  const query = url.searchParams;
  // Chromium reports zero when the size is unknown. Check bounded transfers before offering Save.
  const fitsBytes = (bytes: number) => Number.isSafeInteger(totalBytes) && totalBytes > 0 && totalBytes <= bytes;
  const fits = (kib: number) => fitsBytes(kib * 1024);
  if (mediaType === 'text/calendar') {
    if (filename === 'loan-due.ics') return !url.hash && fits(128) && loanCalendar(path, query);
    if (filename === 'reading-agenda.ics') {
      return (
        fits(256) &&
        realm.test(path) &&
        (!url.search || url.search === '?view=about') &&
        (!url.hash || meeting.test(url.hash))
      );
    }
    const day = /^reading-(\d{4}-\d{2}-\d{2})\.ics$/u.exec(filename)?.[1];
    return !!day && calendarDay(day) && fits(256) && guidePage(path, query, url.hash, false);
  }
  if (mediaType === 'text/markdown') {
    if (filename === 'rezics-citations.md') {
      return fits(128) && path === '/knowledge/research' && !url.hash && fields(query, ['evidence']);
    }
    return (
      fits(2048) &&
      guidePage(path, query, url.hash, true) &&
      filename === 'collection-' + path.slice('/collections/'.length) + '.md'
    );
  }
  if (mediaType === 'text/csv') {
    return (
      filename === 'rezics-shelf.csv' &&
      fits(1024) &&
      path === '/library' &&
      !url.hash &&
      fields(query, [
        'titleContains',
        'titlePrefix',
        'type',
        'state',
        'orderBy',
        'direction',
        'layout',
        'size',
        'columns',
        'cursor',
        'page',
      ])
    );
  }
  const json = mediaType === 'application/json';
  if (json ? !filename.endsWith('.json') : mediaType !== 'text/plain' || !filename.endsWith('.txt')) return false;
  if (json && isFicDiaryFilename(filename)) {
    return (
      path === '/collections' &&
      !url.hash &&
      fields(query, ['view', 'task']) &&
      query.get('view') === 'fic' &&
      query.get('task') === 'transfer' &&
      fitsBytes(FIC_FILE_BYTES)
    );
  }
  if (filename.startsWith('rezics-') && filename.endsWith('.csl.json')) {
    const subject = parseSubjectLink(webOrigin + path, webOrigin);
    return (
      !!subject &&
      filename === 'rezics-' + subject.id + '.csl.json' &&
      fits(128) &&
      /^\/subjects\/[^/]+\/[^/]+$/u.test(path) &&
      fields(query, ['realm', 'board', 'context', 'via']) &&
      (!url.hash || url.hash === '#literary-reader')
    );
  }
  if (filename === 'rezics-cue-sheet.txt') return fits(64) && cueSheet(webOrigin, path, query, url.hash);
  if (filename === 'transcript.txt' || filename === 'conversation.txt') {
    const excerpt = filename === 'transcript.txt';
    return fits(excerpt ? 4096 : 8192) && dialogueText(path, query, url.hash, excerpt);
  }
  if (path === '/library/continue' || path === '/library/ratings') {
    const cursor = query.get('cursor');
    if (cursor && cursor.length <= 4096 && query.getAll('cursor').length === 1) query.delete('cursor');
  }

  if (path === '/studio') {
    if (url.hash && url.hash !== '#studio-book-' + query.get('catalogueId')) return false;
    if (filename.startsWith('Studio-manuscript')) return fits(32 * 1024) && manuscriptPage(query, filename);
    return (chapter.test(filename) || /^chapter-[\da-f]{12}\.txt$/u.test(filename)) && chapterEditor(query);
  }
  if (json && /^rezics-account(?:-part-[1-9]\d{0,15})?\.json$/u.test(filename)) {
    // Ten bounded watch pages plus the selected profile and preferences.
    return (
      path === '/settings' &&
      (!url.hash || url.hash === '#account' || url.hash === '#contribution-progress') &&
      fits(4096)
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
  if (filename === 'rezics-comparison.txt') return fits(256) && path === '/catalogue/compare' && comparison(query);
  if (filename === 'rezics-shelf.json') return fits(256) && copiesList(path, query);
  const copy = copyLabel.exec(filename)?.[1];
  if (copy) {
    return (
      fits(8) &&
      (copiesList(path, query) ||
        (path === '/library/copies/' + copy &&
          fields(query, ['loanFilter', 'loanDirection', 'loanDueThrough', 'loanCursor'])))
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
    if (filename === 'rezics-unfinished-page.json') {
      return path === '/knowledge/new' && url.search === '?destination=notebook' && fits(2048);
    }
    if (
      url.search &&
      (path !== '/knowledge' || !['?view=journal', '?view=templates', '?view=tasks'].includes(url.search))
    )
      return false;
    if (filename === 'memo-template.txt') return path === '/knowledge';
    if (/^memo-progress-[1-9]\d{12}\.json$/u.test(filename)) return true;
    return memo.test(filename.replace(memoPart, ''));
  }
  if (path === '/knowledge/research')
    return fields(query, ['evidence']) && /^research-[1-9]\d{12}\.json$/u.test(filename);
  if (documentPage.test(path))
    return fields(query, ['referenceRepair']) && /^note-writing-[1-9]\d{12}\.json$/u.test(filename);
  if (path === '/cite') {
    if (query.size && (query.size !== 1 || !isSubjectId(query.get('source')))) return false;
    return filename === 'bibliography.txt' || (filename === 'citation-review.txt' && fits(128));
  }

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
