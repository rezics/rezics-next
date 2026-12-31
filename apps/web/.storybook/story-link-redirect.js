(() => {
  // Resolve published size-specific links before the manager or preview selects a story.
  const previousStories = new Map([
    ...['desktop1280', 'phone390'].map((size) => [
      `pages-library-collection-comparison--${size}`,
      ['pages-library-collection-comparison--recovered-comparison', size],
    ]),
    [
      'pages-account-erasure-progress--review-pending-on-phone',
      ['pages-account-erasure-progress--review-pending', 'phone390'],
    ],
    ['pages-account-footprints--filtered-phone', ['pages-account-footprints--clear-date-filter', 'phone390']],
    ['pages-account-messaging--phone-request-return', ['pages-account-messaging--request-return', 'phone390']],
    ['pages-account-messaging--phone-return', ['pages-account-messaging--draft-return', 'phone390']],
    ['interfaces-community-favorites--read-only-phone', ['interfaces-community-favorites--read-only', 'phone390']],
    ['pages-account-messaging--inbox-phone', ['pages-account-messaging--inbox', 'phone390']],
    ['pages-account-messaging--group-conversation-phone', ['pages-account-messaging--group-conversation', 'phone390']],
    [
      'discover-search-book-results--overlay-book-return-desktop',
      ['discover-search-book-results--overlay-book-return', 'desktop1440'],
    ],
    [
      'discover-search-book-results--overlay-book-return-phone',
      ['discover-search-book-results--overlay-book-return', 'phone390'],
    ],
    ['pages-library-progress--owner-discovery-phone', ['pages-library-progress--owner-discovery', 'phone390']],
  ]);

  // A published link can outlive a split. Keep each component's manifest with its own CSF file.
  const moved = new Map([['pages-books-catalogue--anonymous-browse', 'zones-books--index']]);
  function moveStories(from, to, stories) {
    for (const story of stories) moved.set(`${from}--${story}`, `${to}--${story}`);
  }
  moveStories('pages-books-catalogue', 'discover-search-book-results', [
    'complete-book-list',
    'empty',
    'sparse',
    'large-book-list',
    'unavailable-recovery',
  ]);
  moveStories('zones-candidates-books', 'pages-community-zone', ['platform-closed', 'semantic-not-ready']);
  moveStories('patterns-header-search', 'search-keyboard-entry', [
    'keyboard-entry',
    'subject-default-composition-naming',
  ]);

  moveStories('pages-subjects-literary-work', 'book-components-overview', ['book']);
  moveStories('pages-subjects-literary-grain', 'book-components-edition-list', [
    'editions',
    'long-japanese',
    'traditional-chinese',
  ]);
  moveStories('pages-subjects-literary-grain', 'book-components-volume-states', [
    'preparing',
    'withheld',
    'unavailable',
    'empty',
    'unsupported',
    'loading',
    'multiple-streams',
  ]);
  moveStories('pages-book-catalogue-stress', 'book-works-after-the-last-tram', ['manga-chapters-and-volumes']);

  // Atlas retains pages-library-books--home and its original tabs. Other works formerly
  // borrowed this prefix, including two different contents visits.
  const dream = 'book-works-dream-of-the-red-chamber';
  const reviews = 'book-works-ratings-and-reviews';
  moved.set('pages-library-books--rich-member', dream + '--home');
  moved.set('pages-library-books--rich-signed-out', dream + '--signed-out');
  moveStories('pages-library-books', dream, ['contents', 'characters', 'reviews']);
  moved.set('pages-library-books--series-return', 'catalogue-series-reading-visit--contents');
  moveStories('pages-library-books', 'catalogue-series-reading-visit', ['series-return-interaction']);
  moved.set('pages-library-books--sparse-data', 'book-works-a-map-still-unfolding--home');
  moved.set('pages-library-books--long-multilingual-text', 'book-works-long-multilingual-titles--home');
  moveStories(dream, reviews, ['rate-book']);
  moveStories('pages-library-books', reviews, [
    'member-readback',
    'permission-limited',
    'public-rating-retry',
    'community-review-disclosure',
    'community-review-search',
    'community-review-filter',
    'signed-out-navigation-interaction',
    'review-return-interaction',
    'permission-limited-interaction',
    'member-readback-interaction',
  ]);

  // Map exact published locale links only. Some language names also identified different outcomes.
  const localeStories = new Map();
  function localeLinks(component, target, variants) {
    for (const [name, locale] of Object.entries(variants)) {
      localeStories.set(`${component}--${name}`, { id: target, locale });
    }
  }

  localeLinks('context-workspace', 'context-workspace--reader', {
    'reader-english': 'en',
    'reader-traditional-chinese': 'zh-Hant',
    'reader-simplified-chinese': 'zh-Hans',
    'reader-japanese': 'ja',
    'reader-korean': 'ko',
    'reader-german': 'de',
    'reader-french': 'fr',
    'reader-spanish': 'es',
  });

  localeLinks('pages-subjects-subject', 'pages-subjects-subject--signed-in', {
    'overview-reactions-english': 'en',
    'overview-reactions-chinese': 'zh-Hans',
  });

  const game = 'pages-catalogue-game-fields-family';
  localeLinks(game, `${game}--initial-facts`, { 'initial-facts-japanese': 'ja' });
  localeLinks(game, `${game}--proposed`, { 'proposed-facts-japanese': 'ja' });

  const manga = 'pages-catalogue-manga-creation-family';
  localeLinks(manga, `${manga}--complete-series`, { series: 'ja' });

  const presentation = 'patterns-curation-presentation-resolution';
  localeLinks(presentation, `${presentation}--independent-forms`, {
    'independent-forms-traditional-chinese': 'zh-Hant',
  });

  for (const inventory of ['patterns-account-managed-accounts', 'pages-account-settings-managed-accounts']) {
    localeLinks(inventory, `${inventory}--long-locale-bounded-recovery`, { 'long-locale-bounded-recovery-french': 'fr' });
  }

  const selection = 'pages-library-selection-review';
  localeLinks(selection, `${selection}--selected-review`, {
    'traditional-chinese-selection-review': 'zh-Hant',
    'japanese-selection-review': 'ja',
  });

  const conflict = 'pages-community-edit-conflict-inspection';
  localeLinks(conflict, `${conflict}--inspect-sections`, {
    'english-inspection': 'en',
    'german-inspection': 'de',
    'traditional-chinese': 'zh-Hant',
    'simplified-chinese': 'zh-Hans',
    japanese: 'ja',
    korean: 'ko',
    french: 'fr',
    spanish: 'es',
  });

  const drafts = 'threads-own-drafts';
  localeLinks(drafts, `${drafts}--ready`, { 'long-german': 'de' });
  localeLinks(drafts, `${drafts}--long-title`, {
    'long-english': 'en',
    'long-german-localized': 'de',
    'long-spanish': 'es',
    'long-french': 'fr',
    'long-japanese': 'ja',
    'long-korean': 'ko',
    'long-simplified-chinese': 'zh-Hans',
    'long-traditional-chinese': 'zh-Hant',
  });
  localeLinks(drafts, `${drafts}--selected-subject-keyboard`, { 'selected-japanese-subject-keyboard': 'ja' });
  localeLinks(drafts, `${drafts}--structured-comparison`, {
    'structured-german': 'de',
    'structured-spanish': 'es',
    'structured-french': 'fr',
    'structured-japanese': 'ja',
    'structured-korean': 'ko',
    'structured-simplified-chinese': 'zh-Hans',
    'structured-traditional-chinese': 'zh-Hant',
  });

  const realms = 'pages-community-my-realms-continuation-interface';
  for (const name of ['final-empty', 'sparse-empty', 'populated-without-next', 'unavailable']) {
    localeLinks(realms, `${realms}--${name}`, { [`${name}-traditional-chinese`]: 'zh-Hant' });
  }
  localeLinks(realms, `${realms}--populated-with-next`, { 'populated-traditional-chinese': 'zh-Hant' });

  localeLinks('pages-community-zone', 'pages-zones-home-with-mounted-collections', {
    'home-locales': 'zh-Hant',
    'home-de': 'de',
    'home-ja': 'ja',
    'home-ko': 'ko',
    'home-fr': 'fr',
    'home-es': 'es',
    'home-zh-hans': 'zh-Hans',
  });

  const files = 'pages-subjects-catalogue-file-details';
  localeLinks(files, `${files}--admitted-file`, {
    'traditional-chinese': 'zh-Hant',
    'simplified-chinese': 'zh-Hans',
    japanese: 'ja',
  });
  const correction = 'pages-subjects-file-public-correction-origin';
  localeLinks(correction, `${correction}--public-entry`, { 'korean-entry': 'ko' });
  localeLinks(correction, `${correction}--current-scalar-return`, { 'german-return': 'de' });
  localeLinks(correction, `${correction}--restart`, { 'french-restart': 'fr' });
  localeLinks(correction, `${correction}--unsupported-and-global`, { 'spanish-unsupported': 'es' });

  const cast = 'pages-catalogue-work-cast-visit';
  localeLinks(cast, `${cast}--qualified-pair`, {
    'simplified-chinese': 'zh-Hans',
    korean: 'ko',
    french: 'fr',
    german: 'de',
    spanish: 'es',
  });
  const watch = 'pages-community-thread-watch';
  localeLinks(watch, `${watch}--watching`, { korean: 'ko', german: 'de', japanese: 'ja' });
  localeLinks(watch, `${watch}--not-watching`, {
    french: 'fr',
    'simplified-chinese': 'zh-Hans',
    spanish: 'es',
    'traditional-chinese': 'zh-Hant',
  });

  const url = new URL(window.location.href);
  const path = /^\/(story|docs)\/([^/]+)$/.exec(url.searchParams.get('path') ?? '');
  const previous = path ? path[2] : url.searchParams.get('id');
  // The former Docs entries were shared as both manager and standalone iframe URLs.
  const journey = /^journeys(?:-(ratings|writing|catalogue|library|discovery|lists|capacity))?--docs$/.exec(previous);
  if (journey && (!path || path[1] === 'docs')) {
    const topic = journey[1];
    const target = topic === 'capacity' ? '#large-collections' : topic ? topic + '/' : '';
    window.location.replace(document.currentScript.dataset.handbook + '/journeys/' + target);
    return;
  }
  // These groups moved from Web. Other pages-account-* stories still belong to the Website.
  const accountGroups = new Set([
    'account-site-data',
    'account-site-home',
    'account-site-language',
    'account-site-privacy-contact',
    'account-site-route-recovery',
    'pages-account-account-security',
    'pages-account-account-security-password-correction',
    'pages-account-app-directory',
    'pages-account-connect-authorization',
    'pages-account-connected-application-navigation',
    'pages-account-connected-application-return',
    'pages-account-consent-outcome-history',
    'pages-account-consent-permissions',
    'pages-account-create-operated-actor',
    'pages-account-create-organization',
    'pages-account-delete-account',
    'pages-account-delete-account-return',
    'pages-account-delete-organization',
    'pages-account-delete-organization-return',
    'pages-account-developer-console',
    'pages-account-device-authorization',
    'pages-account-membership-browser-return',
    'pages-account-operator-opening',
    'pages-account-operator-transfer',
    'pages-account-organization-creation-return',
    'pages-account-organization-members',
    'pages-account-organization-membership-entry',
    'pages-account-owned-applications',
    'pages-account-password-change-return',
    'pages-account-recovery-return',
    'pages-account-rename',
    'pages-account-rename-recovery',
    'pages-account-roster-navigation',
    'pages-account-security-activity',
    'pages-account-security-departure',
    'pages-account-security-enrollment-return',
    'pages-account-security-request-return',
    'pages-account-sharing',
    'pages-account-sign-in',
    'pages-account-sign-in-return',
    'pages-account-sign-up',
    'pages-account-sign-up-return',
    'pages-account-step-up',
    'pages-account-step-up-return',
    'pages-accounts-operations-automated-creation-browser-return',
    'pages-accounts-operations-operators-opening-return',
    'pages-accounts-operations-operators-transfer-browser-return',
  ]);
  const group = previous?.split('--', 1)[0];
  const child = accountGroups.has(group)
    ? 'account'
    : group === 'hosts-launcher-package-install-review'
      ? 'library'
      : null;
  if (child) {
    const origin = document.currentScript?.dataset[child];
    if (!origin) return;
    if (path) {
      url.searchParams.set('path', `/${path[1]}/${child}_${previous}`);
      window.history.replaceState(window.history.state, '', url);
    } else {
      const base = new URL(decodeURIComponent(origin), url);
      const preview = new URL('iframe.html', base);
      preview.search = url.search;
      preview.hash = url.hash;
      window.location.replace(preview.href);
    }
    return;
  }
  const [sizeTarget, viewport] = previousStories.get(previous) ?? [];
  const localized = localeStories.get(previous);
  const comparisons = new Map([
    ['browse-compare-confirm-cancel', 'confirmation'],
    ['committed-result-and-reload', 'accepted-unselected'],
    ['adopt-and-public-result', 'selected'],
    ['reject-and-reload', 'reject-suggestion'],
    ['ranked-across-bounded-pages', 'ranked-selection'],
    ['stale-ranked-draft-and-reload', 'stale-ranked-selection'],
    ['denial-withdraws-private-comparison', 'denied'],
    ['unavailable-and-reload', 'unavailable'],
    ['empty', 'empty'],
    ['loading', 'loading'],
    ['invalid', 'invalid'],
    ['public-still-pending', 'pending'],
  ]);
  const review = group === 'patterns-candidate-comparison-family' && comparisons.get(previous.split('--')[1]);
  const id = review
    ? `patterns-subject-candidate-review--${review}`
    : (sizeTarget ?? localized?.id ?? moved.get(previous));
  if (!id) return;

  if (path) url.searchParams.set('path', `/${path[1]}/${id}`);
  else url.searchParams.set('id', id);

  const globals = url.searchParams.get('globals')?.split(';').filter(Boolean) ?? [];
  if (localized && !globals.some((entry) => entry.startsWith('locale:'))) {
    globals.push(`locale:${localized.locale}`);
    url.searchParams.set('globals', globals.join(';'));
  }
  if (viewport && !globals.some((entry) => /^viewport(?:[.\[:])/.test(entry))) {
    globals.push(`viewport.value:${viewport}`, 'viewport.isRotated:!false');
    url.searchParams.set('globals', globals.join(';'));
  }
  window.history.replaceState(window.history.state, '', url);
})();
